'use strict';
// Electron main process. The window loads the app from the private app:// scheme, so ES modules,
// the WebAssembly geometry engine and its worker load with a strict content security policy.
const { app, BrowserWindow, Menu, session, dialog, ipcMain, net, screen, protocol, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { launchWindowsHelper } = require('./update-launch.cjs');
const { UpdateCheck } = require('./update-check.cjs');
const { bindUpdateSchedule } = require('./update-scheduler.cjs');
const { downloadVerified } = require('./update-download.cjs');
const { verifyWindowsIdentity } = require('./update-windows.cjs');
const { finishInstallJobs, hashFile, isRunning } = require('./update-housekeeping.cjs');
const { findBambuStudio, openedProjectPath, isProjectBytes, isProgram } = require('./bambu-launch.cjs');
const { spawn } = require('node:child_process');
const { stagePath } = require('./update-staging.cjs');
const { safeFilename, windowPreferences, freshFolder, checkPartFiles } = require('./desktop-policy.cjs');
const { APP_ID, releaseUrl } = require('./update-core.cjs');
const { resolveAppFile, CONTENT_SECURITY_POLICY } = require('./app-protocol.cjs');
const { revealWhenDrawn } = require('./window-show.cjs');

const preload = path.join(__dirname, 'preload.cjs');
const ROOT = path.join(__dirname, '..');
let mainWindow, updater, verifiedUpdate, stopSchedule, housekeepingTimer;
let updatePhase = 'idle', downloadPromise, installPromise, presentation = null, healthTimer = null, revealWindow = null, windowPainted = false;

app.setName('Cable Buddy Builder');
app.setPath('userData', path.join(app.getPath('appData'), 'Cable Buddy Builder'));
app.setAppUserModelId(APP_ID);
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const storage = () => path.join(app.getPath('userData'), 'updates');
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');

function reportUpdate(state) {
  presentation = state;
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('cbb:update-status', state);
}
function reportCheck(state) { if (updatePhase === 'idle') reportUpdate(state); }
async function operationBusy() {
  if (!mainWindow || mainWindow.isDestroyed()) return true;
  try { return await mainWindow.webContents.executeJavaScript('Boolean(!window.CableBuddyApp || window.CableBuddyApp.busy)', true); }
  catch { return true; }
}

async function downloadUpdate() {
  if (downloadPromise) return downloadPromise;
  if (updatePhase === 'installing') throw Error('Installation is already being prepared');
  const info = updater?.cached?.info;
  if (!info?.available) throw Error('Check online for an available release first');
  updatePhase = 'downloading';
  downloadPromise = (async () => {
    try {
      const file = await downloadVerified(info.asset, storage(), percent => reportUpdate({ state: 'downloading', percent }));
      await verifyWindowsIdentity(file, info.latestVersion);
      verifiedUpdate = { file, asset: info.asset, version: info.latestVersion };
      updatePhase = 'downloaded';
      reportUpdate({ state: 'downloaded', version: info.latestVersion, installedVersion: app.getVersion() });
      return true;
    } catch (error) {
      updatePhase = 'idle';
      reportUpdate({ state: 'download-error', message: error.message, info });
      throw error;
    } finally { downloadPromise = null; }
  })();
  return downloadPromise;
}

async function waitForHelper(file, id, child, resultFile, helperLog) {
  const until = Date.now() + 45000;
  while (Date.now() < until) {
    if (fs.existsSync(resultFile)) {
      const result = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
      if (result.id === id && result.state !== 'success') throw Error(result.message);
    }
    if (fs.existsSync(file)) {
      const ready = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (ready.id === id && ready.helperPid === child.pid && isRunning(child.pid)) return;
    }
    if (!isRunning(child.pid)) {
      const detail = fs.existsSync(helperLog) ? fs.readFileSync(helperLog, 'utf8').trim().slice(-2000) : '';
      throw Error('The Windows installer stopped before it was ready.' + (detail ? ' ' + detail : ' See the updater log in the settings folder.'));
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw Error('Getting the installer ready took too long. Cable Buddy Builder stays open.');
}

// The window has already asked "Save your work" in its own themed dialog before calling this.
async function installUpdate() {
  if (installPromise) return installPromise;
  if (!verifiedUpdate || updatePhase !== 'downloaded') throw Error('Download and verify an update first');
  installPromise = (async () => {
    let job;
    try {
      if (await operationBusy()) throw Error('Wait for the current build or save to finish, then install.');
      if (process.platform !== 'win32' || !app.isPackaged || !process.env.PORTABLE_EXECUTABLE_FILE) throw Error('Use the packaged Windows app to install updates');
      updatePhase = 'installing'; reportUpdate({ state: 'installing' });
      const target = path.resolve(process.env.PORTABLE_EXECUTABLE_FILE);
      const folder = storage(); fs.mkdirSync(folder, { recursive: true });
      const id = crypto.randomBytes(12).toString('hex');
      job = { appId: APP_ID, id, target, storage: folder, payload: verifiedUpdate.file,
        version: verifiedUpdate.version, sha256: verifiedUpdate.asset.sha256,
        oldSha256: await hashFile(target), healthToken: crypto.randomBytes(24).toString('hex'),
        parentPid: process.pid, stage: stagePath(target, folder, id, app.getPath('desktop')) };
      const jobFile = path.join(folder, 'install-' + id + '.json');
      const helper = path.join(folder, 'helper-' + id + '.ps1');
      const log = path.join(folder, 'install.log');
      if (fs.existsSync(log) && fs.statSync(log).size > 1000000) fs.writeFileSync(log, '');
      fs.writeFileSync(jobFile, JSON.stringify(job), { mode: 0o600, flag: 'wx' });
      fs.writeFileSync(helper, fs.readFileSync(path.join(__dirname, 'update-install.ps1')), { mode: 0o600, flag: 'wx' });
      const child = await launchWindowsHelper(helper, jobFile, folder);
      await waitForHelper(path.join(folder, 'ready-' + id + '.json'), id, child, path.join(folder, 'result-' + id + '.json'), child.helperLog);
      if (await operationBusy()) throw Error('A build or save started while the installer got ready. Let it finish, then install.');
      app.quit();
      return true;
    } catch (error) {
      if (job) fs.writeFileSync(path.join(job.storage, 'abort-' + job.id), '');
      updatePhase = 'downloaded';
      reportUpdate({ state: 'install-error', message: error.message, version: verifiedUpdate?.version, retry: true });
      throw error;
    } finally { installPromise = null; }
  })();
  return installPromise;
}

function fromWindow(event, action) {
  if (event.sender !== mainWindow?.webContents) throw Error('Only the main window can do this');
  return action();
}

function registerIpc() {
  updater = new UpdateCheck({ installed: app.getVersion(), onState: reportCheck, cacheFile: path.join(storage(), 'check-cache.json') });
  ipcMain.handle('cbb:check-update', e => fromWindow(e, () => updater.check(true)));
  ipcMain.handle('cbb:download-update', e => fromWindow(e, downloadUpdate));
  ipcMain.handle('cbb:install-update', e => fromWindow(e, installUpdate));
  ipcMain.handle('cbb:get-update-status', e => fromWindow(e, () => presentation));
  ipcMain.handle('cbb:open-release', (e, url) => fromWindow(e, async () => {
    const tag = typeof url === 'string' ? url.split('/').pop() : '';
    if (!/^v\d+\.\d+\.\d+$/.test(tag) || !releaseUrl(url, tag)) return false;
    await shell.openExternal(url); return true;
  }));
  ipcMain.handle('cbb:app-info', e => fromWindow(e, () => ({ version: app.getVersion(), packaged: app.isPackaged, settingsFolder: app.getPath('userData') })));

  // Settings: one JSON file. A newer version's settings are never replaced by an older version.
  ipcMain.handle('cbb:load-settings', e => fromWindow(e, () => {
    try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return null; }
  }));
  ipcMain.handle('cbb:save-settings', (e, value) => fromWindow(e, () => {
    if (!value || typeof value !== 'object') return false;
    const text = JSON.stringify(value);
    if (text.length > 200000) return false;
    try {
      const old = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
      if (Number(old?.schema) > Number(value.schema)) return false;
    } catch { /* no settings yet */ }
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    const tmp = settingsFile() + '.tmp';
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, settingsFile());
    return true;
  }));

  // Save a file the window made (the 3MF). The window passes the bytes and a suggested name.
  ipcMain.handle('cbb:save-file', (e, { name, bytes, lastFolder }) => fromWindow(e, async () => {
    const filename = safeFilename(name || 'Cable Buddy.3mf');
    const folder = typeof lastFolder === 'string' && lastFolder && fs.existsSync(lastFolder) ? lastFolder : app.getPath('documents');
    const ext = path.extname(filename).slice(1).toLowerCase();
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save the print project', defaultPath: path.join(folder, filename),
      filters: ext === '3mf' ? [{ name: 'Bambu Studio project', extensions: ['3mf'] }] : [{ name: 'All files', extensions: ['*'] }],
    });
    if (result.canceled || !result.filePath) return { saved: false };
    const data = Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
    const tmp = result.filePath + '.tmp-' + crypto.randomBytes(4).toString('hex');
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, result.filePath);
    return { saved: true, path: result.filePath, folder: path.dirname(result.filePath) };
  }));
  // Individual part STLs: the user picks a folder, and the files go into a new folder inside it.
  ipcMain.handle('cbb:save-files', (e, { files, folderName, lastFolder }) => fromWindow(e, async () => {
    const problem = checkPartFiles(files);
    if (problem) throw new Error(problem);
    const start = typeof lastFolder === 'string' && lastFolder && fs.existsSync(lastFolder) ? lastFolder : app.getPath('documents');
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose where to save the STL files', defaultPath: start, buttonLabel: 'Save here',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths?.[0]) return { saved: false };
    const dir = freshFolder(result.filePaths[0], folderName || 'Cable Buddy STLs', fs.existsSync);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of files) fs.writeFileSync(path.join(dir, f.name), Buffer.from(f.bytes instanceof Uint8Array ? f.bytes : new Uint8Array(f.bytes)));
    return { saved: true, folder: dir, parent: result.filePaths[0], count: files.length, first: path.join(dir, files[0].name) };
  }));
  ipcMain.handle('cbb:show-file', (e, file) => fromWindow(e, () => { if (typeof file === 'string' && fs.existsSync(file)) shell.showItemInFolder(file); return true; }));
  ipcMain.handle('cbb:open-file', (e, file) => fromWindow(e, async () => {
    if (typeof file !== 'string' || path.extname(file).toLowerCase() !== '.3mf' || !fs.existsSync(file)) return 'Only saved 3MF projects can be opened.';
    const r = await openInBambu(file);
    return r.opened ? '' : r.error;
  }));
  // Open the project in Bambu Studio without a save dialog: it is written to Documents\Cable Buddy Builder first.
  ipcMain.handle('cbb:open-in-bambu', (e, { name, bytes }) => fromWindow(e, async () => {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (!isProjectBytes(data)) throw new Error('That is not a 3MF project.');
    const folder = openedFolder();
    fs.mkdirSync(folder, { recursive: true });
    const file = openedProjectPath(folder, name || 'Cable Buddy.3mf', fs.existsSync);
    const tmp = file + '.tmp-' + crypto.randomBytes(4).toString('hex');
    fs.writeFileSync(tmp, Buffer.from(data));
    fs.renameSync(tmp, file);
    return { ...(await openInBambu(file)), path: file, folder };
  }));
  // The user points at bambu-studio.exe when it is not where it normally installs.
  ipcMain.handle('cbb:find-bambu', e => fromWindow(e, async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Find Bambu Studio', buttonLabel: 'Use this program', defaultPath: process.env.ProgramFiles || app.getPath('home'),
      filters: [{ name: 'Programs', extensions: ['exe'] }], properties: ['openFile'],
    });
    const exe = result.filePaths?.[0];
    if (result.canceled || !isProgram(exe, fs.existsSync)) return { found: false };
    writeJson(bambuFile(), { path: exe });
    return { found: true, path: exe };
  }));
  ipcMain.handle('cbb:open-settings-folder', e => fromWindow(e, () => shell.openPath(app.getPath('userData'))));
}

