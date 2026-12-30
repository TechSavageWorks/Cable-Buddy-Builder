// Cable Buddy parts, built the way the Fusion scripts build them, in the design frame of the user's
// v1 assembly: module from x 156.59 to 272.24, back at z -14, port face at z 3, center line y -3.
// Sources: fusion/CableBuddy_Module.py, CableBuddy_Strips.py, CableBuddy_LoopCaps.py and
// source/tongue_cut.py, fit_batch.py, loop_batch.py in the Cable Buddy v2 folder.

import { derive, stripLock } from './params.mjs';
import { readAsset, parseStl } from './mesh.mjs';
import { labelOutline } from './text.mjs';
import { V3, FINGER_HALF, slideBlank, slideNumbers, slideHalves } from './slide-v3.mjs';

export const F = Object.freeze({
  CX: 214.83, PITCH: 18.25, BACK_Z: -14, MODULE_H: 17, Y0: -3, ZC: -4.55,
  SURFACES: [[12.5, 1], [-18.5, -1]], OVERSHOOT: 0.5, POCKET_CUT: 15.5, SLOT_Z0: -14.5,
  MODULE_PITCH: 112.6, CAP_F_FACE: 275.3396, CAP_M_FACE: 266.2396,
  LOOP_OVERLAP: 0.6, LOOP_BRACE: 3.0, LOOP_CHAMFER_TOP: 0.6, LOOP_CHAMFER_BOTTOM: 0.4,
  // Below cap M's outer wall the plain end cap leaves the Velcro strap a way out round the bar under the tongue
  // (x face to face + 0.97, y -10.5 to 4.45, z -14 to -10.78). A loop cap hangs the chain instead, so the owner
  // had it closed (2026-12-19): the loop tab fills it up to the bar and the wall.
  STRAP_FILL: { reach: 1.1, half: 7.7, top: -10.6 },
});

// The 45 degree cut under the middle of every connector tongue (tongue_cut.py). Fixed: every part keeps the same connector.
const TONGUE = { quad: [[269.5396, -9.7], [273.5, -5.7396], [273.5, -11.8], [269.5396, -11.8]], y0: -10.5, y1: 4.5 };
const SUPPORT = { x0: 270.0, x1: 272.0, inner: 7.6, top: -9.0, bar: 1.0 };

let wasmPromise = null;
export function loadManifold() {
  if (!wasmPromise) wasmPromise = import('../../node_modules/manifold-3d/manifold.js').then(async m => {
    const wasm = await m.default();
    wasm.setup();
    return wasm;
  });
  return wasmPromise;
}

const baseCache = new Map();
async function baseMesh(wasm, file) {
  if (!baseCache.has(file)) {
    baseCache.set(file, readAsset('../../parts/base/' + file).then(bytes => {
      const m = parseStl(bytes);
      const mesh = new wasm.Mesh({ numProp: 3, vertProperties: m.vertProperties, triVerts: m.triVerts });
      mesh.merge();
      return mesh;
    }));
  }
  return new wasm.Manifold(await baseCache.get(file));
}

// Tracks every WASM object made during a build so one call frees them all.
export class Scope {
  constructor(wasm) { this.w = wasm; this.items = []; }
  keep(m) { this.items.push(m); return m; }
  free(except = []) { for (const m of this.items) if (!except.includes(m)) try { m.delete(); } catch { /* already freed */ } this.items = []; }
}

const ccw = poly => {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a < 0 ? poly.slice().reverse() : poly;
};

// Column-major Mat4 from rows R (proper rotation) and offset t.
export const mat4 = (R, t) => [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, t[0], t[1], t[2], 1];

export function tools(S) {
  const { Manifold, CrossSection } = S.w;
  const k = m => S.keep(m);
  const section = contours => k(new CrossSection(contours));
  return {
    k,
    w: S.w,
    // polygon in (x, y), from z0 up by h
    prismXY: (poly, z0, h) => k(k(section([ccw(poly)])).extrude(h).translate([0, 0, z0])),
    // polygon in (y, z), from x0 along +x by len
    prismYZ: (poly, x0, len) => k(section([ccw(poly)]).extrude(len).transform(mat4([[0, 0, 1], [1, 0, 0], [0, 1, 0]], [x0, 0, 0]))),
    // polygon in (x, z), from y1 back along -y by len
    prismXZ: (poly, y1, len) => k(section([ccw(poly)]).extrude(len).transform(mat4([[1, 0, 0], [0, 0, -1], [0, 1, 0]], [0, y1, 0]))),
    box: (x0, y0, z0, dx, dy, dz) => k(Manifold.cube([dx, dy, dz]).translate([x0, y0, z0])),
    union: list => k(Manifold.union(list)),
    cyl: (h, r0, r1, at) => k(Manifold.cylinder(h, r0, r1, 128).translate(at)),
    section,
  };
}

