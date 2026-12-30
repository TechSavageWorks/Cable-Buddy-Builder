// Turns the user's choices into parts, plates and a Bambu Studio project.

import { DEFAULTS, DESIGNS, clampParams, paramsFor, problems, derive } from './params.mjs';
import { buildParts, loadManifold, ORIENT, F } from './geometry.mjs';
import { loadFont } from './text.mjs';
import { normalize, PlateFitError, layoutPlates, checkPlates, PRINTERS } from './layout.mjs';
import { stlFiles } from './stl.mjs';
import { writeProject, loadBaseSettings } from './bambu.mjs';
import { readAsset, parseStl, transformMesh, meshVolume } from './mesh.mjs';
import { accessoriesFor, partFolder, normalizeAccessories } from './accessories.mjs';
import { stripThickness } from './slide-v3.mjs';
import { caseLayout, caseShell, stripSlots, caseFeatures, caseBaseSlots, caseLidHoldDown, dividerHoldDown, lidText, HINGES, LOCKS, TEXT_SIZE, TEXT_STYLES, STORE, UNIVERSAL_RACK } from './case.mjs';
import { DEFAULT_COLORS, normalizeColors, partColor, MAX_COLORS } from './colors.mjs';

export const DEFAULT_CONFIG = Object.freeze({
  design: 'v2',
  params: DEFAULTS,
  modules: { enabled: true, count: 4, orientation: 'portDown' },
  strips: { enabled: true, start: 1, numbering: 'oddEven', prefix: '', style: 'twoColor', blanks: 0, turn: 0, turnBottom: 0, flip: false },
  caps: { f: 1, m: 1 },
  fitTest: { enabled: true, gaps: null },
  case: { enabled: true, lanes: 3, rackSlots: UNIVERSAL_RACK, hinges: HINGES.default, locks: LOCKS.default, dividers: 0, hingeTest: false, holdDown: true, text: STORE.defaultText, textStyle: 'engraved', textSize: TEXT_SIZE.default },
  accessories: {},
  colors: DEFAULT_COLORS,
  printer: 'bambu256',
});

const STRIP_SETTINGS = { layer_height: '0.16' };
// The v3 strength checks count on these: the module solid, the connectors behind five walls.
const SOLID = { sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag' };
const V3_SETTINGS = {
  module: { wall_loops: '5', ...SOLID },
  strip: { ...STRIP_SETTINGS, wall_loops: '4', ...SOLID },
  linked: { wall_loops: '5', ...SOLID },   // attachments that carry the rest of a chain
  other: { wall_loops: '5', sparse_infill_density: '40%' },
};
const V3_LINKED = ['adapterF', 'adapterM', 'extension', 'hangerF', 'hangerM', 'lc', 'sfpFour', 'sfpLong', 'sfpLcLong'];
const CASE_SETTINGS = { wall_loops: '3', sparse_infill_density: '15%' };

// How the numbers run over each module's top and bottom strips:
// oddEven top 1 3 5, bottom 2 4 6 (most switches); evenOdd the other way round;
// inOrder top 1-6, bottom 7-12 on each module; rows the top row across every module first, then the bottom row.
export const NUMBERINGS = ['oddEven', 'evenOdd', 'inOrder', 'rows'];
// Clockwise turn of each number on the strip, in degrees: `turn` for the top strip of each module, `turnBottom` for the bottom one.
export const TURNS = [0, 90, 180, 270];

// The lid text: one line of at most 40 characters, no control characters.
const lidTextOf = v => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) : STORE.defaultText;

