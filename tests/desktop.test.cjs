'use strict';
// Desktop shell tests: what the window may load, how it is locked down, and that every script parses.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { resolveAppFile, CONTENT_SECURITY_POLICY } = require('../app/app-protocol.cjs');
const { safeFilename, windowPreferences, freshFolder, checkPartFiles } = require('../app/desktop-policy.cjs');
const root = path.resolve(__dirname, '..');

test('the window can load the app, its engine and its parts, and nothing else', () => {
  for (const ok of ['app/index.html', 'app/app.mjs', 'app/engine/worker.mjs', 'app/engine/base/x1c-0.4-pla.json',
    'parts/base/module-x12.stl', 'parts/accessories/hanger-m.stl', 'parts/v3/module.stl', 'parts/v3/sfp-four.stl', 'parts/fonts/RobotoCondensed-Bold.ttf',
    'node_modules/manifold-3d/manifold.wasm', 'node_modules/three/build/three.module.js', 'assets/icon.png'])
    assert(resolveAppFile(root, 'app://cbb/' + ok), ok);
  for (const bad of ['app://cbb/package.json', 'app://cbb/app/main.cjs', 'app://cbb/app/preload.cjs', 'app://cbb/app/update-install.ps1',
    'app://cbb/app/../package.json', 'app://cbb/app/%2e%2e/package.json', 'app://cbb/parts/../package.json', 'app://other/app/index.html',
    'app://cbb/app/index.html?x=1', 'file:///C:/Windows/win.ini', 'app://cbb/node_modules/electron/index.js', 'app://cbb/parts/fonts/LICENSE-Apache-2.0.txt'])
    assert.equal(resolveAppFile(root, bad), null, bad);
});

