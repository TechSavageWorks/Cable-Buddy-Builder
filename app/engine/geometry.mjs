// Cable Buddy parts, built the way the Fusion scripts build them, in the design frame of the user's
// v1 assembly: module from x 156.59 to 272.24, back at z -14, port face at z 3, center line y -3.
// Sources: fusion/CableBuddy_Module.py, CableBuddy_Strips.py, CableBuddy_LoopCaps.py and
// source/tongue_cut.py, fit_batch.py, loop_batch.py in the Cable Buddy v2 folder.

import { derive } from './params.mjs';
import { readAsset, parseStl } from './mesh.mjs';
import { labelOutline } from './text.mjs';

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
class Scope {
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
const mat4 = (R, t) => [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, t[0], t[1], t[2], 1];

function tools(S) {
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
function moduleCuts(T, d) {
  const cuts = [], L = d.PocketLength, slope = d.DovetailSlope, depth = d.PocketDepth, zf = F.BACK_Z + d.PocketFloor;
  for (const [surface, s] of F.SURFACES) {
    const yb = surface - s * depth, yo = surface + s * F.OVERSHOOT, run = slope * (depth + F.OVERSHOOT);
    cuts.push(T.prismXY([[F.CX - L / 2, yb], [F.CX + L / 2, yb], [F.CX + L / 2 - run, yo], [F.CX - L / 2 + run, yo]], zf, F.POCKET_CUT));
    const yc = surface - s * 0.5;
    cuts.push(T.box(F.CX - d.PushSlotLength / 2, yc - d.PushSlotWidth / 2, F.SLOT_Z0, d.PushSlotLength, d.PushSlotWidth,
      d.PocketFloor + (F.BACK_Z - F.SLOT_Z0) + 0.1));
    const dd = d.DetentDepth, keys = keyOffsets(d), center = keys.includes(0), snap = lockOf(d) === 'snap';
    if (hasLatch(d) && center) cuts.push(latchCuts(T, d, F.CX, yb, s, F.ZC, zf));
    if (hasClip(d)) for (const e of [1, -1]) cuts.push(clipCuts(T, d, clipFrame(d, F.CX + e * L / 2, yb, e, s), F.ZC, zf));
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
// without one), 1 a wedge seat, 2 a spring latch. Owner asked for the last two as choices beside the snap.
export const LOCKS = ['snap', 'wedge', 'hook', 'clip'];
export const lockOf = d => LOCKS[Math.round(d.StripLock ?? 0)] || 'snap';
export const hasWedge = d => Math.round(d.StripLock ?? 0) === 1;
export const hasLatch = d => Math.round(d.StripLock ?? 0) === 2;
export const hasClip = d => Math.round(d.StripLock ?? 0) === 3;

// Wedge seat, after the module ends: the end joint slides to a stop and a wedge at the bottom pulls it tight, so it
// holds by friction. Here the pocket's dovetail ends close in over the last WedgeLength above the floor, from the
// strip end gap at the top of the wedge to WedgeGrip of overlap at the floor. The strip slides in free and wedges
// tight as it reaches the floor. a is the end's back corner, b where it meets the outside, c any point inside the
// pocket, ys the pocket's open face, s its side (+1: opens to +y).
function wedge(T, d, a, b, c, ys, s, zf) {
  const { Manifold } = T.w;
  const u = [b[0] - a[0], b[1] - a[1]], len = Math.hypot(...u), n0 = [u[1] / len, -u[0] / len];
  const n = n0[0] * (c[0] - a[0]) + n0[1] * (c[1] - a[1]) > 0 ? n0 : [-n0[0], -n0[1]];   // into the pocket
  // The end face from the pocket back to its open face (past it the strip has no face to wedge).
  const at = y => { const t = (y - a[1]) / (b[1] - a[1]); return [a[0] + t * u[0], y]; };
  const p0 = at(a[1] - s * 0.05), p1 = at(ys);
  const off = (p, k) => [p[0] + n[0] * k, p[1] + n[1] * k];
  const w = d.StripGap + d.WedgeGrip, top = zf + d.WedgeLength;
  const pts = [];
  for (const p of [p0, p1]) {
    const o = off(p, -0.05), i = off(p, w);
    pts.push([...o, zf], [...i, zf], [...o, top]);
  }
  return T.k(Manifold.hull(pts));
}
function moduleWedges(T, d) {
  const L = d.PocketLength, slope = d.DovetailSlope, depth = d.PocketDepth, zf = F.BACK_Z + d.PocketFloor, out = [];
  for (const [surface, s] of F.SURFACES) {
    const yb = surface - s * depth, yo = surface + s * F.OVERSHOOT, run = slope * (depth + F.OVERSHOOT);
    for (const e of [1, -1]) out.push(wedge(T, d, [F.CX + e * L / 2, yb], [F.CX + e * (L / 2 - run), yo], [F.CX, yb], surface, s, zf));
  }
  return T.union(out);
}

// Spring latch (owner: the same bridge spring as the Dovetail clip, but centered, in the dovetail the center key
// slides down, so the dovetail holds the strip in and the spring in it holds the strip down). The back of the center
// key channel is a thin bridge, freed by a slit down each side and a gap behind it and joined to the wall at the top
// and the bottom. A ridge across its middle, at the strip's mid-height, clicks into a notch in the key back, so a
// strip turned over or end for end fits the same. Behind the middle wall the module is hollow from about 8 mm below
// the strip middle, which sets how long the bridge can be while it stays centered on the ridge.
export const LATCH = Object.freeze({ beam: 0.45, width: 2.5, slit: 0.4, spare: 0.2, clear: 0.15, flat: 0.4, slope: 1.5, base: 4.0, roof: 0.8 });
// The latch in the channel of the center key at xc in a pocket wall at yw (s +1: the pocket opens to +y).
// t runs behind the wall; the key back is at KeyDepth - StripBackGap, the channel back KeyGap behind it.
function latchDims(d, zc, zf) {
  const L = LATCH, tk = d.KeyDepth - d.StripBackGap, tc = tk + d.KeyGap;
  const half = Math.min(zc - (zf + L.base), zf + 15 - L.roof - zc);
  return { tk, tc, zb: zc - half, zt: zc + half, back: tc + L.beam + d.LatchCatch + L.spare };
}
function latchCuts(T, d, xc, yw, s, zc, zf) {
  const L = LATCH, { tc, zb, zt, back } = latchDims(d, zc, zf), g = back - tc - L.beam;
  const P = (pts, x0, len) => T.prismYZ(pts.map(([t, z]) => [yw - s * t, z]), x0, len);
  const x0 = xc - L.width / 2 - L.slit, full = L.width + 2 * L.slit, side = [[tc - 0.1, zb], [back, zb], [back, zt], [tc - 0.1, zt]];
  return T.union([
    P([[tc + L.beam, zb], [back, zb - g], [back, zt + g], [tc + L.beam, zt]], x0, full),
    P(side, x0, L.slit),
    P(side, x0 + full - L.slit, L.slit),
  ]);
}
// The ridge on the bridge: it stands KeyGap + LatchCatch out of the channel back, LatchCatch into the key.
function latchRidge(T, d, xc, yw, s, zc, zf) {
  const L = LATCH, { tc } = latchDims(d, zc, zf), h = d.KeyGap + d.LatchCatch, k = L.slope, f = L.flat / 2, w = L.width - 0.1;
  return T.prismYZ([[tc + 0.05, zc - f - k * (h + 0.05)], [tc - h, zc - f], [tc - h, zc + f], [tc + 0.05, zc + f + k * (h + 0.05)]].map(([t, z]) => [yw - s * t, z]), xc - w / 2, w);
}
// The notch in the key back the ridge clicks into: the ridge grown by LATCH.clear.
function latchNotch(T, d, xc, yw, zc, zf) {
  const L = LATCH, { tk, tc } = latchDims(d, zc, zf), c = L.clear, k = L.slope, f = L.flat / 2 + c;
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

// Dovetail clip (owner: the spring belongs in the vertical dovetail end, vertically centered, held at the top and the
// bottom). In each pocket end wall a thin bridge runs from near the floor to near the top, freed by a slit down each
// side and a gap behind it, and joined to the wall at both ends. A ridge across its middle, at the strip's mid-height,
// stands out of the end face; the strip end has a matching notch. The strip end pushes the bridge back as it slides
// down and the ridge clicks into the notch when it seats. Ridge and notch sit at mid-height, so a strip turned over
// or end for end fits the same, and every slit and gap is hidden behind the strip end.
export const CLIP = Object.freeze({ beam: 0.6, spare: 0.15, slit: 0.4, clear: 0.15, flat: 0.4, slope: 1.5, front: 0.9, base: 0.6, roof: 0.8 });
// A pocket end with its back corner at (x0, yb): f runs along y out of the pocket (s), t into the end wall along x (e),
// measured from the end face, which leans in by the dovetail slope.
function clipFrame(d, x0, yb, e, s) {
  const sl = d.DovetailSlope;
  return ([f, t, z]) => [x0 + e * (t - sl * f), yb + s * f, z];
}
// A prism with a convex (t, z) profile from f0 to f1.
function clipPrism(T, map, tz, f0, f1) {
  const pts = [];
  for (const [t, z] of tz) pts.push(map([f0, t, z]), map([f1, t, z]));
  return T.k(T.w.Manifold.hull(pts));
}
function clipDims(d, zc, zf) {
  const c = CLIP, hb = d.HookBarb, gx = d.StripGap * d.SlopeK, tip = hb - gx;
  const half = Math.min(zc - (zf + c.base), zf + 15 - c.roof - zc);
  return { hb, gx, tip, zb: zc - half, zt: zc + half, back: c.beam + tip + c.spare };
}
// The slits and the gap that free the bridge, cut from the end wall.
function clipCuts(T, d, map, zc, zf) {
  const c = CLIP, { zb, zt, back } = clipDims(d, zc, zf), g = back - c.beam;
  return T.union([
    clipPrism(T, map, [[c.beam, zb], [back, zb - g], [back, zt + g], [c.beam, zt]], -c.slit, c.front + c.slit),
    clipPrism(T, map, [[-0.2, zb], [back, zb], [back, zt], [-0.2, zt]], -c.slit, 0),
    clipPrism(T, map, [[-0.1, zb], [back, zb], [back, zt], [-0.1, zt]], c.front, c.front + c.slit),
  ]);
}
// The ridge across the middle of the bridge, standing HookBarb out of the end face.
function clipRidge(T, d, map, zc) {
  const c = CLIP, hb = d.HookBarb, k = c.slope, f = c.flat / 2, h = f + k * (hb + 0.05);
  return clipPrism(T, map, [[0.05, zc - h], [-hb, zc - f], [-hb, zc + f], [0.05, zc + h]], 0.05, c.front - 0.05);
}
// The notch in the strip end that the ridge clicks into: the ridge grown by CLIP.clear.
function clipNotch(T, d, map, zc, gx) {
  const c = CLIP, hb = d.HookBarb, k = c.slope, f = c.flat / 2 + c.clear, t0 = -gx + 0.3;
  return clipPrism(T, map, [[t0, zc - f - k * (hb + t0)], [-hb - c.clear, zc - f + k * c.clear], [-hb - c.clear, zc + f - k * c.clear], [t0, zc + f + k * (hb + t0)]],
    -0.3, c.front + c.clear);
}
// Every pocket end of the module: [map, e, s].
function moduleClipEnds(d) {
  const L = d.PocketLength, depth = d.PocketDepth, out = [];
  for (const [surface, s] of F.SURFACES) for (const e of [1, -1]) out.push(clipFrame(d, F.CX + e * L / 2, surface - s * depth, e, s));
  return out;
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
  if (hasClip(d)) {
    const map0 = moduleClipEnds(d).slice(0, 2);   // the +y pocket's two ends
    body = T.k(body.subtract(T.union(map0.map(map => clipNotch(T, d, map, (z0 + ztop) / 2, d.StripGap * d.SlopeK)))));
  }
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
      // Center each number on its own middle, turn it clockwise as seen from the face, then
      // (a, b) = (-u, v): a mirror in 2D so the 3D placement below is a proper rotation.
      // Upright numbers keep the shared baseline; turned ones center on their own ink.
      const vs = o.contours.flat().map(p => p[1]);
      const hh = turn ? (Math.min(...vs) + Math.max(...vs)) / 2 : d.NumberHeight / 2;
      const cw = ([u, v]) => turn === 90 ? [v, -u] : turn === 180 ? [-u, -v] : turn === 270 ? [-v, u] : [u, v];
      const contours = o.contours.map(c => c.map(([u, v]) => cw([u, v - hh])).map(([u, v]) => [-u, v]).reverse());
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
function fitDims(d) {
  const K = d.SlopeK, slope = d.DovetailSlope;
  const PB_S = FIT.HB0 + d.StripGap * K;
  const PB_BACK = PB_S + d.StripBackGap * slope;
  const PB_OUT = PB_BACK - (d.PocketDepth + F.OVERSHOOT) * slope;
  return { K, slope, PB_S, PB_BACK, PB_OUT };
}

// A fit test pocket end, mirrored like the pocket for s -1.
function fitClipFrame(d, cx, s, e) {
  const { PB_BACK } = fitDims(d);
  return clipFrame(d, s * (cx + e * PB_BACK), s * (FIT.YS - d.PocketDepth), s * e, s);
}

function fitBlock(T, d) {
  const { slope, PB_BACK, PB_OUT } = fitDims(d), { T: th, LB, H, YS, CORNER } = FIT;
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
    if (hasLatch(d) && keyOffsets(d).length) cuts.push(latchCuts(T, d, s * cx, s * (YS - depth), s, floor + d.StripHeight / 2, floor));
    if (hasClip(d)) for (const e of [1, -1]) cuts.push(clipCuts(T, d, fitClipFrame(d, cx, s, e), floor + d.StripHeight / 2, floor));
  }
  const leg = depth + F.OVERSHOOT - d.PocketLipFlat, half = PB_BACK - depth * slope;
  for (const cx of [-FIT.CX, FIT.CX]) for (const s of [1, -1]) {
    const yi = s * (YS - depth + d.PocketLipFlat), yo = s * (YS + F.OVERSHOOT);
    cuts.push(T.prismYZ([[yi, floor], [yo, floor], [yo, floor - leg]], cx - half, 2 * half));
  }
  block = T.k(block.subtract(T.union(cuts)));
  if (hasWedge(d)) {
    const { PB_BACK: pb, PB_OUT: po } = fitDims(d), yb = YS - depth, yo = YS + F.OVERSHOOT;
    const ends = [];
    for (const cx of [-FIT.CX, FIT.CX]) for (const s of [1, -1]) for (const e of [1, -1]) {
      const m = ([x, y]) => [s * x, s * y];
      ends.push(wedge(T, d, m([cx + e * pb, yb]), m([cx + e * po, yo]), m([cx, yb]), s * YS, s, floor));
    }
    block = T.k(block.add(T.union(ends)));
  }
  if (hasLatch(d) && keyOffsets(d).length) {
    const ridges = [];
    for (const cx of [-FIT.CX, FIT.CX]) for (const s of [1, -1]) ridges.push(latchRidge(T, d, s * cx, s * (YS - depth), s, floor + d.StripHeight / 2, floor));
    block = T.k(block.add(T.union(ridges)));
  }
  if (hasClip(d)) {
    const ridges = [];
    for (const cx of [-FIT.CX, FIT.CX]) for (const s of [1, -1]) for (const e of [1, -1]) ridges.push(clipRidge(T, d, fitClipFrame(d, cx, s, e), floor + d.StripHeight / 2));
    block = T.k(block.add(T.union(ridges)));
  }
  return block;
}

async function fitStrip(T, d, gap, font) {
  const { K, slope, PB_S } = fitDims(d), { YS } = FIT;
  const h = PB_S - gap * K, hf = h - d.StripThick * slope, floor = d.PocketFloor, sh = d.StripHeight;
  const yb = YS - d.StripRecess - d.StripThick, yf = YS - d.StripRecess;
  let body = T.prismXY([[-h, yb], [h, yb], [hf, yf], [-hf, yf]], floor, sh);
  // The fit test carries one key in the middle with its snap bump, so it tries the key slide and click too.
  if (keyOffsets(d).length) body = T.k(body.add(stripKey(T, d, 0, yb, floor + sh / 2, lockOf(d) === 'snap')));
  if (hasLatch(d) && keyOffsets(d).length) body = T.k(body.subtract(latchNotch(T, d, 0, yb - d.StripBackGap, floor + sh / 2, floor)));
  if (hasClip(d)) body = T.k(body.subtract(T.union([1, -1].map(e => clipNotch(T, d, fitClipFrame(d, 0, 1, e), floor + sh / 2, gap * K)))));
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
    if (request.module || request.moduleSupported) {
      const base = T.k(await baseMesh(wasm, 'module-x12.stl'));
      let mod = T.k(base.subtract(moduleCuts(T, d)));
      if (hasWedge(d)) mod = T.k(mod.add(moduleWedges(T, d)));
      if (hasClip(d)) mod = T.k(mod.add(T.union(moduleClipEnds(d).map(map => clipRidge(T, d, map, F.ZC)))));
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