export function normalizeConfig(c = {}) {
  const d = DEFAULT_CONFIG, int = (v, lo, hi, def) => { v = Math.round(Number(v)); return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; };
  const turnOf = (v, def) => TURNS.includes(Number(v)) ? Number(v) : def;
  const m = { ...d.modules, ...(c.modules || {}) }, s = { ...d.strips, ...(c.strips || {}) }, k = { ...d.case, ...(c.case || {}) };
  const ft = { ...d.fitTest, ...(c.fitTest || {}) };
  const lanes = [1, 2, 3, 4, 5, 6].includes(Number(k.lanes)) ? Number(k.lanes) : d.case.lanes;
  return {
    design: DESIGNS.includes(c.design) ? c.design : d.design,
    params: clampParams(c.params || {}),
    // Each part group has its own Print tick box; the count or size is kept while it is off.
    // Settings from before the tick boxes turned a group off with 0 modules or No case.
    modules: { enabled: typeof c.modules?.enabled === 'boolean' ? c.modules.enabled : Number(m.count) !== 0,
      count: Number(m.count) >= 1 ? int(m.count, 1, 24, 4) : d.modules.count, orientation: m.orientation === 'portUp' ? 'portUp' : 'portDown' },
    strips: {
      enabled: s.enabled !== false, start: int(s.start, 0, 9999, 1), numbering: NUMBERINGS.includes(s.numbering) ? s.numbering : 'oddEven',
      prefix: String(s.prefix || '').replace(/[^0-9A-Za-z\-]/g, '').slice(0, 3), style: ['engraved', 'blank'].includes(s.style) ? s.style : 'twoColor',
      blanks: int(s.blanks, 0, 24, 0), turn: turnOf(s.turn, 0),
      // Settings from 0.1.9 had one turn for both strips.
      turnBottom: turnOf(c.strips?.turnBottom ?? s.turn, 0), flip: s.flip === true,
    },
    caps: { f: int(c.caps?.f ?? d.caps.f, 0, 12, 1), m: int(c.caps?.m ?? d.caps.m, 0, 12, 1) },
    fitTest: { enabled: ft.enabled !== false, gaps: Array.isArray(ft.gaps) && ft.gaps.length ? ft.gaps.slice(0, 4).map(Number).filter(g => g >= 0.02 && g <= 0.6) : null },
    case: { enabled: typeof c.case?.enabled === 'boolean' ? c.case.enabled : Number(k.lanes) !== 0,
      lanes,
      rackSlots: k.rackSlots === UNIVERSAL_RACK ? UNIVERSAL_RACK : int(k.rackSlots, 0, STORE.slots, d.case.rackSlots),
      hinges: int(k.hinges, HINGES.min, HINGES.max, HINGES.default), locks: int(k.locks, LOCKS.min, LOCKS.max, LOCKS.default), dividers: int(k.dividers, 0, 12, 0), hingeTest: !!k.hingeTest,
      holdDown: k.holdDown !== false, text: lidTextOf(k.text), textStyle: TEXT_STYLES.includes(k.textStyle) ? k.textStyle : 'engraved',
      textSize: Number.isFinite(Number(k.textSize)) ? Math.min(TEXT_SIZE.max, Math.max(TEXT_SIZE.min, Math.round(Number(k.textSize) * 2) / 2)) : TEXT_SIZE.default },
    accessories: normalizeAccessories(c.accessories),
    colors: normalizeColors(c.colors || c.colours || d.colors, lanes), // settings before 0.1.21 saved them as colours
    printer: PRINTERS[c.printer] ? c.printer : d.printer,
  };
}

// Settings written before the lock picker used Key snap. Only migrate persisted
// settings here so fresh builds, including the CLI, inherit the current defaults.
export function normalizeSavedConfig(c) {
  if (c?.params && c.params.StripLock == null) {
    return normalizeConfig({ ...c, params: { ...c.params, StripLock: 0 } });
  }
  return normalizeConfig(c);
}

// What is printed: a group whose Print box is off prints nothing.
export const moduleCount = cfg => cfg.modules.enabled ? cfg.modules.count : 0;
export const caseLanes = cfg => cfg.case.enabled ? cfg.case.lanes : 0;

// The fit test strips: the chosen end gap and the ones around it, from 0.05 below to 0.10 above (0.20 to 0.35 around the default 0.25).
export function fitGaps(cfg) {
  if (cfg.fitTest.gaps) return cfg.fitTest.gaps;
  const g = cfg.params.StripGap;
  return [g - 0.05, g, g + 0.05, g + 0.10].map(v => Math.round(Math.max(0.02, v) * 100) / 100);
}