function tongueCut(T) { return T.prismXZ(TONGUE.quad, TONGUE.y1, TONGUE.y1 - TONGUE.y0); }

function tongueSupport(T, wall, dx = 0) {
  const s = SUPPORT, h = s.top - F.BACK_Z, len = s.x1 - s.x0;
  return T.union([
    T.box(s.x0 + dx, F.Y0 + s.inner, F.BACK_Z, len, wall, h),
    T.box(s.x0 + dx, F.Y0 - s.inner - wall, F.BACK_Z, len, wall, h),
    T.box(s.x1 - wall + dx, F.Y0 - s.inner - wall, F.BACK_Z, wall, 2 * (s.inner + wall), s.bar),
  ]);
}

// ---------------------------------------------------------------- module (CableBuddy_Module.py)
// The original X12 still has its numbers engraved 0.5 mm into both sides. Fill only the
// two lettering bands before machining the pockets. Otherwise the 2 of 12 leaves two
// bites in the even-side dovetail, and a short custom pocket exposes more old digits.
function unnumberedModule(T, stock) {
  return T.union([stock, ...F.SURFACES.map(([y, s]) =>
    T.box(163, Math.min(y, y - s * 0.65), -9.6, 100.25, 0.65, 8.7))]);
}

function moduleCuts(T, d) {
  const cuts = [], L = d.PocketLength, slope = d.DovetailSlope, depth = d.PocketDepth, zf = F.BACK_Z + d.PocketFloor;
  for (const [surface, s] of F.SURFACES) {
    const yb = surface - s * depth, yo = surface + s * F.OVERSHOOT, run = slope * (depth + F.OVERSHOOT);
    cuts.push(T.prismXY([[F.CX - L / 2, yb], [F.CX + L / 2, yb], [F.CX + L / 2 - run, yo], [F.CX - L / 2 + run, yo]], zf, F.POCKET_CUT));
    const yc = surface - s * 0.5;
    cuts.push(T.box(F.CX - d.PushSlotLength / 2, yc - d.PushSlotWidth / 2, F.SLOT_Z0, d.PushSlotLength, d.PushSlotWidth,
      d.PocketFloor + (F.BACK_Z - F.SLOT_Z0) + 0.1));
    const dd = d.DetentDepth, keys = keyOffsets(d), center = keys.includes(0), snap = lockOf(d) === 'snap';
    if (hasLatch(d) && center) cuts.push(latchCuts(T, d, F.CX, yb, s, F.ZC));
    if (!center && snap) cuts.push(T.prismYZ([[yb + s * 0.1, F.ZC - (dd + 0.1)], [yb + s * 0.1, F.ZC + dd + 0.1], [yb - s * dd, F.ZC]],
      F.CX - d.DetentLength / 2, d.DetentLength));
    for (const k of keys) cuts.push(keyChannel(T, d, F.CX + k * F.PITCH, yb, s, F.ZC, zf + F.POCKET_CUT, k === 0 && snap));
    const leg = depth + F.OVERSHOOT - d.PocketLipFlat, yc2 = surface + s * F.OVERSHOOT, yi = yc2 - s * leg;
    const lipLen = L - 2 * slope * depth;
    cuts.push(T.prismYZ([[yi, zf], [yc2, zf], [yc2, zf - leg]], F.CX - lipLen / 2, lipLen));
  }
  cuts.push(tongueCut(T));
  return T.union(cuts);
}