test('the page runs under a strict content security policy', () => {
  for (const rule of ["default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "object-src 'none'", "connect-src 'self'"]) assert(CONTENT_SECURITY_POLICY.includes(rule), rule);
  assert(!CONTENT_SECURITY_POLICY.includes("'unsafe-inline'"));
  assert(!CONTENT_SECURITY_POLICY.includes('http'));
});

test('the window has no Node access and keeps isolation and the sandbox on', () => {
  const p = windowPreferences('preload.cjs');
  assert.equal(p.nodeIntegration, false);
  assert.equal(p.contextIsolation, true);
  assert.equal(p.sandbox, true);
  assert.equal(p.webSecurity, true);
});

test('saved file names cannot carry a folder', () => {
  assert.equal(safeFilename('../../x.3mf'), 'x.3mf');
  assert.equal(safeFilename('C:\\elsewhere\\x.3mf'), 'x.3mf');
  assert.equal(safeFilename(''), 'Cable_Buddy.3mf');
});

test('the page loads nothing from the internet and has no inline script or style', () => {
  const html = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8');
  assert(!/\b(?:src|href)=["']https?:\/\//i.test(html));
  assert(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'inline script');
  assert(!/\sstyle=/i.test(html), 'inline style');
  assert(!/<style/i.test(html), 'style element');
});

test('the case controls offer every size, universal, Auto, one to four fitted slots and six hinges', () => {
  const html = fs.readFileSync(path.join(root, 'app/index.html'), 'utf8');
  const choices = id => [...html.split('<select id="' + id + '">')[1].split('</select>')[0].matchAll(/value="([^"]+)"/g)].map(m => m[1] === 'universal' ? m[1] : Number(m[1]));
  assert.deepEqual(choices('lanes'), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(choices('rackSlots'), ['universal', 0, 1, 2, 3, 4]);
  assert.match(html, /id="hinges" type="number" min="1" max="6"/);
  assert.equal(html.split('id="slotNote"').length, 2);
});

test('every desktop script parses', () => {
  for (const name of fs.readdirSync(path.join(root, 'app')).filter(n => n.endsWith('.cjs')))
    new vm.Script(fs.readFileSync(path.join(root, 'app', name), 'utf8'), { filename: name });
});

test('the main process names this app, its own update feed and its own settings folder', () => {
  const main = fs.readFileSync(path.join(root, 'app/main.cjs'), 'utf8');
  assert(main.includes("app.setPath('userData', path.join(app.getPath('appData'), 'Cable Buddy Builder'))"));
  assert(main.includes("loadURL('app://cbb/app/index.html')"));
  assert(!/Frame|Canvas/.test(main));
  const core = require('../app/update-core.cjs');
  assert.equal(core.REPO, 'TechSavageWorks/Cable-Buddy-Builder');
  assert.equal(core.APP_ID, 'com.techsavage3d.cablebuddybuilder');
  for (const f of fs.readdirSync(path.join(root, 'app')).filter(n => /^update-/.test(n)))
    assert(!/canvasframe|Frame Builder|Frame-Builder/.test(fs.readFileSync(path.join(root, 'app', f), 'utf8')), f);
});

test('the build file list never adds dependencies a second time', () => {
  // electron-builder adds the production dependencies itself. Listing node_modules again put files into app.asar
  // twice and shifted the archive, so the packaged package.json began with the end of icon.png and the app quit at once.
  const files = require('../package.json').build.files;
  assert(!files.some(f => /^node_modules\//.test(f)), 'node_modules may only appear in exclusions (!node_modules/...)');
  assert(files.includes('parts/**/*') && files.includes('app/**/*'));
});

test('the release signature check runs Windows PowerShell without PowerShell 7 module paths', () => {
  // The first release run signed the app, then could not read the signature: Windows PowerShell inherited PowerShell 7's
  // PSModulePath, failed to load its own Microsoft.PowerShell.Security, and the empty result stopped the build.
  const { checkEnv } = require('../scripts/sign-windows.cjs');
  const env = checkEnv({ PSModulePath: 'C:/Program Files/PowerShell/7/Modules', psmodulepath: 'x', PATH: 'p' }, 'a.exe');
  assert.deepEqual(env, { PATH: 'p', CBB_SIGNED_FILE: 'a.exe' });
});

test('the release signature check reads a real signature from PowerShell 7', { skip: process.platform !== 'win32' && 'Windows only' }, () => {
  const { readSignature } = require('../scripts/sign-windows.cjs');
  const saved = process.env.PSModulePath;
  process.env.PSModulePath = path.join(process.env.ProgramFiles || 'C:/Program Files', 'PowerShell', '7', 'Modules') + ';' + (saved || '');
  try { assert.match(readSignature(process.execPath), /^Valid\|CN=/); }
  finally { if (saved === undefined) delete process.env.PSModulePath; else process.env.PSModulePath = saved; }
});

test('part STL saving takes only plain, unique .stl names into a new folder', () => {
  const ok = { name: 'Module.stl', bytes: new Uint8Array(84) };
  assert.equal(checkPartFiles([ok]), '');
  assert.notEqual(checkPartFiles([]), '');
  assert.notEqual(checkPartFiles([{ name: '../Module.stl', bytes: new Uint8Array(84) }]), '');
  assert.notEqual(checkPartFiles([{ name: 'Module.exe', bytes: new Uint8Array(84) }]), '');
  assert.notEqual(checkPartFiles([ok, { name: 'module.STL', bytes: new Uint8Array(84) }]), '');
  assert.notEqual(checkPartFiles([{ name: 'Empty.stl', bytes: new Uint8Array(10) }]), '');
  const taken = new Set([path.join('C:', 'out', 'Cable Buddy STLs'), path.join('C:', 'out', 'Cable Buddy STLs (2)')]);
  assert.equal(freshFolder(path.join('C:', 'out'), 'Cable Buddy STLs', d => taken.has(d)), path.join('C:', 'out', 'Cable Buddy STLs (3)'));
});

// A stand-in for an Electron window: records what the app asks of it.
function fakeWindow() {
  const { EventEmitter } = require('node:events');
  const win = new EventEmitter();
  let visible = false, destroyed = false;
  Object.assign(win, { webContents: new EventEmitter(), calls: [],
    isVisible: () => visible, isDestroyed: () => destroyed,
    show: () => { win.calls.push('show'); visible = true; }, maximize: () => { win.calls.push('maximize'); visible = true; },
    focus: () => win.calls.push('focus'), destroy: () => { destroyed = true; win.emit('closed'); } });
  return win;
}

test('the window appears once it has drawn, or 10 s after the page loaded if it never draws', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { revealWhenDrawn, SHOW_FALLBACK_MS } = require('../app/window-show.cjs');
  assert.equal(SHOW_FALLBACK_MS, 10000);
  let drawn = 0;
  const a = fakeWindow(); revealWhenDrawn(a, { onDrawn: () => drawn++ });
  a.webContents.emit('did-finish-load');
  assert.deepEqual(a.calls, [], 'a loaded page that has not drawn yet stays hidden');
  t.mock.timers.tick(2000); a.emit('ready-to-show');
  assert.deepEqual(a.calls, ['show', 'focus']); assert.equal(drawn, 1);
  t.mock.timers.tick(SHOW_FALLBACK_MS); assert.deepEqual(a.calls, ['show', 'focus'], 'shown once');
  const b = fakeWindow(); revealWhenDrawn(b, { maximized: true });
  b.webContents.emit('did-finish-load'); assert.deepEqual(b.calls, [], 'a maximized window is not maximized (and so shown) early');
  b.emit('ready-to-show'); assert.deepEqual(b.calls, ['maximize', 'focus']);
  const c = fakeWindow(); revealWhenDrawn(c);
  c.webContents.emit('did-finish-load'); t.mock.timers.tick(SHOW_FALLBACK_MS - 1); assert.deepEqual(c.calls, []);
  t.mock.timers.tick(1); assert.deepEqual(c.calls, ['show', 'focus'], 'a window that never draws is shown anyway');
  const d = fakeWindow(); revealWhenDrawn(d);
  d.webContents.emit('did-finish-load'); d.destroy(); t.mock.timers.tick(SHOW_FALLBACK_MS); assert.deepEqual(d.calls, []);
});

test('the app leaves showing its window to that rule, and the smoke test and updater allow for a slow start', () => {
  const main = fs.readFileSync(path.join(root, 'app/main.cjs'), 'utf8');
  assert(main.includes('revealWhenDrawn(mainWindow'));
  const create = main.slice(main.indexOf('function createWindow'), main.indexOf('async function housekeeping'));
  assert(!/mainWindow\??\.(show|maximize)\(\)/.test(create), 'createWindow must not show or maximize the window before it has drawn');
  assert(/windowPainted \}\)/.test(main), 'the health receipt says whether the window had drawn');
  assert(fs.readFileSync(path.join(root, 'scripts/windows-smoke.ps1'), 'utf8').includes('$receipt.windowPainted -eq $true'));
  assert(fs.readFileSync(path.join(root, 'app/update-install.ps1'), 'utf8').includes('for($i=0;$i -lt 300;$i++)'), 'the updater waits up to 5 minutes for the new version');
});

test('the portable EXE shows a Starting picture while it unpacks', () => {
  const portable = require('../package.json').build.portable;
  assert.equal(portable.splashImage, 'assets/splash.bmp');
  const bmp = fs.readFileSync(path.join(root, portable.splashImage));
  assert.equal(bmp.toString('latin1', 0, 2), 'BM');
  assert.equal(bmp.readUInt16LE(28), 24, 'the launcher shows 24-bit bitmaps');
  assert.deepEqual([bmp.readInt32LE(18), Math.abs(bmp.readInt32LE(22))], [640, 360]);
});

test('Open in Bambu Studio finds the program, writes a fresh project file and takes only 3MF bytes', () => {
  const { bambuCandidates, findBambuStudio, openedProjectPath, isProjectBytes, isProgram } = require('../app/bambu-launch.cjs');
  const env = { ProgramFiles: 'C:\\Program Files', 'ProgramFiles(x86)': 'C:\\Program Files (x86)', LOCALAPPDATA: 'C:\\Users\\Sam\\AppData\\Local' };
  const list = bambuCandidates(env);
  assert.equal(list[0], 'C:\\Program Files\\Bambu Studio\\bambu-studio.exe');
  assert(list.includes('C:\\Users\\Sam\\AppData\\Local\\Programs\\Bambu Studio\\bambu-studio.exe'));
  const on = set => p => set.includes(p);
  assert.equal(findBambuStudio({ env, exists: on([list[1]]) }), list[1], 'the first install that exists');
  assert.equal(findBambuStudio({ env, saved: 'D:\\Apps\\Bambu\\bambu-studio.exe', exists: on(['D:\\Apps\\Bambu\\bambu-studio.exe', list[0]]) }), 'D:\\Apps\\Bambu\\bambu-studio.exe', 'a picked program comes first');
  assert.equal(findBambuStudio({ env, saved: 'D:\\gone.exe', exists: on([list[0]]) }), list[0], 'a picked program that is gone is skipped');
  assert.equal(findBambuStudio({ env, exists: () => false }), null);
  assert.equal(isProgram('C:\\x\\notes.txt', () => true), false, 'only programs');
  const dir = path.join('docs', 'Cable Buddy Builder');
  assert.equal(openedProjectPath(dir, 'Cable Buddy - 4 modules.3mf', () => false), path.join(dir, 'Cable Buddy - 4 modules.3mf'));
  assert.equal(openedProjectPath(dir, 'a.3mf', on([path.join(dir, 'a.3mf'), path.join(dir, 'a (2).3mf')])), path.join(dir, 'a (3).3mf'), 'never overwrites');
  assert.equal(path.dirname(openedProjectPath(dir, '..\\..\\evil.3mf', () => false)), dir, 'the name cannot leave the folder');
  assert.equal(isProjectBytes(Uint8Array.from([0x50, 0x4b, ...new Array(40).fill(0)])), true);
  assert.equal(isProjectBytes(Uint8Array.from(new Array(40).fill(0))), false, 'not a ZIP');
  const preload = fs.readFileSync(path.join(__dirname, '..', 'app', 'preload.cjs'), 'utf8');
  assert.match(preload, /openInBambu/); assert.match(preload, /findBambu/);
});
