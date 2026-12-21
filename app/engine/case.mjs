// Case hinges and locks. The case parts (parts/case) are a plain extrusion along x between their end
// walls, except for two bands along the long edges: the hinge band (knuckle pairs, 5 units at
// x = 0, +-43.68, +-87.36) and the lock band (posts for a clasp, 3 units at x = 0, +-87.36). Measured on
// every lane width, the bands are otherwise the same everywhere, and the lid's top design stays clear of
// them. To change the counts, each band is first cleared (every unit replaced by a stretched copy of a
// plain stretch of the same band), then a copy of the center unit is put at each new position.
// Units are spread evenly over +-87.36 mm, so 5 hinges and 3 locks give back the original parts.

import { labelOutline } from './text.mjs';

export const HINGES = Object.freeze({ min: 1, max: 5, default: 5 });
export const LOCKS = Object.freeze({ min: 0, max: 6, default: 3 });

const SPAN = 87.36, BAND = 15;
const UNIT = {
  hinge: { half: 17.5, plain: [18.5, 25.5], original: HINGES.default },
  lock: { half: 16.5, plain: [22, 60], original: LOCKS.default },
};
// Which long edge carries which band: the base prints open side up, the lid prints top down.
const SIDE = { base: { hinge: 'hi', lock: 'lo' }, lid: { hinge: 'lo', lock: 'hi' } };

export function unitPositions(n) {
  if (n <= 0) return [];
  if (n === 1) return [0];
  return Array.from({ length: n }, (_, i) => -SPAN + (2 * SPAN * i) / (n - 1));
}

// mesh: plain { positions, indices } of a case base or lid. kind: 'base' or 'lid'. force: rebuild even at the defaults.
export function caseFeatures(wasm, mesh, kind, { hinges = HINGES.default, locks = LOCKS.default, force = false } = {}) {
  if (!force && hinges === HINGES.default && locks === LOCKS.default) return mesh;
  const { Manifold, Mesh } = wasm, made = [];
  const k = m => { made.push(m); return m; };
  try {
    const m0 = new Mesh({ numProp: 3, vertProperties: Float32Array.from(mesh.positions), triVerts: Uint32Array.from(mesh.indices) });
    m0.merge();
    const orig = k(new Manifold(m0));
    const bb = orig.boundingBox(), lo = bb.min, hi = bb.max;
    const zl = lo[2] - 1, zh = hi[2] + 1;
    // A box over x0..x1 in a band; grow pushes it further into the plain middle of the part, for overlaps.
    const bandBox = (side, x0, x1, grow = 0) => {
      const [y0, y1] = side === 'lo' ? [lo[1] - 1, lo[1] + BAND + grow] : [hi[1] - BAND - grow, hi[1] + 1];
      return k(Manifold.cube([x1 - x0, y1 - y0, zh - zl]).translate([x0, y0, zl]));
    };
    let m = orig;
    for (const [type, n] of [['hinge', hinges], ['lock', locks]]) {
      const u = UNIT[type], side = SIDE[kind][type], e = 0.01;
      // The plain stretch of this band, one unit long, and the center unit, each a hair oversize.
      const plain = k(k(orig.intersect(bandBox(side, u.plain[0], u.plain[1], 0.02))).translate([-u.plain[0], 0, 0]));
      const plainLen = u.plain[1] - u.plain[0];
      const unit = k(orig.intersect(bandBox(side, -u.half - e, u.half + e, 0.02)));
      // Clear: every original unit becomes plain band.
      for (const c of unitPositions(u.original)) {
        const x0 = c - u.half - 0.5, x1 = c + u.half + 0.5;
        const fill = k(k(plain.scale([(x1 - x0 + 2 * e) / plainLen, 1, 1])).translate([x0 - e, 0, 0]));
        m = k(k(m.subtract(bandBox(side, x0, x1))).add(fill));
      }
      // Place the new units.
      for (const c of unitPositions(n)) {
        m = k(k(m.subtract(bandBox(side, c - u.half, c + u.half))).add(k(unit.translate([c, 0, 0]))));
      }
    }
    const out = m.getMesh(), np = out.numProp, nv = out.vertProperties.length / np, positions = new Float64Array(nv * 3);
    for (let i = 0; i < nv; i++) for (let j = 0; j < 3; j++) positions[i * 3 + j] = out.vertProperties[i * np + j];
    return { positions, indices: Uint32Array.from(out.triVerts) };
  } finally {
    for (const o of made) try { o.delete(); } catch { /* already freed */ }
  }
}