// ---------------------------------------------------------------- center keys
// Dovetail keys on the strip back slide down channels in the pocket wall and hold the strip in at the middle.
// Keys sit behind the walls between ports (x = cx + k * PITCH). Behind the middle wall the module is hollow
// from about z -9.5 and 1 mm back, so a key stops at KeyLength (at most 8.5) round the strip center.
export function keyOffsets(d) {
  return [[], [0], [-1, 1], [-2, 0, 2]][Math.round(d.KeyCount)] || [];
}
// A key on a strip whose back is at yb (+Y frame: the key points to -y), centered at (xc, zc).
function stripKey(T, d, xc, yb, zc, bump) {
  const s = d.DovetailSlope, kd = d.KeyDepth, hw = t => d.KeyWidth / 2 + s * t;
  const kb = zc - d.KeyLength / 2, kt = zc + d.KeyLength / 2;
  let key = T.prismXY([[xc - hw(-0.05), yb + 0.05], [xc + hw(-0.05), yb + 0.05], [xc + hw(kd), yb - kd], [xc - hw(kd), yb - kd]], kb, kt - kb);
  if (bump) {
    // The key holds the strip within about 0.26 mm of the wall, so this bump must ride over the channel back inside that play.
    const bh = d.KeyBump, yk = yb - kd;
    if (bh > 0) key = T.k(key.add(T.prismYZ([[yk + 0.05, zc - (bh + 0.05)], [yk + 0.05, zc + bh + 0.05], [yk - bh, zc]], xc - d.BumpLength / 2, d.BumpLength)));
  }
  const x0 = xc - 10, ends = T.union([
    T.prismYZ([[yb + 1, kb - 1], [yb - 4, kb + 4], [yb - 4, kb - 1]], x0, 20),
    T.prismYZ([[yb + 1, kt + 1], [yb - 4, kt - 4], [yb - 4, kt + 1]], x0, 20),
  ]);
  return T.k(key.subtract(ends));
}
// The channel for that key in a pocket whose back wall is at yw, facing s (+1: the pocket opens to +y).
// t is the distance behind the wall; the strip back is StripBackGap in front of it.
function keyChannel(T, d, xc, yw, s, zc, ztop, groove) {
  const sl = d.DovetailSlope, bg = d.StripBackGap, g = d.KeyGap, kd = d.KeyDepth;
  const tc = kd - bg + g, hw = t => d.KeyWidth / 2 + sl * (t + bg) + g * d.SlopeK, y = t => yw - s * t;
  const kb = zc - d.KeyLength / 2, zb = kb - g * Math.SQRT2;   // the 45 degree end runs z = zb + (t + bg)
  let cut = T.prismXY([[xc - hw(-0.5), y(-0.5)], [xc + hw(-0.5), y(-0.5)], [xc + hw(tc), y(tc)], [xc - hw(tc), y(tc)]], zb - 3, ztop - zb + 3);
  const lo = zb + (-1 + bg), hi = zb + (tc + 2 + bg);
  cut = T.k(cut.subtract(T.prismYZ([[y(-1), lo], [y(tc + 2), hi], [y(tc + 2), zb - 5], [y(-1), zb - 5]], xc - 10, 20)));
  if (groove && d.KeyBump > 0) cut = T.union([cut, ...snapTrack(T, d, xc, y, tc, zc, ztop)]);
  return cut;
}
// The track the middle key's snap bump runs in. The bump stands out past the key play, so on a plain channel
// back it rubbed the whole way down and the strip either jammed (a tall bump) or did not catch (a short one;
// owner's prints). The channel back is cut away behind the bump's path so it slides down free, leaving one short
// catch: a lip just above the seated bump, with a long gentle ramp on top to push past and a 45 degree face
// under it that holds the strip down. The lip stands at the old channel back, so the click is as before.
export const SNAP_TRACK = Object.freeze({ clear: 0.25, lipFlat: 0.8, ramp: 2.5 });
function snapTrack(T, d, xc, y, tc, zc, ztop) {
  const c = SNAP_TRACK.clear, bh = d.KeyBump, kb = d.KeyDepth - d.StripBackGap;   // kb: the key back, behind the wall
  const tr = kb + bh + c, t0 = tc - 0.1, len = d.BumpLength + 2 * 0.3, x0 = xc - len / 2;
  const P = pts => T.prismYZ(pts.map(([t, z]) => [y(t), z]), x0, len);
  // The seat: 45 degree faces round the bump's own 45 degree faces, c clear.
  const lo = zc - 0.1, hi = zc + 0.1, lipLo = hi + (tr - t0), lipHi = lipLo + SNAP_TRACK.lipFlat;
  return [
    P([[t0, lo - (tr - t0)], [tr, lo], [tr, hi], [t0, lipLo]]),
    P([[t0, lipHi], [tr, lipHi + SNAP_TRACK.ramp * (tr - t0)], [tr, ztop + 1], [t0, ztop + 1]]),
  ];
}

// ---------------------------------------------------------------- strip locks
// How a strip is held down in its pocket (StripLock): 0 the snap bump (on the middle key, or on the strip back
// without one), 1 the dovetail keys alone (no snap bump, nothing at the floor; owner replaced the 0.1.25 Wedge seat
// with it), 2 a spring latch.
export const LOCKS = ['snap', 'key', 'hook'];
export const lockOf = d => LOCKS[stripLock(d)];
export const hasLatch = d => stripLock(d) === 2;

