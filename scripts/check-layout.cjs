'use strict';
// Keeps the repository root compact: only these entries may exist at the top level.
// Usage: node scripts/check-layout.cjs [root]   (the root argument is for the negative control)
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
// .claude holds only settings.json, the allow rule for scripts/ship.sh (owner request, 2026-12-19).
const allowed = new Set(['.claude', '.github', '.gitignore', '.gitattributes', 'AGENTS.md', 'CLAUDE.md', 'DEVELOPMENT_HANDOFF.md', 'README.md',
  'app', 'assets', 'docs', 'parts', 'scripts', 'tests', 'package.json', 'package-lock.json']);
let files;
if (fs.existsSync(path.join(root, '.git'))) {
  files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
} else {
  // Source archives have no Git metadata. Leave out only the documented build outputs.
  files = fs.readdirSync(root).filter(n => !['node_modules', 'dist'].includes(n));
}
const top = [...new Set(files.map(f => f.split('/')[0]))];
const unexpected = top.filter(n => !allowed.has(n));
if (unexpected.length) {
  console.error('Unexpected repository-root entries: ' + unexpected.join(', ') + '. Put files in the documented folders; do not widen this list for notes or generated files.');
  process.exit(1);
}
// Shared standard: AGENTS.md stays loadable whole by every agent.
const agents = path.join(root, 'AGENTS.md');
if (fs.existsSync(agents) && fs.readFileSync(agents, 'utf8').length > 16000) {
  console.error('AGENTS.md is longer than 16,000 characters. Move detail into docs/agents/rules/ and keep a one-line summary.');
  process.exit(1);
}
console.log('Repository layout OK (' + top.length + ' root entries).');
