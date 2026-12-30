'use strict';
// Files the window may load through app://cbb/, and nothing else.
const path = require('node:path');
const fs = require('node:fs');

const ALLOWED = [
  /^app\/[A-Za-z0-9_\-/.]+\.(?:html|css|mjs|js|json|svg|png)$/,
  /^parts\/(?:base|case|fonts|accessories|v3)\/[A-Za-z0-9_\-]+\.(?:stl|ttf)$/,
  /^assets\/icon\.png$/,
  /^node_modules\/manifold-3d\/manifold\.(?:js|wasm)$/,
  /^node_modules\/opentype\.js\/dist\/opentype\.mjs$/,
  /^node_modules\/fflate\/esm\/browser\.js$/,
  /^node_modules\/three\/build\/three\.(?:module|core)\.js$/,
];
const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', mjs: 'text/javascript; charset=utf-8', js: 'text/javascript; charset=utf-8',
  json: 'application/json', svg: 'image/svg+xml', png: 'image/png', wasm: 'application/wasm', stl: 'application/octet-stream', ttf: 'font/ttf' };

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "worker-src 'self'", "style-src 'self'",
  "img-src 'self' data: blob:", "font-src 'self'", "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

function resolveAppFile(root, url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'app:' || u.host !== 'cbb' || u.search || u.hash) return null;
  let rel;
  try { rel = decodeURIComponent(u.pathname).replace(/^\/+/, ''); } catch { return null; }
  if (rel.includes('..') || rel.includes('\\') || !ALLOWED.some(re => re.test(rel))) return null;
  const full = path.join(root, rel);
  if (!full.startsWith(path.join(root, path.sep)) && full !== root) return null;
  try { if (!fs.statSync(full).isFile()) return null; } catch { return null; }
  return { path: full, type: TYPES[path.extname(full).slice(1).toLowerCase()] || 'application/octet-stream' };
}

module.exports = { resolveAppFile, CONTENT_SECURITY_POLICY, ALLOWED };
