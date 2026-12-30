// What the Assembled view can show at each end of a module, and where each part sits in the design frame.
// Attachment STLs are in print position; each pose turns one into the design frame of the v2 module
// (x 156.59 to 272.24, y -18.5 to 12.5, z -14 to 3). The poses were found by matching each part's connector
// against the base end caps (overlap 0.91 to 1.00), and the SFP modules against the RJ45 module; a test checks them.

import { accessoriesFor } from './accessories.mjs';
import { V3_POSES, V3_LINKS } from './v3-parts.mjs';
import { unitPositions } from './case.mjs';

// Row-major 4 x 4: scale each axis by s (1 or -1), then move by t.
const pose = (s, t) => [s[0], 0, 0, t[0], 0, s[1], 0, t[1], 0, 0, s[2], t[2], 0, 0, 0, 1];
const PORT_DOWN = [1, -1, -1], KEEP = [1, 1, 1], TURN_Z = [-1, -1, 1];

// Main modules. The RJ45 module comes from the engine (it follows the fit settings); the SFP modules ship as STLs.
export const MAIN_PARTS = [
  { key: 'module', name: 'RJ45 module', strips: true },
  { key: 'sfpLong', name: 'SFP long module', file: 'sfp-long', pose: pose(PORT_DOWN, [214.413, -3, 3]) },
  { key: 'sfpLcLong', name: 'SFP and LC long module', file: 'sfp-lc-long', pose: pose(PORT_DOWN, [214.413, -3, 3]) },
  { key: 'none', name: 'None' },
];

// A second module beyond a link part: the same main module, moved (and turned) to the far side of the link.
const LINK_EXTENSION = pose(KEEP, [121.7, 0, 0]);                 // F end on this module, M end on the next one
const LINK_F = pose(TURN_Z, [2 * 275.34, -6, 0]);                  // F both ends: the next module turned round
const LINK_M = pose(TURN_Z, [2 * 153.64, -6, 0]);

// The tongue end (+x) takes F parts, the slot end (-x) takes M parts.
export const TONGUE_PARTS = [
  { key: 'loopF', name: 'Loop end cap F', engine: 'capF' },
  { key: 'endCapF', name: 'End cap F', file: 'end-cap-f', pose: pose(PORT_DOWN, [272.29, -3, 3]) },
  { key: 'longCapF', name: 'Long end cap F', file: 'large-end-cap-f', pose: pose(PORT_DOWN, [281.42, -3, 3]) },
  { key: 'sfpShortF', name: 'SFP short F', file: 'sfp-short-f', pose: pose(PORT_DOWN, [281.42, -3, 3]) },
  { key: 'hangerF', name: 'Hanger F', file: 'hanger-f', pose: pose(PORT_DOWN, [281.42, -3, 3]) },
  { key: 'adapterF', name: 'Adapter F and a module', file: 'adapter-f', pose: pose(KEEP, [275.34, -3, -14]), link: LINK_F },
  { key: 'extension', name: 'Extension adapter and a module', file: 'extension-adapter', pose: pose(PORT_DOWN, [275.29, -3, 3]), link: LINK_EXTENSION },
  { key: 'none', name: 'Nothing' },
];
export const SLOT_PARTS = [
  { key: 'loopM', name: 'Loop end cap M', engine: 'capM' },
  { key: 'endCapM', name: 'End cap M', file: 'end-cap-m', pose: pose(PORT_DOWN, [156.64, -3, 3]) },
  { key: 'longCapM', name: 'Long end cap M', file: 'large-end-cap-m', pose: pose(PORT_DOWN, [147.51, -3, 3]) },
  { key: 'sfpShortM', name: 'SFP short M', file: 'sfp-short-m', pose: pose(PORT_DOWN, [147.51, -3, 3]) },
  { key: 'hangerM', name: 'Hanger M', file: 'hanger-m', pose: pose(PORT_DOWN, [147.51, -3, 3]) },
  { key: 'adapterM', name: 'Adapter M and a module', file: 'adapter-m', pose: pose([-1, 1, -1], [153.64, -3, 3]), link: LINK_M },
  { key: 'none', name: 'Nothing' },
];

// What the Assembled view shows: the module chain, a set of parts that go together, or any one attachment.
// engine: the view's meshes come from buildView; file: one attachment STL; lid: it has the lid angle control;
// slide: it has the strips-out control.
export const VIEWS = [
  { key: 'chain', name: 'Module chain', slide: true },
  { key: 'case', name: 'Case', engine: true, lid: true },
  { key: 'hingeTest', name: 'Case hinge test', engine: true, lid: true },
  { key: 'fitTest', name: 'Strip fit test', engine: true, slide: true },
  { key: 'strips', name: 'Number strips', engine: true },
  ...accessoriesFor('v2').map(a => ({ key: a.key, name: a.name, file: a.file })),
];