const openedFolder = () => path.join(app.getPath('documents'), 'Cable Buddy Builder');
const bambuFile = () => path.join(app.getPath('userData'), 'bambu-studio.json');
function writeJson(file, value) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}
// Bambu Studio by its own program when it can be found (so a different .3mf viewer cannot take the file),
// otherwise whatever Windows opens .3mf files with.
async function openInBambu(file) {
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(bambuFile(), 'utf8')).path; } catch { /* none picked */ }
  const exe = findBambuStudio({ saved, exists: fs.existsSync });
  if (exe) {
    try {
      const child = spawn(exe, [file], { detached: true, stdio: 'ignore', windowsHide: false });
      child.on('error', () => {});
      child.unref();
      return { opened: true, how: 'bambu', exe };
    } catch (error) { /* fall back to the file association */ }
  }
  const err = await shell.openPath(file);
  return err ? { opened: false, error: err, needBambu: !exe } : { opened: true, how: 'default' };
}

function lockDownSession() {
  session.defaultSession.setPermissionRequestHandler((_c, _p, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  // The window never talks to the network itself; update checks run here in the main process.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_d, callback) => callback({ cancel: true }));
  session.defaultSession.on('will-download', event => event.preventDefault());
  protocol.handle('app', request => {
    const file = resolveAppFile(ROOT, request.url);
    if (!file) return new Response('Not found', { status: 404 });
    const headers = { 'Content-Type': file.type, 'Content-Security-Policy': CONTENT_SECURITY_POLICY, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' };
    return new Response(fs.readFileSync(file.path), { headers });
  });
}

function attachNavigationRules(contents) {
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-redirect', event => event.preventDefault());
  contents.on('will-attach-webview', event => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

async function writeWindowHealth() {
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return false;
  const rawFile = process.env.CBB_HEALTH_FILE, token = process.env.CBB_HEALTH_TOKEN;
  if (!rawFile || !token || !/^[a-f0-9]{48}$/.test(token)) return false;
  const file = path.resolve(rawFile);
  if (path.dirname(file) !== path.resolve(storage()) || !/^health-[a-f0-9]{24}\.txt$/.test(path.basename(file))) return false;
  try {
    const ready = await mainWindow.webContents.executeJavaScript("Boolean(document.readyState === 'complete' && window.CableBuddyApp && window.CableBuddyApp.ready)", true);
    if (!ready || !mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible()) return false;
    fs.writeFileSync(file, JSON.stringify({ token, version: app.getVersion(), pid: process.pid, windowVisible: true, rendererReady: true, windowPainted }), { flag: 'wx', mode: 0o600 });
    return true;
  } catch (error) { return error.code === 'EEXIST'; }
}

function loadWindowState() {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'window-state.json'), 'utf8'));
    if (!Number.isFinite(s.width) || !Number.isFinite(s.height) || s.width < 900 || s.height < 600) return {};
    const visible = screen.getAllDisplays().some(d => s.x < d.workArea.x + d.workArea.width && s.x + s.width > d.workArea.x && s.y < d.workArea.y + d.workArea.height && s.y + s.height > d.workArea.y);
    return visible ? { x: s.x, y: s.y, width: s.width, height: s.height, maximized: !!s.maximized } : { width: Math.min(s.width, 2000), height: Math.min(s.height, 1400) };
  } catch { return {}; }
}

function createWindow() {
  const saved = loadWindowState();
  mainWindow = new BrowserWindow({ title: 'Cable Buddy Builder', width: 1400, height: 900, minWidth: 900, minHeight: 600,
    ...saved, backgroundColor: '#11161c', show: false, icon: path.join(ROOT, 'assets/icon.png'), webPreferences: windowPreferences(preload) });
  attachNavigationRules(mainWindow.webContents);
  revealWindow = revealWhenDrawn(mainWindow, { maximized: !!saved.maximized, onDrawn: () => { windowPainted = true; } });
  mainWindow.on('close', () => {
    try {
      fs.mkdirSync(app.getPath('userData'), { recursive: true });
      fs.writeFileSync(path.join(app.getPath('userData'), 'window-state.json'), JSON.stringify({ ...mainWindow.getNormalBounds(), maximized: mainWindow.isMaximized() }));
    } catch { /* best effort */ }
  });
  mainWindow.on('closed', () => { mainWindow = null; clearInterval(healthTimer); });
  mainWindow.webContents.on('did-finish-load', () => {
    if (presentation) reportUpdate(presentation);
    if (process.env.CBB_HEALTH_FILE) healthTimer = setInterval(async () => { if (await writeWindowHealth()) clearInterval(healthTimer); }, 500);
  });
  mainWindow.webContents.on('did-fail-load', (_e, code, description) => {
    if (code !== -3) dialog.showErrorBox('Cable Buddy Builder', 'The app could not load. ' + description);
  });
  mainWindow.loadURL('app://cbb/app/index.html');
  if (app.isPackaged) stopSchedule = bindUpdateSchedule({ window: mainWindow, checker: updater, online: () => net.isOnline() });
}

async function housekeeping() {
  if (updatePhase === 'installing' || updatePhase === 'downloading') return;
  if (!mainWindow || mainWindow.isDestroyed() || !mainWindow.isVisible() || await operationBusy()) return;
  const status = await finishInstallJobs(storage());
  if (status && updatePhase === 'idle') reportUpdate(status);
}

const primaryInstance = app.requestSingleInstanceLock();
if (!primaryInstance) app.quit();
app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) { if (mainWindow.isMinimized()) mainWindow.restore(); if (mainWindow.isVisible()) { mainWindow.show(); mainWindow.focus(); } else revealWindow?.(); }
});
if (primaryInstance) app.whenReady().then(() => {
  lockDownSession(); registerIpc();
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [{ role: 'close' }, { role: 'quit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Help', submenu: [{ label: 'Check for updates', click: () => updater.check(true) }] },
  ]));
  createWindow();
  housekeeping().catch(() => {});
  housekeepingTimer = setInterval(() => housekeeping().catch(() => {}), 2500);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('before-quit', () => { stopSchedule?.(); clearInterval(healthTimer); clearInterval(housekeepingTimer); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
module.exports = { getWindow: () => mainWindow, getUpdater: () => updater, downloadUpdate, installUpdate, operationBusy, writeWindowHealth };
