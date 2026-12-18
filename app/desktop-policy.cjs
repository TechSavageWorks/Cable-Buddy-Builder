'use strict';
const path = require('node:path');

function safeFilename(name) {
  const base = String(name || 'Cable_Buddy.3mf').split(/[\\/]/).pop();
  return base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '') || 'Cable_Buddy.3mf';
}

function fileFilters(name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  const labels = { zip: 'ZIP archive', stl: 'STL model', step: 'STEP model', stp: 'STEP model',
    '3mf': '3MF print project', scad: 'OpenSCAD source', json: 'JSON settings', svg: 'SVG drawing' };
  return labels[ext] ? [{ name: labels[ext], extensions: [ext] }, { name: 'All files', extensions: ['*'] }]
    : [{ name: 'All files', extensions: ['*'] }];
}

// A new folder inside parent that does not exist yet: name, then name (2), name (3) ...
function freshFolder(parent, name, exists) {
  const base = safeFilename(name) || 'Cable Buddy STLs';
  let dir = path.join(parent, base);
  for (let i = 2; exists(dir); i++) dir = path.join(parent, base + ' (' + i + ')');
  return dir;
}

// The part files the window may write: STL only, plain names, unique, at most 400 files and 400 MB.
function checkPartFiles(files) {
  if (!Array.isArray(files) || !files.length || files.length > 400) return 'No files, or too many files.';
  const names = new Set();
  let total = 0;
  for (const f of files) {
    const name = safeFilename(f?.name);
    if (!/\.stl$/i.test(name) || name !== String(f.name)) return 'Only plain .stl file names can be saved.';
    if (names.has(name.toLowerCase())) return 'Two files have the same name: ' + name;
    names.add(name.toLowerCase());
    const n = f.bytes?.byteLength ?? f.bytes?.length;
    if (!Number.isFinite(n) || n < 84) return 'A file is empty: ' + name;
    total += n;
  }
  return total > 400 * 1024 * 1024 ? 'The files are too large.' : '';
}

function windowPreferences(preload) {
  return { preload, nodeIntegration: false, contextIsolation: true, sandbox: true,
    webSecurity: true, allowRunningInsecureContent: false };
}

module.exports = { safeFilename, fileFilters, windowPreferences, freshFolder, checkPartFiles };