// Spring latch (owner: a bridge spring, centered, in the dovetail the center key slides down, so the dovetail
// holds the strip in and the spring in it holds the strip down). A ridge at the strip's mid-height, on the back of
// the center key channel, clicks into a notch in the key back, so a strip turned over or end for end fits the same.
// The ridge stands on a spring beam that runs across the channel, along x, and is held at both ends: a window is cut
// behind the strip at mid-height, LATCH.span wide, and the beam is left standing in it, with a slit above and below
// and a gap behind. Modules and the fit block print with z upright, so the beam lies in the layers and bends within
// them. The 0.1.29 beam ran up and down the channel, held at the top and the bottom; it bent across the layer lines
// and split between layers (owner's prints: weak, broke inward). Every slit and gap is at least 0.6 mm, one and a
// half lines of a 0.4 nozzle, and the beam is two lines thick. The upper and lower edges of both the opening
// and the beam slope at 45 degrees. Behind the middle wall the solid between the ports runs from 5.85 mm left of
// the key to 5.15 mm right of it, so 8.6 mm leaves wall at both ends of the beam.
export const LATCH = Object.freeze({ beam: 0.8, span: 8.6, height: 2.4, slit: 0.6, gap: 0.6, width: 2.5, clear: 0.15, flat: 0.4, slope: 1.5 });
// The latch in the channel of the center key at xc in a pocket wall at yw (s +1: the pocket opens to +y).
// t runs behind the wall; the key back is at KeyDepth - StripBackGap, the channel back (the beam's face) KeyGap
// behind it.
function latchDims(d) {
  const L = LATCH, tk = d.KeyDepth - d.StripBackGap, tc = tk + d.KeyGap;
  return { tk, tc, back: tc + L.beam + L.gap };
}
function latchCuts(T, d, xc, yw, s, zc) {
  const L = LATCH, { tc, back } = latchDims(d);
  // Measure the slit perpendicular to its slope. The mid-thickness height preserves
  // the spring's cross-sectional area, and the ridge still meets the existing key.
  const ramp = (front, rear, gap) => {
    const half = t => L.height / 2 + L.beam / 2 + tc - t + gap * Math.SQRT2;
    return T.prismYZ([[front, -1], [rear, -1], [rear, 1], [front, 1]]
      .map(([t, side]) => [yw - s * t, zc + side * half(t)]), xc - L.span / 2, L.span);
  };
  return T.k(ramp(-0.1, back, L.slit).subtract(ramp(tc, tc + L.beam, 0)));
}
// The ridge on the beam: it stands KeyGap + LatchCatch out of the channel back, LatchCatch into the key.
function latchRidge(T, d, xc, yw, s, zc, zf) {
  const L = LATCH, { tc } = latchDims(d), h = d.KeyGap + d.LatchCatch, k = L.slope, f = L.flat / 2, w = L.width - 0.1;
  return T.prismYZ([[tc + 0.05, zc - f - k * (h + 0.05)], [tc - h, zc - f], [tc - h, zc + f], [tc + 0.05, zc + f + k * (h + 0.05)]].map(([t, z]) => [yw - s * t, z]), xc - w / 2, w);
}
// The notch in the key back the ridge clicks into: the ridge grown by LATCH.clear.
function latchNotch(T, d, xc, yw, zc, zf) {
  const L = LATCH, { tk, tc } = latchDims(d), c = L.clear, k = L.slope, f = L.flat / 2 + c;
  const h = d.KeyGap + d.LatchCatch, t0 = tk + 0.3, t1 = tc - h - c;   // from behind the key back to past the ridge tip
  const zf0 = t => f + k * (t - (tc - h));
  const w = L.width + 2 * c;
  return T.prismYZ([[t0, zc - zf0(t0)], [t1, zc - f + k * c], [t1, zc + f - k * c], [t0, zc + zf0(t0)]].map(([t, z]) => [yw - t, z]), xc - w / 2, w);
}

// ---------------------------------------------------------------- strips (CableBuddy_Strips.py)
// 45 degree chamfers on the two short edges of the numbered face (x = cx -+ half, y = yf), the whole strip height.
// The face prints on the bed, where the first layer spreads; these edges meet the narrow mouth of the pocket.
function footChamfers(T, c, cx, half, yf, z0, h) {
  if (!(c > 0)) return null;
  const xe = cx + half, r = [[xe - c - 1, yf + 1], [xe + 3, yf - c - 3], [xe + 3, yf + 1]];
  const l = r.map(([x, y]) => [2 * cx - x, y]).reverse();
  return T.union([T.prismXY(r, z0 - 1, h + 2), T.prismXY(l, z0 - 1, h + 2)]);
}

