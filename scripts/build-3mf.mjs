// Build a Bambu Studio project from the command line (the same engine the app uses).
// Usage: node scripts/build-3mf.mjs <out.3mf> [config.json]
import { writeFile, readFile } from 'node:fs/promises';
import { build } from '../app/engine/build.mjs';

const [out, cfgPath] = process.argv.slice(2);
if (!out) { console.error('Usage: node scripts/build-3mf.mjs <out.3mf> [config.json]'); process.exit(2); }
const cfg = cfgPath ? JSON.parse(await readFile(cfgPath, 'utf8')) : {};
const t0 = Date.now();
const r = await build(cfg, { onProgress: m => console.log('..', m) });
if (!r.ok) { console.error(r.problems.map(p => p.message).join('\n')); process.exit(1); }
await writeFile(out, r.bytes);
console.log('wrote', out, r.bytes.length, 'bytes in', Date.now() - t0, 'ms');
for (const p of r.summary) console.log('  plate', p.plate, p.title + ':', p.parts.join(', '));
