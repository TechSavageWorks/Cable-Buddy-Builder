// Plate layout, after Cable Buddy v2/source/plate_pack.py and MakerWorld Profile/make_profile.py:
// parts in rows from the front of the bed, clear of the bed edges, of the X1/P1 blocked front-left corner
// (check the projected outline for a large case with protruding mounts) and, on multi-color
// plates, of a spot for the prime tower at the back right.

import { bounds, transformMesh } from './mesh.mjs';

export const PRINTERS = Object.freeze({
  bambu256: {
    id: 'bambu256', name: 'Bambu Lab X1, X1E, P1S, P1P or A1 (256 x 256 mm bed)',
    bed: [256, 256], blocked: [[0, 0, 18, 28]], blockedClear: 1.5,
  },
});

const EDGE = 4, GAP = 5, TOWER = [35, 45], TOWER_MARGIN = 5;

const ROT90 = [[0, -1, 0], [1, 0, 0], [0, 0, 1]];

// item: { name, parts: [{ name, role, mesh }] } in print orientation. Returns a copy centered on (0, 0) with z min 0.
export function normalize(item, rotate = false) {
  let parts = item.parts.map(p => ({ ...p, mesh: rotate ? transformMesh(p.mesh, ROT90) : p.mesh }));
  const b = bounds(parts.map(p => p.mesh));
  const t = [-(b.lo[0] + b.hi[0]) / 2, -(b.lo[1] + b.hi[1]) / 2, -b.lo[2]];
  parts = parts.map(p => ({ ...p, mesh: transformMesh(p.mesh, [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t) }));
  return { ...item, parts, w: b.hi[0] - b.lo[0], d: b.hi[1] - b.lo[1], h: b.hi[2] - b.lo[2], rotated: rotate };
}

const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

function blockedRects(printer, withTower) {
  const c = printer.blockedClear, rects = printer.blocked.map(r => [r[0] - 100, r[1] - 100, r[2] + c, r[3] + c]);
  if (withTower) {
    const [W, D] = printer.bed;
    rects.push([W - TOWER_MARGIN - TOWER[0] - TOWER_MARGIN, D - TOWER_MARGIN - TOWER[1] - TOWER_MARGIN, W + 100, D + 100]);
  }
  return rects;
}

function fits(rect, printer, blocks, edge = EDGE) {
  const [W, D] = printer.bed;
  if (rect[0] < edge - 1e-6 || rect[1] < edge - 1e-6 || rect[2] > W - edge + 1e-6 || rect[3] > D - edge + 1e-6) return false;
  return !blocks.some(b => overlaps(rect, b));
}

// Shelf packing of `items` (normalized) onto as many plates as needed. Returns [[{ item, x, y }]] where (x, y) is the item center.
function shelfPack(items, printer, blocks) {
  const [W, D] = printer.bed, plates = [];
  let plate = [], rowY = EDGE, rowH = 0, x = EDGE;
  const tryPlace = it => {
    for (let guard = 0; guard < 20; guard++) {
      const rect = [x, rowY, x + it.w, rowY + it.d];
      if (rect[2] > W - EDGE + 1e-6 || rect[3] > D - EDGE + 1e-6) return false;
      const hit = blocks.find(b => overlaps(rect, b));
      if (!hit) { plate.push({ item: it, x: x + it.w / 2, y: rowY + it.d / 2 }); x += it.w + GAP; rowH = Math.max(rowH, it.d); return true; }
      if (hit[0] <= x + 1e-6) x = hit[2]; else return false;   // a block on the left: step past it; on the right: row is full
    }
    return false;
  };
  for (const it of items) {
    if (tryPlace(it)) continue;
    rowY += rowH + GAP; rowH = 0; x = EDGE;                    // next row
    if (tryPlace(it)) continue;
    if (plate.length) plates.push(plate);                       // next plate
    plate = []; rowY = EDGE; rowH = 0; x = EDGE;
    if (!tryPlace(it)) return null;                             // does not fit an empty plate this way
  }
  if (plate.length) plates.push(plate);
  return plates;
}

// Neat grid: rows that all start at the same left edge, the whole group centered on the bed and moved
// only as far as it must to stay clear of the blocked corner and the prime tower spot. Rows are filled
// from the front; each part sits centered in its row's depth. Returns null when a plate's group cannot
// be placed this way (the shelf packer then takes over).
function gridPack(items, printer, blocks) {
  const [W, D] = printer.bed, uw = W - 2 * EDGE, ud = D - 2 * EDGE;
  const rows = [];
  for (const it of items) {
    if (it.w > uw || it.d > ud) return null;
    const r = rows[rows.length - 1];
    if (r && r.w + GAP + it.w <= uw + 1e-6) { r.items.push(it); r.w += GAP + it.w; r.d = Math.max(r.d, it.d); }
    else rows.push({ items: [it], w: it.w, d: it.d });
  }
  // Rows onto plates, as many as fit the bed's depth.
  const groups = [];
  let cur = [], h = 0;
  for (const r of rows) {
    const nh = cur.length ? h + GAP + r.d : r.d;
    if (cur.length && nh > ud + 1e-6) { groups.push(cur); cur = [r]; h = r.d; } else { cur.push(r); h = nh; }
  }
  if (cur.length) groups.push(cur);
  const plates = [];
  for (const g of groups) {
    const bw = Math.max(...g.map(r => r.w)), bh = g.reduce((a, r) => a + r.d, 0) + GAP * (g.length - 1);
    const entries = [];
    let y = 0;
    for (const r of g) {
      let x = 0;
      for (const it of r.items) { entries.push({ item: it, x: x + it.w / 2, y: y + r.d / 2 }); x += it.w + GAP; }
      y += r.d + GAP;
    }
    const rects = entries.map(e => [e.x - e.item.w / 2, e.y - e.item.d / 2, e.x + e.item.w / 2, e.y + e.item.d / 2]);
    // Offsets of the group on a 0.5 mm grid, nearest the centered spot first.
    const cx = (W - bw) / 2, cy = (D - bh) / 2;
    let best = null;
    for (let oy = EDGE; oy + bh <= D - EDGE + 1e-6; oy += 0.5) for (let ox = EDGE; ox + bw <= W - EDGE + 1e-6; ox += 0.5) {
      const dist = (ox - cx) ** 2 + (oy - cy) ** 2;
      if (best && dist >= best.dist) continue;
      if (rects.every(r => fits([r[0] + ox, r[1] + oy, r[2] + ox, r[3] + oy], printer, blocks))) best = { dist, ox, oy };
    }
    if (!best) return null;
    entries.forEach(e => { e.x += best.ox; e.y += best.oy; });
    plates.push(entries);
  }
  return plates;
}

// Move a plate's parts together towards the middle of the bed, as far as they stay clear.
function center(entries, printer, blocks) {
  const [W, D] = printer.bed;
  const rects = entries.map(e => [e.x - e.item.w / 2, e.y - e.item.d / 2, e.x + e.item.w / 2, e.y + e.item.d / 2]);
  const lo = [Math.min(...rects.map(r => r[0])), Math.min(...rects.map(r => r[1]))];
  const hi = [Math.max(...rects.map(r => r[2])), Math.max(...rects.map(r => r[3]))];
  const want = [(W - lo[0] - hi[0]) / 2, (D - lo[1] - hi[1]) / 2];
  const ok = (dx, dy) => rects.every(r => fits([r[0] + dx, r[1] + dy, r[2] + dx, r[3] + dy], printer, blocks));
  for (const [fx, fy] of [[1, 1], [1, 0], [0, 1]]) {
    for (let t = 1; t >= 0; t -= 0.05) {
      const dx = want[0] * t * fx, dy = want[1] * t * fy;
      if (ok(dx, dy)) {
        if (Math.abs(dx) + Math.abs(dy) > 1e-9) entries.forEach(e => { e.x += dx; e.y += dy; });
        if (fx && fy) return;
        break;
      }
    }
  }
}

// One big part alone on a plate: every quarter turn, positions on a 0.5 mm grid nearest the middle first,
// keeping only 1 mm from the bed edges (as the 6-lane case needs).
function placeAlone(item, printer, blocks) {
  const [W, D] = printer.bed;
  let best = null;
  for (const rot of [false, true]) {
    const it = rot ? normalize(item, true) : item;
    for (let y = 1; y + it.d <= D - 1 + 1e-9; y += 0.5) for (let x = 1; x + it.w <= W - 1 + 1e-9; x += 0.5) {
      const r = [x, y, x + it.w, y + it.d];
      if (!fits(r, printer, blocks, 1)) continue;
      const dist = (x + it.w / 2 - W / 2) ** 2 + (y + it.d / 2 - D / 2) ** 2;
      if (!best || dist < best.dist - 1e-9) best = { dist, entry: { item: it, x: x + it.w / 2, y: y + it.d / 2 } };
    }
  }
  return best ? [best.entry] : null;
}

// A case mount can set the left edge of the box without reaching its front corner.
// Keep the usual 1.5 mm clearance around every projected triangle. Also require
// a line separating the entire convex outline from the corner expanded by 1 mm.
// For each vertex, dx * slope + dy > 0 bounds a positive separating slope.
// If there is no common slope, even an empty recess might cross the slicer's hull.
function shellClearsCorner(entry, printer) {
  const { item, x, y } = entry;
  if (item.parts.length !== 1 || !['caseBase', 'caseLid'].includes(item.parts[0].colorKey)) return false;
  if (printer.blocked.length !== 1) return false;
  const [left, front, right, back] = printer.blocked[0];
  if (left !== 0 || front !== 0) return false;
  const { positions: p, indices } = item.parts[0].mesh;
  const dx = x - right, dy = y - back, gap = printer.blockedClear;
  let minSlope = 0, maxSlope = Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const u = p[i] + dx - 1, v = p[i + 1] + dy - 1;
    if (u <= 0 && v <= 0) return false;
    if (u < 0) maxSlope = Math.min(maxSlope, -v / u);
    if (v < 0) minSlope = Math.max(minSlope, -v / u);
  }
  if (!(maxSlope > minSlope + 1e-5)) return false;
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    if (Math.min(p[a], p[b], p[c]) + dx < gap &&
        Math.min(p[a + 1], p[b + 1], p[c + 1]) + dy < gap) return false;
  }
  return true;
}

