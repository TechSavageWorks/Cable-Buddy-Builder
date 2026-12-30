// The v3 number slide: a dovetail slide with two keys and a pull tab whose hook clicks into a notch in the
// module. The same shape as slide_blank.part and slide_room.part in the v3 design; a test compares the two.
//
// Built in its own frame: x along the slide from its middle, y from the module's port face toward the pocket floor,
// z from the numbered face to the back. The tab is free at the pocket floor, over the module's cutout: pull it out
// and up and the slide comes with it. A v3 slide goes in one way up.

export const V3 = Object.freeze({
  thick: 1.4, backGap: 0.1, topGap: 0.1, floor: 15, slope: 0.7,
  keyApart: 36.5, keyLong: 10, keyMiddle: 8.2, keyHigh: 1.8, keyHalf: 2.4, keyNose: 0.3, keyCorner: 0.4,
  fingerWidth: 4, fingerThick: 1, fingerRoot: 5.5, slit: 0.5, nailBevel: 0.3,
  hookFrom: 11.2, hookHigh: 0.8, hookRamp: 1.5,
  leadIn: 0.4, foot: 0.3,
  textMiddle: 7.55,
});

// How thick a number strip is at its thickest, for the case's spare strip slots. d: derive(params).
export const stripThickness = (d, design) => design === 'v3' ? V3.thick + Math.max(V3.keyHigh, V3.hookHigh) : d.StripMaxThick;

// Half the width the tab and the flared mouths of its slits take out of the numbered face.
export const FINGER_HALF = V3.fingerWidth / 2 + V3.slit + 0.2;

// A polygon with some corners rounded: r[i] is the radius at corner i (0 keeps it sharp).
function rounded(pts, r, steps = 10) {
  const out = [];
  pts.forEach((p, i) => {
    if (!(r[i] > 0)) { out.push(p); return; }
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length];
    const unit = q => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
    const u = unit(a), v = unit(b), half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2;
    const m = [u[0] + v[0], u[1] + v[1]], ml = Math.hypot(...m), far = r[i] / Math.sin(half), leg = r[i] / Math.tan(half);
    const c = [p[0] + m[0] / ml * far, p[1] + m[1] / ml * far];
    const a0 = Math.atan2(p[1] + u[1] * leg - c[1], p[0] + u[0] * leg - c[0]);
    let da = Math.atan2(p[1] + v[1] * leg - c[1], p[0] + v[0] * leg - c[0]) - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    for (let k = 0; k <= steps; k++) out.push([c[0] + r[i] * Math.cos(a0 + da * k / steps), c[1] + r[i] * Math.sin(a0 + da * k / steps)]);
  });
  return out;
}

// A slot along y with round ends, centered on x.
function slot(x, y0, y1, width, steps = 16) {
  const r = width / 2, out = [];
  for (let k = 0; k <= steps; k++) { const a = Math.PI * k / steps; out.push([x + r * Math.cos(a), y1 + r * Math.sin(a)]); }
  for (let k = 0; k <= steps; k++) { const a = Math.PI + Math.PI * k / steps; out.push([x + r * Math.cos(a), y0 + r * Math.sin(a)]); }
  return out;
}

export function slideHalves(length, gap) {
  const back = length / 2 - V3.slope * V3.backGap - gap * Math.hypot(1, V3.slope);
  return { back, front: back - V3.slope * V3.thick };
}