// Center a number on its own middle, turn it clockwise as seen from the face, then (a, b) = (-u, v): a mirror in 2D
// so the 3D placement is a proper rotation. Upright numbers keep the shared baseline; turned ones center on their own ink.
function turnedLabel(o, turn, height) {
  const vs = o.contours.flat().map(p => p[1]);
  const hh = turn ? (Math.min(...vs) + Math.max(...vs)) / 2 : height / 2;
  const cw = ([u, v]) => turn === 90 ? [v, -u] : turn === 180 ? [-u, -v] : turn === 270 ? [-v, u] : [u, v];
  return o.contours.map(c => c.map(([u, v]) => cw([u, v - hh])).map(([u, v]) => [-u, v]).reverse());
}

// The universal strip, built in the +Y pocket. It fits either side: in the -Y pocket it is turned over.
// look.turn turns each number clockwise (0, 90, 180 or 270 degrees). look.flip makes a strip that reads
// the right way from the other side: the numbers run the other way along it and are turned half round.
async function strip(T, d, labels, font, look = {}) {
  const L = d.PocketLength, slope = d.DovetailSlope;
  const lb = d.StripBackLength, lf = d.StripFrontLength;
  const z0 = F.BACK_Z + d.PocketFloor, h = d.StripHeight, ztop = z0 + h;
  const yb = 12.5 - (d.StripRecess + d.StripThick), yf = 12.5 - d.StripRecess;
  let body = T.prismXY([[F.CX - lb / 2, yb], [F.CX + lb / 2, yb], [F.CX + lf / 2, yf], [F.CX - lf / 2, yf]], z0, h);
  const keys = keyOffsets(d);
  const snap = lockOf(d) === 'snap';
  for (const k of keys) body = T.k(body.add(stripKey(T, d, F.CX + k * F.PITCH, yb, F.ZC, k === 0 && snap)));
  if (hasLatch(d) && keys.includes(0)) body = T.k(body.subtract(latchNotch(T, d, F.CX, yb - d.StripBackGap, (z0 + ztop) / 2, z0)));
  if (snap && d.BumpHeight > 0 && !keys.includes(0)) {
    const bh = d.BumpHeight;
    const bump = T.prismYZ([[yb + 0.05, F.ZC - (bh + 0.05)], [yb + 0.05, F.ZC + bh + 0.05], [yb - bh, F.ZC]], F.CX - d.BumpLength / 2, d.BumpLength);
    body = T.k(body.add(bump));
  }
  if (d.StripLeadIn > 0) {
    const c = d.StripLeadIn, x0 = F.CX - L / 2 - 1, len = L + 2;
    const bottom = T.prismYZ([[yb + c + 1, z0 - 1], [yb - 1, z0 + c + 1], [yb - 1, z0 - 1]], x0, len);
    const top = T.prismYZ([[yb + c + 1, ztop + 1], [yb - 1, ztop + 1], [yb - 1, ztop - c - 1]], x0, len);
    body = T.k(body.subtract(T.union([bottom, top])));
  }
  const foot = footChamfers(T, d.StripFootChamfer, F.CX, lf / 2, yf, z0, h);
  if (foot) body = T.k(body.subtract(foot));
  let numbers = null;
  if (labels && labels.some(Boolean)) {
    const depth = d.StripEngrave, cutters = [], inlays = [];
    for (let i = 0; i < labels.length; i++) {
      const text = String(labels[i] ?? '').trim();
      if (!text) continue;
      const cx = F.CX + (look.flip ? i - 2.5 : 2.5 - i) * F.PITCH;
      const room = Math.min(F.PITCH - 2.5, 2 * (lf / 2 - Math.abs(cx - F.CX)) - 1.0);
      const turn = ((look.turn || 0) + (look.flip ? 180 : 0)) % 360, side = turn % 180 !== 0;
      // A sideways number runs up the strip, so its length must fit the strip's height around the number center.
      const tall = 2 * Math.min(F.ZC - z0, ztop - F.ZC) - 1.5;
      const o = labelOutline(font, text, side ? Math.min(d.NumberHeight, room) : d.NumberHeight, side ? tall : room);
      if (!o.contours.length) continue;
      const contours = turnedLabel(o, turn, d.NumberHeight);
      const zBase = F.ZC;
      const place = (c0, c1) => T.k(T.k(T.section(contours).extrude(c1 - c0)).transform(mat4([[1, 0, 0], [0, 0, -1], [0, 1, 0]], [cx, yf + 0.3 - c0, zBase])));
      cutters.push(place(0, 0.3 + depth));     // from 0.3 mm outside the face to `depth` into it
      inlays.push(place(0.3, 0.3 + depth));    // exactly the engraved space
    }
    if (cutters.length) {
      const cut = T.union(cutters);
      numbers = T.k(T.union(inlays).intersect(body));
      body = T.k(body.subtract(cut));
    }
  }
  return { body, numbers };
}

