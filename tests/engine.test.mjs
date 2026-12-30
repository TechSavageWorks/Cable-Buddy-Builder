// Engine tests: settings, the Bambu rules the 3MF depends on, every shipped part, a full project and the attachments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { PARAMS, DEFAULTS, clampParams, problems, derive } from '../app/engine/params.mjs';
import { build, DEFAULT_CONFIG, normalizeConfig, normalizeSavedConfig, stripPlan, fitGaps } from '../app/engine/build.mjs';
import { flushVolume, columns } from '../app/engine/bambu.mjs';
import { accessoriesFor, normalizeAccessories } from '../app/engine/accessories.mjs';
import { readAsset, parseStl, isClosed, meshVolume, bounds } from '../app/engine/mesh.mjs';
import { checkPlates, PRINTERS } from '../app/engine/layout.mjs';
import { stlFiles } from '../app/engine/stl.mjs';
import { caseFeatures, unitPositions, UNIVERSAL_RACK, stripSlots } from '../app/engine/case.mjs';
import { loadManifold, F } from '../app/engine/geometry.mjs';

// The v2 attachments; tests/v3.test.mjs covers the v3 ones.
const ACCESSORIES = accessoriesFor('v2');
const plain = m => ({ positions: Float64Array.from(m.vertProperties), indices: m.triVerts });

test('every default is inside its range and gives no problems', () => {
  for (const p of PARAMS) assert(p.def >= p.min && p.def <= p.max, p.key);
  assert.deepEqual(problems(clampParams({})), []);
  assert.deepEqual(clampParams({ StripGap: 9, LoopHole: 'x' }).StripGap, 0.60);
  assert.equal(clampParams({ LoopHole: 'x' }).LoopHole, DEFAULTS.LoopHole);
});

test('new projects use one Spring latch key and the universal rack without changing saved choices', () => {
  for (const cfg of [DEFAULT_CONFIG, normalizeConfig(), normalizeConfig({ params: {} }), normalizeSavedConfig(normalizeConfig())]) {
    assert.deepEqual([cfg.params.StripLock, cfg.params.KeyCount, cfg.case.rackSlots], [2, 1, 'universal']);
    assert.equal(derive(cfg.params).StripMaxThick, 2.4);
    assert.deepEqual(fitGaps(cfg), [0.15, 0.20, 0.25, 0.30]);
  }
  const legacy = { params: { KeyCount: 2 }, case: { rackSlots: 0 } };
  assert.equal(normalizeSavedConfig(legacy).params.StripLock, 0);
  assert.equal(legacy.params.StripLock, undefined);
  for (const StripLock of [0, 1, 2]) {
    for (const rackSlots of [0, 1, 2, 3, 4, UNIVERSAL_RACK]) {
      const cfg = normalizeSavedConfig({ params: { StripLock, KeyCount: 3 }, case: { rackSlots: String(rackSlots) } });
      assert.deepEqual([cfg.params.StripLock, cfg.params.KeyCount, cfg.case.rackSlots], [StripLock, 3, rackSlots]);
    }
  }
  for (const KeyCount of [0, 2]) assert(problems(clampParams({ KeyCount })).some(p => p.key === 'StripLock'));
});

test('settings that cannot work are reported against the right setting', () => {
  const keys = p => problems(clampParams(p)).map(x => x.key);
  assert(keys({ StripLock: 0, BumpLength: 6, DetentLength: 6 }).includes('BumpLength'));
  assert.deepEqual(keys({ BumpLength: 6, DetentLength: 6 }), [], 'inactive snap dimensions cannot block Spring latch');
  assert(keys({ StripEngrave: 1.0, StripThick: 1.2 }).includes('StripEngrave'));
  assert(keys({ LoopHole: 20, LoopWidth: 22 }).includes('LoopHole'));
  assert(keys({ LoopHole: 16, LoopReach: 10 }).includes('LoopReach'));
});

test('derived sizes match the Fusion scripts', () => {
  const d = derive(clampParams({}));
  assert.equal(Math.round(d.PocketDepth * 1000), 1600);
  assert.equal(Math.round(d.BumpHeight * 1000), 1000);
  assert.equal(Math.round(d.StripHeight * 1000), 14900);
});

test('flush volumes equal the ones Bambu Studio calculated for purple, white and black', () => {
  const c = ['#5E43B7', '#FFFFFF', '#000000'], want = [0, 540, 135, 201, 0, 143, 393, 623, 0];
  const got = c.flatMap(a => c.map(b => (a === b ? 0 : flushVolume(a, b))));
  assert.deepEqual(got, want);
});

test('plate columns follow Bambu Studio', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 9, 10, 22].map(columns), [1, 2, 2, 2, 3, 3, 4, 5]);
});

test('strips are numbered odd and even per module, with a prefix', () => {
  const cfg = normalizeConfig({ modules: { count: 2 }, strips: { prefix: 'A', start: 13 } });
  assert.deepEqual(stripPlan(cfg).map(s => s.name), ['Strip A13-A23', 'Strip A14-A24', 'Strip A25-A35', 'Strip A26-A36']);
  assert.deepEqual(fitGaps(cfg), [0.15, 0.2, 0.25, 0.3]);
});

test('every shipped part file is a closed mesh', async () => {
  const files = ['base/module-x12', 'base/end-cap-f', 'base/end-cap-m',
    'case/shell-base', 'case/shell-lid',
    'case/clasp', 'case/hinge-test-base', 'case/hinge-test-lid', 'case/lane-divider',
    ...ACCESSORIES.map(a => 'accessories/' + a.file)];
  for (const f of files) {
    const m = plain(parseStl(await readAsset('../../parts/' + f + '.stl')));
    assert(isClosed(m), f + ' is not closed');
    assert(meshVolume(m) > 100, f + ' has no volume');
  }
});

test('attachments sit on the bed, centered, in their print position', async () => {
  for (const a of ACCESSORIES) {
    const m = plain(parseStl(await readAsset('../../parts/accessories/' + a.file + '.stl')));
    const b = bounds([m]);
    assert(Math.abs(b.lo[2]) < 1e-3, a.file + ' is not on the bed');
    assert(Math.abs(b.lo[0] + b.hi[0]) < 1e-3 && Math.abs(b.lo[1] + b.hi[1]) < 1e-3, a.file + ' is not centered');
  }
  assert.deepEqual(normalizeAccessories({ endCapF: 99, hangerM: -3, lc: '2' }).endCapF, 12);
  assert.equal(normalizeAccessories({ hangerM: -3 }).hangerM, 0);
  assert.equal(normalizeAccessories({ lc: '2' }).lc, 2);
});

test('the default project builds, lays out cleanly and writes a complete 3MF', async () => {
  const r = await build({});
  assert(r.ok, JSON.stringify(r.problems));
  assert.deepEqual(r.plates.map(p => p.title), ['Strip fit test - print first', 'Modules - port side down', 'Number strips - 2 color',
    'Case 3-lane base', 'Case 3-lane lid', 'Case clasps', 'Attachments']);
  assert.deepEqual(checkPlates(r.plates, PRINTERS.bambu256), []);
  for (const p of r.plates) for (const e of p.entries) for (const q of e.item.parts) assert(isClosed(q.mesh), p.title + ' / ' + e.item.name);
  const z = unzipSync(r.bytes);
  for (const f of ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model', '3D/_rels/3dmodel.model.rels', 'Metadata/project_settings.config', 'Metadata/model_settings.config', 'Metadata/slice_info.config'])
    assert(z[f], 'missing ' + f);
  const settings = JSON.parse(strFromU8(z['Metadata/project_settings.config']));
  assert.deepEqual(settings.filament_colour, ['#00B1B7', '#0A2989', '#FEC600', '#FF6A13']);
  assert.deepEqual(settings.flush_volumes_matrix, ['0', '191', '577', '482', '388', '0', '696', '591', '260', '249', '0', '167', '252', '239', '308', '0']);
  assert.deepEqual(r.plates.map(p => [...new Set(p.entries.flatMap(e => e.item.parts.map(q => q.extruder)))]),
    [[1], [1], [2, 3], [1], [2], [4], [4]]);
  const model = strFromU8(z['Metadata/model_settings.config']);
  assert.equal((model.match(/<plate>/g) || []).length, 7);
});

test('every attachment fits on one plate, clear of the corner and each other', async () => {
  const accessories = Object.fromEntries(ACCESSORIES.map(a => [a.key, 1]));
  const r = await build({ modules: { count: 0 }, strips: { enabled: false }, caps: { f: 0, m: 0 }, fitTest: { enabled: false }, case: { lanes: 0, clasps: 0 }, accessories });
  assert(r.ok, JSON.stringify(r.problems));
  assert.deepEqual(r.plates.map(p => p.title), ['Attachments']);
  assert.equal(r.plates[0].entries.length, ACCESSORIES.length);
  assert.deepEqual(checkPlates(r.plates, PRINTERS.bambu256), []);
});

test('nothing chosen is reported, not written', async () => {
  const r = await build({ modules: { count: 0 }, strips: { enabled: false }, caps: { f: 0, m: 0 }, fitTest: { enabled: false }, case: { lanes: 0, clasps: 0 } });
  assert.equal(r.ok, false);
  assert.match(r.problems[0].message, /at least one part/);
});

test('part STLs: one valid binary STL per distinct part, copies counted once', async () => {
  const r = await build({});
  assert(r.ok, JSON.stringify(r.problems));
  const files = stlFiles(r.plates);
  // The window gets the worker's slim plates (name and parts on each entry); the same files must come out.
  const slim = r.plates.map(p => ({ entries: p.entries.map(e => ({ x: e.x, y: e.y, name: e.item.name, parts: e.item.parts })) }));
  assert.deepEqual(stlFiles(slim).map(f => f.name + ' x' + f.count), files.map(f => f.name + ' x' + f.count));
  const direct = await build({}, { stlOnly: true });
  assert.deepEqual(direct.files.map(f => f.name + ' x' + f.count).sort(), files.map(f => f.name + ' x' + f.count).sort());
  const names = files.map(f => f.name);
  assert.equal(new Set(names.map(n => n.toLowerCase())).size, names.length);
  assert.equal(files.find(f => f.name === 'Module.stl').count, 4);
  assert(names.includes('Strip 1-11 - Strip.stl') && names.includes('Strip 1-11 - Numbers.stl'));
  const items = r.plates.reduce((a, p) => a + p.entries.reduce((b, e) => b + e.item.parts.length, 0), 0);
  assert.equal(files.reduce((a, f) => a + f.count, 0), items);
  for (const f of files) {
    const v = new DataView(f.bytes.buffer, f.bytes.byteOffset), n = v.getUint32(80, true);
    assert(n > 0 && f.bytes.length === 84 + 50 * n, f.name);
    let minZ = Infinity;
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) minZ = Math.min(minZ, v.getFloat32(84 + 50 * t + 12 + 12 * k + 8, true));
    assert(Math.abs(minZ) < 1e-3, f.name + ' sits on the bed');
  }
});

