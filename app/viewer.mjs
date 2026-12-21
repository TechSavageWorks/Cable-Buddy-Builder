// 3D view: the assembled module, or every print plate side by side as in Bambu Studio's Prepare view.
// Drag to turn, right-drag to move, wheel to zoom, double-click to fit. Draws only when something changes.
// Each view (assembly, plates) keeps its own camera: a redraw after a settings change never moves it.
import * as THREE from '../node_modules/three/build/three.module.js';
import { columns } from './engine/bambu.mjs';
import { partColor } from './engine/colors.mjs';

const css = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

// Plates sit in Bambu Studio's grid: 1.2 bed widths apart, in rows of columns(n) plates.

function addLights(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(-1, -2, 3); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.6); rim.position.set(2, 1.5, 1); scene.add(rim);
}

// Smooth shading across curves, sharp at edges: each corner takes the area-weighted normal of the faces that meet
// there and turn less than CREASE from its own face. Flat shading drew every small facet of a curve (hinge
// knuckles, clasp ears, rounded pockets) in its own shade, so curved parts looked rough.
const CREASE = Math.cos(35 * Math.PI / 180), shaded = new WeakMap(); // the same mesh is drawn many times on the plates
export function creasedNormals(positions, indices) {
  const nTri = indices.length / 3, fn = new Float64Array(nTri * 3), unit = new Float64Array(nTri * 3);
  const keyOf = new Map(), vk = new Int32Array(positions.length / 3);
  for (let v = 0; v < vk.length; v++) {
    const k = Math.round(positions[3 * v] * 1e4) + ',' + Math.round(positions[3 * v + 1] * 1e4) + ',' + Math.round(positions[3 * v + 2] * 1e4);
    let id = keyOf.get(k); if (id === undefined) { id = keyOf.size; keyOf.set(k, id); } vk[v] = id;
  }
  const around = Array.from({ length: keyOf.size }, () => []);
  for (let f = 0; f < nTri; f++) {
    const a = 3 * indices[3 * f], b = 3 * indices[3 * f + 1], c = 3 * indices[3 * f + 2];
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const wx = positions[c] - positions[a], wy = positions[c + 1] - positions[a + 1], wz = positions[c + 2] - positions[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1;
    fn[3 * f] = x; fn[3 * f + 1] = y; fn[3 * f + 2] = z; unit[3 * f] = x / l; unit[3 * f + 1] = y / l; unit[3 * f + 2] = z / l;
    for (let k = 0; k < 3; k++) around[vk[indices[3 * f + k]]].push(f);
  }
  const position = new Float32Array(nTri * 9), normal = new Float32Array(nTri * 9);
  for (let f = 0; f < nTri; f++) for (let k = 0; k < 3; k++) {
    const v = indices[3 * f + k], o = 9 * f + 3 * k;
    position[o] = positions[3 * v]; position[o + 1] = positions[3 * v + 1]; position[o + 2] = positions[3 * v + 2];
    let x = 0, y = 0, z = 0;
    for (const g of around[vk[v]]) {
      if (unit[3 * f] * unit[3 * g] + unit[3 * f + 1] * unit[3 * g + 1] + unit[3 * f + 2] * unit[3 * g + 2] < CREASE) continue;
      x += fn[3 * g]; y += fn[3 * g + 1]; z += fn[3 * g + 2];
    }
    const l = Math.hypot(x, y, z) || 1;
    normal[o] = x / l; normal[o + 1] = y / l; normal[o + 2] = z / l;
  }
  return { position, normal };
}

export class Viewer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.localClippingEnabled = true;
    // Cross section of the Assembled view: one plane cuts every part (see setSection).
    this.section = { axis: 'off', cut: 50, flip: false }; this.clip = new THREE.Plane(); this.box = new THREE.Box3();
    this.scene = new THREE.Scene(); addLights(this.scene);
    this.camera = new THREE.PerspectiveCamera(35, 1, 1, 50000);
    this.camera.up.set(0, 0, 1);
    this.group = new THREE.Group(); this.scene.add(this.group);
    this.target = new THREE.Vector3(); this.dist = 300; this.theta = -2.2; this.phi = 1.0;
    this.home = null; this.mode = null; this.views = {}; this.dirty = true; this.plates = null; this.onPick = null;
    this.raycaster = new THREE.Raycaster();
    this.bindControls();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
    const loop = () => { if (this.dirty) { this.dirty = false; this.place(); this.renderer.render(this.scene, this.camera); } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  resize() {
    const el = this.canvas.parentElement, w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.dirty = true;
  }

  place() {
    const s = Math.sin(this.phi);
    this.camera.position.set(this.target.x + this.dist * s * Math.cos(this.theta), this.target.y + this.dist * s * Math.sin(this.theta), this.target.z + this.dist * Math.cos(this.phi));
    this.camera.lookAt(this.target);
  }

  bindControls() {
    let drag = null;
    const c = this.canvas;
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, pan: e.button !== 0 || e.shiftKey }; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointerup', e => {
      const click = drag && !drag.pan && Math.abs(e.clientX - drag.x0) + Math.abs(e.clientY - drag.y0) < 4;
      drag = null; c.releasePointerCapture(e.pointerId);
      if (click) this.pick(e);
    });
    c.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (drag.pan) {
        const k = this.dist * 0.0016, right = new THREE.Vector3(), up = new THREE.Vector3();
        this.camera.matrix.extractBasis(right, up, new THREE.Vector3());
        this.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
      } else {
        this.theta -= dx * 0.008; this.phi = Math.min(Math.PI - 0.05, Math.max(0.05, this.phi - dy * 0.008));
      }
      this.dirty = true;
    });
    c.addEventListener('wheel', e => { e.preventDefault(); this.dist = Math.min(20000, Math.max(20, this.dist * Math.exp(e.deltaY * 0.001))); this.dirty = true; }, { passive: false });
    c.addEventListener('dblclick', () => this.fit());
    c.addEventListener('keydown', e => {
      const step = 0.12;
      if (e.key === 'ArrowLeft') this.theta += step; else if (e.key === 'ArrowRight') this.theta -= step;
      else if (e.key === 'ArrowUp') this.phi = Math.max(0.05, this.phi - step); else if (e.key === 'ArrowDown') this.phi = Math.min(Math.PI - 0.05, this.phi + step);
      else if (e.key === '+' || e.key === '=') this.dist *= 0.85; else if (e.key === '-') this.dist /= 0.85;
      else if (e.key === 'Home') this.fit(); else return;
      e.preventDefault(); this.dirty = true;
    });
  }

  // A click on a plate (its bed, label or parts) selects it.
  pick(e) {
    if (!this.plates || !this.onPick) return;
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.plates.map(p => p.group), true)[0];
    if (!hit) return;
    let o = hit.object;
    while (o && o.userData.plate === undefined) o = o.parent;
    if (o) this.onPick(o.userData.plate);
  }

  cameraState() { return { target: this.target.clone(), dist: this.dist, theta: this.theta, phi: this.phi }; }

  // Switch to a view and return the camera to keep for it: the current one on a redraw of the same view,
  // the one left there last time when coming back, or null the first time (then the view is fitted).
  enter(mode) {
    if (this.mode === mode) return this.cameraState();
    if (this.mode) this.views[this.mode] = this.cameraState();
    this.mode = mode;
    return this.views[mode] || null;
  }

  clear() {
    for (const o of [...this.group.children]) { this.group.remove(o); dispose(o); }
    if (this.outline) this.outline.visible = false;
    this.plates = null;
  }

  // host: a part with an inlay set into its face (the case lid with its text). Every other part is drawn slightly
  // pushed back, which lets a coplanar part win, but edge-on faces are pushed back far; on the lid that let its text
  // show through at the foot of each hold-down rib, so the lid is drawn without the push and its text keeps it.
  meshObject(mesh, color, { matrix = null, host = false } = {}) {
    if (!shaded.has(mesh)) shaded.set(mesh, creasedNormals(mesh.positions, mesh.indices));
    const g = new THREE.BufferGeometry(), { position, normal } = shaded.get(mesh);
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.62, metalness: 0.02, side: THREE.DoubleSide, polygonOffset: !host, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const o = new THREE.Mesh(g, m);
    o.userData.src = mesh;
    if (matrix) { o.matrixAutoUpdate = false; o.matrix.copy(matrix); }
    return o;
  }

  // items: [{ mesh, color, matrix }] in the design frame; matrix is row-major 4 x 4 or null.
  // refit: a different set of parts, so fit the camera to it rather than keep where it was.
  showAssembly(items, refit = false) {
    const kept = this.enter('assembly'), keep = refit ? null : kept;
    this.clear();
    for (const it of items) {
      if (!it.mesh) continue;
      const m = it.matrix ? new THREE.Matrix4().set(...it.matrix) : null;
      this.group.add(this.meshObject(it.mesh, it.color, { matrix: m, host: !!it.host }));
    }
    // Placed parts keep their own matrix; bring the world matrices up to date so the fit sees where they are.
    this.group.updateMatrixWorld(true);
    this.box.setFromObject(this.group);
    this.applySection();
    this.frame(this.group, 0.8, false, keep);
  }

  // Cross section: axis 'off', 'x', 'y' or 'z'; cut in percent of the shown parts' size along it, taken when the
  // parts were drawn, so moving a slider does not move the plane. The half nearer the camera when the axis is picked
  // is cut away, so the cut face looks at you; flip keeps that half instead. Inside a cut part its back faces show
  // hatched in the section color, so the cut face reads as solid and stands out from the part (owner: the cut must be
  // clearly visible, also on gray parts), and an outline is traced where the plane meets each part.
  setSection(section) {
    const axis = section.axis ?? this.section.axis;
    if (axis !== this.section.axis || this.section.keepHigh === undefined) {
      const k = 'xyz'.indexOf(axis), mid = this.box.isEmpty() || k < 0 ? 0 : (this.box.min.getComponent(k) + this.box.max.getComponent(k)) / 2;
      this.place(); this.section.keepHigh = k < 0 ? true : this.camera.position.getComponent(k) < mid;
    }
    this.section = { ...this.section, ...section };
    if (this.mode === 'assembly') this.applySection();
  }
  applySection() {
    const { axis, cut, flip } = this.section, on = axis !== 'off' && !this.box.isEmpty();
    if (on) {
      const k = 'xyz'.indexOf(axis), lo = this.box.min.getComponent(k), hi = this.box.max.getComponent(k);
      const at = lo + (hi - lo) * cut / 100, keepHigh = this.section.keepHigh !== flip;
      const n = new THREE.Vector3().setComponent(k, keepHigh ? 1 : -1);
      this.clip.set(n, keepHigh ? -at : at);   // three keeps what lies on the side the normal points to
    }
    for (const o of this.group.children) {
      if (!o.isMesh) continue;
      let cap = o.children.find(c => c.userData.cap);
      if (on && !cap) {
        cap = new THREE.Mesh(o.geometry, sectionFill(o.material.color, this.clip));
        cap.userData.cap = true; o.add(cap);
      }
      if (cap) cap.visible = on;
      const side = on ? THREE.FrontSide : THREE.DoubleSide;
      if (o.material.side !== side || !!o.material.clippingPlanes?.length !== on) {
        o.material.side = side; o.material.clippingPlanes = on ? [this.clip] : null; o.material.needsUpdate = true;
      }
    }
    this.traceSection(on);
    this.dirty = true;
  }

  // The outline of the cut: where the plane crosses each part's triangles, in world space, drawn over the hatch.
  traceSection(on) {
    if (!this.outline) {
      this.outline = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: SECTION.line }));
      this.outline.renderOrder = 2; this.scene.add(this.outline);
    }
    this.outline.visible = on && this.mode === 'assembly';
    if (!this.outline.visible) return;
    const { normal: n, constant: c } = this.clip, pts = [];
    for (const o of this.group.children) {
      const src = o.userData.src;
      if (!o.isMesh || !src) continue;
      const e = o.matrixWorld.elements, P = src.positions, nv = P.length / 3, w = new Float32Array(nv * 3), d = new Float32Array(nv);
      for (let v = 0; v < nv; v++) {
        const x = P[3 * v], y = P[3 * v + 1], z = P[3 * v + 2];
        const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
        w[3 * v] = X; w[3 * v + 1] = Y; w[3 * v + 2] = Z; d[v] = n.x * X + n.y * Y + n.z * Z + c;
      }
      const I = src.indices;
      for (let f = 0; f < I.length; f += 3) {
        let hits = 0;
        for (let k = 0; k < 3 && hits < 2; k++) {
          const a = I[f + k], b = I[f + (k + 1) % 3], da = d[a], db = d[b];
          if ((da < 0) === (db < 0)) continue;
          const t = da / (da - db);
          pts.push(w[3 * a] + t * (w[3 * b] - w[3 * a]), w[3 * a + 1] + t * (w[3 * b + 1] - w[3 * a + 1]), w[3 * a + 2] + t * (w[3 * b + 2] - w[3 * a + 2]));
          hits++;
        }
        if (hits === 1) pts.length -= 3;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
    this.outline.geometry.dispose(); this.outline.geometry = g;
  }

  // The same parts in new places (a slider moved): set each one's matrix. False when the parts differ.
  moveAssembly(items) {
    const shown = items.filter(it => it.mesh), kids = this.group.children;
    if (this.mode !== 'assembly' || kids.length !== shown.length) return false;
    shown.forEach((it, i) => {
      const o = kids[i];
      o.matrixAutoUpdate = false;
      if (it.matrix) o.matrix.set(...it.matrix); else o.matrix.identity();
    });
    this.group.updateMatrixWorld(true);
    if (this.section.axis !== 'off') this.traceSection(true);
    this.dirty = true;
    return true;
  }

  // One plate's bed, blocked corner, prime tower spot and parts, with the bed's front-left corner at (0, 0).
  plateGroup(plate, index, colors, bed) {
    const [W, D] = bed, ext = [colors.body, colors.strip, colors.numbers];
    // Each part in its own color; extruder numbers only for parts built before color keys.
    const colorOf = p => p.colorKey ? partColor(colors, p.colorKey) : ext[(p.extruder || 1) - 1] || colors.body;
    const g = new THREE.Group(); g.userData.plate = index;
    // See-through beds, so parts on other plates and from below stay visible.
    const bedMat = new THREE.MeshStandardMaterial({ color: css('--bed', '#3a4049'), roughness: 0.95, transparent: true, opacity: 0.45, depthWrite: false });
    const bedMesh = new THREE.Mesh(new THREE.BoxGeometry(W, D, 1), bedMat);
    bedMesh.position.set(W / 2, D / 2, -0.55); bedMesh.name = 'bed'; g.add(bedMesh);
    const grid = new THREE.GridHelper(W, 8, css('--bed-line', '#555d68'), css('--bed-line', '#555d68'));
    grid.rotation.x = Math.PI / 2; grid.position.set(W / 2, D / 2, 0.02); g.add(grid);
    const corner = new THREE.Mesh(new THREE.BoxGeometry(18, 28, 0.3), new THREE.MeshBasicMaterial({ color: 0xd9534f, transparent: true, opacity: 0.6 }));
    corner.position.set(9, 14, 0.15); g.add(corner);
    if (plate.multiColor && plate.tower) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(35, 45, 20), new THREE.MeshStandardMaterial({ color: colors.strip, transparent: true, opacity: 0.25 }));
      t.position.set(plate.tower[0] + 17.5, plate.tower[1] + 22.5, 10); g.add(t);
    }
    for (const e of plate.entries) for (const p of e.parts) {
      const o = this.meshObject(p.mesh, colorOf(p));
      o.position.set(e.x, e.y, 0); g.add(o);
    }
    return g;
  }

  // Every plate in Bambu Studio's grid, a number and name in front of each. Returns a thumbnail for each plate.
  // all: Home and double-click fit the whole grid rather than the selected plate.
  showPlates(plates, colors, selected = 0, bed = [256, 256], all = false) {
    const keep = this.enter('plates');
    this.clear();
    const [W, D] = bed, cols = columns(plates.length) || 1, stride = [W * 1.2, D * 1.2];
    const thumbs = [];
    const tr = thumbRenderer();
    this.plates = plates.map((plate, i) => {
      const g = this.plateGroup(plate, i, colors, bed);
      thumbs.push(tr.render(g, bed));
      const col = i % cols, row = Math.floor(i / cols);
      g.position.set(col * stride[0], -row * stride[1], 0);
      const label = labelMesh(String(i + 1), plate.title, W);
      label.position.set(W / 2, -12, 0.05); g.add(label);
      const ring = frameRing(W, D, css('--accent', '#5e43b7')); ring.visible = false; g.add(ring);
      this.group.add(g);
      return { group: g, ring };
    });
    this.bed = bed;
    this.selectPlate(selected, false);
    if (all) this.frame(this.group, 0.9, true, keep); else if (this.plates[selected]) this.frame(this.plates[selected].group, 1.0, true, keep);
    return thumbs;
  }

  // Highlight a plate and turn the camera to it.
  selectPlate(i, reframe = true) {
    if (!this.plates?.[i]) return;
    this.plates.forEach((p, k) => { p.ring.visible = k === i; });
    if (reframe) this.frame(this.plates[i].group, 1.0, true);
    this.dirty = true;
  }

  showAllPlates() { if (this.plates) this.frame(this.group, 0.9, true); }

  // Sets the fitted (home) camera for obj. Moves the camera there, or to keep when given.
  frame(obj, scale = 1, plate = false, keep = null) {
    const box = new THREE.Box3().setFromObject(obj);
    if (box.isEmpty()) { this.dirty = true; return; }
    const c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    const fov = this.camera.fov * Math.PI / 180, fit = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * this.camera.aspect));
    // The assembled module is seen from its odd-numbered side, so those numbers read the right way up.
    this.home = { target: c, dist: r / Math.sin(fit / 2) * scale, theta: plate ? -Math.PI / 2 : 1.2, phi: plate ? 0.62 : 1.12 };
    this.setCamera(keep || this.home);
  }

  setCamera(s) {
    this.target.copy(s.target); this.dist = s.dist; this.theta = s.theta; this.phi = s.phi; this.dirty = true;
  }

  fit() { if (this.home) this.setCamera(this.home); }

  refreshTheme() { this.dirty = true; }
}

