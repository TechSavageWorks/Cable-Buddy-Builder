// Mesh helpers shared by the app and the tests: STL in and out, welding, and plain transforms.

const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof window === 'undefined' && typeof WorkerGlobalScope === 'undefined';

// Read a file that ships with the app, relative to this module (works in Node and in the app's renderer/worker).
export async function readAsset(rel) {
  const url = new URL(rel, import.meta.url);
  if (isNode) {
    const { readFile } = await import('node:fs/promises');
    const buf = await readFile(url);
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error('Could not load ' + rel + ' (' + res.status + ')');
  return new Uint8Array(await res.arrayBuffer());
}

// Binary or ASCII STL -> { vertProperties: Float32Array (x,y,z...), triVerts: Uint32Array }, with exact duplicates welded.
export function parseStl(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tris = [];
  const n = bytes.byteLength >= 84 ? view.getUint32(80, true) : 0;
  if (bytes.byteLength === 84 + 50 * n && n > 0) {
    for (let i = 0; i < n; i++) {
      const o = 84 + i * 50 + 12;
      for (let k = 0; k < 9; k++) tris.push(view.getFloat32(o + k * 4, true));
    }
  } else {
    const text = new TextDecoder().decode(bytes);
    const re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
    let m;
    while ((m = re.exec(text))) tris.push(+m[1], +m[2], +m[3]);
    if (!tris.length || tris.length % 9) throw new Error('This is not a readable STL file.');
  }
  return weld(Float32Array.from(tris));
}

export function weld(flat) {
  const map = new Map(), verts = [], idx = new Uint32Array(flat.length / 3);
  for (let i = 0; i < idx.length; i++) {
    const x = flat[i * 3], y = flat[i * 3 + 1], z = flat[i * 3 + 2];
    const key = x + ',' + y + ',' + z;
    let id = map.get(key);
    if (id === undefined) { id = verts.length / 3; map.set(key, id); verts.push(x, y, z); }
    idx[i] = id;
  }
  return { vertProperties: Float32Array.from(verts), triVerts: idx };
}

export function writeStl(mesh, header = 'Cable Buddy Builder') {
  const v = mesh.vertProperties, t = mesh.triVerts, np = mesh.numProp || 3, n = t.length / 3;
  const buf = new ArrayBuffer(84 + 50 * n), view = new DataView(buf), bytes = new Uint8Array(buf);
  bytes.set(new TextEncoder().encode(header.slice(0, 80)));
  view.setUint32(80, n, true);
  for (let i = 0; i < n; i++) {
    const p = [0, 1, 2].map(k => [v[t[i * 3 + k] * np], v[t[i * 3 + k] * np + 1], v[t[i * 3 + k] * np + 2]]);
    const ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2];
    const wx = p[2][0] - p[0][0], wy = p[2][1] - p[0][1], wz = p[2][2] - p[0][2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz) || 1;
    const o = 84 + i * 50;
    view.setFloat32(o, nx / l, true); view.setFloat32(o + 4, ny / l, true); view.setFloat32(o + 8, nz / l, true);
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) view.setFloat32(o + 12 + k * 12 + c * 4, p[k][c], true);
  }
  return bytes;
}

// Plain mesh: { positions: Float64Array (x,y,z...), indices: Uint32Array }
export function fromManifold(m) {
  const mesh = m.getMesh(), np = mesh.numProp, nv = mesh.vertProperties.length / np;
  const positions = new Float64Array(nv * 3);
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) positions[i * 3 + k] = mesh.vertProperties[i * np + k];
  return { positions, indices: Uint32Array.from(mesh.triVerts) };
}

export function bounds(meshes) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes) {
    const p = m.positions;
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
      if (p[i + k] < lo[k]) lo[k] = p[i + k];
      if (p[i + k] > hi[k]) hi[k] = p[i + k];
    }
  }
  return { lo, hi };
}

// Apply rows R (3x3, a proper rotation) and offset t to a plain mesh, returning a new mesh.
export function transformMesh(m, R, t = [0, 0, 0]) {
  const p = m.positions, out = new Float64Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    out[i] = R[0][0] * x + R[0][1] * y + R[0][2] * z + t[0];
    out[i + 1] = R[1][0] * x + R[1][1] * y + R[1][2] * z + t[1];
    out[i + 2] = R[2][0] * x + R[2][1] * y + R[2][2] * z + t[2];
  }
  return { positions: out, indices: m.indices };
}

export function meshVolume(m) {
  const p = m.positions, t = m.indices;
  let v = 0;
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i] * 3, b = t[i + 1] * 3, c = t[i + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return v / 6;
}

// Every edge used once in each direction: the mesh is closed and consistently oriented.
export function isClosed(m) {
  const t = m.indices, count = new Map();
  for (let i = 0; i < t.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = t[i + k], b = t[i + (k + 1) % 3], key = a * 4294967296 + b;
    count.set(key, (count.get(key) || 0) + 1);
  }
  for (const [key, c] of count) {
    const a = Math.floor(key / 4294967296), b = key % 4294967296;
    if (count.get(b * 4294967296 + a) !== c) return false;
  }
  return true;
}
