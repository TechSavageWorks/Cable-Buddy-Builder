'use strict';
// Writes dist/update-manifest.json for the in-app updater from the signed portable EXE and the release notes.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const pkg = require('../package.json');
const { REPO, APP_ID } = require('../app/update-core.cjs');
const tag = process.env.RELEASE_TAG || '';
if (tag !== `v${pkg.version}` || !/^\d+\.\d+\.\d+$/.test(pkg.version)) throw Error('Release tag must exactly match package version');
const name = `Cable_Buddy_Builder_${pkg.version}_Windows_x64.exe`;
const dest = path.resolve(__dirname, '../dist', name);
if (!fs.existsSync(dest)) throw Error('Windows portable EXE missing: ' + dest);
const bytes = fs.readFileSync(dest);
if (bytes.length < 1_000_000) throw Error('Unexpected small executable');
const notesFile = path.resolve(__dirname, '../docs/releases/v' + pkg.version + '.md');
const releaseNotes = fs.readFileSync(notesFile, 'utf8');
if (releaseNotes.split(/\r?\n/, 1)[0] !== '# Cable Buddy Builder ' + pkg.version) throw Error('Release notes must start with "# Cable Buddy Builder ' + pkg.version + '"');
const bullets = releaseNotes.split(/\r?\n/).filter(l => l.startsWith('- ')).map(l => l.slice(2).trim()).filter(Boolean);
if (!bullets.length) throw Error('Release notes need at least one summary bullet');
const notes = bullets.slice(0, 3).map(n => n.length > 180 ? n.slice(0, 177).replace(/\s+\S*$/, '') + '...' : n);
const manifest = { appId: APP_ID, product: 'Cable Buddy Builder', version: pkg.version,
  asset: { name, kind: 'windows-portable-exe', url: `https://github.com/${REPO}/releases/download/${tag}/${name}`, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), size: bytes.length },
  notes, hasMoreNotes: true, readMore: `https://github.com/${REPO}/releases/tag/${tag}` };
fs.writeFileSync(path.join(path.dirname(dest), 'update-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('Release manifest: ' + name + ' ' + manifest.asset.sha256);
