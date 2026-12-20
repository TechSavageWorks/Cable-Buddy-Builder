// Bambu Studio project writer, ported from MakerWorld Profile/make_profile.py (whose output MakerWorld
// sliced successfully): one object per part group, every object made of parts in its own
// 3D/Objects/object_N.model, named plates, per-object settings and the base project settings.

import { zipSync, strToU8 } from '../../node_modules/fflate/esm/browser.js';
import { bounds } from './mesh.mjs';
import { readAsset } from './mesh.mjs';

const PLATE_STRIDE = 1.2;          // Bambu's plate pitch is 1.2 times the bed size
const APP = 'BambuStudio-02.09.02.65';

export async function loadBaseSettings() {
  return JSON.parse(new TextDecoder().decode(await readAsset('./base/x1c-0.4-pla.json')));
}

const num = x => { const s = (Math.round(x * 1e5) / 1e5).toFixed(5).replace(/\.?0+$/, ''); return s === '-0' || s === '' ? '0' : s; };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Bambu's PartPlateList::compute_colum_count
export const columns = n => { const r = Math.sqrt(n), k = Math.round(r); return k + (r > k ? 1 : 0); };

// Bambu Studio's flushing volume for one colour change (FlushVolCalculator), checked against the volumes
// Bambu Studio calculated for purple, white and black in the v2 print profile (all six match).
export function flushVolume(from, to) {
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
  const hsv = ([r, g, b]) => {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn;
    let h = 0;
    if (c > 0) h = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4;
    return [h * 60 * Math.PI / 180, mx ? c / mx : 0, mx];
  };
  const a = rgb(from), b = rgb(to), [h1, s1, v1] = hsv(a), [h2, s2, v2] = hsv(b);
  const lum = ([r, g, bb]) => 0.3 * r + 0.59 * g + 0.11 * bb;
  let hs = Math.hypot(s1 * v1 * Math.cos(h1) - s2 * v2 * Math.cos(h2), s1 * v1 * Math.sin(h1) - s2 * v2 * Math.sin(h2));
  const l1 = lum(a), l2 = lum(b);
  let lumi;
  if (l2 >= l1) lumi = Math.pow(l2 - l1, 0.7) * 560;
  else { lumi = (l1 - l2) * 80; hs = Math.min(0.67 * v2 + 0.33 * v1, hs); }
  const hsf = 230 * hs;
  const v = Math.max(Math.sqrt(hsf * hsf + lumi * lumi + hsf * lumi), 60) + 63;
  return Math.min(Math.floor(v + 1e-9), 800);
}

let uuidSeq = 0;
const uuid = () => '00000000-0000-4000-8000-' + String(++uuidSeq).padStart(12, '0');