// Labels for every strip, in reading order (left to right as you read the strip).
export function stripPlan(cfg) {
  const out = [], s = cfg.strips;
  const label = n => s.prefix + n;
  // Strips number the Modules count even when the modules themselves are not printed (spares, or a re-label).
  // Blank strips do not need the numbered ones: they print even with Print module strips unticked.
  const n = s.enabled ? cfg.modules.count : 0, six = [0, 1, 2, 3, 4, 5];
  // Style Blank: the two strips of every module print without numbers, followed by any extra blank strips.
  if (s.style === 'blank') {
    const total = 2 * n + s.blanks;
    for (let i = 0; i < total; i++) out.push({ key: 'blank', name: 'Strip blank' + (total > 1 ? ' ' + (i + 1) : ''), labels: null });
    return out;
  }
  for (let m = 0; m < n; m++) {
    const base = s.start + 12 * m;
    const sets = {
      oddEven: [six.map(i => base + 2 * i), six.map(i => base + 2 * i + 1)],
      evenOdd: [six.map(i => base + 2 * i + 1), six.map(i => base + 2 * i)],
      inOrder: [six.map(i => base + i), six.map(i => base + 6 + i)],
      rows: [six.map(i => s.start + 6 * m + i), six.map(i => s.start + 6 * n + 6 * m + i)],
    }[s.numbering];
    sets.forEach((nums, i) => out.push({ key: 'n' + nums.join('-'), name: 'Strip ' + label(nums[0]) + '-' + label(nums[5]), labels: nums.map(label), turn: i ? s.turnBottom : s.turn, bottom: i === 1 }));
  }
  for (let i = 0; i < s.blanks; i++) out.push({ key: 'blank', name: 'Strip blank' + (s.blanks > 1 ? ' ' + (i + 1) : ''), labels: null });
  return out;
}

// Fixed parts that ship as STL files (the case and the attachments), loaded once.
const fileCache = new Map();
async function filePart(folder, file) {
  const rel = '../../parts/' + folder + '/' + file + '.stl';
  if (!fileCache.has(rel)) fileCache.set(rel, readAsset(rel).then(b => {
    const m = parseStl(b);
    return { positions: Float64Array.from(m.vertProperties), indices: m.triVerts };
  }));
  return fileCache.get(rel);
}
const casePart = file => filePart('case', file);
// The case base, lid and divider as built for these settings (cached: each change takes about a second):
// spare strip slots that fit the strips, the chosen hinges and locks, the lid's hold-down and its top text.
const featureCache = new Map();
function cached(key, make) {
  if (!featureCache.has(key)) {
    if (featureCache.size > 12) featureCache.delete(featureCache.keys().next().value);
    featureCache.set(key, make());
  }
  return featureCache.get(key);
}
function caseParts(wasm, font, lanes, k, params, design) {
  const d = derive(params), thick = Math.round(stripThickness(d, design) * 1000) / 1000, height = Math.round(d.StripHeight * 1000) / 1000;
  const layout = caseLayout(lanes, stripSlots(thick, k.rackSlots));
  // Three fitted and three universal slots can have different widths for the same strip.
  const key = [lanes, layout.plan.count, layout.plan.width, k.hinges, k.locks].join(':');
  const shell = async kind => caseFeatures(wasm, caseShell(await casePart('shell-' + kind), layout), kind, k);
  const base = cached('base:' + key, async () => caseBaseSlots(wasm, await shell('base'), layout));
  const lidKey = 'lid:' + key + ':' + (k.holdDown ? height : 'off') + ':' + k.textStyle + ':' + k.textSize + ':' + k.text;
  const lid = cached(lidKey, async () => {
    let mesh = await shell('lid');
    if (k.holdDown) mesh = caseLidHoldDown(wasm, mesh, await base, layout, height);
    return lidText(wasm, font, mesh, layout, { text: k.text, style: k.textStyle, size: k.textSize });
  });
  const divider = cached('divider:' + k.holdDown, async () => k.holdDown ? dividerHoldDown(wasm, await casePart('lane-divider')) : casePart('lane-divider'));
  return Promise.all([base, lid, divider]).then(([base, lid, divider]) => ({ base, lid: lid.body, lidInlay: lid.inlay, divider }));
}

let shared = null;
async function engine() {
  if (!shared) shared = Promise.all([loadManifold(), loadFont(), loadBaseSettings()]).then(([wasm, font, base]) => ({ wasm, font, base }));
  return shared;
}