test('plates are laid out as neat rows that share one left edge', async () => {
  const r = await build({});
  for (const title of ['Modules - port side down', 'Number strips - 2 color']) {
    const p = r.plates.find(q => q.title === title);
    const rows = new Map();
    for (const e of p.entries) { const k = Math.round(e.y); rows.set(k, Math.min(rows.get(k) ?? Infinity, e.x - e.item.w / 2)); }
    const lefts = [...rows.values()];
    assert(Math.max(...lefts) - Math.min(...lefts) < 0.01, title + ': rows start at ' + lefts.join(', '));
  }
});

test('case hinges and locks: the source counts give back the original shells, other counts stay closed', async () => {
  const wasm = await loadManifold();
  const toM = m => { const x = new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }); x.merge(); return new wasm.Manifold(x); };
  assert.deepEqual(unitPositions(3), [-87.36, 0, 87.36]);
  assert.deepEqual(unitPositions(1), [0]);
  for (const kind of ['base', 'lid']) {
    const s = parseStl(await readAsset('../../parts/case/shell-' + kind + '.stl'));
    const mesh = { positions: Float64Array.from(s.vertProperties), indices: s.triVerts };
    const again = caseFeatures(wasm, mesh, kind, { hinges: 5, locks: 3, force: true });
    const a = toM(mesh), b = toM(again);
    const diff = a.subtract(b).volume() + b.subtract(a).volume();
    assert(diff < 2, kind + ': rebuilt at 5 hinges and 3 locks differs from the original by ' + diff.toFixed(2) + ' mm3');
    for (const [hinges, locks] of [[1, 0], [3, 2], [4, 6], [6, 6]]) assert(isClosed(caseFeatures(wasm, mesh, kind, { hinges, locks })), kind + ' ' + hinges + ' hinges ' + locks + ' locks');
  }
});

test('one clasp is printed for each lock, and none without a case', async () => {
  const only = { modules: { count: 0 }, strips: { enabled: false }, caps: { f: 0, m: 0 }, fitTest: { enabled: false } };
  const clasps = r => r.plates.filter(p => p.title === 'Case clasps').reduce((n, p) => n + p.entries.length, 0);
  let r = await build({ ...only, case: { lanes: 2, hinges: 3, locks: 2 } });
  assert(r.ok, JSON.stringify(r.problems));
  assert.equal(clasps(r), 2);
  assert.deepEqual(checkPlates(r.plates, PRINTERS.bambu256), []);
  for (const p of r.plates) for (const e of p.entries) for (const q of e.item.parts) assert(isClosed(q.mesh), p.title + ' / ' + e.item.name);
  r = await build({ ...only, case: { lanes: 2, locks: 0 } });
  assert.equal(clasps(r), 0);
  r = await build({ ...only, case: { lanes: 0, locks: 4 }, accessories: { endCapF: 1 } });
  assert.equal(clasps(r), 0);
  assert.equal(r.config.case.hinges, 3);
});

test('loop cap M closes the strap opening below its outer wall', async () => {
  const wasm = await loadManifold();
  const solid = p => { const m = new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(p.positions), triVerts: Uint32Array.from(p.indices) }); m.merge(); return new wasm.Manifold(m); };
  const face = F.CAP_M_FACE - F.MODULE_PITCH;
  // Where a plain end cap M lets the strap out round the bar: closed on the loop cap, from the tab to the bar.
  const path = wasm.Manifold.cube([0.9, 14.5, 3.2]).translate([face, F.Y0 - 7.25, F.BACK_Z]);
  const vols = [];
  for (const previewOnly of [false, true]) {
    const r = await build({ caps: { f: 0, m: 1 } }, { previewOnly });
    const cap = solid(r.parts.capM);
    assert(cap.intersect(path).volume() > path.volume() - 0.01, 'strap opening left open (' + (previewOnly ? 'view' : 'print') + ')');
    assert.equal(cap.decompose().length, 1, 'the tab stays joined to the cap');
    vols.push(cap.volume());
  }
  assert(Math.abs(vols[0] - vols[1] - 15.82) < 0.1, 'only the print includes the thin tongue support');
});

test('modules and the case have Print tick boxes that keep their count and size', async () => {
  // Settings from before the tick boxes: 0 modules or No case turn the group off and keep a usable count.
  let c = normalizeConfig({ modules: { count: 0 }, case: { lanes: 0, dividers: 2 } });
  assert.deepEqual([c.modules.enabled, c.modules.count, c.case.enabled, c.case.lanes], [false, 4, false, 3]);
  c = normalizeConfig({ modules: { count: 6 }, case: { lanes: 4 } });
  assert.deepEqual([c.modules.enabled, c.modules.count, c.case.enabled, c.case.lanes], [true, 6, true, 4]);
  c = normalizeConfig({ modules: { enabled: false, count: 6 }, case: { enabled: false, lanes: 4 } });
  assert.deepEqual([c.modules.count, c.case.lanes, stripPlan(c).length], [6, 4, 12], 'turned off, the count and size are kept, and the strips still follow the count');
  const r = await build({ modules: { enabled: false, count: 6 }, case: { enabled: false, lanes: 4, dividers: 2 }, caps: { f: 1, m: 0 }, strips: { enabled: false }, fitTest: { enabled: false } });
  assert(r.ok, JSON.stringify(r.problems));
  assert.deepEqual(r.plates.map(p => p.title), ['Attachments'], 'no modules, strips, case, clasps or dividers');
});

test('Assembled view: every end part and main module sits on the module joint it fits', async () => {
  const { MAIN_PARTS, TONGUE_PARTS, SLOT_PARTS, assemblyPlan } = await import('../app/engine/assembly.mjs');
  const wasm = await loadManifold();
  const solid = async (folder, file, M) => {
    const m = parseStl(await readAsset('../../parts/' + folder + '/' + file + '.stl'));
    const mesh = new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.vertProperties), triVerts: Uint32Array.from(m.triVerts) }); mesh.merge();
    const s = new wasm.Manifold(mesh);
    return M ? s.transform([0, 1, 2, 3].flatMap(c => [0, 1, 2, 3].map(r => M[r * 4 + c]))) : s;
  };
  const box = (x0, x1) => wasm.Manifold.cube([x1 - x0, 40, 30]).translate([x0, -23, -20]);
  const iou = (a, b, bx) => { const A = a.intersect(bx), B = b.intersect(bx); return A.intersect(B).volume() / A.add(B).volume(); };
  const mod = await solid('base', 'module-x12'), capF = await solid('base', 'end-cap-f'), capM = (await solid('base', 'end-cap-m')).translate([-F.MODULE_PITCH, 0, 0]);
  for (const p of TONGUE_PARTS.filter(x => x.file)) assert(iou(await solid('accessories', p.file, p.pose), capF, box(269.24, 272.24)) > 0.95, p.key);
  for (const p of SLOT_PARTS.filter(x => x.file)) assert(iou(await solid('accessories', p.file, p.pose), capM, box(156.59, 159.64)) > 0.85, p.key);
  for (const p of MAIN_PARTS.filter(x => x.file)) {
    const s = await solid('accessories', p.file, p.pose);
    assert(iou(s, mod, box(156, 160)) > 0.95 && iou(s, mod, box(269, 273)) > 0.9, p.key);
  }
  // A link part carries a second module: it meets the link just as the first module does, and clears the first one.
  for (const p of [...TONGUE_PARTS, ...SLOT_PARTS].filter(x => x.link)) {
    const link = await solid('accessories', p.file, p.pose);
    const second = assemblyPlan({ main: 'module', tongue: p.key.endsWith('M') ? 'none' : p.key, slot: p.key.endsWith('M') ? p.key : 'none' }).filter(e => e.source.engine === 'module')[1];
    const mod2 = await solid('base', 'module-x12', second.matrix);
    // A joint interlocks a little (0.7 to 16 mm3 across the shipped parts); 0.5 mm off it clashes by 100 mm3 or more.
    for (const [m, end] of [[mod, 'near'], [mod2, 'far']]) {
      const v = link.intersect(m).volume();
      assert(v > 0.1 && v < 20, p.key + ' ' + end + ' joint ' + v.toFixed(2));
    }
    assert(mod.intersect(mod2).volume() < 0.01, p.key + ' modules overlap');
  }
});

test('number strips print on their own when the modules are not printed', async () => {
  const r = await build({ modules: { enabled: false, count: 2 }, case: { enabled: false }, caps: { f: 0, m: 0 }, fitTest: { enabled: false } });
  assert(r.ok, JSON.stringify(r.problems));
  assert.deepEqual(r.plates.map(p => p.title), ['Number strips - 2 color']);
  assert.equal(r.plates[0].entries.length, 4, 'two strips for each of the 2 modules counted');
});

test('strip numbering: odd and even either way round, in order, or the top row first', () => {
  const rows = numbering => stripPlan(normalizeConfig({ modules: { count: 2 }, strips: { numbering } })).map(s => s.labels.join(' '));
  assert.deepEqual(rows('oddEven'), ['1 3 5 7 9 11', '2 4 6 8 10 12', '13 15 17 19 21 23', '14 16 18 20 22 24']);
  assert.deepEqual(rows('evenOdd'), ['2 4 6 8 10 12', '1 3 5 7 9 11', '14 16 18 20 22 24', '13 15 17 19 21 23']);
  assert.deepEqual(rows('inOrder'), ['1 2 3 4 5 6', '7 8 9 10 11 12', '13 14 15 16 17 18', '19 20 21 22 23 24']);
  assert.deepEqual(rows('rows'), ['1 2 3 4 5 6', '13 14 15 16 17 18', '7 8 9 10 11 12', '19 20 21 22 23 24']);
  const s = normalizeConfig({ strips: { numbering: 'zigzag', turn: 45, flip: 'yes' } }).strips;
  assert.deepEqual([s.numbering, s.turn, s.flip], ['oddEven', 0, false]);
  assert.equal(normalizeConfig({ strips: { turn: '270', flip: true } }).strips.turn, 270);
});

