// The v3 design: pull tab number slides made by the engine, and the finished v3 parts they go into.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, paramsFor, V3_PARAMS } from '../app/engine/params.mjs';
import { build, buildView, normalizeConfig, normalizeSavedConfig, stripPlan } from '../app/engine/build.mjs';
import { ACCESSORIES, accessoriesFor } from '../app/engine/accessories.mjs';
import { readAsset, parseStl, isClosed, bounds } from '../app/engine/mesh.mjs';
import { loadManifold, buildParts, F } from '../app/engine/geometry.mjs';
import { loadFont } from '../app/engine/text.mjs';
import { partLists, stripSeats, assemblyPlan, normalizeAssembly, apply, fitSlideMatrices, multiply, translate } from '../app/engine/assembly.mjs';

const none = { modules: { enabled: false }, strips: { enabled: false }, caps: { f: 0, m: 0 }, fitTest: { enabled: false }, case: { enabled: false } };
const wasm = await loadManifold(), font = await loadFont();
const man = m => { const q = new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(m.positions), triVerts: Uint32Array.from(m.indices) }); q.merge(); return new wasm.Manifold(q); };
const place = (m, R) => m.transform([0, 1, 2, 3].flatMap(c => [0, 1, 2, 3].map(r => R[r * 4 + c])));
const file = async rel => { const m = parseStl(await readAsset('../../parts/' + rel + '.stl')); return { positions: Float64Array.from(m.vertProperties), indices: m.triVerts }; };
const slides = (strips, more = {}) => buildParts(wasm, font, more.params || DEFAULTS, { v3: true, strips, ...more });

test('v2 stays the default, saved projects keep it, and v3 is kept when chosen', () => {
  assert.equal(normalizeConfig().design, 'v2');
  assert.equal(normalizeSavedConfig({ params: {} }).design, 'v2');
  assert.equal(normalizeConfig({ design: 'v9' }).design, 'v2');
  assert.equal(normalizeConfig(JSON.parse(JSON.stringify(normalizeConfig({ design: 'v3' })))).design, 'v3');
});

test('v3 uses only its own settings, so a v2 lock choice cannot change or block it', () => {
  const p = paramsFor({ ...DEFAULTS, StripLock: 2, KeyCount: 0, StripThick: 1.8, StripGap: 0.3 }, 'v3');
  for (const k of Object.keys(DEFAULTS)) assert.equal(p[k], V3_PARAMS.includes(k) && k === 'StripGap' ? 0.3 : DEFAULTS[k], k);
});

test('v3 slides are closed, one piece, numbered face on the bed, 3.2 mm thick with their keys', async () => {
  const r = await slides({ a: { labels: ['1', '3', '5', '7', '9', '11'] }, blank: null, long: { labels: ['ABC100', 'ABC102', 'ABC104', 'ABC106', 'ABC108', 'ABC110'] } });
  for (const [k, s] of Object.entries(r)) {
    const b = bounds([s.body]);
    assert(isClosed(s.body), k); assert.equal(man(s.body).decompose().length, 1, k + ' is one piece');
    assert(Math.abs(b.lo[2]) < 1e-6 && Math.abs(b.hi[2] - 3.2) < 1e-4, k + ' z ' + b.lo[2] + ' to ' + b.hi[2]);
    if (!s.numbers) continue;
    // The numbers fill what was cut, and stay clear of the pull tab and its slits.
    assert(man(s.body).intersect(man(s.numbers)).volume() < 1e-4, k + ' numbers fit their pockets');
    const finger = wasm.Manifold.cube([5.4, 20, 5], true).translate([0, 5, 0]);
    assert(man(s.numbers).intersect(finger).volume() < 1e-9, k + ' numbers clear the tab');
  }
});

test('v3 numbers pair up across the module: 2 is under 1, and the bottom row is turned half round', async () => {
  const plan = stripPlan(normalizeConfig({ design: 'v3', modules: { count: 1 } }));
  assert.deepEqual(plan.map(s => s.bottom), [false, true]);
  const middle = async (labels, bottom, flip) => {
    const r = await slides({ a: { labels, bottom } }, { stripFlip: flip }), b = bounds([r['strip:a'].numbers]);
    return apply(stripSeats('v3')[bottom ? 1 : 0], [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, 0]);
  };
  for (const flip of [false, true]) for (let i = 0; i < 6; i++) {
    const only = [0, 1, 2, 3, 4, 5].map(k => k === i ? '7' : '');
    const top = await middle(only, false, flip), bottom = await middle(only, true, flip);
    assert(Math.abs(top[0] - bottom[0]) < 0.05, 'port ' + i + ': ' + top[0] + ' and ' + bottom[0]);
    // The same x as on the v2 strip.
    assert(Math.abs(top[0] - (F.CX + (flip ? i - 2.5 : 2.5 - i) * F.PITCH)) < 0.05, 'port ' + i);
    assert(top[1] > 12 && bottom[1] < -18, 'each slide faces out of its own side');
  }
});

const V3_FILES = ['module', 'loop-end-cap-f', 'loop-end-cap-m', 'fit-block', ...accessoriesFor('v3').map(a => a.file)];
test('every finished v3 part is there, closed, in one piece, centered, and flat on the bed', async () => {
  for (const f of V3_FILES) {
    const m = await file('v3/' + f), b = bounds([m]);
    assert(isClosed(m), f + ' is closed'); assert.equal(man(m).decompose().length, 1, f + ' is one piece');
    for (const i of [0, 1]) assert(Math.abs(b.lo[i] + b.hi[i]) < 0.01, f + ' is centered');
    assert(Math.abs(b.lo[2]) < 1e-3 && Math.abs(b.hi[2] - 17) < 1e-3, f + ' is 17 mm high');
  }
});

