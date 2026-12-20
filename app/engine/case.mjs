// Case hinges and locks. The case parts (parts/case) are a plain extrusion along x between their end
// walls, except for two bands along the long edges: the hinge band (knuckle pairs, 5 units at
// x = 0, +-43.68, +-87.36) and the lock band (posts for a clasp, 3 units at x = 0, +-87.36). Measured on
// every lane width, the bands are otherwise the same everywhere, and the lid's top design stays clear of
// them. To change the counts, each band is first cleared (every unit replaced by a stretched copy of a
// plain stretch of the same band), then a copy of the center unit is put at each new position.
// Units are spread evenly over +-87.36 mm, so 5 hinges and 3 locks give back the original parts.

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