test('strip numbers turn on the strip and run the other way on a flipped strip', async () => {
  const d = derive(clampParams({})), z0 = F.BACK_Z + d.PocketFloor, z1 = z0 + d.StripHeight;
  const numbers = async strips => {
    const r = await build({ modules: { count: 1 }, strips: { start: 1, prefix: 'AB', ...strips }, fitTest: { enabled: false } }, { previewOnly: true });
    assert(r.ok, JSON.stringify(r.problems));
    return r.parts['strip:n1-3-5-7-9-11'].numbers;
  };
  const upright = await numbers({}), side = await numbers({ turn: 90 }), flipped = await numbers({ flip: true }), half = await numbers({ turn: 180 });
  const height = m => { const b = bounds([m]); return b.hi[2] - b.lo[2]; }, sb = bounds([side]);
  // Sideways labels such as AB11 are taller than upright ones but stay inside the strip face.
  assert(height(side) > height(upright) + 3, height(side) + ' vs ' + height(upright));
  assert(sb.lo[2] > z0 + 0.5 && sb.hi[2] < z1 - 0.5, sb.lo[2] + ".." + sb.hi[2]);
  // AB1 sits in the +x place upright and in the -x place on a flipped strip, where AB11 takes the +x place.
  // The end places are narrow, so both labels shrink to the same width and the longer AB11 comes out shorter.
  const shortness = (m, end) => { const c = F.CX + end * 2.5 * F.PITCH; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < m.positions.length; i += 3) { const z = m.positions[i + 2]; if (Math.abs(m.positions[i] - c) < F.PITCH / 2) { lo = Math.min(lo, z); hi = Math.max(hi, z); } } return 1 / (hi - lo); };
  assert(shortness(upright, -1) > shortness(upright, 1) * 1.2, shortness(upright, -1) + ' ' + shortness(upright, 1));
  assert(shortness(flipped, 1) > shortness(flipped, -1) * 1.2);
  assert(shortness(half, -1) > shortness(half, 1) * 1.2, 'a half turn alone keeps the order');
  assert(Math.abs(flipped.volume - half.volume) < 0.01 * half.volume, 'the same numbers, only in other places');
});

test('the top and bottom strips turn their numbers separately; old single-turn settings turn both', async () => {
  const r = await build({ modules: { count: 1 }, strips: { turn: 0, turnBottom: 90, prefix: 'AB' }, fitTest: { enabled: false } }, { previewOnly: true });
  assert(r.ok, JSON.stringify(r.problems));
  const height = m => { const b = bounds([m]); return b.hi[2] - b.lo[2]; };
  const top = r.parts['strip:n1-3-5-7-9-11'].numbers, bottom = r.parts['strip:n2-4-6-8-10-12'].numbers;
  assert(height(bottom) > height(top) + 3, height(bottom) + ' vs ' + height(top));
  assert.deepEqual(stripPlan(normalizeConfig({ modules: { count: 1 }, strips: { turn: 180 } })).map(s => s.turn), [180, 180]);
  assert.deepEqual(stripPlan(normalizeConfig({ modules: { count: 1 }, strips: { turn: 90, turnBottom: 270 } })).map(s => s.turn), [90, 270]);
});

test('strips leave end room in the pocket and the face ends are chamfered for the first layer', async () => {
  const d = derive(clampParams({})), yf = 12.5 - d.StripRecess;
  // Square to the dovetail slope each end has 0.20 mm; along the strip that is 0.25 mm, 0.49 mm in all.
  assert(d.PocketLength - d.StripBackLength > 0.48, String(d.PocketLength - d.StripBackLength));
  const r = await build({ modules: { count: 1 }, fitTest: { enabled: false } }, { previewOnly: true });
  assert(r.ok, JSON.stringify(r.problems));
  const body = r.parts['strip:n1-3-5-7-9-11'].body, p = body.positions;
  let face = 0, all = 0;
  for (let i = 0; i < p.length; i += 3) {
    const dx = Math.abs(p[i] - F.CX);
    all = Math.max(all, dx);
    if (Math.abs(p[i + 1] - yf) < 1e-3) face = Math.max(face, dx);
  }
  assert(Math.abs(face - (d.StripFrontLength / 2 - d.StripFootChamfer)) < 0.01, 'face ends cut back by the chamfer: ' + face);
  assert(Math.abs(all - d.StripBackLength / 2) < 0.01, 'the back keeps its full length: ' + all);
});

test('center keys hold the middle of the strip in and clear the module in both pockets', async () => {
  const w = await loadManifold();
  const man = m => { const mesh = new w.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }); mesh.merge(); return new w.Manifold(mesh); };
  const parts = async params => {
    const r = await build({ params, modules: { count: 1 }, fitTest: { enabled: false } }, {});
    assert(r.ok, JSON.stringify(r.problems));
    return { mod: man(r.parts.module), strip: man(r.parts['strip:n1-3-5-7-9-11'].body) };
  };
  const keyed = await parts({ StripLock: 0 }), plain = await parts({ StripLock: 0, KeyCount: 0 });
  // The -Y pocket takes the same strip turned over: 180 degrees about X through y -3, z ZC.
  const turned = keyed.strip.transform([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, -6, 2 * F.ZC, 1]);
  assert(keyed.mod.intersect(keyed.strip).volume() < 1e-6, 'the keyed strip clears the +Y pocket');
  assert(keyed.mod.intersect(turned).volume() < 1e-6, 'and the -Y pocket');
  // The key alone, pulled 0.5 mm straight out, catches on its channel (the 0.15 mm gap lets it move about 0.26 mm first).
  const key = keyed.strip.subtract(plain.strip);
  assert(key.volume() > 20, 'one key: ' + key.volume());
  assert(keyed.mod.intersect(key.translate([0, 0.5, 0])).volume() > 0.5, 'the key holds the middle in');
  // Keys off: the pocket wall behind the middle stays whole.
  assert(plain.mod.volume() > keyed.mod.volume() + 20);
});

test('blank strips print without numbered strips', async () => {
  const cfg = normalizeConfig({ modules: { count: 3 }, strips: { enabled: false, blanks: 2 } });
  assert.deepEqual(stripPlan(cfg).map(s => s.name), ['Strip blank 1', 'Strip blank 2']);
  const r = await build({ modules: { enabled: false, count: 3 }, strips: { enabled: false, blanks: 2 }, case: { enabled: false }, caps: { f: 0, m: 0 }, fitTest: { enabled: false } });
  assert(r.ok, JSON.stringify(r.problems));
  assert.equal(r.plates.length, 1);
  assert.equal(r.plates[0].entries.length, 2, 'only the two blanks');
  assert.deepEqual(stripPlan(normalizeConfig({ strips: { enabled: false } })), [], 'nothing when no blanks are asked for');
});

test('the key snap bump slides down free and clicks over a short lip at the bottom', async () => {
  const w = await loadManifold();
  const man = m => { const mesh = new w.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }); mesh.merge(); return new w.Manifold(mesh); };
  const parts = async KeyBump => {
    const r = await build({ modules: { count: 1 }, fitTest: { enabled: false }, params: { StripLock: 0, KeyBump } }, { previewOnly: true });
    assert(r.ok, JSON.stringify(r.problems));
    return [man(r.parts.module), man(r.parts['strip:n1-3-5-7-9-11'].body)];
  };
  const first = (f, from = 0) => { for (let o = from; o <= 1.2; o += 0.02) if (f(o)) return o; return null; };
  // How far the strip can move out before the dovetail catches, with no bump.
  const [m0, s0] = await parts(0);
  const play = first(o => m0.intersect(s0.translate([0, o, 0])).volume() > 0.01);
  // How much of a bump the slope takes: a 0.35 bump, on the lip (lifted 1.5 mm), passes once the strip moves this far out.
  const [m1, s1] = await parts(0.35);
  const take = 0.35 - first(o => m1.intersect(s1.translate([0, o, 1.5])).volume() < 0.01);
  const catchBy = d => d - take - play;
  const def = DEFAULTS.KeyBump;
  assert(play > 0.2 && play < 0.35, 'key play ' + play);
  assert(catchBy(0.35) < 0, 'a 0.35 bump never catches: ' + catchBy(0.35));
  assert(catchBy(def) > 0.3 && catchBy(def) < 0.55, 'the default catches by ' + catchBy(def));
  for (const bump of [def, 1.2]) {
    const [mod, strip] = await parts(bump);
    // Seated it sits free; pulled up it catches under the lip.
    assert(mod.intersect(strip).volume() < 0.01, bump + ': seated without touching');
    assert(mod.intersect(strip.translate([0, 0, 1.5])).volume() > 0.01, bump + ': pulled up 1.5 mm, the bump catches');
    // Higher up it slides free even pressed out the whole play (it used to rub for 7 mm, so a tall bump jammed).
    for (let z = Math.ceil(2 + 3 * bump); z <= 12; z += 0.5) assert(mod.intersect(strip.translate([0, play - 0.02, z])).volume() < 0.01, bump + ': rubs at lift ' + z);
  }
});

test('the fit test tries the key slide and click', async () => {
  const w = await loadManifold();
  const man = m => { const mesh = new w.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }); mesh.merge(); return new w.Manifold(mesh); };
  const r = await build({ params: { StripLock: 0 }, modules: { count: 0, enabled: false }, strips: { enabled: false }, case: { enabled: false }, caps: { f: 0, m: 0 } }, {});
  assert(r.ok, JSON.stringify(r.problems));
  const block = man(r.parts.fitBlock), strip = man(r.parts.fitStrips[1]);   // the default gap
  // The fit strips are built in the +x pocket on the +y face (x 15, y 4).
  const placed = strip.translate([15, 0, 0]);
  assert(block.intersect(placed).volume() < 1e-6, 'the fit strip sits in its pocket without touching');
  assert(block.intersect(placed.translate([0, 0.22, 1.5])).volume() > 0.01, 'the bump has to pass the lip: it clicks in');
  for (let z = 4; z <= 8; z += 1) assert(block.intersect(placed.translate([0, 0.22, z])).volume() < 0.01, 'above the lip it slides free at ' + z);
  assert(block.intersect(placed.translate([0, 0, 1.5])).volume() > 0.01, 'pulled up, it catches under the lip');
});

// ---------------------------------------------------------------- Assembled view: every printable part
const viewTools = async () => {
  const w = await loadManifold();
  const man = m => { const mesh = new w.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }); mesh.merge(); return new w.Manifold(mesh); };
  // The view's matrices are row-major; manifold takes column-major.
  const place = (m, R) => m.transform([0, 1, 2, 3].flatMap(c => [0, 1, 2, 3].map(r => R[r * 4 + c])));
  return { man, place };
};