// lid: how far the case lid is open, in degrees (0 closed, 180 laid flat). out: how far the strips are slid out, in mm.
export const LID = Object.freeze({ min: 0, max: 180, default: 110 });
export const SLIDE = Object.freeze({ min: 0, max: 40, default: 0 });
// ends: how far the parts on each end are slid off their joints, in mm. Every joint runs along z: a part on the
// tongue end (F) comes off towards the back (-z), a part on the slot end (M) towards the port face (+z).
export const ENDS = Object.freeze({ min: 0, max: 30, default: 0 });
// clasp: how far the clasps are swung open, in degrees (0 snapped shut). A clasp must be open for the lid to open,
// so the clasps follow the lid: the Lid slider first swings them open with the lid shut, then opens the lid
// (owner request: no separate clasp slider). unlatch: how much of the slider's travel the clasps take.
export const CLASP = Object.freeze({ min: 0, max: 135, default: 0, open: 135, unlatch: 20 });
// Cross section (owner request): the Assembled view cut by a plane square to x, y or z, to see inside the parts.
// cut: where the plane sits, in percent of the shown parts' size along that axis; flip keeps the other side.
export const SECTION = Object.freeze({ axes: Object.freeze(['off', 'x', 'y', 'z']), min: 0, max: 100, default: 50 });
export const END_DIRECTION = Object.freeze({ tongue: -1, slot: 1 });
export const DEFAULT_ASSEMBLY = Object.freeze({ main: 'module', tongue: 'loopF', slot: 'loopM', view: 'chain', lid: LID.default, out: SLIDE.default, ends: ENDS.default, clasp: CLASP.default, section: 'off', cut: SECTION.default, flip: false });

// The same choices for either design. v3 adds parts that go between two modules, and every v3 part is a finished file.
const V3_BETWEEN = [
  { key: 'lc', name: 'LC fiber adapter and a module', file: 'lc-adapter' },
  { key: 'sfpFour', name: 'SFP 4-port adapter and a module', file: 'sfp-four' },
];
const V3_ENGINE = { module: 'module', loopF: 'loop-end-cap-f', loopM: 'loop-end-cap-m' };
const v3Part = p => p.key === 'none' ? p : { ...p, engine: undefined, colorKey: p.engine || p.key, file: 'v3/' + (V3_ENGINE[p.key] || p.file), pose: V3_POSES[p.key], ...(V3_LINKS[p.key] ? { link: V3_LINKS[p.key] } : {}) };
const beforeNone = (list, more) => [...list.slice(0, -1), ...more, list[list.length - 1]];
const filed = p => p.file ? { ...p, file: 'accessories/' + p.file } : p;
const LISTS = {
  v2: { main: MAIN_PARTS.map(filed), tongue: TONGUE_PARTS.map(filed), slot: SLOT_PARTS.map(filed) },
  v3: { main: MAIN_PARTS.map(v3Part), tongue: beforeNone(TONGUE_PARTS, V3_BETWEEN).map(v3Part), slot: SLOT_PARTS.map(v3Part) },
};
const viewsOf = design => [...VIEWS.filter(v => v.engine || v.key === 'chain'),
  ...accessoriesFor(design).map(a => ({ key: a.key, name: a.name, file: (design === 'v3' ? 'v3/' : 'accessories/') + a.file }))];
LISTS.v2.view = viewsOf('v2'); LISTS.v3.view = viewsOf('v3');
// { main, tongue, slot, view }: the choices of a design. File names here include the folder under parts/.
export const partLists = design => LISTS[design] || LISTS.v2;

// How a strip built for the +Y pocket sits in the design frame, and in the -Y pocket. A v2 strip is already in the design
// frame and is turned over about x for the other side. A v3 slide lies in its own frame (slide-v3.mjs) and is turned about z.
const V3_SEAT = [-1, 0, 0, 214.83, 0, 0, -1, 12.4, 0, -1, 0, 3, 0, 0, 0, 1];
const STRIP_SEATS = {
  v2: [pose(KEEP, [0, 0, 0]), pose([1, -1, -1], [0, -6, 2 * -4.55])],
  v3: [V3_SEAT, null],
};
export const stripSeats = design => STRIP_SEATS[design] || STRIP_SEATS.v2;

// A v3 slide shown with its numbers the right way up: the ones lettered for the bottom pocket are turned half round.
export const slideUpright = turned => turned ? multiply(V3_SEAT, [-1, 0, 0, 0, 0, -1, 0, 15.1, 0, 0, 1, 0, 0, 0, 0, 1]) : V3_SEAT;