// Build the parts in the design frame (for the 3D preview) and, unless previewOnly, the plates and the project.
export async function build(input, { previewOnly = false, stlOnly = false, onProgress = () => {} } = {}) {
  const cfg = normalizeConfig(input), v3 = cfg.design === 'v3', params = paramsFor(cfg.params, cfg.design), errs = problems(params);
  if (errs.length) return { ok: false, config: cfg, problems: errs };
  const { wasm, font, base } = await engine();
  const plan = stripPlan(cfg), gaps = cfg.fitTest.enabled ? fitGaps(cfg) : null;

  onProgress('Building the parts');
  // The preview only needs one strip for each side of the first module.
  const strips = {};
  for (const s of previewOnly ? plan.slice(0, 2) : plan) if (!(s.key in strips)) strips[s.key] = { labels: s.labels, turn: s.turn || 0, bottom: s.bottom };
  if (previewOnly && !plan.length) strips.preview = null;
  const parts = await buildParts(wasm, font, params, {
    v3, module: previewOnly || (moduleCount(cfg) > 0 && cfg.modules.orientation === 'portDown'),
    moduleSupported: moduleCount(cfg) > 0 && !previewOnly && cfg.modules.orientation === 'portUp',
    strips, stripFlip: cfg.strips.flip, capF: cfg.caps.f > 0 || previewOnly, capM: cfg.caps.m > 0 || previewOnly, fitTest: previewOnly ? null : gaps, bare: previewOnly,
  });

  // The finished v3 parts, in print position, port side down. The Assembled view loads them itself.
  if (v3 && !previewOnly) {
    if (moduleCount(cfg)) parts.module = await filePart('v3', 'module');
    if (cfg.caps.f) parts.capF = await filePart('v3', 'loop-end-cap-f');
    if (cfg.caps.m) parts.capM = await filePart('v3', 'loop-end-cap-m');
    if (gaps) parts.fitBlock = await filePart('v3', 'fit-block');
  }

  const result = { ok: true, config: cfg, parts, plan, gaps };
  if (previewOnly) return result;

  onProgress(stlOnly ? 'Preparing the STL files' : 'Laying out the plates');
  const C = { body: 1, strip: 2, numbers: 3 };
  // v3 parts are already in print position.
  const orient = (mesh, R) => v3 ? mesh : transformMesh(mesh, R);
  const settings = kind => v3 ? V3_SETTINGS[kind] : kind === 'strip' ? STRIP_SETTINGS : {};
  const groups = [];
  if (gaps) {
    const items = [{ name: 'Fit test block', extruder: C.body, settings: settings('module'), parts: [{ name: 'Block', colorKey: 'fitBlock', mesh: orient(parts.fitBlock, ORIENT.portDown) }] }];
    for (const s of parts.fitStrips) items.push({ name: 'Fit test strip ' + s.gap.toFixed(2), extruder: C.body, settings: settings('strip'), parts: [{ name: 'Strip', colorKey: 'fitStrip', mesh: orient(s, ORIENT.faceDown) }] });
    groups.push({ title: 'Strip fit test - print first', items });
  }
  if (moduleCount(cfg)) {
    const up = cfg.modules.orientation === 'portUp';
    const mesh = v3 ? (up ? transformMesh(parts.module, ORIENT.portDown) : parts.module) : up ? orient(parts.moduleSupported, ORIENT.backDown) : orient(parts.module, ORIENT.portDown);
    groups.push({
      title: up ? (v3 ? 'Modules - port side up' : 'Modules - port side up, snap-off supports') : 'Modules - port side down',
      items: Array.from({ length: moduleCount(cfg) }, (_, i) => ({ name: 'Module ' + (i + 1), extruder: C.body, settings: settings('module'), parts: [{ name: 'Module', colorKey: 'module', mesh }] })),
    });
  }
  if (plan.length) {
    const two = cfg.strips.style === 'twoColor';
    const items = plan.map(s => {
      const p = parts['strip:' + s.key], ps = [{ name: 'Strip', colorKey: s.labels ? 'strip' : 'blank', mesh: orient(p.body, ORIENT.faceDown) }];
      if (p.numbers && two) ps.push({ name: 'Numbers', colorKey: 'numbers', mesh: orient(p.numbers, ORIENT.faceDown) });
      return { name: s.name, extruder: C.strip, settings: settings('strip'), parts: ps };
    });
    groups.push({ title: plan.every(x => !x.labels) ? 'Blank strips' : two ? 'Number strips - 2 color' : 'Number strips - 1 color', items });
  }
  // Loop end caps go with the other end caps and attachments.
  const extras = [];
  {
    const items = extras;
    for (let i = 0; i < cfg.caps.f; i++) items.push({ name: 'Loop End Cap F' + (cfg.caps.f > 1 ? ' ' + (i + 1) : ''), extruder: C.body, settings: settings('other'), parts: [{ name: 'Cap', colorKey: 'capF', mesh: orient(parts.capF, ORIENT.backDown) }] });
    for (let i = 0; i < cfg.caps.m; i++) items.push({ name: 'Loop End Cap M' + (cfg.caps.m > 1 ? ' ' + (i + 1) : ''), extruder: C.body, settings: settings('other'), parts: [{ name: 'Cap', colorKey: 'capM', mesh: orient(parts.capM, ORIENT.backDown) }] });
  }
  const k = cfg.case;
  const lanes = caseLanes(cfg);
  const cp = lanes ? await caseParts(wasm, font, lanes, k, params, cfg.design) : null;
  const filed = async file => /^hinge-test/.test(file) ? casePart(file) : file === 'clasp' ? casePart(file) : cp.divider;
  const caseItem = async (file, name, colorKey) => ({ name, extruder: C.body, settings: {}, parts: [{ name: name.replace(/^Case /, ''), colorKey, mesh: await filed(file) }] });
  if (lanes) {
    const baseItem = { name: 'Case ' + lanes + '-Lane Base', extruder: C.body, settings: CASE_SETTINGS, parts: [{ name: 'Base', colorKey: 'caseBase', mesh: cp.base }] };
    const lidParts = [{ name: 'Lid', colorKey: 'caseLid', mesh: cp.lid }];
    if (cp.lidInlay) lidParts.push({ name: 'Lid text', colorKey: 'caseText', mesh: cp.lidInlay });
    const lidItem = { name: 'Case ' + lanes + '-Lane Lid', extruder: C.body, settings: CASE_SETTINGS, parts: lidParts };
    if (lanes <= 2) groups.push({ title: 'Case ' + lanes + '-lane - base and lid', items: [baseItem, lidItem] });
    else {
      groups.push({ title: 'Case ' + lanes + '-lane base', items: [baseItem] });
      groups.push({ title: 'Case ' + lanes + '-lane lid', items: [lidItem] });
    }
  }
  const clasps = lanes ? k.locks : 0;   // one clasp for each lock, and dividers, only with a case
  if (clasps) { const it = await caseItem('clasp', 'Case Clasp', 'clasp'); groups.push({ title: 'Case clasps', items: Array.from({ length: clasps }, (_, i) => ({ ...it, name: 'Clasp ' + (i + 1) })) }); }
  if (lanes && k.dividers) { const it = await caseItem('lane-divider', 'Case Lane Divider', 'divider'); groups.push({ title: 'Case lane dividers', items: Array.from({ length: k.dividers }, (_, i) => ({ ...it, name: 'Lane Divider ' + (i + 1) })) }); }
  if (k.hingeTest) groups.push({ title: 'Case hinge test', items: [await caseItem('hinge-test-base', 'Hinge Test Base', 'hingeTest'), await caseItem('hinge-test-lid', 'Hinge Test Lid', 'hingeTest')] });
  for (const a of accessoriesFor(cfg.design)) {
    const n = cfg.accessories[a.key];
    if (!n) continue;
    const mesh = await filePart(partFolder(cfg.design), a.file);
    for (let i = 0; i < n; i++) extras.push({ name: a.name + (n > 1 ? ' ' + (i + 1) : ''), extruder: C.body, settings: settings(V3_LINKED.includes(a.key) ? 'linked' : 'other'), parts: [{ name: a.name, colorKey: a.key, mesh }] });
  }
  if (extras.length) groups.push({ title: 'Attachments', items: extras, sort: true });
  if (!groups.length) return { ...result, ok: false, problems: [{ key: null, message: 'Choose at least one part to print.' }] };

  // STL is printer independent. Keep each object's parts aligned, even when the whole object
  // or its prime tower would not fit the selected 3MF printer profile.
  if (stlOnly) {
    const entries = groups.flatMap(g => g.items.map(item => normalize(item)));
    return { ...result, files: stlFiles([{ entries }]) };
  }

  // One filament for each different color. The three colors the app always had keep slots 1 to 3, so a project
  // with only those is laid out as before; any other color gets the next slot. A plate with more than one color
  // keeps room for the prime tower.
  const palette = [cfg.colors.body, cfg.colors.strip, cfg.colors.numbers];
  const slot = key => { const v = partColor(cfg.colors, key); if (!palette.includes(v)) palette.push(v); return palette.indexOf(v) + 1; };
  for (const g of groups) {
    for (const it of g.items) { for (const q of it.parts) q.extruder = slot(q.colorKey); it.extruder = it.parts[0].extruder; }
    g.multiColor = new Set(g.items.flatMap(it => it.parts.map(q => q.extruder))).size > 1;
  }
  if (palette.length > MAX_COLORS) return { ...result, ok: false, problems: [{ key: null, message: 'This uses ' + palette.length + ' colors; Bambu Studio takes up to ' + MAX_COLORS + '. Give some parts the same color.' }] };

  const printer = PRINTERS[cfg.printer];
  let plates;
  try { plates = layoutPlates(groups, printer); }
  catch (error) {
    if (!(error instanceof PlateFitError)) throw error;
    return { ...result, ok: false, problems: [{ key: null, message: error.message }] };
  }
  const issues = checkPlates(plates, printer);
  if (issues.length) return { ...result, ok: false, problems: issues.map(message => ({ key: null, message })) };

  onProgress('Writing the 3MF');
  const bytes = writeProject({ plates, colors: palette, base, bed: printer.bed, title: 'Cable Buddy', description: 'Made with Cable Buddy Builder.' });
  const summary = plates.map((p, i) => ({ plate: i + 1, title: p.title, parts: p.entries.map(e => e.item.name) }));
  const volume = plates.reduce((a, p) => a + p.entries.reduce((b, e) => b + e.item.parts.reduce((c, q) => c + meshVolume(q.mesh), 0), 0), 0);
  return { ...result, plates, bytes, summary, solidVolume: volume, palette };
}