test('the Assembled view offers every part that can print, and keeps its choices in range', async () => {
  const { VIEWS, normalizeAssembly, LID, SLIDE } = await import('../app/engine/assembly.mjs');
  for (const a of ACCESSORIES) assert(VIEWS.some(v => v.key === a.key && v.file === a.file), a.name);
  for (const k of ['chain', 'case', 'hingeTest', 'fitTest', 'strips']) assert(VIEWS.some(v => v.key === k), k);
  assert.equal(new Set(VIEWS.map(v => v.key)).size, VIEWS.length, 'view keys are unique');
  const d = normalizeAssembly();
  assert.equal(d.view, 'chain'); assert.equal(d.lid, LID.default); assert.equal(d.out, SLIDE.default);
  const n = normalizeAssembly({ view: 'nope', lid: 500, out: -3 });
  assert.deepEqual([n.view, n.lid, n.out], ['chain', LID.max, SLIDE.min]);
  assert.equal(normalizeAssembly({ lid: 'x' }).lid, LID.default);
  // Settings saved before the view picker still load.
  assert.equal(normalizeAssembly({ main: 'none', tongue: 'endCapF', slot: 'loopM' }).view, 'chain');
  // Cross section: off by default and for settings saved before it; the cut stays within 0 to 100 percent.
  assert.deepEqual([d.section, d.cut, d.flip], ['off', 50, false]);
  assert.deepEqual(Object.values((({ section, cut, flip }) => ({ section, cut, flip }))(normalizeAssembly({ section: 'q', cut: 250, flip: 'yes' }))), ['off', 100, false]);
  assert.deepEqual(Object.values((({ section, cut, flip }) => ({ section, cut, flip }))(normalizeAssembly({ section: 'x', cut: 20.4, flip: true }))), ['x', 20, true]);
});

test('the case lid closes onto the base and swings clear of it at every size', async () => {
  const { buildView } = await import('../app/engine/build.mjs');
  const { lidMatrix } = await import('../app/engine/assembly.mjs');
  const { man, place } = await viewTools();
  for (const lanes of [1, 2, 3, 4, 5, 6, 'hinge']) {
    const r = lanes === 'hinge' ? await buildView({}, 'hingeTest') : await buildView({ case: { lanes } }, 'case');
    assert(r.ok, JSON.stringify(r.problems));
    const base = man(r.base), lid = man(r.lid), bb = bounds([r.base]), lb = bounds([r.lid]);
    for (const open of [0, 5, 30, 60, 90, 120, 150, 180]) {
      const L = place(lid, lidMatrix(bb, lb, open));
      const v = base.intersect(L).volume();
      assert(v < 0.5, lanes + ': open ' + open + ' deg the lid hits the base: ' + v);
      if (open === 0) {
        // Closed, the lid covers the base: the same footprint, its rim down over the base's top.
        const b = L.boundingBox();
        assert(Math.abs(b.min[1] - bb.lo[1]) < 0.5 && Math.abs(b.max[1] - bb.hi[1]) < 0.5, lanes + ': closed lid footprint ' + b.min[1] + '..' + b.max[1]);
        assert(b.min[2] < bb.hi[2] && b.max[2] > bb.hi[2], lanes + ': closed lid sits on the base');
      }
    }
    // A wrong hinge axis would drive the knuckles into each other part way open.
    const wrong = place(lid, lidMatrix({ ...bb, hi: [bb.hi[0], bb.hi[1] + 3, bb.hi[2]] }, lb, 90));
    assert(base.intersect(wrong).volume() > 0.5 || lanes === 'hinge', lanes + ': negative control');
  }
});

test('the fit test view seats each strip in its own pocket, and slides it out', async () => {
  const { buildView } = await import('../app/engine/build.mjs');
  const { fitStripMatrices } = await import('../app/engine/assembly.mjs');
  const { man, place } = await viewTools();
  const r = await buildView({ fitTest: { enabled: false } }, 'fitTest');   // the view shows it even when it is not printed
  assert(r.ok); assert.equal(r.strips.length, 4);
  const block = man(r.block), seated = fitStripMatrices(4, 0).map((m, i) => place(man(r.strips[i]), m));
  seated.forEach((s, i) => assert(block.intersect(s).volume() < 1e-6, 'strip ' + i + ' sits in its pocket without touching'));
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert(seated[i].intersect(seated[j]).volume() < 1e-6, 'strips ' + i + ' and ' + j + ' do not share a pocket');
  const out = fitStripMatrices(4, 20).map((m, i) => place(man(r.strips[i]), m));
  out.forEach((s, i) => assert(s.boundingBox().min[2] > block.boundingBox().max[2] - 0.01 + 2, 'strip ' + i + ' slid out above the block'));
});

test('the strips view shows every strip the settings would print, numbered or blank', async () => {
  const { buildView } = await import('../app/engine/build.mjs');
  const r = await buildView({ modules: { count: 2 }, strips: { enabled: false, blanks: 1 } }, 'strips');
  assert(r.ok);
  assert.deepEqual(r.strips.map(s => s.name), ['Strip 1-11', 'Strip 2-12', 'Strip 13-23', 'Strip 14-24', 'Strip blank']);
  assert(r.strips[0].numbers && !r.strips[4].numbers);
  const e = await buildView({ strips: { style: 'engraved' }, modules: { count: 1 } }, 'strips');
  assert(e.strips.every(s => !s.numbers), 'engraved strips have no separate numbers');
  assert.equal((await buildView({}, 'nope')).ok, false);
});

test('adapter M has matching tongue reliefs with no breakaway blades', async () => {
  const w = await loadManifold();
  const m = parseStl(await readAsset('../../parts/accessories/adapter-m.stl'));
  const mesh = new w.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts }); mesh.merge();
  const a = new w.Manifold(mesh);
  // Both ends are the same M tongue, so the part is its own mirror image across x = 0.
  const left = a.trimByPlane([-1, 0, 0], 0), right = a.trimByPlane([1, 0, 0], 0).mirror([1, 0, 0]);
  const diff = left.subtract(right).volume() + right.subtract(left).volume();
  assert(diff < 0.5, 'the two ends differ by ' + diff + ' mm3');
  // The old crossbars under both tongues and the middle of the strap relief must stay clear.
  for (const s of [1, -1]) {
    const x = s > 0 ? 4.4 : -5.9;
    const wall = a.intersect(w.Manifold.cube([1.5, 20, 1]).translate([x, -10, 16])).volume();
    assert(wall < 1e-5, 'clear space at the old crossbar');
    const slot = a.intersect(w.Manifold.cube([0.8, 13, 1.2]).translate([s > 0 ? 5 : -5.8, -6.5, 11.4]));
    assert(slot.volume() < 1e-5, 'strap relief at the tongue tip');
  }
});

test('both loops lie flat with their tabs on the bed and only M has a breakaway', async () => {
  const w = await loadManifold();
  const result = await build({ modules: { enabled: false }, strips: { enabled: false },
    fitTest: { enabled: false }, case: { enabled: false }, caps: { m: 1, f: 1 } });
  assert(result.ok);
  const items = result.plates.flatMap(p => p.entries.map(e => e.item));
  assert.deepEqual(items.map(v => v.name).sort(), ['Loop End Cap F', 'Loop End Cap M']);
  for (const item of items) {
    const m = item.parts[0].mesh, box = bounds([m]);
    assert(Math.abs(box.lo[2]) < 0.0001 && Math.abs(box.hi[2] - 17) < 0.001, item.name);
    const src = new w.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) });
    src.merge();
    const part = new w.Manifold(src), first = part.slice(0.1), top = part.slice(16.9);
    assert(first.area() > 490 && top.area() < 200, item.name + ' has the wide face down');
    if (item.name === 'Loop End Cap M') assert(Math.abs(meshVolume(m) - 3732.38) < 0.5);
    top.delete();
    first.delete();
    part.delete();
  }
});

test('both adapters print from one footprint without detached starts', async () => {
  const w = await loadManifold();
  const opts = { modules: { enabled: false }, strips: { enabled: false }, fitTest: { enabled: false },
    case: { enabled: false }, caps: { m: 0, f: 0 }, accessories: { adapterM: 1, extension: 1 } };
  const result = await build(opts);
  assert(result.ok);
  const expected = new Map([['Adapter M', [4292.77, 17, 164]], ['Extension adapter', [4124.73, 17, 177]]]);
  const items = result.plates.flatMap(p => p.entries.map(e => e.item));
  assert.equal(items.length, expected.size);
  for (const item of items) {
    const [volume, height, footprint] = expected.get(item.name);
    expected.delete(item.name);
    const m = item.parts[0].mesh, box = bounds([m]);
    assert(Math.abs(meshVolume(m) - volume) < 0.5, item.name + ' has no added print material');
    assert(Math.abs(box.lo[2]) < 0.0001 && Math.abs(box.hi[2] - height) < 0.001, item.name);
    const src = new w.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) });
    src.merge();
    const part = new w.Manifold(src);
    let previous = part.slice(0.1);
    assert(previous.area() > footprint, item.name + ' first layer');
    const start = previous.decompose();
    assert.equal(start.length, 1, item.name);
    start.forEach(q => q.delete());
    for (let layer = 1; layer * 0.2 + 0.1 < height; layer++) {
      const slice = part.slice(layer * 0.2 + 0.1);
      for (const region of slice.decompose()) {
        const contact = region.intersect(previous);
        assert(contact.area() > 0 || region.area() < 1e-6, item.name + ' floating island at layer ' + (layer + 1));
        contact.delete();
        region.delete();
      }
      previous.delete();
      previous = slice;
    }
    previous.delete();
    part.delete();
  }
});

test('Assembled view: every end part slides off its joint the way the joint runs, and is clear by the end of the slider', async () => {
  const { TONGUE_PARTS, SLOT_PARTS, END_DIRECTION, ENDS, assemblyPlan } = await import('../app/engine/assembly.mjs');
  const { man, place } = await viewTools();
  const r = await build({ modules: { count: 1 } }, { previewOnly: true });
  const mod = man(r.parts.module), parts = { capF: man(r.parts.capF), capM: man(r.parts.capM) };
  const file = async f => { const p = parseStl(await readAsset('../../parts/accessories/' + f + '.stl')); return man({ positions: p.vertProperties, indices: p.triVerts }); };
  for (const [end, list] of [['tongue', TONGUE_PARTS], ['slot', SLOT_PARTS]]) for (const p of list) {
    if (p.key === 'none') continue;
    const m = p.engine ? parts[p.engine] : place(await file(p.file), p.pose), d = END_DIRECTION[end];
    // Part way off it only rubs on the joint's snap; at the end of the slider it is clear; the other way it would cut in.
    assert(mod.intersect(m.translate([0, 0, d * 10])).volume() < 8, p.key + ' slides along its joint');
    assert(mod.intersect(m.translate([0, 0, d * ENDS.max])).volume() < 0.01, p.key + ' comes clear');
    assert(mod.intersect(m.translate([0, 0, -d * 3])).volume() > 30, p.key + ' the other way would cut into the module');
    // The plan marks the part, and a module beyond a link part, with its end, so they slide together.
    const plan = assemblyPlan({ main: 'module', tongue: end === 'tongue' ? p.key : 'none', slot: end === 'slot' ? p.key : 'none' });
    assert(plan.filter(e => e.end === end).length === (p.link ? 3 : 1), p.key + ' marked for its end');
    assert(plan.filter(e => !e.end).length === 2, 'the main module and its strips stay put');
  }
});