// Try one clockwise turn at the back right, with the original print face down.
// Only a single shell without a prime tower can use this placement.
function placeWideShell(item, printer) {
  const [W, D] = printer.bed;
  if (item.d > W - 2 || item.w > D - 2) return null;
  const clockwise = [[0, 1, 0], [-1, 0, 0], [0, 0, 1]];
  const parts = item.parts.map(p => ({ ...p, mesh: transformMesh(p.mesh, clockwise) }));
  const it = { ...item, parts, w: item.d, d: item.w, rotated: true };
  const entry = { item: it, x: W - 1 - it.w / 2, y: D - 1 - it.d / 2 };
  return shellClearsCorner(entry, printer) ? [entry] : null;
}

// A free spot for the prime tower (make_profile.py tower_spot): back right first.
export function towerSpot(entries, printer) {
  const [W, D] = printer.bed, [w, d] = TOWER, m = TOWER_MARGIN;
  const rects = entries.map(e => [e.x - e.item.w / 2, e.y - e.item.d / 2, e.x + e.item.w / 2, e.y + e.item.d / 2]);
  const corner = printer.blocked;
  for (let y = Math.floor(D - m - d); y >= m; y -= 2) for (let x = Math.floor(W - m - w); x >= m; x -= 2) {
    if (corner.some(c => x < c[2] + m && y < c[3] + m)) continue;
    if (rects.every(r => x + w + m <= r[0] || x >= r[2] + m || y + d + m <= r[1] || y >= r[3] + m)) return [x, y];
  }
  return [W - m - w, D - m - d];
}