// The meshes one Assembled view shows, in their own frames (not laid out on plates). It ignores the Print
// tick boxes, so any part can be looked at before it is chosen to print.
//   case:      { base, lid, clasp, divider, clasps, dividers } in print position (the lid's hinge band at its low y)
//   hingeTest: { base, lid } in print position
//   fitTest:   { block, strips: [{ gap, positions, indices }] } in the design frame
//   strips:    { strips: [{ name, body, numbers }] } in the design frame, every strip the settings would print
export async function buildView(input, view) {
  const cfg = normalizeConfig(input), v3 = cfg.design === 'v3', params = paramsFor(cfg.params, cfg.design), errs = problems(params);
  if (errs.length) return { ok: false, problems: errs };
  const { wasm, font } = await engine();
  const k = cfg.case;
  if (view === 'case') {
    const cp = await caseParts(wasm, font, k.lanes, k, params, cfg.design);
    return { ok: true, base: cp.base, lid: cp.lid, lidInlay: cp.lidInlay, clasp: await casePart('clasp'), divider: cp.divider, clasps: k.locks, dividers: k.dividers };
  }
  if (view === 'hingeTest') return { ok: true, base: await casePart('hinge-test-base'), lid: await casePart('hinge-test-lid') };
  if (view === 'fitTest') {
    const parts = await buildParts(wasm, font, params, { v3, fitTest: fitGaps(cfg) });
    return { ok: true, block: v3 ? await filePart('v3', 'fit-block') : parts.fitBlock, strips: parts.fitStrips };
  }
  if (view === 'strips') {
    const plan = stripPlan({ ...cfg, strips: { ...cfg.strips, enabled: true } }), strips = {};
    for (const s of plan) if (!(s.key in strips)) strips[s.key] = { labels: s.labels, turn: s.turn || 0, bottom: s.bottom };
    const parts = await buildParts(wasm, font, params, { v3, strips, stripFlip: cfg.strips.flip });
    const two = cfg.strips.style === 'twoColor';
    return { ok: true, strips: plan.map(s => ({ name: s.name, blank: !s.labels, bottom: !!s.bottom, body: parts['strip:' + s.key].body, numbers: two ? parts['strip:' + s.key].numbers : null })) };
  }
  return { ok: false, problems: [{ key: null, message: 'There is no view called ' + view + '.' }] };
}

export { derive, F };