export function normalizeAssembly(a = {}, design = 'v2') {
  const { main: MAIN_PARTS, tongue: TONGUE_PARTS, slot: SLOT_PARTS, view: VIEWS } = partLists(design);
  const pick = (list, v, d) => list.some(x => x.key === v) ? v : d;
  const num = (v, r) => Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(r.max, Math.max(r.min, Math.round(Number(v)))) : r.default;
  return { main: pick(MAIN_PARTS, a?.main, DEFAULT_ASSEMBLY.main), tongue: pick(TONGUE_PARTS, a?.tongue, DEFAULT_ASSEMBLY.tongue), slot: pick(SLOT_PARTS, a?.slot, DEFAULT_ASSEMBLY.slot),
    view: pick(VIEWS, a?.view, DEFAULT_ASSEMBLY.view), lid: num(a?.lid, LID), out: num(a?.out, SLIDE), ends: num(a?.ends, ENDS), clasp: num(a?.clasp, CLASP),
    section: SECTION.axes.includes(a?.section) ? a.section : 'off', cut: num(a?.cut, SECTION), flip: a?.flip === true };
}

export const translate = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
export function rotateX(deg) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1];
}
export const TURN_Z_180 = [-1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

// The case hinge, from the parts in print position. The base prints open side up with its knuckles on its high y
// edge; the lid prints top down with its knuckles on its low y edge. Both knuckle axes run along x, 4.69 mm in from
// that edge, 21 mm up on the base and 13 mm up on the lid (every size and the hinge test). Turning the lid
// 180 degrees about its axis, laid onto the base's axis, closes it; a test checks it clears the base at every angle.
export const HINGE = Object.freeze({ inset: 4.69, baseZ: 21, lidZ: 13 });
export function lidMatrix(baseBounds, lidBounds, open) {
  const by = baseBounds.hi[1] - HINGE.inset, bz = baseBounds.lo[2] + HINGE.baseZ;
  const ly = lidBounds.lo[1] + HINGE.inset, lz = lidBounds.lo[2] + HINGE.lidZ;
  return multiply(translate(0, by, bz), multiply(rotateX(180 - open), translate(0, -ly, -lz)));
}

// A rigid row-major matrix's inverse, and a point through a matrix.
export function invertRigid(m) {
  const r = [[m[0], m[4], m[8]], [m[1], m[5], m[9]], [m[2], m[6], m[10]]], t = [m[3], m[7], m[11]];
  const ti = r.map(row => -(row[0] * t[0] + row[1] * t[1] + row[2] * t[2]));
  return [r[0][0], r[0][1], r[0][2], ti[0], r[1][0], r[1][1], r[1][2], ti[1], r[2][0], r[2][1], r[2][2], ti[2], 0, 0, 0, 1];
}
export const apply = (m, p) => [0, 1, 2].map(i => m[i * 4] * p[0] + m[i * 4 + 1] * p[1] + m[i * 4 + 2] * p[2] + m[i * 4 + 3]);

// The clasps. Each clasp hinges on two posts on the lid's front edge (its round ears, at y -14.03 and z 3 in the
// clasp's print position, sit in holes 5.25 mm in from the lid's lock edge and 3 mm up in the lid's) and snaps shut
// over two pins on the base (its pins at y 4.17 go into holes 5.25 mm in from the base's lock edge, 12.79 mm up).
// Closed, the 18.2 mm between them matches the case exactly; a test checks the fit and the swing.
export const CLASP_FIT = Object.freeze({ inset: 5.25, baseZ: 12.79, lidZ: 3.0, ear: -14.03, pin: 4.17, mid: 3 });
// One clasp for each lock, at the lock positions. open: the lid's angle; angle: the clasp's.
export function claspMatrices(baseBounds, lidBounds, locks, open, angle) {
  const by = baseBounds.lo[1] + CLASP_FIT.inset, bz = baseBounds.lo[2] + CLASP_FIT.baseZ;
  const shut = lidMatrix(baseBounds, lidBounds, 0), hole = apply(shut, [0, lidBounds.hi[1] - CLASP_FIT.inset, lidBounds.lo[2] + CLASP_FIT.lidZ]);
  const swing = multiply(translate(0, hole[1], hole[2]), multiply(rotateX(-angle), translate(0, -hole[1], -hole[2])));
  const lidNow = multiply(lidMatrix(baseBounds, lidBounds, open), invertRigid(shut));
  return unitPositions(locks).map(x => multiply(lidNow, multiply(swing, multiply(translate(x, by, bz), multiply(rotateX(-90), translate(0, -CLASP_FIT.pin, -CLASP_FIT.mid))))));
}
// The clasp angle drawn: a lid that is open has its clasps open.
export const claspAngle = a => a.lid > 0 ? CLASP.open : a.clasp;
// The Lid slider runs from 0 (shut, clasps snapped) through CLASP.unlatch (clasps open, lid still shut) to
// CLASP.unlatch + LID.max (laid flat). lidSlider gives the slider position for a lid and clasp; lidFromSlider the reverse.
export const lidSlider = a => a.lid > 0 ? CLASP.unlatch + a.lid : Math.round(claspAngle(a) * CLASP.unlatch / CLASP.open);
export function lidFromSlider(t) {
  const v = Math.min(CLASP.unlatch + LID.max, Math.max(0, Math.round(Number(t) || 0)));
  return v > CLASP.unlatch ? { lid: v - CLASP.unlatch, clasp: CLASP.open } : { lid: 0, clasp: Math.round(v * CLASP.open / CLASP.unlatch) };
}

// Parts laid in a row along x in front of the case (low y), each centered on its own bounds, a gap apart.
export function rowBeside(bounds, frontY, gap = 8) {
  const widths = bounds.map(b => b.hi[0] - b.lo[0]), total = widths.reduce((a, w) => a + w, 0) + gap * Math.max(0, bounds.length - 1);
  let x = -total / 2;
  return bounds.map((b, i) => {
    const m = translate(x - b.lo[0], frontY - b.hi[1], -b.lo[2]);
    x += widths[i] + gap;
    return m;
  });
}

// The fit test block has four pockets; the strips are built in the +x pocket on the +y face. The block is the same
// turned 180 degrees about z, so the others are reached by moving along x and turning. out lifts a strip up its pocket.
export const FIT_CX = 15;
export function fitStripMatrices(n, out = 0) {
  const at = [translate(FIT_CX, 0, 0), translate(-FIT_CX, 0, 0), multiply(TURN_Z_180, translate(FIT_CX, 0, 0)), multiply(TURN_Z_180, translate(-FIT_CX, 0, 0))];
  return at.slice(0, n).map(m => multiply(m, translate(0, 0, out)));
}

// The v3 fit test block has one pocket, on its -y side in print position. The first slide sits in it, as on the module;
// the others lie in front of it. FIT_UPRIGHT stands it all the way it is used: ports up, numbers readable.
export const FIT_UPRIGHT = pose(PORT_DOWN, [0, 0, 0]);
const SLIDE_HIGH = 2.4;
export function fitSlideMatrices(n, block, out = 0) {
  const seat = multiply(V3_POSES.fitSlide, translate(0, -out, 0));
  return Array.from({ length: n }, (_, i) => i ? multiply(translate(0, block.lo[1] + 5 - 20 * i, block.hi[2] - SLIDE_HIGH), TURN_Z_180) : seat);
}

export function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) out[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
  return out;
}