test('the clasps hinge on the lid and snap shut over the base pins at every case size', async () => {
  const { buildView } = await import('../app/engine/build.mjs');
  const { lidMatrix, claspMatrices, claspAngle, normalizeAssembly, CLASP } = await import('../app/engine/assembly.mjs');
  const { man, place } = await viewTools();
  for (const lanes of [1, 2, 3, 4, 5, 6]) {
    const r = await buildView({ case: { lanes, locks: 3 } }, 'case');
    const bb = bounds([r.base]), lb = bounds([r.lid]), base = man(r.base), clasp = man(r.clasp);
    const hit = (open, angle) => {
      const lid = place(man(r.lid), lidMatrix(bb, lb, open));
      return claspMatrices(bb, lb, 3, open, angle).map(m => { const c = place(clasp, m); return [base.intersect(c).volume(), lid.intersect(c).volume()]; });
    };
    // Shut: each clasp sits on the base pins and the lid posts without touching anything.
    for (const [b, l] of hit(0, 0)) assert(b < 0.05 && l < 0.05, lanes + ' lanes: a shut clasp touches the case ' + b + ' / ' + l);
    // Opening, it rides over the base pins (the snap), then swings clear on the lid posts.
    for (const [b] of hit(0, 10)) assert(b > 2 && b < 40, lanes + ' lanes: the snap ' + b);
    for (const a of [45, 90, 180]) for (const [b, l] of hit(0, a)) assert(b < 0.05 && l < 5, lanes + ' lanes: open ' + a + ' deg ' + b + ' / ' + l);
    // It hangs on the lid: with the lid open it moves with the lid and stays clear of the base.
    for (const [b, l] of hit(110, CLASP.open)) assert(b < 0.05 && l < 5, lanes + ' lanes: on the open lid ' + b + ' / ' + l);
    assert(claspMatrices(bb, lb, 3, 0, 0).length === 3 && claspMatrices(bb, lb, 0, 0, 0).length === 0, 'one clasp for each lock');
  }
  // The lid cannot open on shut clasps: an open lid shows its clasps open.
  assert.equal(claspAngle(normalizeAssembly({ lid: 90, clasp: 0 })), CLASP.open);
  assert.equal(claspAngle(normalizeAssembly({ lid: 0, clasp: 0 })), 0);
  assert.equal(claspAngle(normalizeAssembly({ lid: 0, clasp: 160 })), CLASP.open, 'old settings past open are capped');
  // One Lid slider drives both: the clasps swing open with the lid shut, then the lid opens with them open.
  const { lidSlider, lidFromSlider } = await import('../app/engine/assembly.mjs');
  assert.deepEqual(lidFromSlider(0), { lid: 0, clasp: 0 });
  assert.deepEqual(lidFromSlider(CLASP.unlatch / 2), { lid: 0, clasp: Math.round(CLASP.open / 2) });
  assert.deepEqual(lidFromSlider(CLASP.unlatch), { lid: 0, clasp: CLASP.open });
  assert.deepEqual(lidFromSlider(CLASP.unlatch + 1), { lid: 1, clasp: CLASP.open });
  assert.deepEqual(lidFromSlider(999), { lid: 180, clasp: CLASP.open });
  for (let t = 0; t <= CLASP.unlatch + 180; t++) assert.equal(lidSlider(normalizeAssembly(lidFromSlider(t))), t, 'slider ' + t + ' round trips');
});

