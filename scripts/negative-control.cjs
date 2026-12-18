'use strict';
// Negative control for the layout check: in an isolated copy of the root listing, a stray root file must fail the
// check and the clean listing must pass. Proves the check can fail, not just that it passes.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const check = path.join(__dirname, 'check-layout.cjs');
const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'cbb-layout-'));
try {
  for (const n of ['app', 'assets', 'docs', 'parts', 'scripts', 'tests']) fs.mkdirSync(path.join(fixture, n));
  for (const n of ['README.md', 'AGENTS.md', 'package.json']) fs.writeFileSync(path.join(fixture, n), '');
  const clean = spawnSync(process.execPath, [check, fixture], { encoding: 'utf8' });
  if (clean.status !== 0) throw Error('Clean fixture should pass: ' + clean.stderr);
  fs.writeFileSync(path.join(fixture, 'old-handoff.zip'), '');
  const dirty = spawnSync(process.execPath, [check, fixture], { encoding: 'utf8' });
  if (dirty.status === 0 || !/old-handoff\.zip/.test(dirty.stderr)) throw Error('Stray root file was not caught');
  fs.rmSync(path.join(fixture, 'old-handoff.zip'));
  fs.writeFileSync(path.join(fixture, 'AGENTS.md'), 'x'.repeat(16001));
  const long = spawnSync(process.execPath, [check, fixture], { encoding: 'utf8' });
  if (long.status === 0 || !/AGENTS\.md is longer/.test(long.stderr)) throw Error('An over-long AGENTS.md was not caught');
  console.log('Negative control PASS: a stray root file and an over-long AGENTS.md each fail the layout check; the clean layout passes.');
} finally { fs.rmSync(fixture, { recursive: true, force: true }); }
