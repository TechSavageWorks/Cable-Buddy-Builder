// STL export of individual parts: one binary STL per distinct part, in print position (on the bed,
// centred on x 0, y 0). Identical copies (Module 1 to Module 4) become one file; the count says how
// many to print. A part made of several pieces (a 2 colour strip's body and numbers) gets one file
// per piece, since an STL holds one colour.

// Binary STL of one mesh ({ positions: [x, y, z, ...], indices: [a, b, c, ...] }).
export function stlBytes(mesh, header = 'Cable Buddy Builder') {
  const P = mesh.positions, I = mesh.indices, n = I.length / 3;
  const buf = new ArrayBuffer(84 + n * 50), v = new DataView(buf);
  const head = new TextEncoder().encode(header.slice(0, 79));
  new Uint8Array(buf, 0, 80).set(head);
  v.setUint32(80, n, true);
  let o = 84;
  for (let t = 0; t < n; t++) {
    const a = I[3 * t] * 3, b = I[3 * t + 1] * 3, c = I[3 * t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const x of [nx, ny, nz]) { v.setFloat32(o, x, true); o += 4; }
    for (const k of [a, b, c]) for (let j = 0; j < 3; j++) { v.setFloat32(o, P[k + j], true); o += 4; }
    v.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}

// A cheap fingerprint of a mesh's shape, to find identical copies.
function fingerprint(mesh) {
  const P = mesh.positions;
  let h = 2166136261 >>> 0;
  const step = Math.max(1, Math.floor(P.length / 4096));
  for (let i = 0; i < P.length; i += step) h = Math.imul(h ^ Math.round(P[i] * 1000), 16777619) >>> 0;
  return P.length + ':' + mesh.indices.length + ':' + h.toString(16);
}

const safe = s => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim();

// plates: the layout's plates, or the worker's slim copy (name and parts on each entry). Returns [{ name, title, count, bytes }] in plate order, name ending in .stl.
export function stlFiles(plates) {
  const seen = new Map(), out = [], used = new Set();
  for (const plate of plates) for (const e of plate.entries) {
    const it = e.item || e, key = it.parts.map(p => fingerprint(p.mesh)).join('|');
    const had = seen.get(key);
    if (had) { had.forEach(f => f.count++); continue; }
    const base = safe(it.name.replace(/ \d+$/, '')) || 'Part';
    const files = it.parts.map(p => {
      let name = base + (it.parts.length > 1 ? ' - ' + safe(p.name) : '');
      for (let i = 2; used.has(name.toLowerCase()); i++) name = base + (it.parts.length > 1 ? ' - ' + safe(p.name) : '') + ' (' + i + ')';
      used.add(name.toLowerCase());
      return { name: name + '.stl', title: name, count: 1, bytes: stlBytes(p.mesh, 'Cable Buddy Builder: ' + name) };
    });
    seen.set(key, files); out.push(...files);
  }
  return out;
}