test('v3 Assembled view: every joint seats without overlap, holds in every other direction, and slides off its own way', async () => {
  const { END_DIRECTION, ENDS } = await import('../app/engine/assembly.mjs'), lists = partLists('v3');
  for (const end of ['tongue', 'slot']) for (const p of lists[end]) {
    if (p.key === 'none') continue;
    const plan = assemblyPlan({ main: 'module', tongue: 'none', slot: 'none', [end]: p.key }, 'v3').filter(e => e.source.file);
    assert.equal(plan.length, p.link ? 3 : 2, p.key);
    const [mod, part, next] = await Promise.all(plan.map(async e => place(man(await file(e.source.file)), e.matrix)));
    const off = end === 'tongue' ? 1 : -1;
    for (const [a, b, out] of next ? [[mod, part, off], [part, next, off]] : [[mod, part, off]]) {
      assert(a.intersect(b).volume() < 0.1, p.key + ' seats: ' + a.intersect(b).volume());
      for (const v of [[out * 0.4, 0, 0], [0, 0.4, 0], [0, -0.4, 0]]) assert(a.intersect(b.translate(v)).volume() > 1, p.key + ' holds along ' + v);
    }
    if (next) assert(mod.intersect(next).volume() < 1e-6, p.key + ': the modules stay apart');
    const d = END_DIRECTION[end];
    assert(mod.intersect(part.translate([0, 0, d * 10])).volume() < 8, p.key + ' slides along its joint');
    assert(mod.intersect(part.translate([0, 0, d * ENDS.max])).volume() < 0.01, p.key + ' comes clear');
    // Pushed past its seat it runs into the feet, harder the further it goes, well beyond the rub of sliding on.
    const past = [0.5, 1, 3].map(z => mod.intersect(part.translate([0, 0, -d * z])).volume());
    assert(past[0] > 2 && past[1] > past[0] * 1.5 && past[2] > past[1] * 2 && past[2] > 12, p.key + ' stops when seated: ' + past);
  }
});

test('v3 slides sit in the module and the fit test block without overlap, and are held in', async () => {
  const mod = place(man(await file('v3/module')), partLists('v3').main.find(p => p.key === 'module').pose);
  const r = await slides({ a: { labels: ['1', '3', '5', '7', '9', '11'] }, b: { labels: ['2', '4', '6', '8', '10', '12'], bottom: true } });
  for (const [i, k] of ['strip:a', 'strip:b'].entries()) {
    const s = place(man(r[k].body), stripSeats('v3')[i]), side = i ? -1 : 1;
    assert(mod.intersect(s).volume() < 0.05, k + ' sits: ' + mod.intersect(s).volume());
    assert(mod.intersect(s.translate([0, side * 0.6, 0])).volume() > 1, k + ' cannot fall out of the side');
    assert(mod.intersect(s.translate([0, 0, 0.8])).volume() > 0.3, k + ': the hook stops it sliding back out');
    assert(mod.intersect(s.translate([0, 0, 40])).volume() < 1e-6, k + ' comes clear');
  }
  const v = await buildView({ design: 'v3' }, 'fitTest'), block = man(v.block);
  const m = fitSlideMatrices(v.strips.length, bounds([v.block]));
  assert(block.intersect(place(man(v.strips[0]), m[0])).volume() < 0.05, 'the first fit slide sits in the block');
});

test('a whole v3 project with every part lays out on plates with the settings its strength needs', async () => {
  const accessories = Object.fromEntries(accessoriesFor('v3').map(a => [a.key, 1]));
  for (const orientation of ['portDown', 'portUp']) {
    const r = await build({ design: 'v3', modules: { count: 4, orientation }, caps: { f: 1, m: 1 }, accessories });
    assert(r.ok, JSON.stringify(r.problems));
    const items = r.plates.flatMap(p => p.entries.map(e => e.item)), named = n => items.filter(i => i.name.startsWith(n));
    assert.equal(named('Module ').length, 4);
    for (const a of accessoriesFor('v3')) assert.equal(named(a.name).length, named(a.name).filter(i => i.settings.wall_loops === '5').length, a.name);
    for (const n of ['Module 1', 'LC', 'SFP 4', 'Extension', 'Hanger F']) assert.equal(named(n)[0].settings.sparse_infill_density, '100%', n);
    assert.equal(named('End cap F')[0].settings.sparse_infill_density, '40%');
  }
});

test('v3 slides fit the spare strip slots of every case', async () => {
  const s = await slides({ a: { labels: ['1', '3', '5', '7', '9', '11'] } }), b = bounds([s['strip:a'].body]);
  const { derive } = await import('../app/engine/params.mjs'), d = derive(DEFAULTS);
  const { stripThickness } = await import('../app/engine/slide-v3.mjs'), { stripSlots } = await import('../app/engine/case.mjs'), thick = stripThickness(d, 'v3');
  assert.equal(stripThickness(d, 'v2'), d.StripMaxThick);
  assert(Math.abs(b.hi[2] - b.lo[2] - thick) < 1e-4, 'thickness ' + b.hi[2] + ' against ' + thick);
  // The standard rack is the same for both designs, so a case that is already printed takes either.
  assert.deepEqual(stripSlots(thick), stripSlots(d.StripMaxThick));
  for (const n of [0, 1, 2, 3, 4]) assert(stripSlots(thick, n).width >= thick + 0.5 - 1e-9, 'rack of ' + n);
  assert(b.hi[1] - b.lo[1] <= d.StripHeight + 0.05, 'height ' + (b.hi[1] - b.lo[1]) + ' against ' + d.StripHeight);
});