test('colors: parts follow their group until set, groups follow Modules and caps, old settings still load', async () => {
  const { normalizeColors, partColor, colorPattern, COLOR_PARTS } = await import('../app/engine/colors.mjs');
  const old = normalizeColors({ body: '#112233', strip: '#ffffff', numbers: '#000000' });
  assert.deepEqual(old, { body: '#112233', strip: '#FFFFFF', numbers: '#000000', case: null, attachments: null, fitTest: null, parts: {} });
  assert.equal(partColor(old, 'caseLid'), '#112233');
  assert.equal(partColor(old, 'blank'), '#FFFFFF');
  const c = normalizeColors({ ...old, case: '#00ff00', parts: { clasp: '#FF0000', nope: '#123456', module: 'red' } });
  assert.deepEqual(c.parts, { clasp: '#FF0000' });
  assert.equal(partColor(c, 'caseBase'), '#00FF00');
  assert.equal(partColor(c, 'clasp'), '#FF0000');
  assert.equal(partColor(c, 'capF'), '#112233');
  for (const p of COLOR_PARTS) assert(/^#[0-9A-F]{6}$/.test(partColor(c, p.key)), p.key);
  // The pattern says only which parts share a color.
  assert.equal(colorPattern(old), colorPattern(normalizeColors({ body: '#445566' })));
  assert.notEqual(colorPattern(old), colorPattern(c));
  // Settings saved before 0.1.21 used British names: colours and the strip style twoColour.
  const saved = normalizeConfig({ colours: { body: '#112233', parts: { clasp: '#FF0000' } }, strips: { style: 'twoColour' } });
  assert.equal(saved.colors.body, '#112233');
  assert.equal(saved.colors.parts.clasp, '#FF0000');
  assert.equal(saved.strips.style, 'twoColor');
  assert.equal(normalizeConfig({ strips: { style: 'engraved' } }).strips.style, 'engraved');
});

test('small case pairs use one filament on one plate and respect custom colors', async () => {
  const { partColor } = await import('../app/engine/colors.mjs');
  const start = normalizeConfig();
  for (const lanes of [1, 2]) {
    const config = { ...start, modules: { enabled: false }, strips: { enabled: false }, fitTest: { enabled: false },
      caps: { f: 0, m: 0 }, case: { ...start.case, lanes } };
    const r = await build(config);
    assert(r.ok, JSON.stringify(r.problems));
    const pair = r.plates.filter(p => p.title.includes('base and lid'));
    assert.equal(pair.length, 1);
    assert.equal(pair[0].multiColor, false);
    assert.deepEqual(pair[0].entries.map(e => e.item.extruder), [lanes, lanes]);
    const custom = normalizeConfig({ ...config, colors: { ...start.colors, case: '#123456', parts: { caseLid: '#ABCDEF' } } });
    assert.equal(partColor(custom.colors, 'caseBase'), '#123456');
    assert.equal(partColor(custom.colors, 'caseLid'), '#ABCDEF');
    const restored = normalizeConfig({ ...r.config, case: { lanes: 3 } });
    assert.equal(partColor(restored.colors, 'caseLid'), '#0A2989');
  }
});

test('each different color is its own filament, with every per-filament setting grown to match', async () => {
  const colors = { body: '#5E43B7', strip: '#FFFFFF', numbers: '#000000', case: '#2266AA', parts: { clasp: '#DD3322', module: '#5E43B7' } };
  const r = await build({ colors });
  assert(r.ok, JSON.stringify(r.problems));
  assert.deepEqual(r.palette, ['#5E43B7', '#FFFFFF', '#000000', '#2266AA', '#DD3322']);
  const extruders = title => [...new Set(r.plates.find(p => p.title === title).entries.flatMap(e => e.item.parts.map(q => q.extruder)))];
  assert.deepEqual(extruders('Case 3-lane base'), [4]);
  assert.deepEqual(extruders('Case clasps'), [5]);
  assert.deepEqual(extruders('Modules - port side down'), [1]);
  const s = JSON.parse(strFromU8(unzipSync(r.bytes)['Metadata/project_settings.config']));
  const { readFileSync } = await import('node:fs');
  const base = JSON.parse(readFileSync(new URL('../app/engine/base/x1c-0.4-pla.json', import.meta.url), 'utf8'));
  assert.deepEqual(s.filament_colour, r.palette);
  assert.equal(s.flush_volumes_matrix.length, 25);
  assert.deepEqual(s.filament_self_index, ['1', '1', '2', '2', '3', '3', '4', '4', '5', '5']);
  for (const [k, v] of Object.entries(base)) {
    if (!Array.isArray(v) || /^(flush_volumes_matrix|wipe_tower_[xy])$/.test(k) || ![3, 6, 12].includes(v.length)) continue;
    const block = v.length / 3;
    assert.equal(s[k].length, block * 5, k);
    // An added filament copies the third filament's settings.
    if (!/^(filament_colour|filament_multi_colour|filament_self_index|default_filament_colour)$/.test(k)) assert.deepEqual(s[k].slice(4 * block), v.slice(2 * block), k);
  }
});

test('a plate whose parts differ in color keeps room for the prime tower, and more than 16 colors is a problem', async () => {
  const { COLOR_PARTS } = await import('../app/engine/colors.mjs');
  const plain3 = await build({});
  assert.deepEqual(plain3.plates.filter(p => p.multiColor).map(p => p.title), ['Number strips - 2 color']);
  const mixed = await build({ colors: { parts: { capF: '#FF8800' } } });
  assert(mixed.ok, JSON.stringify(mixed.problems));
  const caps = mixed.plates.find(p => p.entries.some(e => /Loop End Cap F/.test(e.item.name)));
  assert(caps && caps.multiColor, 'the plate with cap F is not marked as more than one color');
  const parts = Object.fromEntries(COLOR_PARTS.map((p, i) => [p.key, '#' + (0x100000 + i * 0x0A0B0C).toString(16).toUpperCase().slice(-6)]));
  const many = await build({ colors: { parts }, accessories: Object.fromEntries(ACCESSORIES.map(a => [a.key, 1])) });
  assert(!many.ok);
  assert.match(many.problems[0].message, /Bambu Studio takes up to 16/);
});

test('strip style Blank prints both strips of every module with no numbers, plus any extra blanks', async () => {
  const cfg = normalizeConfig({ modules: { count: 3 }, strips: { style: 'blank', blanks: 2 } });
  assert.equal(cfg.strips.style, 'blank');
  const plan = stripPlan(cfg);
  assert.equal(plan.length, 8);
  assert(plan.every(s => s.key === 'blank' && s.labels === null));
  assert.deepEqual(stripPlan(normalizeConfig({ modules: { count: 3 }, strips: { style: 'blank', enabled: false, blanks: 2 } })).length, 2);
  const r = await build({ modules: { count: 2 }, strips: { style: 'blank' }, case: { enabled: false }, accessories: {}, caps: { f: 0, m: 0 }, fitTest: false });
  assert(r.ok, JSON.stringify(r.problems));
  const strips = r.plates.find(p => p.title === 'Blank strips');
  assert(strips, r.plates.map(p => p.title).join());
  assert.equal(strips.entries.length, 4);
  assert(strips.entries.every(e => e.item.parts.length === 1 && e.item.parts[0].colorKey === 'blank'));
  assert(!strips.multiColor);
});

test('the spare strip slots in the case base fit the thickest strip the settings make', async () => {
  const { buildView, normalizeConfig } = await import('../app/engine/build.mjs');
  const { caseLayout, STORE } = await import('../app/engine/case.mjs');
  const { buildParts } = await import('../app/engine/geometry.mjs');
  const { loadFont } = await import('../app/engine/text.mjs');
  const wasm = await loadManifold(), font = await loadFont();
  // Check the thickness of the actual strip with and without a snap bump.
  for (const p of [{}, { StripLock: 0 }, { StripLock: 0, KeyCount: 0 }, { StripLock: 0, KeyCount: 2 }, { StripLock: 0, KeyCount: 3, KeyBump: 1.2, KeyDepth: 1.4 }]) {
    const params = clampParams(p), d = derive(params);
    const s = (await buildParts(wasm, font, params, { strips: { b: null } }))['strip:b'].body;
    const b = bounds([s]);
    assert(Math.abs(b.hi[1] - b.lo[1] - d.StripMaxThick) < 0.02, JSON.stringify(p) + ': strip ' + (b.hi[1] - b.lo[1]) + ' vs ' + d.StripMaxThick);
  }
  // Auto fits four Spring strips across. Universal leaves room for standard Key snap strips too.
  const auto = { count: 4, width: 2.9, rib: 1.2, span: 16.4 };
  assert.deepEqual(stripSlots(derive(clampParams({ StripLock: 0, KeyCount: 0 })).StripMaxThick, 0), auto);
  assert.deepEqual(stripSlots(derive(DEFAULTS).StripMaxThick, 0), auto);
  assert.equal(stripSlots(4).width, 4.5);
  const plan = stripSlots(derive(clampParams({})).StripMaxThick);
  assert.equal(plan.count, 3);
  assert(Math.abs(plan.width - 3.8) < 1e-9 && plan.rib >= 1.2);
  const { man } = await viewTools();
  for (const lanes of [1, 2, 3, 4, 5, 6]) {
    const r = await buildView({ case: { lanes } }, 'case');
    assert(isClosed(r.base), lanes + ': base mesh is closed');
    // Across the band at mid height, the gaps are the new slots.
    const L = caseLayout(lanes, plan), cut = man(r.base).slice(7).toPolygons(), holes = [];
    for (const poly of cut) {
      const ys = poly.map(q => q[1]), xs = poly.map(q => q[0]);
      if (Math.min(...ys) > L.band - 0.1 && Math.max(...ys) < L.band + STORE.band + 0.1 && Math.max(...xs) - Math.min(...xs) > 200) holes.push(Math.max(...ys) - Math.min(...ys));
    }
    assert.equal(holes.length, 3, lanes + ': ' + holes);
    for (const w of holes) assert(Math.abs(w - 3.8) < 0.01, lanes + ': slot ' + w);
  }
  // The four narrow slots and old hardware match the 0.1.35 base to within 0.01% after re-meshing.
  const r0 = await buildView({ params: { StripLock: 0, KeyCount: 0 }, case: { lanes: 3, rackSlots: 0, locks: 3, hinges: 5 } }, 'case');
  assert(Math.abs(meshVolume(r0.base) / 108749.146 - 1) < 0.0001);
  assert.equal(normalizeConfig({}).case.holdDown, true);
});

test('case defaults match the printable pair and retain existing hardware settings', async () => {
  const { buildView } = await import('../app/engine/build.mjs');
  const k = normalizeConfig({}).case;
  assert.deepEqual([k.lanes, k.hinges, k.locks, k.rackSlots], [3, 3, 2, UNIVERSAL_RACK]);
  const saved = normalizeConfig({ case: { lanes: 5, hinges: 5, locks: 3, rackSlots: 0 } }).case;
  assert.deepEqual([saved.lanes, saved.hinges, saved.locks, saved.rackSlots], [5, 5, 3, 0]);
  assert.equal(normalizeConfig({ case: { rackSlots: 9 } }).case.rackSlots, 4);
  assert.equal(normalizeConfig({ case: { rackSlots: -1 } }).case.rackSlots, 0);
  const hinge = await buildView({}, 'hingeTest');
  assert(Math.abs(meshVolume(hinge.base) / 4782.475 - 1) < 0.0001);
  assert(Math.abs(meshVolume(hinge.lid) / 3764.483 - 1) < 0.0001);
  const r = await buildView({}, 'case');
  const fitted = await buildView({ case: { rackSlots: 3 } }, 'case');
  assert(meshVolume(fitted.base) > meshVolume(r.base) + 100, 'three fitted slots must not reuse the universal base');
  const restored = await buildView({ case: { rackSlots: UNIVERSAL_RACK } }, 'case');
  assert.equal(meshVolume(restored.base), meshVolume(r.base));
  for (const [part, reference] of Object.entries({ base: 105057.351, lid: 103507.182, divider: 1466.914, clasp: 2317.834 })) {
    assert(Math.abs(meshVolume(r[part]) / reference - 1) < 0.0001, part + ' volume differs from the reference solid');
  }
});

test('the large four-slot case turns clockwise without entering the X1 corner or changing scale', async () => {
  const options = {
    params: { StripLock: 0 },
    case: { lanes: 6, rackSlots: 4, locks: 2, hinges: 3 },
    modules: { enabled: false }, strips: { enabled: false }, fitTest: { enabled: false }, caps: { f: 0, m: 0 },
  };
  const r = await build(options);
  assert(r.ok && r.bytes, JSON.stringify(r.problems));
  assert.deepEqual(checkPlates(r.plates), []);
  const saved = unzipSync(r.bytes);
  const project = JSON.parse(strFromU8(saved['Metadata/project_settings.config']));
  assert.equal(project.enable_support, '0');
  assert.equal(project.brim_type, 'no_brim');
  assert.deepEqual(project.bed_exclude_area, ['0x0', '18x0', '18x28', '0x28']);
  for (const h of ['base', 'lid']) {
    const plate = r.plates.find(p => p.title === 'Case 6-lane ' + h);
    assert.equal(plate.entries.length, 1);
    const e = plate.entries[0], mesh = e.item.parts[0].mesh;
    const box = bounds([mesh]);
    assert.equal(plate.multiColor, false);
    assert(Math.abs(e.x + box.hi[0] - 255) < 1e-4);
    assert(Math.abs(e.y + box.hi[1] - 255) < 1e-4);
    assert(Math.abs(e.item.d - 240) < 1e-4 && Math.abs(e.item.w - 238.9) < 0.01);
    assert(Math.abs(box.lo[2]) < 1e-5);
    // Independent supporting line through the upper-right corner of the
    // exclusion zone plus 1 mm. Every projected triangle is beyond it.
    const v = mesh.positions;
    for (let i = 0; i < v.length; i += 3) {
      assert(2 * (v[i] + e.x - 19) + (v[i + 1] + e.y - 29) > 0.01);
    }
    const moved = (x, y) => [{ ...plate, entries: [{ ...e, x, y }] }];
    assert(checkPlates(moved(e.x - 4, e.y)).some(msg => msg.includes('blocked corner')));
    assert(checkPlates(moved(e.x + 0.8, e.y)).length);
    assert(checkPlates([{ ...plate, multiColor: true }]).some(msg => msg.includes('blocked corner')));
  }
  const tower = await build({ ...options, case: { ...options.case, textStyle: 'twoColor' } });
  assert.equal(tower.ok, false);
  assert.match(tower.problems[0].message, /prime tower/);
  assert.equal(tower.bytes, undefined);
});

test('changing the rack count resizes both halves and preserves the lane widths and lid swing', async () => {
  const { buildView } = await import('../app/engine/build.mjs');
  const { stripSlots, caseLayout, STORE } = await import('../app/engine/case.mjs');
  const { lidMatrix } = await import('../app/engine/assembly.mjs');
  const { man, place } = await viewTools();
  // Same lane count, different rack and strip settings, then back again to exercise both mesh caches.
  for (const [lanes, rackSlots, keys, width] of [[3, 1, 1, 118.2], [3, 2, 1, 118.2], [3, 3, 1, 118.2],
    [3, 4, 1, 121.8], [3, 4, 0, 118.2], [3, 4, 1, 121.8], [1, 4, 1, 55.8], [6, 4, 1, 220.8]]) {
    const params = clampParams({ StripLock: 0, KeyCount: keys });
    const L = caseLayout(lanes, stripSlots(derive(params).StripMaxThick, rackSlots));
    assert.equal(L.width, width);
    const r = await buildView({ params, case: { lanes, rackSlots } }, 'case');
    const bb = bounds([r.base]), lb = bounds([r.lid]), base = man(r.base), lid = man(r.lid);
    for (const m of [r.base, r.lid]) {
      const b = bounds([m]);
      assert(isClosed(m));
      assert(Math.abs(b.hi[1] - b.lo[1] - 18.1 - width) < 0.01);
    }
    const spans = base.slice(7).toPolygons().map(poly => {
      const x = poly.map(p => p[0]), y = poly.map(p => p[1]);
      return [Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)];
    }).filter(([x]) => Math.abs(x - 2 * STORE.inside) < 0.01).map(([, y]) => y);
    assert.equal(spans.filter(w => Math.abs(w - (keys ? 3.8 : 2.9)) < 0.01).length, rackSlots);
    assert.equal(spans.filter(w => Math.abs(w - 31.8) < 0.01).length, lanes);
    for (const angle of [0, 20, 90, 180]) assert(base.intersect(place(lid, lidMatrix(bb, lb, angle))).volume() < 0.5);
  }
  const options = { case: { lanes: 6, rackSlots: 4, hinges: 6, locks: 6 }, params: { StripLock: 0, StripThick: 1.8, KeyDepth: 1.4, KeyBump: 1.2 },
    modules: { enabled: false }, strips: { enabled: false }, fitTest: { enabled: false }, caps: { f: 0, m: 0 } };
  // This custom 243.3 mm footprint still reaches the corner after rotation.
  const blocked = await build(options);
  assert.equal(blocked.ok, false);
  assert.match(blocked.problems[0].message, /blocked corner.*save STLs/);
  assert.equal(blocked.bytes, undefined);
  const stls = await build(options, { stlOnly: true });
  assert(stls.ok && !stls.bytes);
  assert.equal(stls.files.find(f => f.name === 'Clasp.stl').count, 6);
  for (const f of stls.files) {
    const mesh = plain(parseStl(f.bytes));
    assert(isClosed(mesh), f.name);
    const b = bounds([mesh]);
    assert(Math.abs(b.lo[2]) < 0.001);
    if (f.name.includes('6-Lane')) assert(Math.abs(b.hi[1] - b.lo[1] - 243.3) < 0.01);
  }
  const fits = await build({ ...options, case: { ...options.case, lanes: 5 } });
  assert(fits.ok, JSON.stringify(fits.problems));
  assert.deepEqual(checkPlates(fits.plates, PRINTERS.bambu256), []);
  assert.equal(fits.plates.find(p => p.title === 'Case clasps').entries.length, 6);
});

