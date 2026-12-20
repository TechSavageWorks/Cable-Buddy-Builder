// Port numbers as flat outlines, measured like Fusion's sketch text in CableBuddy_Strips.py:
// Roboto Condensed Bold, a "1" exactly `height * 7.2099 / 7.2` tall, sitting on the baseline,
// each label centered on its ink (not its advance width).

import { parse } from '../../node_modules/opentype.js/dist/opentype.mjs';
import { readAsset } from './mesh.mjs';

const ONE_RATIO = 7.2099 / 7.2;   // "1" height over the nominal digit height in the verified Fusion build
let fontPromise = null;

export function loadFont() {
  if (!fontPromise) fontPromise = readAsset('../../parts/fonts/RobotoCondensed-Bold.ttf').then(b => parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
  return fontPromise;
}

function flatten(commands) {
  const contours = [];
  let cur = null, x = 0, y = 0, sx = 0, sy = 0;
  const push = (px, py) => {
    const last = cur[cur.length - 1];
    if (!last || Math.abs(last[0] - px) > 1e-9 || Math.abs(last[1] - py) > 1e-9) cur.push([px, py]);
  };
  for (const c of commands) {
    if (c.type === 'M') { if (cur && cur.length > 2) contours.push(cur); cur = []; x = sx = c.x; y = sy = c.y; push(x, y); }
    else if (c.type === 'L') { x = c.x; y = c.y; push(x, y); }
    else if (c.type === 'Q') {
      const n = Math.min(16, Math.max(3, Math.ceil(Math.hypot(c.x - x, c.y - y) / 0.12)));
      for (let i = 1; i <= n; i++) { const t = i / n, a = (1 - t) ** 2, b = 2 * (1 - t) * t, d = t * t; push(a * x + b * c.x1 + d * c.x, a * y + b * c.y1 + d * c.y); }
      x = c.x; y = c.y;
    } else if (c.type === 'C') {
      const n = Math.min(20, Math.max(4, Math.ceil(Math.hypot(c.x - x, c.y - y) / 0.12)));
      for (let i = 1; i <= n; i++) {
        const t = i / n, a = (1 - t) ** 3, b = 3 * (1 - t) ** 2 * t, d = 3 * (1 - t) * t * t, e = t ** 3;
        push(a * x + b * c.x1 + d * c.x2 + e * c.x, a * y + b * c.y1 + d * c.y2 + e * c.y);
      }
      x = c.x; y = c.y;
    } else if (c.type === 'Z') {
      if (cur) { const f = cur[0], l = cur[cur.length - 1]; if (cur.length > 1 && Math.abs(f[0] - l[0]) < 1e-9 && Math.abs(f[1] - l[1]) < 1e-9) cur.pop(); if (cur.length > 2) contours.push(cur); }
      cur = null; x = sx; y = sy;
    }
  }
  if (cur && cur.length > 2) contours.push(cur);
  return contours;
}

const area = c => { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

// -> { contours: [[[u, v], ...]], width, inkLeft, inkRight } in mm, u to the right, v up, baseline at v = 0,
// centered on the ink (u = 0 is the middle of the ink). Outer contours counter-clockwise.
export function labelOutline(font, text, height, maxWidth = Infinity) {
  const one = font.charToGlyph('1').getBoundingBox();
  let size = height * ONE_RATIO / (one.y2 - one.y1) * font.unitsPerEm;
  let contours = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const path = font.getPath(text, 0, 0, size, { kerning: true });
    contours = flatten(path.commands).map(c => c.map(([x, y]) => [x, -y]));   // opentype is y-down
    if (!contours.length) return { contours: [], width: 0 };
    const us = contours.flat().map(p => p[0]);
    const w = Math.max(...us) - Math.min(...us);
    if (w <= maxWidth || attempt) break;
    size *= maxWidth / w;
  }
  const us = contours.flat().map(p => p[0]), lo = Math.min(...us), hi = Math.max(...us), mid = (lo + hi) / 2;
  contours = contours.map(c => c.map(([u, v]) => [u - mid, v]));
  // Fonts wind their outer contours one way or the other; make the biggest contour counter-clockwise.
  const big = contours.reduce((a, c) => Math.abs(area(c)) > Math.abs(area(a)) ? c : a);
  if (area(big) < 0) contours = contours.map(c => c.slice().reverse());
  return { contours, width: hi - lo, size };
}