// ---------------------------------------------------------------- v3 number slides (slide-v3.mjs)
// A v3 slide goes in with its finger at the port face in both pockets, so in the -Y pocket it is turned about z, where
// a v2 strip is turned over about x. look.bottom letters it for that pocket: the numbers run the other way along it and
// are turned half round, so the ports still pair up (2 under 1) and the bottom row reads as it does on v2.
// Returned in the slide's own frame, which is also its print position: numbered face down on the bed.
async function slideV3(T, d, labels, font, look = {}) {
  const { front } = slideHalves(d.PocketLength, d.StripGap), body = slideBlank(T, d.PocketLength, d.StripGap);
  const other = !!look.flip !== !!look.bottom, turn = ((look.turn || 0) + (other ? 180 : 0)) % 360, side = turn % 180 !== 0;
  const out = [];
  (labels || []).forEach((label, i) => {
    const text = String(label ?? '').trim();
    if (!text) return;
    const x = (other ? 2.5 - i : i - 2.5) * F.PITCH, off = Math.abs(x);
    // Clear of the next port's number, the sloped end and the spring finger's slits.
    const room = Math.min(F.PITCH - 2.5, 2 * (front - off) - 1.0, 2 * (off - FINGER_HALF) - 0.8);
    const tall = V3.floor - V3.topGap - 1.5;
    const o = labelOutline(font, text, side ? Math.min(d.NumberHeight, room) : d.NumberHeight, side ? tall : room);
    // Seen on the bed from above the face is mirrored, and y runs away from the port face: both signs of the outline change.
    if (o.contours.length) out.push({ x, contours: turnedLabel(o, turn, d.NumberHeight).map(c => c.map(([a, b]) => [-a, -b])) });
  });
  return slideNumbers(T, body, out, d.StripEngrave);
}

// The fit test's short slides, with the gap beside the finger.
export const FIT_V3 = Object.freeze({ length: 52, labelX: -13, labelHeight: 5, engrave: 0.6 });
async function fitSlideV3(T, gap, font) {
  const o = labelOutline(font, gap.toFixed(2), FIT_V3.labelHeight / ONE_FIT, 16);
  return slideNumbers(T, slideBlank(T, FIT_V3.length, gap), [{ x: FIT_V3.labelX, contours: turnedLabel(o, 0, FIT_V3.labelHeight).map(c => c.map(([a, b]) => [-a, -b])) }], FIT_V3.engrave).body;
}

// ---------------------------------------------------------------- loop end caps (loop_batch.py, CableBuddy_LoopCaps.py)
function loopTab(T, d, face, s) {
  const r = d.LoopWidth / 2, xc = face + s * d.LoopReach, z0 = F.BACK_Z, zt = z0 + d.LoopTab, ov = F.LOOP_OVERLAP, g = F.LOOP_BRACE;
  const pts = [[xc, F.Y0 + r], [face - s * ov, F.Y0 + r], [face - s * ov, F.Y0 - r], [xc, F.Y0 - r]];
  const n = 64;
  for (let i = 1; i < n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; pts.push([xc + s * r * Math.cos(a), F.Y0 + r * Math.sin(a)]); }
  const tab = T.prismXY(s > 0 ? pts : pts.slice().reverse(), z0, d.LoopTab);
  const brace = T.prismXZ([[face - s * ov, zt], [face + s * g, zt], [face - s * ov, zt + g + ov]], F.Y0 + r, 2 * r);
  let add = T.union([tab, brace]);
  // Cap M: close the strap opening below the outer wall, joining the tab to the bar.
  if (s < 0) {
    const f = F.STRAP_FILL, x0 = face - ov;
    add = T.union([add, T.box(x0, F.Y0 - f.half, z0, face + f.reach - x0, 2 * f.half, f.top - z0)]);
  }
  const R = d.LoopHole / 2, ct = F.LOOP_CHAMFER_TOP, cb = F.LOOP_CHAMFER_BOTTOM;
  const hole = T.union([
    T.cyl(d.LoopTab + 2, R, R, [xc, F.Y0, z0 - 1]),
    T.cyl(ct + 1, R, R + ct + 1, [xc, F.Y0, zt - ct]),
    T.cyl(cb + 1, R + cb + 1, R, [xc, F.Y0, z0 - 1]),
  ]);
  return { add, hole };
}

// ---------------------------------------------------------------- fit test (fit_batch.py), frame: block bottom at z 0
const FIT = { T: 8, LB: 62, H: 17, YS: 4, CX: 15, HB0: 12, CORNER: 2 };
// With the spring latch the two pockets' latches face each other through the block: it is made thicker so their
// gaps keep at least LATCH.beam of wall between them.
const fitHalf = d => hasLatch(d) && keyOffsets(d).length ? Math.max(FIT.YS, d.PocketDepth + latchDims(d).back + LATCH.beam / 2) : FIT.YS;
function fitDims(d) {
  const K = d.SlopeK, slope = d.DovetailSlope;
  const PB_S = FIT.HB0 + d.StripGap * K;
  const PB_BACK = PB_S + d.StripBackGap * slope;
  const PB_OUT = PB_BACK - (d.PocketDepth + F.OVERSHOOT) * slope;
  return { K, slope, PB_S, PB_BACK, PB_OUT };
}