test('the closed lid holds modules, attachments, strips and dividers down to 0.5 mm, and swings clear of them', async () => {
  const { buildView } = await import('../app/engine/build.mjs');
  const { lidMatrix } = await import('../app/engine/assembly.mjs');
  const { caseLayout, stripSlots, STORE } = await import('../app/engine/case.mjs');
  const { man, place } = await viewTools();
  const wasm = await loadManifold(), { Manifold } = wasm;
  const lift = (lid, things) => { let up = 0; while (up < 15 && lid.intersect(things.translate([0, 0, up])).volume() < 0.01) up += 0.05; return up; };
  const rawDivider = man(plain(parseStl(await readAsset('../../parts/case/lane-divider.stl'))));
  for (const lanes of [1, 2, 3, 4, 5, 6]) {
    const plan = stripSlots(derive(clampParams({})).StripMaxThick);
    const L = caseLayout(lanes, plan);
    // Stand-ins: a module's 31 by 17 mm section the length of two modules in every lane; spare strips with a key.
    const mods = Manifold.union(L.lanes.map(([a, b]) => Manifold.cube([231, 31, 17]).translate([-115.5, (a + b) / 2 - 15.5, STORE.floor])));
    const strips = Manifold.union(Array.from({ length: plan.count }, (_, j) => { const a = L.band + j * (plan.width + plan.rib); return Manifold.union([Manifold.cube([104.6, 1.4, 14.9]).translate([-110, a + 0.05, 2]), Manifold.cube([5, 1.7, 8]).translate([-60, a + 1.45, 5])]); }));
    for (const holdDown of [true, false]) {
      const r = await buildView({ case: { lanes, holdDown } }, 'case');
      assert(isClosed(r.lid), lanes + ': lid mesh is closed');
      const base = man(r.base), lid = man(r.lid), bb = bounds([r.base]), lb = bounds([r.lid]);
      assert(base.intersect(mods).volume() < 0.01 && base.intersect(strips).volume() < 0.01, lanes + ': the stand-ins fit the base');
      const shut = place(lid, lidMatrix(bb, lb, 0));
      const m = lift(shut, mods), s = lift(shut, strips);
      if (holdDown) {
        assert(m > 0.45 && m < 0.65, lanes + ': modules lift ' + m);
        assert(s > 0.45 && s < 0.65, lanes + ': strips lift ' + s);
        for (const open of [5, 15, 30, 60, 90, 120, 150, 180]) assert(place(lid, lidMatrix(bb, lb, open)).intersect(mods.add(strips)).volume() < 0.01, lanes + ': lid swing ' + open);
      } else assert(m > 10, lanes + ': without the hold-down the modules lift ' + m);   // negative control: the original case
      // A divider stood in a lane bumps down (its floor end is its high print x): it clears the lid, ribs and all, and
      // touches the base only where its bumps press into the lane walls, below their 8 mm top. The original divider
      // would meet the ribs.
      const [a, b] = L.lanes[0], stand = dv => dv.transform([0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 30, (a + b) / 2, STORE.floor + dv.boundingBox().max[0], 1]);
      const dv = stand(man(r.divider)), grip = base.intersect(dv), gb = grip.boundingBox();
      assert(shut.intersect(dv).volume() < 0.01, lanes + ': the divider clears the lid');
      assert(grip.volume() > 5 && grip.volume() < 7, lanes + ': the divider bumps press the lane walls ' + grip.volume());
      assert(gb.min[2] > STORE.floor + 0.5 && gb.max[2] < STORE.floor + 8, lanes + ': only the bumps touch the walls ' + gb.min[2] + '..' + gb.max[2]);
      if (holdDown) assert(shut.intersect(stand(rawDivider)).volume() > 5, lanes + ': negative control, the old divider meets the ribs');
    }
  }
});

test('the lane divider keeps its grip bumps under the hold-down, and its fingers hang from below the ribs', async () => {
  const { buildView } = await import('../app/engine/build.mjs');
  const { DIVIDER } = await import('../app/engine/case.mjs');
  const { man } = await viewTools();
  const wasm = await loadManifold(), { Manifold } = wasm;
  const raw = plain(parseStl(await readAsset('../../parts/case/lane-divider.stl')));
  const off = await buildView({ case: { lanes: 3, holdDown: false } }, 'case');
  assert.equal(meshVolume(off.divider).toFixed(3), meshVolume(raw).toFixed(3), 'without the hold-down: the original divider');
  const r = await buildView({ case: { lanes: 3, holdDown: true } }, 'case');
  assert(isClosed(r.divider), 'closed mesh');
  const dv = man(r.divider), orig = man(raw), b = dv.boundingBox(), floor = b.max[0];
  assert.equal(dv.decompose().length, 1, 'one piece: no loose fingers');
  assert.equal(dv.genus(), 1, 'one hole, the fingertip hole');
  assert(Math.abs(b.max[1] - b.min[1] - 32.3) < 0.01, 'width across the bumps ' + (b.max[1] - b.min[1]));
  assert(Math.abs(b.max[0] - b.min[0] - 29.4) < 0.01, 'height ' + (b.max[0] - b.min[0]));
  // Still a flat 2 mm plate on the bed, like the original: its outline the same at every z.
  assert(Math.abs(b.min[2]) < 1e-6 && Math.abs(b.max[2] - 2) < 1e-6, 'thickness ' + b.min[2] + '..' + b.max[2]);
  assert(Math.abs(dv.volume() - 2 * dv.slice(1).area()) < 0.05, 'a plate of one outline ' + dv.volume() + ' vs ' + 2 * dv.slice(1).area());
  // The solid across the divider at height v above the floor, as [y0, y1] pieces.
  const across = (m, v) => m.slice(1).intersect(wasm.CrossSection.square([0.02, 100]).translate([floor - v - 0.01, -50])).toPolygons()
    .map(p => { const ys = p.map(q => q[1]); return [Math.min(...ys), Math.max(...ys)]; }).sort((p, q) => p[0] - q[0]);
  const near = (got, want) => got.length === want.length && got.every((s, i) => Math.abs(s[0] - want[i][0]) < 0.02 && Math.abs(s[1] - want[i][1]) < 0.02);
  const [a, c] = DIVIDER.slit, n = DIVIDER.notchY;
  // The bumps: the outer edge up to 8.5 mm is the original's, 32.3 mm across on the flat of the bumps.
  const outer = m => m.intersect(Manifold.union([Manifold.cube([9, 2, 4]).translate([floor - 8.5, 15.5, -1]), Manifold.cube([9, 2, 4]).translate([floor - 8.5, -17.5, -1])])).volume();
  assert(Math.abs(outer(dv) - outer(orig)) < 0.01, 'bumps unchanged');
  assert(near(across(dv, 4), [[-16.15, -c], [-a, a], [c, 16.15]]), '4 mm up: the bumps on the fingers ' + JSON.stringify(across(dv, 4)));
  assert(near(across(dv, 12), [[-15.7, -c], [-a, a], [c, 15.7]]), '12 mm up: fingers 1.55 mm, slits 1.65 mm ' + JSON.stringify(across(dv, 12)));
  assert(near(across(dv, 16.5), [[-15.7, 15.7]]), 'the fingers join the divider under the ribs ' + JSON.stringify(across(dv, 16.5)));
  assert(near(across(dv, 27), [[-n, n]]), 'top corners clear of the ribs ' + JSON.stringify(across(dv, 27)));
  assert(near(across(dv, 29), [[-n + 0.6, n - 0.6]]), 'chamfered new corners ' + JSON.stringify(across(dv, 29)));
  // Negative control: the 0.1.22 notch (top corners taken off the wrong end) cut the bumps away.
  const wrong = orig.subtract(Manifold.union([Manifold.cube([20, 20, 4]).translate([floor - 12.2, n, -1]), Manifold.cube([20, 20, 4]).translate([floor - 12.2, -n - 20, -1])]));
  assert(!near(across(wrong, 4), across(dv, 4)) && wrong.boundingBox().max[1] - wrong.boundingBox().min[1] < 32, 'negative control');
});