// The selected plate's highlight: a border just outside the bed, so it never covers the plate.
function frameRing(W, D, color) {
  const g = new THREE.Group(); g.name = 'ring';
  const m = new THREE.MeshBasicMaterial({ color: color }), b = 4, t = 1.2;
  for (const [w, d, x, y] of [[W + 2 * b, b, W / 2, -b / 2], [W + 2 * b, b, W / 2, D + b / 2], [b, D, -b / 2, D / 2], [b, D, W + b / 2, D / 2]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, d, t), m); bar.position.set(x, y, -0.55); g.add(bar);
  }
  return g;
}

// Cross section colors: the cut face is the part color pulled towards SECTION.hot and hatched with darker stripes
// (in screen space, so they keep their spacing at any zoom); the outline is SECTION.line.
const SECTION = { hot: new THREE.Color('#ff6a2b'), mix: 0.6, line: '#d91e18', stripe: 9.0, dark: 0.6 };
function sectionFill(partColor, plane) {
  const m = new THREE.MeshBasicMaterial({ color: partColor.clone().lerp(SECTION.hot, SECTION.mix), side: THREE.BackSide, clippingPlanes: [plane] });
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>',
      `#include <dithering_fragment>\n  if (mod(gl_FragCoord.x - gl_FragCoord.y, ${SECTION.stripe.toFixed(1)}) < 3.0) gl_FragColor.rgb *= ${SECTION.dark};`);
  };
  return m;
}