// ---------------------------------------------------------------- storage: strip slots, hold-down, lid text
// The case base, measured on every size (print position): the floor is at z 2; along the low y wall a band 16.4 mm
// wide holds the four spare strip slots (2.9 mm between 1.2 mm ribs, the last rib next to the first lane, ribs up
// to z 12); then the lanes, 31.8 mm wide between walls up to z 10, all inside x -118 to 118. textY: the middle of
// the CABLE BUDDY lettering engraved 0.6 mm into the lid's top face (the face the lid prints on).
export const CASE_LAYOUT = Object.freeze({
  2: { band: -37.5, lanes: [[-21.1, 10.7], [11.9, 43.7]], textY: 1.32 },
  3: { band: -53.2, lanes: [[-36.8, -5], [-3.8, 28], [29.2, 61]], textY: 1.41 },
  4: { band: -69.16, lanes: [[-52.76, -20.96], [-19.76, 12.04], [13.24, 45.04], [46.24, 78.04]], textY: 1.47 },
  6: { band: -101.45, lanes: [[-85.05, -53.25], [-52.05, -20.25], [-19.05, 12.75], [13.95, 45.75], [46.95, 78.75], [79.95, 111.75]], textY: 1.54 },
});
export const STORE = Object.freeze({
  floor: 2, slotTop: 12, band: 16.4, slots: 4, rib: 1.2, slotClear: 0.5, inside: 118,
  moduleHeight: 17, holdClear: 0.5, holdRib: [2.0, 3.2], holdPads: 12, padPitch: 20, padWidth: 1.2,
  lidTop: 2, textDepth: 0.6, textBox: [-49, 50, 7.5], defaultText: 'CABLE BUDDY', defaultSize: 12,
});
export const TEXT_SIZE = Object.freeze({ min: 5, max: 30, default: STORE.defaultSize });
export const TEXT_STYLES = ['engraved', 'twoColor', 'none'];

// The spare strip slots for strips `thick` mm thick at their thickest (key and snap bump included): each slot is
// that plus 0.5 mm, as the original 2.9 mm slots were for the 2.4 mm strip with its bump. As many as fit in the band,
// at most four; the ribs between them share what is left. original: the case's own slots already fit.
export function stripSlots(thick) {
  const r6 = v => Math.round(v * 1e6) / 1e6, width = r6(thick + STORE.slotClear), orig = r6((STORE.band - STORE.slots * STORE.rib) / STORE.slots);
  if (width <= orig + 1e-9) return { count: STORE.slots, width: orig, rib: STORE.rib, original: true };
  const count = Math.max(1, Math.min(STORE.slots, Math.floor(STORE.band / (width + STORE.rib))));
  return { count, width, rib: r6((STORE.band - count * width) / count), original: false };
}

// Where the lid's inside is, closed on the base: the lid turns half round about the hinge axis (assembly.mjs HINGE),
// so a point y, z of the base is at lidY(y), lidZ(z) in the lid's print position.
export function lidFrame(baseBounds, lidBounds) {
  const by = baseBounds.hi[1] - 4.69, bz = baseBounds.lo[2] + 21, ly = lidBounds.lo[1] + 4.69, lz = lidBounds.lo[2] + 13;
  return { lidY: y => ly + by - y, lidZ: z => lz + bz - z };
}

// The hold-down: under the closed lid, two ribs along each lane come down to 0.5 mm above a module standing in it
// (or an attachment: every one has the module's 31 by 17 mm section), over its long edges where the module wall
// and the top of its strips are; pads across the strip band come down to 0.5 mm above a spare strip in its slot.
export function holdDownBoxes(lanes, baseBounds, lidBounds, stripHeight) {
  const L = CASE_LAYOUT[lanes], f = lidFrame(baseBounds, lidBounds), x = STORE.inside - 0.5, top = STORE.lidTop - 0.1, out = [];
  const box = (x0, x1, y0, y1, zBase) => {
    const a = f.lidY(y0), b = f.lidY(y1);
    out.push({ x: [x0, x1], y: [Math.min(a, b), Math.max(a, b)], z: [top, f.lidZ(zBase)] });
  };
  const moduleTop = STORE.floor + STORE.moduleHeight + STORE.holdClear;
  for (const [y0, y1] of L.lanes) {
    const [i, o] = STORE.holdRib;
    box(-x, x, y0 + i, y0 + o, moduleTop);
    box(-x, x, y1 - o, y1 - i, moduleTop);
  }
  const stripTop = STORE.floor + stripHeight + STORE.holdClear;
  for (let i = 0; i < STORE.holdPads; i++) {
    const cx = (i - (STORE.holdPads - 1) / 2) * STORE.padPitch;
    box(cx - STORE.padWidth / 2, cx + STORE.padWidth / 2, L.band + 0.3, L.band + STORE.band - 0.3, stripTop);
  }
  return out;
}