test('the lid text: the original lettering by default, any text engraved, in 2 colors or none', async () => {
  const { build, buildView, normalizeConfig } = await import('../app/engine/build.mjs');
  const vol = meshVolume;
  const orig = await buildView({ case: { lanes: 3, holdDown: false } }, 'case');
  assert(Math.abs(vol(orig.lid) / 79035.4 - 1) < 0.0001);
  assert.equal(orig.lidInlay, null);
  // 2 color with the original text fills exactly its engraving.
  const two = await buildView({ case: { lanes: 3, holdDown: false, textStyle: 'twoColor' } }, 'case');
  assert(vol(two.lidInlay) > 300 && vol(two.lidInlay) < 400, 'inlay ' + vol(two.lidInlay));
  const none = await buildView({ case: { lanes: 3, holdDown: false, textStyle: 'none' } }, 'case');
  assert(Math.abs(vol(none.lid) - vol(orig.lid) - vol(two.lidInlay)) < 1, 'plain top fills the engraving');
  // Any other text: engraved into the top, its inlay inside the top 0.6 mm; the inlay fills the cut exactly.
  for (const lanes of [1, 2, 3, 4, 5, 6]) {
    const e = await buildView({ case: { lanes, holdDown: false, text: 'Rack 7 spares', textSize: 14 } }, 'case');
    const t = await buildView({ case: { lanes, holdDown: false, text: 'Rack 7 spares', textSize: 14, textStyle: 'twoColor' } }, 'case');
    const p = await buildView({ case: { lanes, holdDown: false, textStyle: 'none' } }, 'case');
    assert(isClosed(e.lid) && isClosed(t.lidInlay), lanes + ': closed meshes');
    const b = bounds([t.lidInlay]);
    assert(b.lo[2] > -0.01 && b.hi[2] < 0.61, lanes + ': inlay depth ' + b.lo[2] + '..' + b.hi[2]);
    assert(Math.abs(vol(e.lid) + vol(t.lidInlay) - vol(p.lid)) < 1, lanes + ': inlay fills the engraving');
    // Read from outside the shut case the first letter is on the left: the text is mirrored in y only.
    assert(b.hi[0] - b.lo[0] > 60 && b.hi[0] - b.lo[0] < 216, lanes + ': width ' + (b.hi[0] - b.lo[0]));
  }
  assert.equal(normalizeConfig({ case: { text: '  Spare\nparts\t ' } }).case.text, 'Spare parts');
  assert.equal(normalizeConfig({ case: { text: 'x'.repeat(60), textSize: 99, textStyle: 'neon' } }).case.textSize, 30);
  assert.equal(normalizeConfig({ case: { textStyle: 'neon' } }).case.textStyle, 'engraved');
  // In the project the lid carries its text as a second part in the Numbers color.
  const r = await build({ case: { lanes: 3, textStyle: 'twoColor', text: 'Spares' }, modules: { enabled: false }, strips: { enabled: false }, fitTest: { enabled: false }, caps: { f: 0, m: 0 } });
  assert(r.ok, JSON.stringify(r.problems));
  const lid = r.plates.find(p => p.title === 'Case 3-lane lid');
  assert.deepEqual(lid.entries[0].item.parts.map(q => [q.name, q.extruder]), [['Lid', 2], ['Lid text', 3]]);
  assert.deepEqual(lid.entries[0].item.parts.map(q => r.palette[q.extruder - 1]), ['#0A2989', '#FEC600']);
  assert.equal(lid.multiColor, true);
});

test('strip locks: the dovetail key holds by its keys alone, the spring latch clicks in the center key channel, all work flipped, and none but the key snap has the snap', async () => {
  const w = await loadManifold();
  const man = m => { const mesh = new w.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }); mesh.merge(); return new w.Manifold(mesh); };
  const parts = async params => {
    const r = await build({ modules: { count: 1 }, params }, {});
    assert(r.ok, JSON.stringify(r.problems));
    return { mod: man(r.parts.module), strip: man(r.parts['strip:n1-3-5-7-9-11'].body), block: man(r.parts.fitBlock), fit: man(r.parts.fitStrips[1]).translate([15, 0, 0]) };
  };
  const hit = (a, b, z) => a.intersect(b.translate([0, 0, z])).volume();
  // Dovetail key (owner, 0.1.31, in place of the Wedge seat): the keys alone, no snap bump on the strip, no snap
  // track or lip in the channel and no wedges at the floor, so the strip is free at every lift, seated included.
  const key = await parts({ StripLock: 1 }), snapParts = await parts({ StripLock: 0 });
  assert.equal(key.mod.genus(), 1, 'nothing added to the module');
  for (let z = 0; z <= 16; z += 1) assert(hit(key.mod, key.strip, z) < 0.005, 'dovetail key: free at lift ' + z);
  for (let z = 0; z <= 4; z += 1) assert(hit(key.block, key.fit, z) < 0.005, 'dovetail key: the fit test is free at lift ' + z);
  assert(key.strip.volume() < snapParts.strip.volume(), 'the key carries no snap bump');
  assert(key.mod.volume() > snapParts.mod.volume(), 'the channel has no snap track cut behind it');
  assert(hit(snapParts.mod, snapParts.strip, 1) > 0.01, 'the key snap does click (control)');
  // Spring latch: a bridge in the back of the center key channel, its ridge in a notch at the key's mid-height.
  // Seated free; lifted, the key back has to push the bridge back; once the key is above the ridge it is clear.
  const hk = await parts({});
  assert(hit(hk.mod, hk.strip, 0) < 0.005, 'latch: seated without touching');
  for (let z = 1; z <= 2.5; z += 0.5) assert(hit(hk.mod, hk.strip, z) > 0.1, 'latch: the ridge rides the key at lift ' + z);
  for (let z = 4; z <= 16; z += 0.5) assert(hit(hk.mod, hk.strip, z) < 0.005, 'latch: free at lift ' + z);
  // Strips turn over end for end (owner): flipped, every lock acts the same, since the bump sits at mid-height.
  const flip = st => { const b = st.boundingBox(), cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    return st.translate([-cx, 0, -cz]).rotate([0, 180, 0]).translate([cx, 0, cz]); };
  for (const z of [0, 1, 2, 3]) assert(Math.abs(hit(hk.mod, flip(hk.strip), z) - hit(hk.mod, hk.strip, z)) < 0.05, 'latch: flipped strip the same at lift ' + z);
  assert(hit(hk.block, hk.fit, 0) < 0.005 && hit(hk.block, hk.fit, 1) > 0.1, 'the fit test has the same latch');
  // The strip face stays whole: the strip only loses the notch in its key back.
  const plain = key;
  assert.equal(hk.strip.genus(), 0, 'no holes through the strip');
  assert(hk.strip.volume() < plain.strip.volume(), 'the latch strip is the plain strip less its key notch');
  assert.equal(hk.mod.genus(), 1 + 2, 'one beam per pocket, held at both ends');
  // The spring is a level beam across the channel back, held at both ends, so it bends within the print layers
  // (owner: the 0.1.29 upright bridge split between layers). Probed in the +y pocket: the pocket back is at y 10.9,
  // the channel back (the beam's face) 1.05 behind it. The 0.8 mm thick beam is 2.4 tall at mid-thickness.
  const probe = (x, y, z) => hk.mod.intersect(w.Manifold.cube([0.1, 0.1, 0.1], true).translate([x, y, z])).volume() > 0.0009;
  const CX = 214.83, ZC = -4.55;
  assert(probe(CX, 9.45, ZC) && probe(CX + 3.8, 9.45, ZC) && probe(CX - 3.8, 9.45, ZC), 'the beam runs across the channel');
  assert(!probe(CX, 8.75, ZC) && !probe(CX + 3.8, 8.75, ZC), 'a gap behind the beam, at least 0.6 deep');
  assert(probe(CX, 8.2, ZC), 'solid wall behind the gap');
  assert(!probe(CX, 9.45, ZC + 1.5) && !probe(CX, 9.45, ZC - 1.5), 'clear on both sides of the beam');
  assert(probe(CX - 4.6, 9.45, ZC) && probe(CX + 4.6, 9.45, ZC), 'held at both ends');
  assert(probe(CX, 9.45, ZC + 2.5) && probe(CX, 9.45, ZC - 2.5), 'whole above and below the window');
  assert(!probe(CX + 3.8, 10.4, ZC) && probe(CX + 3.8, 10.4, ZC + 3.2), 'the window ends before the pocket lip');
  // Probe both faces of the ramps at two depths. Moving 0.5 mm into the wall
  // must move the edge 0.5 mm toward the middle. The free gap is normal to it.
  const ramps = (body, cx, wall, side, zc) => {
    const solid = (depth, z) => {
      const sample = w.Manifold.cube([0.04, 0.04, 0.04], true).translate([cx + 1.55, wall - side * depth, zc + z]);
      const cut = body.intersect(sample);
      const filled = cut.volume() > 0.000032;
      cut.delete(); sample.delete();
      return filled;
    };
    for (const dir of [-1, 1]) {
      for (const t of [1.2, 1.7]) {
        const beamEdge = 1.6 + 1.05 - t, wallEdge = beamEdge + 0.6 * Math.SQRT2;
        assert(solid(t, dir * (beamEdge - 0.05)) && !solid(t, dir * (beamEdge + 0.05)), '45 degree beam edge');
        assert(!solid(t, dir * (wallEdge - 0.05)) && solid(t, dir * (wallEdge + 0.05)), 'parallel 45 degree window');
      }
    }
  };
  for (const side of [-1, 1]) {
    ramps(hk.mod, CX, -3 + side * 13.9, side, ZC);
    for (const x of [-15, 15]) ramps(hk.block, x, side * 2.85, side, 9.45);
  }
  for (const body of [hk.mod, key.mod, snapParts.mod]) {
    // The old 2 in 12 used to leave an arc and a separate foot at this outside corner.
    const rim = w.Manifold.cube([0.18, 0.06, 8.6]).translate([163.36, 12.44, -9.5]);
    const missing = rim.subtract(body);
    assert(missing.volume() < 0.00001, 'the old engraving must be filled before cutting the pocket');
    missing.delete(); rim.delete();
  }
  assert(probe(CX, 10.0, ZC) && !probe(CX, 10.0, ZC - 0.9), 'the ridge stands out at mid-height only');
  // With the latch the fit block grows so the two facing latches keep wall between them.
  const bb = m => { const b = m.boundingBox(); return b.max[1] - b.min[1]; };
  assert(Math.abs(bb(key.block) - 8) < 1e-6 && bb(hk.block) > 8.8, 'fit block thickness ' + bb(hk.block));
  assert.equal(hk.block.genus(), 4, 'one beam per fit pocket, none breaking through');
  // Without a center key there is no channel to hold the latch: the settings check says so.
  const { problems } = await import('../app/engine/params.mjs');
  assert(problems({ ...(await import('../app/engine/params.mjs')).clampParams({ StripLock: 2, KeyCount: 2 }) }).some(p => p.key === 'StripLock'));
  assert(!problems((await import('../app/engine/params.mjs')).clampParams({ StripLock: 2 })).some(p => p.key === 'StripLock'));
  // With either lock the key carries no snap bump, and the case slots follow the thickest strip.
  const { derive, clampParams } = await import('../app/engine/params.mjs');
  assert.equal(derive(clampParams({ StripLock: 1 })).StripMaxThick, 1.4 + 1.0, 'dovetail key: the key, no bump');
  assert(problems(clampParams({ StripLock: 1, KeyCount: 0 })).some(p => p.key === 'StripLock'), 'the dovetail key lock needs keys');
  assert.equal(derive(clampParams({ StripLock: 2 })).StripMaxThick, 1.4 + 1.0, 'latch: the key, no bump');
  // The dovetail clip (lock 3, 0.1.28 to 0.1.29) is gone: saved settings with it get the spring latch.
  assert.equal(clampParams({ StripLock: 3 }).StripLock, 2);
  assert.equal(clampParams({}).StripLock, 2);
});
