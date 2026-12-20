'use strict';
// Open a project straight in Bambu Studio: where the project file goes, and where Bambu Studio is.
const path = require('node:path');
const { safeFilename } = require('./desktop-policy.cjs');

// Where Bambu Studio installs on Windows, most likely first. A path the user picked comes before these.
function bambuCandidates(env = process.env) {
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs')]
    .filter(Boolean);
  const out = [];
  for (const r of roots) for (const dir of ['Bambu Studio', 'BambuStudio']) {
    const p = path.win32.join(r, dir, 'bambu-studio.exe');
    if (!out.includes(p)) out.push(p);
  }
  return out;
}

// A program the user may pick as Bambu Studio: an existing .exe.
function isProgram(file, exists) {
  return typeof file === 'string' && /\.exe$/i.test(file) && exists(file);
}

function findBambuStudio({ saved, env = process.env, exists }) {
  if (isProgram(saved, exists)) return saved;
  return bambuCandidates(env).find(p => exists(p)) || null;
}

// A new project file in the opened-projects folder: name.3mf, then name (2).3mf ...
function openedProjectPath(folder, name, exists) {
  let base = safeFilename(name);
  if (!/\.3mf$/i.test(base)) base += '.3mf';
  const stem = base.slice(0, -4);
  let file = path.join(folder, base);
  for (let i = 2; exists(file); i++) file = path.join(folder, stem + ' (' + i + ').3mf');
  return file;
}

// Project bytes the window may hand over: a 3MF is a ZIP, so it starts with PK.
function isProjectBytes(bytes) {
  const n = bytes?.byteLength ?? bytes?.length;
  return Number.isFinite(n) && n > 22 && n < 1024 * 1024 * 1024 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

module.exports = { bambuCandidates, findBambuStudio, openedProjectPath, isProjectBytes, isProgram };