export class PlateFitError extends Error {}

// groups: [{ title, multiColor, items: [{ name, parts }] }]  ->  plates: [{ title, multiColor, entries, tower }]
export function layoutPlates(groups, printer = PRINTERS.bambu256) {
  const plates = [];
  for (const g of groups) {
    if (!g.items.length) continue;
    const blocks = blockedRects(printer, g.multiColor);
    const items = g.items.map(it => normalize(it));
    if (g.sort) items.sort((a, b) => b.d - a.d || b.w - a.w);   // deepest first packs mixed parts into fewer rows
    let packed = gridPack(items, printer, blocks);
    const neat = !!packed;
    if (!packed) packed = shelfPack(items, printer, blocks);
    if (!packed) packed = items.map(it => {
      const plate = placeAlone(it, printer, blocks);
      if (plate) return plate;
      if (items.length === 1 && !g.multiColor) {
        const wide = placeWideShell(it, printer);
        if (wide) return wide;
      }
      const reason = g.multiColor ? ' and the prime tower' : '';
      const advice = g.multiColor ? 'Try one color.' : 'Try fewer lanes or Auto for the spare strip slots.';
      throw new PlateFitError(it.name + ' needs more space on this ' + printer.bed.join(' x ') +
        ' mm bed after allowing for the blocked corner' + reason + '. ' + advice + ' You can also save STLs for a larger bed.');
    });
    packed.forEach((entries, i) => {
      if (!neat) center(entries, printer, blocks);
      const title = g.title + (packed.length > 1 ? ' (' + (i + 1) + ' of ' + packed.length + ')' : '');
      plates.push({ title, multiColor: !!g.multiColor, entries, tower: towerSpot(entries, printer) });
    });
  }
  return plates;
}

