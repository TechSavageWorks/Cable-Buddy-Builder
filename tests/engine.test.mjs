// Engine tests: settings, the Bambu rules the 3MF depends on, every shipped part, a full project and the attachments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { unzipSync, strFromU8 } from 'fflate';
import { PARAMS, DEFAULTS, clampParams, problems, derive } from '../app/engine/params.mjs';
import { build, normaliseConfig, stripPlan, fitGaps } from '../app/engine/build.mjs';
import { flushVolume, columns } from '../app/engine/bambu.mjs';
import { ACCESSORIES, normaliseAccessories } from '../app/engine/accessories.mjs';
import { readAsset, parseStl, isClosed, meshVolume, bounds } from '../app/engine/mesh.mjs';
import { checkPlates, PRINTERS } from '../app/engine/layout.mjs';

const plain = m => ({ positions: Float64Array.from(m.vertProperties), indices: m.triVerts });

test('every default is inside its range and gives no problems', () => {
  for (const p of PARAMS) assert(p.def >= p.min && p.def <= p.max, p.key);
  assert.deepEqual(problems(clampParams({})), []);
  assert.deepEqual(clampParams({ StripGap: 9, LoopHole: 'x' }).StripGap, 0.40);
  assert.equal(clampParams({ LoopHole: 'x' }).LoopHole, DEFAULTS.LoopHole);
});

test('settings that cannot work are reported against the right setting', () => {
  const keys = p => problems(clampParams(p)).map(x => x.key);
  assert(keys({ BumpLength: 6, DetentLength: 6 }).includes('BumpLength'));
  assert(keys({ StripEngrave: 1.0, StripThick: 1.2 }).includes('StripEngrave'));
  assert(keys({ LoopHole: 20, LoopWidth: 22 }).includes('LoopHole'));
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
  const cfg = normaliseConfig({ modules: { count: 2 }, strips: { prefix: 'A', start: 13 } });
  assert.deepEqual(stripPlan(cfg).map(s => s.name), ['Strip A13-A23', 'Strip A14-A24', 'Strip A25-A35', 'Strip A26-A36']);
  assert.deepEqual(fitGaps(cfg), [0.1, 0.15, 0.2, 0.25]);
});

test('every shipped part file is a closed mesh', async () => {
  const files = ['base/module-x12', 'base/end-cap-f', 'base/end-cap-m',
    ...['2', '3', '4', '6'].flatMap(n => [`case/${n}-lane-base`, `case/${n}-lane-lid`]),
    'case/clasp', 'case/hinge-test-base', 'case/hinge-test-lid', 'case/lane-divider',
    ...ACCESSORIES.map(a => 'accessories/' + a.file)];
  for (const f of files) {
    const m = plain(parseStl(await readAsset('../../parts/' + f + '.stl')));
    assert(isClosed(m), f + ' is not closed');
    assert(meshVolume(m) > 100, f + ' has no volume');
  }
});

test('attachments sit on the bed, centred, in their print position', async () => {
  for (const a of ACCESSORIES) {
    const m = plain(parseStl(await readAsset('../../parts/accessories/' + a.file + '.stl')));
    const b = bounds([m]);
    assert(Math.abs(b.lo[2]) < 1e-3, a.file + ' is not on the bed');
    assert(Math.abs(b.lo[0] + b.hi[0]) < 1e-3 && Math.abs(b.lo[1] + b.hi[1]) < 1e-3, a.file + ' is not centred');
  }
  assert.deepEqual(normaliseAccessories({ endCapF: 99, hangerM: -3, lc: '2' }).endCapF, 12);
  assert.equal(normaliseAccessories({ hangerM: -3 }).hangerM, 0);
  assert.equal(normaliseAccessories({ lc: '2' }).lc, 2);
});

test('the default project builds, lays out cleanly and writes a complete 3MF', async () => {
  const r = await build({});
  assert(r.ok, JSON.stringify(r.problems));
  assert.deepEqual(r.plates.map(p => p.title), ['Strip fit test - print first', 'Modules - port side down', 'Number strips - 2 colour',
    'Loop end caps', 'Case 3-lane base', 'Case 3-lane lid', 'Case clasps']);
  assert.deepEqual(checkPlates(r.plates, PRINTERS.bambu256), []);
  for (const p of r.plates) for (const e of p.entries) for (const q of e.item.parts) assert(isClosed(q.mesh), p.title + ' / ' + e.item.name);
  const z = unzipSync(r.bytes);
  for (const f of ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model', '3D/_rels/3dmodel.model.rels', 'Metadata/project_settings.config', 'Metadata/model_settings.config', 'Metadata/slice_info.config'])
    assert(z[f], 'missing ' + f);
  const settings = JSON.parse(strFromU8(z['Metadata/project_settings.config']));
  assert.deepEqual(settings.filament_colour, ['#5E43B7', '#FFFFFF', '#000000']);
  assert.deepEqual(settings.flush_volumes_matrix, ['0', '540', '135', '201', '0', '143', '393', '623', '0']);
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
