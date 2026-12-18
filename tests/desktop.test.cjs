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
    'parts/base/module-x12.stl', 'parts/accessories/hanger-m.stl', 'parts/fonts/RobotoCondensed-Bold.ttf',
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