// plates: [{ title, multiColour, tower: [x, y], entries: [{ x, y, item: { name, settings, extruder, parts: [{ name, extruder, mesh }] } }] }]
// colours: one '#RRGGBB' string for each filament, at least three (1 module and caps, 2 strips, 3 numbers, then any
// other colour the parts use). base: project settings object, with three identical filaments.
export function writeProject({ plates, colours, base, bed = [256, 256], title = 'Cable Buddy', description = '' }) {
  uuidSeq = 0;
  const ps = JSON.parse(JSON.stringify(base));
  if (!Array.isArray(ps.filament_colour) || ps.filament_colour.length !== 3) throw new Error('The base settings must have three filaments.');
  const n = colours.length;
  if (n < 3) throw new Error('A project needs at least three filament colours.');
  // Every per-filament setting holds one block of values for each of the three filaments (1, 2 or 4 values each).
  // More colours repeat the third filament's block, as Bambu Studio does when a filament of the same kind is added
  // (filament_nozzle_map is 1 0 0: the added ones read 0, like the second and third).
  if (n > 3) for (const [k, v] of Object.entries(ps)) {
    if (!Array.isArray(v) || /^(flush_volumes_matrix|wipe_tower_[xy])$/.test(k) || v.length % 3) continue;
    const block = v.length / 3;
    if (![1, 2, 4].includes(block)) continue;
    // filament_self_index numbers the filaments (1 1 2 2 3 3); every other setting is the same for each.
    ps[k] = Array.from({ length: n }, (_, i) => k === 'filament_self_index' ? Array(block).fill(String(i + 1)) : i < 3 ? v.slice(i * block, (i + 1) * block) : v.slice(2 * block)).flat();
  }
  ps.filament_colour = colours.slice();
  if ('filament_multi_colour' in ps) ps.filament_multi_colour = colours.slice();
  ps.default_filament_colour = Array(n).fill('');
  const flush = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) flush.push(String(i === j ? 0 : flushVolume(colours[i], colours[j])));
  ps.flush_volumes_matrix = flush;
  ps.wipe_tower_x = plates.map(p => num(p.tower[0]));
  ps.wipe_tower_y = plates.map(p => num(p.tower[1]));

  const cols = columns(plates.length), files = {}, modelObjs = [], build = [], settings = [], platesXml = [], assemble = [];
  let nid = 1;
  plates.forEach((plate, pi) => {
    const ox = (pi % cols) * bed[0] * PLATE_STRIDE, oy = -Math.floor(pi / cols) * bed[1] * PLATE_STRIDE, inst = [];
    for (const e of plate.entries) {
      const it = e.item, b = bounds(it.parts.map(p => p.mesh));
      const c = [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2];
      const sub = [], partCfg = [];
      for (const part of it.parts) {
        const pid = nid++, p = part.mesh.positions, t = part.mesh.indices;
        let vx = '', tx = '';
        for (let i = 0; i < p.length; i += 3) vx += '<vertex x="' + num(p[i] - c[0]) + '" y="' + num(p[i + 1] - c[1]) + '" z="' + num(p[i + 2] - c[2]) + '"/>';
        for (let i = 0; i < t.length; i += 3) tx += '<triangle v1="' + t[i] + '" v2="' + t[i + 1] + '" v3="' + t[i + 2] + '"/>';
        sub.push(' <object id="' + pid + '" p:UUID="' + uuid() + '" type="model">\n  <mesh>\n   <vertices>' + vx + '</vertices>\n   <triangles>' + tx + '</triangles>\n  </mesh>\n </object>\n');
        partCfg.push({ pid, name: part.name, extruder: part.extruder, faces: t.length / 3 });
      }
      const oid = nid++, path = '3D/Objects/object_' + oid + '.model';
      files[path] = '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n <resources>\n' + sub.join('') + ' </resources>\n <build/>\n</model>\n';
      const comps = partCfg.map(q => '    <component p:path="/' + path + '" objectid="' + q.pid + '" p:UUID="' + uuid() + '" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>\n').join('');
      modelObjs.push('  <object id="' + oid + '" p:UUID="' + uuid() + '" type="model">\n   <components>\n' + comps + '   </components>\n  </object>\n');
      const T = '1 0 0 0 1 0 0 0 1 ' + num(ox + e.x + c[0]) + ' ' + num(oy + e.y + c[1]) + ' ' + num(c[2]);
      build.push('  <item objectid="' + oid + '" p:UUID="' + uuid() + '" transform="' + T + '" printable="1"/>\n');
      let s = '  <object id="' + oid + '">\n    <metadata key="name" value="' + esc(it.name) + '"/>\n    <metadata key="extruder" value="' + it.extruder + '"/>\n';
      for (const [k, v] of Object.entries(it.settings || {})) s += '    <metadata key="' + esc(k) + '" value="' + esc(v) + '"/>\n';
      s += '    <metadata face_count="' + partCfg.reduce((a, q) => a + q.faces, 0) + '"/>\n';
      for (const q of partCfg) {
        s += '    <part id="' + q.pid + '" subtype="normal_part">\n      <metadata key="name" value="' + esc(q.name) + '"/>\n'
          + '      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>\n      <metadata key="extruder" value="' + q.extruder + '"/>\n'
          + '      <mesh_stat face_count="' + q.faces + '" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>\n    </part>\n';
      }
      settings.push(s + '  </object>\n');
      inst.push(oid);
      assemble.push('   <assemble_item object_id="' + oid + '" instance_id="0" transform="' + T + '" offset="0 0 0" />\n');
    }
    const mi = inst.map(o => '    <model_instance>\n      <metadata key="object_id" value="' + o + '"/>\n      <metadata key="instance_id" value="0"/>\n      <metadata key="identify_id" value="' + (1000 + o) + '"/>\n    </model_instance>\n').join('');
    platesXml.push('  <plate>\n    <metadata key="plater_id" value="' + (pi + 1) + '"/>\n    <metadata key="plater_name" value="' + esc(plate.title) + '"/>\n    <metadata key="locked" value="false"/>\n    <metadata key="filament_map_mode" value="Auto For Flush"/>\n' + mi + '  </plate>\n');
  });

  const today = new Date().toISOString().slice(0, 10);
  const meta = { Application: APP, 'BambuStudio:3mfVersion': '1', CreationDate: today, ModificationDate: today, Title: title, Designer: '', Description: description, Copyright: '', License: '', Origin: '' };
  const ns = 'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p"';
  files['3D/3dmodel.model'] = '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" ' + ns + '>\n'
    + Object.entries(meta).map(([k, v]) => ' <metadata name="' + k + '">' + esc(v) + '</metadata>\n').join('')
    + ' <resources>\n' + modelObjs.join('') + ' </resources>\n <build p:UUID="' + uuid() + '">\n' + build.join('') + ' </build>\n</model>\n';
  const subs = Object.keys(files).filter(k => k.startsWith('3D/Objects/'));
  files['3D/_rels/3dmodel.model.rels'] = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n'
    + subs.map((p, i) => ' <Relationship Target="/' + p + '" Id="rel-' + (i + 1) + '" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n').join('') + '</Relationships>\n';
  files['_rels/.rels'] = '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>\n';
  files['[Content_Types].xml'] = '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n <Default Extension="png" ContentType="image/png"/>\n <Default Extension="gcode" ContentType="text/x.gcode"/>\n</Types>\n';
  files['Metadata/project_settings.config'] = JSON.stringify(ps, null, 4);
  files['Metadata/model_settings.config'] = '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n' + settings.join('') + platesXml.join('') + '  <assemble>\n' + assemble.join('') + '  </assemble>\n</config>\n';
  files['Metadata/slice_info.config'] = '<?xml version="1.0" encoding="UTF-8"?>\n<config>\n  <header>\n    <header_item key="X-BBL-Client-Type" value="slicer"/>\n    <header_item key="X-BBL-Client-Version" value="02.09.02.65"/>\n  </header>\n</config>\n';

  const order = ['[Content_Types].xml', '_rels/.rels', '3D/3dmodel.model', '3D/_rels/3dmodel.model.rels', ...subs,
    'Metadata/project_settings.config', 'Metadata/model_settings.config', 'Metadata/slice_info.config'];
  const zipInput = {};
  for (const k of order) zipInput[k] = [strToU8(files[k]), { level: 6 }];
  return zipSync(zipInput);
}