// What to draw. Each entry: { source, matrix } where source is
//   { engine: 'module' | 'capF' | 'capM' }, { file: '<attachment file>' } or { strips: true } (the main module's strips),
// and matrix is row-major (null for the design frame as built). end: 'tongue' or 'slot' for a part on that end and
// anything beyond it, so the view can slide them off along the joint. colorKey: which color the part takes (colors.mjs).
export function assemblyPlan(choice, design = 'v2') {
  const { main: MAIN_PARTS, tongue: TONGUE_PARTS, slot: SLOT_PARTS } = partLists(design);
  const c = normalizeAssembly(choice, design), out = [];
  const main = MAIN_PARTS.find(x => x.key === c.main);
  const addMain = (at, end) => {
    if (main.key === 'none') return;
    const m = main.pose ? (at ? multiply(at, main.pose) : main.pose) : at;
    out.push({ source: main.file ? { file: main.file } : { engine: 'module' }, matrix: m || null, end, colorKey: main.key });
    if (main.strips) out.push({ source: { strips: true }, matrix: at || null, end });
  };
  addMain(null, null);
  for (const [end, part] of [['tongue', TONGUE_PARTS.find(x => x.key === c.tongue)], ['slot', SLOT_PARTS.find(x => x.key === c.slot)]]) {
    if (part.key === 'none') continue;
    out.push({ source: part.engine ? { engine: part.engine } : { file: part.file }, matrix: part.pose || null, end, colorKey: part.colorKey || part.engine || part.key });
    if (part.link) addMain(part.link, end);
  }
  return out;
}
STRIP_SEATS.v3[1] = multiply(pose(TURN_Z, [2 * 214.83, -6, 0]), V3_SEAT);