// T: the shape tools from geometry.mjs. length: the pocket's length along its back wall. gap: the end gap, square to the slope.
export function slideBlank(T, length, gap) {
  const s = V3, square = Math.hypot(1, s.slope), { back, front } = slideHalves(length, gap), t = s.thick, end = s.floor;
  let body = T.prismXZ([[-front, 0], [front, 0], [back, t], [-back, t]], end, end - s.topGap);
  const wide = 2 * back + 4, x0 = -wide / 2, c = s.leadIn, f = s.foot;
  const cuts = [
    // The end that goes in first: eased at the back, and at the face where the first layer spreads.
    T.prismYZ([[end - c - 1, t + 1], [end + 1, t - c - 1], [end + 1, t + 1]], x0, wide),
    T.prismYZ([[end - f - 1, -1], [end + 1, -1], [end + 1, f + 1]], x0, wide),
  ];
  // The two short edges of the face: the same length off the face and off the sloped end.
  for (const m of [-1, 1]) {
    const a = [front - f, 0], b = [front + f * s.slope / square, f / square], d = [b[0] - a[0], b[1] - a[1]];
    const p = [[a[0] - 3 * d[0], a[1] - 3 * d[1]], [b[0] + 3 * d[0], b[1] + 3 * d[1]], [b[0] + 3 * d[0], a[1] - 3 * d[1]]];
    cuts.push(T.prismXZ(p.map(([x, z]) => [m * x, z]), end + 1, end + 2));
  }
  body = T.k(body.subtract(T.union(cuts)));

  // Two dovetail keys, shaped like the end connectors, keep the middle from bowing out or pulling off: 45 degree sides
  // with rounded corners. The end that goes in first slopes to match the channel, and the other end is eased.
  const half = s.keyHalf - s.backGap - gap * Math.SQRT2, high = s.keyHigh, k0 = s.keyMiddle - s.keyLong / 2, k1 = k0 + s.keyLong;
  const keys = [];
  for (const x of [-s.keyApart / 2, s.keyApart / 2]) {
    keys.push(T.prismXZ(rounded([[x - half - 2, t - 0.5], [x + half + 2, t - 0.5], [x + half + 2, t], [x + half, t], [x + half + high, t + high],
      [x - half - high, t + high], [x - half, t], [x - half - 2, t]], [0, 0, 0, s.keyNose, s.keyCorner, s.keyCorner, s.keyNose, 0]), k1, s.keyLong));
  }
  const ends = T.union([
    T.prismYZ([[k1 + 0.01, t], [k1 + 1, t], [k1 + 1, t + high + 1], [k1 - high - 1, t + high + 1]], x0, wide),
    T.prismYZ([[k0 - 0.01, t + high - 0.5], [k0 - 0.01, t + high + 1], [k0 + 1.5, t + high + 1]], x0, wide),
  ]);
  body = T.k(body.add(T.k(T.union(keys).subtract(ends))));

  // The pull tab: two slits, open at the end that goes in first and wider in the first layers, then thinned from the back
  // with the hook left standing. The hook has a square face that holds and a ramp on the side that goes in first.
  // The solid slide above the tab (fingerRoot) keeps the two halves stiff; a shorter tab would strain too much.
  const xs = s.fingerWidth / 2 + s.slit / 2, slits = [];
  for (const m of [-1, 1]) {
    slits.push(T.prismXY(slot(m * xs, s.fingerRoot + s.slit / 2, end + 2, s.slit), -1, t + 3));
    slits.push(T.prismXY(slot(m * xs, s.fingerRoot + s.slit / 2, end + 2, s.slit + 0.4), -1, 1.2));
  }
  body = T.k(body.subtract(T.union(slits)));
  const top = t + s.hookHigh, thin = s.fingerThick, ramp = s.hookFrom + 0.5 + (top - thin) * s.hookRamp;
  body = T.k(body.add(T.box(-s.fingerWidth / 2, s.hookFrom, 0.5, s.fingerWidth, 3.4, top - 0.5)));
  const space = rounded([[s.fingerRoot, t + 3], [s.fingerRoot, t], [s.fingerRoot + 1, thin], [s.hookFrom, thin], [s.hookFrom, top], [s.hookFrom + 0.5, top],
    [ramp, thin], [end, thin - s.nailBevel], [end + 1, thin - s.nailBevel], [end + 1, t + 3]], [0, 0, 1, 0.3, 0, 0, 0, 0, 0, 0]);
  const w = s.fingerWidth + 2 * s.slit;
  return T.k(body.subtract(T.prismYZ(space, -w / 2, w)));
}

// Numbers on the face, in the slide's frame. Each label is { contours, x }, already turned and centered on its port;
// contours run counter-clockwise as seen from the back. Returns the slide with the numbers cut in, and the inlay.
export function slideNumbers(T, body, labels, depth) {
  const cut = [], fill = [];
  for (const { contours, x } of labels) {
    const at = (z0, h) => T.k(T.k(T.section(contours).extrude(h)).translate([x, V3.textMiddle, z0]));
    cut.push(at(-0.3, 0.3 + depth)); fill.push(at(0, depth));
  }
  if (!cut.length) return { body, numbers: null };
  return { body: T.k(body.subtract(T.union(cut))), numbers: T.k(T.union(fill).intersect(body)) };
}
