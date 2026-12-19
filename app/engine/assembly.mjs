// What the Assembled view can show at each end of a module, and where each part sits in the design frame.
// Attachment STLs are in print position; each pose turns one into the design frame of the v2 module
// (x 156.59 to 272.24, y -18.5 to 12.5, z -14 to 3). The poses were found by matching each part's connector
// against the base end caps (overlap 0.91 to 1.00), and the SFP modules against the RJ45 module; a test checks them.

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
  { key: 'extension', name: 'Extension adapter and a module', file: 'extension-adapter', pose: pose(KEEP, [275.29, -3, -14]), link: LINK_EXTENSION },
  { key: 'none', name: 'Nothing' },
];
export const SLOT_PARTS = [
  { key: 'loopM', name: 'Loop end cap M', engine: 'capM' },
  { key: 'endCapM', name: 'End cap M', file: 'end-cap-m', pose: pose(PORT_DOWN, [156.64, -3, 3]) },
  { key: 'longCapM', name: 'Long end cap M', file: 'large-end-cap-m', pose: pose(PORT_DOWN, [147.51, -3, 3]) },
  { key: 'sfpShortM', name: 'SFP short M', file: 'sfp-short-m', pose: pose(PORT_DOWN, [147.51, -3, 3]) },
  { key: 'hangerM', name: 'Hanger M', file: 'hanger-m', pose: pose(PORT_DOWN, [147.51, -3, 3]) },
  { key: 'adapterM', name: 'Adapter M and a module', file: 'adapter-m', pose: pose(TURN_Z, [153.64, -3, -14]), link: LINK_M },
  { key: 'none', name: 'Nothing' },
];

export const DEFAULT_ASSEMBLY = Object.freeze({ main: 'module', tongue: 'loopF', slot: 'loopM' });

export function normaliseAssembly(a = {}) {
  const pick = (list, v, d) => list.some(x => x.key === v) ? v : d;
  return { main: pick(MAIN_PARTS, a?.main, DEFAULT_ASSEMBLY.main), tongue: pick(TONGUE_PARTS, a?.tongue, DEFAULT_ASSEMBLY.tongue), slot: pick(SLOT_PARTS, a?.slot, DEFAULT_ASSEMBLY.slot) };
}

export function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) out[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
  return out;
}

// What to draw. Each entry: { source, matrix } where source is
//   { engine: 'module' | 'capF' | 'capM' }, { file: '<attachment file>' } or { strips: true } (the main module's strips),
// and matrix is row-major (null for the design frame as built).
export function assemblyPlan(choice) {
  const c = normaliseAssembly(choice), out = [];
  const main = MAIN_PARTS.find(x => x.key === c.main);
  const addMain = at => {
    if (main.key === 'none') return;
    const m = main.pose ? (at ? multiply(at, main.pose) : main.pose) : at;
    out.push({ source: main.file ? { file: main.file } : { engine: 'module' }, matrix: m || null });
    if (main.strips) out.push({ source: { strips: true }, matrix: at || null });
  };
  addMain(null);
  for (const part of [TONGUE_PARTS.find(x => x.key === c.tongue), SLOT_PARTS.find(x => x.key === c.slot)]) {
    if (part.key === 'none') continue;
    out.push({ source: part.engine ? { engine: part.engine } : { file: part.file }, matrix: part.pose || null });
    if (part.link) addMain(part.link);
  }
  return out;
}