function fitBlock(T, d) {
  const { slope, PB_BACK, PB_OUT } = fitDims(d), { LB, H, CORNER } = FIT, YS = fitHalf(d), th = 2 * YS;
  const rr = [], n = 16;
  for (const [cx, cy, a0] of [[LB / 2 - CORNER, th / 2 - CORNER, 0], [-LB / 2 + CORNER, th / 2 - CORNER, 90], [-LB / 2 + CORNER, -th / 2 + CORNER, 180], [LB / 2 - CORNER, -th / 2 + CORNER, 270]])
    for (let i = 0; i <= n; i++) { const a = (a0 + 90 * i / n) * Math.PI / 180; rr.push([cx + CORNER * Math.cos(a), cy + CORNER * Math.sin(a)]); }
  let block = T.prismXY(rr, 0, H);
  const floor = d.PocketFloor, depth = d.PocketDepth, cuts = [];
  for (const cx of [-FIT.CX, FIT.CX]) for (const s of [1, -1]) {
    const pts = [[cx - PB_BACK, YS - depth], [cx + PB_BACK, YS - depth], [cx + PB_OUT, YS + F.OVERSHOOT], [cx - PB_OUT, YS + F.OVERSHOOT]];
    cuts.push(T.prismXY(pts.map(([x, y]) => [s * x, s * y]), floor, F.POCKET_CUT));
    cuts.push(T.box(s * cx - d.PushSlotLength / 2, s * (YS - 0.5) - d.PushSlotWidth / 2, -0.5, d.PushSlotLength, d.PushSlotWidth, floor + 0.6));
    if (keyOffsets(d).length) cuts.push(keyChannel(T, d, s * cx, s * (YS - depth), s, floor + d.StripHeight / 2, floor + F.POCKET_CUT, lockOf(d) === 'snap'));
    if (hasLatch(d) && keyOffsets(d).length) cuts.push(latchCuts(T, d, s * cx, s * (YS - depth), s, floor + d.StripHeight / 2));
  }
  const leg = depth + F.OVERSHOOT - d.PocketLipFlat, half = PB_BACK - depth * slope;
  for (const cx of [-FIT.CX, FIT.CX]) for (const s of [1, -1]) {
    const yi = s * (YS - depth + d.PocketLipFlat), yo = s * (YS + F.OVERSHOOT);
    cuts.push(T.prismYZ([[yi, floor], [yo, floor], [yo, floor - leg]], cx - half, 2 * half));
  }
  block = T.k(block.subtract(T.union(cuts)));
  if (hasLatch(d) && keyOffsets(d).length) {
    const ridges = [];
    for (const cx of [-FIT.CX, FIT.CX]) for (const s of [1, -1]) ridges.push(latchRidge(T, d, s * cx, s * (YS - depth), s, floor + d.StripHeight / 2, floor));
    block = T.k(block.add(T.union(ridges)));
  }
  return block;
}

async function fitStrip(T, d, gap, font) {
  const { K, slope, PB_S } = fitDims(d), YS = fitHalf(d);
  const h = PB_S - gap * K, hf = h - d.StripThick * slope, floor = d.PocketFloor, sh = d.StripHeight;
  const yb = YS - d.StripRecess - d.StripThick, yf = YS - d.StripRecess;
  let body = T.prismXY([[-h, yb], [h, yb], [hf, yf], [-hf, yf]], floor, sh);
  // The fit test carries one key in the middle with its snap bump, so it tries the key slide and click too.
  if (keyOffsets(d).length) body = T.k(body.add(stripKey(T, d, 0, yb, floor + sh / 2, lockOf(d) === 'snap')));
  if (hasLatch(d) && keyOffsets(d).length) body = T.k(body.subtract(latchNotch(T, d, 0, yb - d.StripBackGap, floor + sh / 2, floor)));
  if (d.StripLeadIn > 0) {
    const c = d.StripLeadIn;
    body = T.k(body.subtract(T.prismYZ([[yb + c + 1, floor - 1], [yb - 1, floor + c + 1], [yb - 1, floor - 1]], -h - 2, 2 * h + 4)));
  }
  const foot = footChamfers(T, d.StripFootChamfer, 0, hf, yf, floor, sh);
  if (foot) body = T.k(body.subtract(foot));
  const o = labelOutline(font, gap.toFixed(2), 6 / ONE_FIT, 2 * hf - 2);
  const contours = o.contours.map(c => c.map(([u, v]) => [-u, v]).reverse());
  const cutter = T.k(T.k(T.section(contours).extrude(0.3 + 0.6)).transform(mat4([[1, 0, 0], [0, 0, -1], [0, 1, 0]], [0, yf + 0.3, floor + sh / 2 - 3])));
  return T.k(body.subtract(cutter));
}
const ONE_FIT = 7.2099 / 7.2;

