// Compare the engine's parts with the verified Cable Buddy v2 files (SolidCraft and Fusion builds).
// Usage: node scripts/compare-reference.mjs "<path to the Cable Buddy v2 folder>"
// For each part: volumes, and the volume of the symmetric difference (what is in one solid but not the other)
// after lining the two up by their bounding boxes. The shapes match when that difference is near zero.
// The last line counts the parts that differ; the exit code is 1 if any do.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from '../app/engine/build.mjs';
import { loadManifold, ORIENT } from '../app/engine/geometry.mjs';
import { parseStl, transformMesh, bounds } from '../app/engine/mesh.mjs';

const V2 = process.argv[2];
if (!V2) { console.error('Give the path to the Cable Buddy v2 folder.'); process.exit(2); }

const wasm = await loadManifold();
const toManifold = m => {
  const mesh = new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) });
  mesh.merge();
  return new wasm.Manifold(mesh);
};
const readRef = async rel => { const r = parseStl(new Uint8Array(await readFile(path.join(V2, rel)))); return { positions: Float64Array.from(r.vertProperties), indices: r.triVerts }; };
const align = (m, ref) => {
  const a = bounds([m]), b = bounds([ref]);
  return transformMesh(m, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0, 1, 2].map(k => (b.lo[k] + b.hi[k]) / 2 - (a.lo[k] + a.hi[k]) / 2));
};

async function compare(label, mine, rel, { alignBoxes = true } = {}) {
  const ref = await readRef(rel);
  const m = alignBoxes ? align(mine, ref) : mine;
  const A = toManifold(m), B = toManifold(ref);
  const ab = A.subtract(B), ba = B.subtract(A);
  const sa = bounds([m]), sb = bounds([ref]);
  const size = (s) => s.hi.map((v, k) => (v - s.lo[k]).toFixed(3)).join(' x ');
  const out = { label, mine: A.volume().toFixed(2), ref: B.volume().toFixed(2), onlyMine: ab.volume().toFixed(3), onlyRef: ba.volume().toFixed(3), sizeMine: size(sa), sizeRef: size(sb) };
  [A, B, ab, ba].forEach(x => x.delete());
  console.log(JSON.stringify(out));
  results.push(out);
  return out;
}
const results = [];

// Every part comes from a print build: the meshes that go into the 3MF, which is what the v2 files are.
// The preview build makes only the first module's two strips and no fit test.
const built = async (label, cfg) => {
  const t0 = Date.now(), r = await build(cfg);
  console.log(label, Date.now() - t0, 'ms');
  if (!r.ok) { console.error(JSON.stringify(r.problems)); process.exit(1); }
  return r.parts;
};
// Stop with the part's name if the engine no longer makes it, rather than with a TypeError further on.
const part = (parts, key) => {
  if (parts[key] == null) { console.error('The build made no ' + key + '. It made: ' + Object.keys(parts).join(', ')); process.exit(1); }
  return parts[key];
};

const cfg = { modules: { count: 1, orientation: 'portDown' }, strips: { enabled: true, start: 1, numbering: 'oddEven', style: 'twoColor', blanks: 1 }, caps: { f: 1, m: 1 }, fitTest: { enabled: true, gaps: [0.15, 0.20, 0.25, 0.30] }, case: { lanes: 0 } };
const p = await built('print build', cfg);
// The supported module is made only when modules print port side up, so it needs a build of its own.
const pUp = await built('print build, port side up', { modules: { count: 1, orientation: 'portUp' }, strips: { enabled: false, blanks: 0 }, caps: { f: 0, m: 0 }, fitTest: { enabled: false }, case: { lanes: 0 } });

await compare('module, design frame', part(p, 'module'), 'source/meshes/RJ45 Module Blank - design position.stl', { alignBoxes: false });
await compare('module, port side down', transformMesh(part(p, 'module'), ORIENT.portDown), 'Module/RJ45 Module Blank.stl');
await compare('module, port side up with support', transformMesh(part(pUp, 'moduleSupported'), ORIENT.backDown), 'Module/RJ45 Module Blank - port side up.stl');
await compare('loop end cap F', part(p, 'capF'), 'End Caps/Loop End Cap F.stl');
await compare('loop end cap M (30 degree rise)', transformMesh(part(p, 'capM'), ORIENT.loopM), 'End Caps/Loop End Cap M.stl');
for (const [file, name] of [['adapter-m', 'Adapter M'], ['extension-adapter', 'Extension adapter']]) {
  const data = parseStl(new Uint8Array(await readFile(new URL('../parts/accessories/' + file + '.stl', import.meta.url))));
  await compare(name, { positions: data.vertProperties, indices: data.triVerts }, 'Attachments/' + name + '.stl', { alignBoxes: false });
}
await compare('strip blank', transformMesh(part(p, 'strip:blank').body, ORIENT.faceDown), 'Strips/Strip_Blank.stl');
const odd = part(p, 'strip:n1-3-5-7-9-11');
await compare('strip 1-11 odd, engraved', transformMesh(odd.body, ORIENT.faceDown), 'Strips/Strip_01-11_odd.stl');
await compare('fit test block', part(p, 'fitBlock'), 'source/meshes/FitTest_Block - design position.stl', { alignBoxes: false });
for (const s of part(p, 'fitStrips')) await compare('fit strip ' + s.gap.toFixed(2), transformMesh(s, ORIENT.faceDown), 'Fit Test/FitTest_Strip_' + s.gap.toFixed(2) + '.stl');
if (odd.numbers) { const n = toManifold(odd.numbers); console.log('numbers inlay volume (strip 1-11)', n.volume().toFixed(3)); n.delete(); }

const off = results.filter(o => Number(o.onlyMine) > 0 || Number(o.onlyRef) > 0);
console.log(off.length ? off.length + ' of ' + results.length + ' parts differ: ' + off.map(o => o.label).join('; ') : 'All ' + results.length + ' parts match.');
process.exitCode = off.length ? 1 : 0;
