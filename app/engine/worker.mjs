// Runs the geometry engine off the window's main thread.
import { build, buildView } from './build.mjs';

const slimParts = parts => parts;

self.onmessage = async event => {
  const { id, type, config, view } = event.data || {};
  try {
    if (type === 'view') { self.postMessage({ id, result: await buildView(config, view) }); return; }
    const r = await build(config, { previewOnly: type === 'preview', stlOnly: type === 'stl', onProgress: message => self.postMessage({ id, progress: message }) });
    const out = { ok: r.ok, problems: r.problems || [], config: r.config, plan: r.plan || [], gaps: r.gaps || null };
    if (type === 'preview') out.parts = slimParts(r.parts);
    else if (r.ok && type === 'stl') out.files = r.files;
    else if (r.ok) {
      out.bytes = r.bytes;
      out.summary = r.summary;
      out.solidVolume = r.solidVolume;
      out.palette = r.palette;
      out.plates = r.plates.map(p => ({ title: p.title, multiColor: p.multiColor, tower: p.tower,
        entries: p.entries.map(e => ({ x: e.x, y: e.y, name: e.item.name, parts: e.item.parts.map(q => ({ name: q.name, extruder: q.extruder, colorKey: q.colorKey, mesh: q.mesh })) })) }));
    }
    self.postMessage({ id, result: out });
  } catch (error) {
    self.postMessage({ id, error: (error && error.message) || String(error) });
  }
};
self.postMessage({ ready: true });