function dispose(o) {
  o.traverse(x => {
    x.geometry?.dispose();
    const m = x.material;
    if (m) for (const mm of Array.isArray(m) ? m : [m]) { mm.map?.dispose(); mm.dispose(); }
  });
}

// Flat label in front of a plate: the plate number in a square, then the plate name.
function labelMesh(number, title, width) {
  const px = 8, w = Math.round(width * px), h = 14 * px;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  const text = css('--text', '#1b1d26'), accent = css('--accent', '#5e43b7'), onAccent = css('--on-accent', '#ffffff');
  ctx.fillStyle = accent; roundRect(ctx, 0, 8, h - 16, h - 16, 18); ctx.fill();
  ctx.fillStyle = onAccent; ctx.font = '600 ' + (h * 0.5) + 'px "Segoe UI", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(number, (h - 16) / 2, h / 2 + 2);
  ctx.fillStyle = text; ctx.textAlign = 'left'; ctx.font = '600 ' + (h * 0.42) + 'px "Segoe UI", system-ui, sans-serif';
  let t = title;
  while (ctx.measureText(t).width > w - h && t.length > 4) t = t.slice(0, -2);
  if (t !== title) t = t.trimEnd() + '...';
  ctx.fillText(t, h + 4, h / 2 + 2);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, 14), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  return m;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// One small offscreen renderer for the plate thumbnails, shared by every call.
let thumbs = null;
function thumbRenderer() {
  if (thumbs) return thumbs;
  const size = 176;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(size, size, false);
  const scene = new THREE.Scene(); addLights(scene);
  const camera = new THREE.PerspectiveCamera(30, 1, 1, 5000); camera.up.set(0, 0, 1);
  thumbs = {
    render(group, [W, D]) {
      scene.add(group);
      camera.position.set(W / 2, -D * 0.55, Math.max(W, D) * 1.85);
      camera.lookAt(W / 2, D / 2 - D * 0.04, 0);
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL('image/png');
      scene.remove(group);
      return url;
    },
  };
  return thumbs;
}