// Lane dividers (parts/case/lane-divider.stl) stand in a lane bumps down. In print position x runs from the divider's
// top at its low x to the floor at its high x (height above the floor: v = high x - x), y is across the lane and z is
// its 2 mm thickness. Near each side a slit (|y| 12.5 to 13.5) runs up from the floor to 20 mm and frees a springy
// finger 2.2 mm wide; a bump on it, 1.5 to 6.5 mm up, presses 0.25 mm into the 8 mm lane wall. The hold-down ribs
// (holdRib in from the lane walls: 12.7 to 13.9 mm from the lane middle) come down to 17.5 mm, below the fingers'
// roots. So with the hold-down the divider loses its top corners from 0.3 mm under the ribs and 0.3 mm in from them
// (notch, notchY), with a chamfer at the new corners; the slits end at slitTop, so the fingers hang from the part below
// the ribs, and are wider (slit), so the shorter fingers, 1.55 mm wide, press about as hard as the original ones
// (bending stiffness goes with width cubed over length cubed). The bumps are not touched.
export const DIVIDER = Object.freeze({
  notch: STORE.moduleHeight + STORE.holdClear - 0.3, notchY: 31.8 / 2 - STORE.holdRib[1] - 0.3, chamfer: 1,
  slit: [12.5, 14.15], slitTop: 15.2, oldSlit: [12.5, 13.5], oldSlitTop: 20,
});

const toManifold = (wasm, mesh, made) => {
  const m0 = new wasm.Mesh({ numProp: 3, vertProperties: Float32Array.from(mesh.positions), triVerts: Uint32Array.from(mesh.indices) });
  m0.merge();
  const m = new wasm.Manifold(m0); made.push(m); return m;
};
const toMesh = m => {
  const out = m.getMesh(), np = out.numProp, nv = out.vertProperties.length / np, positions = new Float64Array(nv * 3);
  for (let i = 0; i < nv; i++) for (let j = 0; j < 3; j++) positions[i * 3 + j] = out.vertProperties[i * np + j];
  return { positions, indices: Uint32Array.from(out.triVerts) };
};
const boundsOf = mesh => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], p = mesh.positions;
  for (let i = 0; i < p.length; i += 3) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], p[i + j]); hi[j] = Math.max(hi[j], p[i + j]); }
  return { lo, hi };
};
function withScope(wasm, fn) {
  const made = [], k = m => { made.push(m); return m; };
  try { return fn(k, made); } finally { for (const o of made) try { o.delete(); } catch { /* already freed */ } }
}
const cube = (wasm, k, x0, x1, y0, y1, z0, z1) => k(wasm.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]));

// The case base with spare strip slots for strips `thick` mm thick. Unchanged when its own slots fit.
export function caseBaseSlots(wasm, mesh, lanes, thick) {
  const plan = stripSlots(thick);
  if (plan.original) return mesh;
  return withScope(wasm, (k, made) => {
    const L = CASE_LAYOUT[lanes], X = STORE.inside, y0 = L.band;
    let m = toManifold(wasm, mesh, made);
    m = k(m.add(cube(wasm, k, -X - 0.5, X + 0.5, y0 - 0.05, y0 + STORE.band, STORE.floor - 0.1, STORE.slotTop)));
    const cuts = [];
    for (let j = 0; j < plan.count; j++) {
      const a = y0 + j * (plan.width + plan.rib);
      cuts.push(cube(wasm, k, -X, X, a, a + plan.width, STORE.floor, STORE.slotTop + 1));
    }
    return toMesh(k(m.subtract(k(wasm.Manifold.union(cuts)))));
  });
}

// The case lid with the hold-down ribs and pads (base: the base mesh it closes on, for where its inside is).
export function caseLidHoldDown(wasm, mesh, base, lanes, stripHeight) {
  return withScope(wasm, (k, made) => {
    const boxes = holdDownBoxes(lanes, boundsOf(base), boundsOf(mesh), stripHeight);
    const add = boxes.map(b => cube(wasm, k, b.x[0], b.x[1], b.y[0], b.y[1], b.z[0], b.z[1]));
    return toMesh(k(toManifold(wasm, mesh, made).add(k(wasm.Manifold.union(add)))));
  });
}

