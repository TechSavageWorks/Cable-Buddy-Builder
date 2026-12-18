// Compare the engine's parts with the verified Cable Buddy v2 files (SolidCraft and Fusion builds).
// Usage: node scripts/compare-reference.mjs "<path to the Cable Buddy v2 folder>"
// For each part: volumes, and the volume of the symmetric difference (what is in one solid but not the other)
// after lining the two up by their bounding boxes. The shapes match when that difference is near zero.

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
  return out;
}

const cfg = { modules: { count: 1, orientation: 'portDown' }, strips: { enabled: true, start: 1, numbering: 'oddEven', style: 'twoColour', blanks: 1 }, caps: { f: 1, m: 1 }, fitTest: { enabled: true, gaps: [0.10, 0.15, 0.20, 0.25] }, case: { lanes: 0, clasps: 0 } };
const t0 = Date.now();
const r = await build(cfg, { previewOnly: true });
console.log('preview build', Date.now() - t0, 'ms', r.ok ? '' : JSON.stringify(r.problems));
const p = r.parts;
await compare('module, design frame', p.module, 'source/meshes/RJ45 Module Blank - design position.stl', { alignBoxes: false });
await compare('module, port side down', transformMesh(p.module, ORIENT.portDown), 'Module/RJ45 Module Blank.stl');
const r2 = await build({ ...cfg, modules: { count: 1, orientation: 'portUp' } });
const up = r2.plates.find(q => /port side up/.test(q.title)).entries[0].item.parts[0].mesh;
await compare('module, port side up with support', up, 'Module/RJ45 Module Blank - port side up.stl');
await compare('loop end cap F', p.capF, 'End Caps/Loop End Cap F.stl');
await compare('loop end cap M (with support)', p.capM, 'End Caps/Loop End Cap M.stl');
await compare('strip blank', transformMesh(p['strip:blank'].body, ORIENT.faceDown), 'Strips/Strip_Blank.stl');
const odd = Object.keys(p).find(k => k.startsWith('strip:n1-'));
await compare('strip 1-11 odd, engraved', transformMesh(p[odd].body, ORIENT.faceDown), 'Strips/Strip_01-11_odd.stl');
await compare('fit test block', p.fitBlock, 'source/meshes/FitTest_Block - design position.stl', { alignBoxes: false });
for (const s of p.fitStrips) await compare('fit strip ' + s.gap.toFixed(2), transformMesh(s, ORIENT.faceDown), 'Fit Test/FitTest_Strip_' + s.gap.toFixed(2) + '.stl');
const n = p[odd].numbers;
console.log('numbers inlay volume (strip 1-11)', n && toManifold(n).volume().toFixed(3));