// Independent check of a finished layout (used by the tests and before every export).
export function checkPlates(plates, printer = PRINTERS.bambu256) {
  const [W, D] = printer.bed, issues = [];
  for (const p of plates) {
    const rects = [];
    for (const e of p.entries) {
      const b = bounds(e.item.parts.map(q => q.mesh));
      const r = [b.lo[0] + e.x, b.lo[1] + e.y, b.hi[0] + e.x, b.hi[1] + e.y];
      if (Math.abs(b.lo[2]) > 1e-4) issues.push(p.title + ': ' + e.item.name + ' does not sit on the bed');
      if (r[0] < 0.5 || r[1] < 0.5 || r[2] > W - 0.5 || r[3] > D - 0.5) issues.push(p.title + ': ' + e.item.name + ' is too close to the bed edge');
      for (const c of printer.blocked) {
        if (!overlaps(r, [c[0] - 1, c[1] - 1, c[2] + printer.blockedClear - 1e-6, c[3] + printer.blockedClear - 1e-6])) continue;
        const solo = p.entries.length === 1 && !p.multiColor && r[0] >= 1 && r[1] >= 1 && r[2] <= W - 1 + 1e-6 && r[3] <= D - 1 + 1e-6;
        if (!solo || !shellClearsCorner(e, printer)) issues.push(p.title + ': ' + e.item.name + ' reaches into the blocked corner');
      }
      for (const q of rects) if (overlaps([r[0] - 2, r[1] - 2, r[2] + 2, r[3] + 2], q)) issues.push(p.title + ': ' + e.item.name + ' is closer than 2 mm to another part');
      rects.push(r);
    }
    if (p.multiColor) {
      const t = [p.tower[0], p.tower[1], p.tower[0] + TOWER[0], p.tower[1] + TOWER[1]];
      if (rects.some(r => overlaps(t, r))) issues.push(p.title + ': the prime tower spot overlaps a part');
    }
  }
  return issues;
}