// The lane divider for the hold-down (see DIVIDER).
export function dividerHoldDown(wasm, mesh) {
  return withScope(wasm, (k, made) => {
    const D = DIVIDER, orig = toManifold(wasm, mesh, made), bb = orig.boundingBox();
    const floor = bb.max[0], top = floor - bb.min[0], z0 = bb.min[2] - 1, z1 = bb.max[2] + 1;
    // Boxes from v0 to v1 above the floor and |y| from y0 to y1, on both sides: through the divider (to cut), or exactly
    // its thickness (to add).
    const sides = (y0, y1, v0, v1, za = z0, zb = z1) => [y0, -y1].map(y => cube(wasm, k, floor - v1, floor - v0, y, y + y1 - y0, za, zb));
    const [a, c] = D.slit, r = (c - a) / 2, end = D.slitTop - r;
    // Close the old slits above the new slit ends, then cut the new slits, each with a round end.
    let m = k(orig.add(k(wasm.Manifold.union(sides(D.oldSlit[0] - 0.05, D.oldSlit[1] + 0.05, end, D.oldSlitTop + 0.5, bb.min[2], bb.max[2])))));
    const ends = [a + r, -(a + r)].map(y => k(k(wasm.Manifold.cylinder(z1 - z0, r, r, 64)).translate([floor - end, y, z0])));
    m = k(m.subtract(k(wasm.Manifold.union([...sides(a, c, -1, end), ...ends]))));
    // The top corners, and the chamfer at the new ones (each outline counterclockwise: a cross section keeps only those).
    const n = D.notchY, h = D.chamfer;
    const corner = s => { const p = [[top - h, n], [top - h, n + 1], [top + 1, n + 1], [top + 1, n - h], [top, n - h]].map(([v, y]) => [floor - v, s * y]); return s > 0 ? p : p.reverse(); };
    const chamfers = k(k(k(new wasm.CrossSection([corner(1), corner(-1)])).extrude(z1 - z0)).translate([0, 0, z0]));
    m = k(m.subtract(k(wasm.Manifold.union([...sides(n, n + 40, D.notch, top + 1), chamfers]))));
    return toMesh(m);
  });
}

// The lid's top text. The lid prints top down, so the text is cut into the face on the bed, upside down (mirrored
// in y) as the lid lies, which reads the right way round on the closed case. style engraved cuts it 0.6 mm deep,
// twoColor also returns the inlay that fills the cut (its own color), none leaves the top plain. The original
// CABLE BUDDY lettering is kept as it is unless the text or its size changes.
export function lidText(wasm, font, mesh, lanes, { text = STORE.defaultText, style = 'engraved', size = STORE.defaultSize } = {}) {
  const original = text === STORE.defaultText && Math.abs(size - STORE.defaultSize) < 1e-9;
  if (style === 'engraved' && original) return { body: mesh, inlay: null };
  if (style === 'twoColor' && !original) style = 'twoColorText';
  return withScope(wasm, (k, made) => {
    const L = CASE_LAYOUT[lanes], d = STORE.textDepth, [bx0, bx1, bh] = STORE.textBox;
    const lid = toManifold(wasm, mesh, made);
    if (style === 'twoColor') {
      const space = cube(wasm, k, bx0, bx1, L.textY - bh, L.textY + bh, 0, d);
      return { body: mesh, inlay: toMesh(k(space.subtract(lid))) };
    }
    const lo = boundsOf(mesh).lo, hi = boundsOf(mesh).hi, room = 2 * STORE.inside - 20;
    // Fill the old lettering (and anything else in that face) back to a plain top.
    let body = k(lid.add(cube(wasm, k, -STORE.inside + 2, STORE.inside - 2, L.textY - Math.min(size, 25) - 2, L.textY + Math.min(size, 25) + 2, 0, d + 0.1)));
    if (style === 'none' || !text.trim()) return { body: toMesh(body), inlay: null };
    const o = labelOutline(font, text.trim(), size, room);
    if (!o.contours.length) return { body: toMesh(body), inlay: null };
    const contours = o.contours.map(c => c.map(([u, v]) => [u, L.textY - (v - size / 2)]).reverse());
    const section = k(new wasm.CrossSection(contours, 'NonZero'));
    const cutter = k(k(section.extrude(d + 1)).translate([0, 0, -1]));
    const inlay = k(k(section.extrude(d)).intersect(cube(wasm, k, lo[0], hi[0], lo[1], hi[1], 0, d)));
    body = k(body.subtract(cutter));
    return { body: toMesh(body), inlay: style === 'twoColorText' ? toMesh(inlay) : null };
  });
}