// ---------------------------------------------------------------- print orientations (rows of a proper rotation)
export const ORIENT = Object.freeze({
  portDown: [[1, 0, 0], [0, -1, 0], [0, 0, -1]],   // 180 deg about X: the port face goes on the bed
  backDown: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  faceDown: [[1, 0, 0], [0, 0, 1], [0, -1, 0]],    // strips: the numbered face on the bed (strip_pack.py to_print)
});

// ---------------------------------------------------------------- public builders
// Each returns plain meshes in the design frame: { parts: [{ name, role, positions, indices }] }.
// role: 'body' (module color), 'strip', 'numbers'.
export async function buildParts(wasm, font, params, request) {
  const d = derive(params), S = new Scope(wasm), T = tools(S);
  const out = {};
  const plain = m => {
    const mesh = m.getMesh(), np = mesh.numProp, nv = mesh.vertProperties.length / np, positions = new Float64Array(nv * 3);
    for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) positions[i * 3 + k] = mesh.vertProperties[i * np + k];
    return { positions, indices: Uint32Array.from(mesh.triVerts), volume: m.volume() };
  };
  try {
    // v3: the module, caps and fit block ship as finished files (build.mjs); only the slides are made here.
    if (request.v3) {
      for (const [key, s] of Object.entries(request.strips || {})) {
        const r = await slideV3(T, d, s?.labels ?? null, font, { turn: s?.turn || 0, bottom: !!s?.bottom, flip: !!request.stripFlip });
        out['strip:' + key] = { body: plain(r.body), numbers: r.numbers ? plain(r.numbers) : null };
      }
      if (request.fitTest) {
        out.fitStrips = [];
        for (const g of request.fitTest) out.fitStrips.push({ gap: g, ...plain(await fitSlideV3(T, g, font)) });
      }
      return out;
    }
    if (request.module || request.moduleSupported) {
      const base = T.k(await baseMesh(wasm, 'module-x12.stl'));
      let mod = T.k(unnumberedModule(T, base).subtract(moduleCuts(T, d)));
      if (hasLatch(d) && keyOffsets(d).includes(0)) mod = T.k(mod.add(T.union(F.SURFACES.map(([surface, s]) => latchRidge(T, d, F.CX, surface - s * d.PocketDepth, s, F.ZC, F.BACK_Z + d.PocketFloor)))));
      if (request.module) out.module = plain(mod);
      if (request.moduleSupported) out.moduleSupported = plain(T.k(mod.add(tongueSupport(T, d.TongueSupportWall))));
    }
    for (const [key, s] of Object.entries(request.strips || {})) {
      const r = await strip(T, d, s?.labels ?? null, font, { turn: s?.turn || 0, flip: !!request.stripFlip });
      out['strip:' + key] = { body: plain(r.body), numbers: r.numbers ? plain(r.numbers) : null };
    }
    if (request.capF) {
      const cap = T.k(await baseMesh(wasm, 'end-cap-f.stl'));
      const t = loopTab(T, d, F.CAP_F_FACE, 1);
      out.capF = plain(T.k(T.k(cap.add(t.add)).subtract(t.hole)));
    }
    if (request.capM) {
      const raw = T.k(await baseMesh(wasm, 'end-cap-m.stl'));
      const cut = T.k(T.k(raw.subtract(tongueCut(T))).translate([-F.MODULE_PITCH, 0, 0]));
      const t = loopTab(T, d, F.CAP_M_FACE - F.MODULE_PITCH, -1);
      const cap = T.k(T.k(cut.add(t.add)).subtract(t.hole));
      // The 3D view shows the cap as used, with its snap-off support removed.
      out.capM = plain(request.bare ? cap : T.k(cap.add(tongueSupport(T, d.TongueSupportWall, -F.MODULE_PITCH))));
    }
    if (request.fitTest) {
      out.fitBlock = plain(fitBlock(T, d));
      out.fitStrips = [];
      for (const g of request.fitTest) out.fitStrips.push({ gap: g, ...plain(await fitStrip(T, d, g, font)) });
    }
  } finally {
    S.free();
  }
  return out;
}
