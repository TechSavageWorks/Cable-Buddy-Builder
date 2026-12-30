// The 14 plate 10 attachments are centered on the bed in their print orientations.
// All print without supports. The M and extension adapters keep their 45-degree tongue reliefs.

export const ACCESSORY_GROUPS = [
  { id: 'caps', title: 'End caps', help: 'Caps for the ends of a module chain. Loop end caps add a tab with a hole for hanging the chain. The plain and long caps can carry a label embossed in Bambu Studio, and make quick fit test prints.' },
  { id: 'adapters', title: 'Link and extension adapters', help: 'Join more modules together, or space two modules further apart.' },
  { id: 'fiber', title: 'SFP and LC fiber', help: 'Hold SFP transceivers and LC fiber connectors alongside the RJ45 modules.' },
  { id: 'hangers', title: 'Hanger adapters', help: 'Hang a module chain by its ends.' },
];

export const ACCESSORIES = [
  { key: 'endCapF', group: 'caps', name: 'End cap F', file: 'end-cap-f', help: 'Fits the tongue end of a module (6 mm).' },
  { key: 'endCapM', group: 'caps', name: 'End cap M', file: 'end-cap-m', help: 'Fits the slot end of a module (6 mm).' },
  { key: 'longCapF', group: 'caps', name: 'Long end cap F', file: 'large-end-cap-f', help: 'A 24 mm end cap for the tongue end: more to grip, or room for a label on top.' },
  { key: 'longCapM', group: 'caps', name: 'Long end cap M', file: 'large-end-cap-m', help: 'A 24 mm end cap for the slot end.' },
  { key: 'adapterF', group: 'adapters', name: 'Adapter F', file: 'adapter-f', help: 'Link adapter, F version. Prints with no supports.' },
  { key: 'adapterM', group: 'adapters', name: 'Adapter M', file: 'adapter-m', help: 'Link adapter with two tongues. Print port side down without supports.' },
  { key: 'extension', group: 'adapters', name: 'Extension adapter', file: 'extension-adapter', help: 'Spaces two modules further apart. Print port side down without supports.' },
  { key: 'lc', group: 'fiber', name: 'LC fiber adapter', file: 'lc-adapter', help: 'Holds LC fiber connectors.' },
  { key: 'sfpShortF', group: 'fiber', name: 'SFP short F', file: 'sfp-short-f', help: 'A short SFP holder for the tongue end.' },
  { key: 'sfpShortM', group: 'fiber', name: 'SFP short M', file: 'sfp-short-m', help: 'A short SFP holder for the slot end.' },
  { key: 'sfpLong', group: 'fiber', name: 'SFP long module', file: 'sfp-long', help: 'A full-length module for SFP transceivers.' },
  { key: 'sfpLcLong', group: 'fiber', name: 'SFP and LC long module', file: 'sfp-lc-long', help: 'A full-length module with SFP and LC fiber slots.' },
  { key: 'sfpFour', group: 'fiber', name: 'SFP 4-port adapter', file: 'sfp-four', design: 'v3', help: 'Holds four SFP transceivers and clicks into a chain at both ends.' },
  { key: 'hangerF', group: 'hangers', name: 'Hanger F', file: 'hanger-f', help: 'Hanger adapter for the tongue end.' },
  { key: 'hangerM', group: 'hangers', name: 'Hanger M', file: 'hanger-m', help: 'Hanger adapter for the slot end.' },
];

// v3 only: what differs from the v2 part of the same name.
const V3_HELP = { lc: 'Holds LC fiber connectors. In v3 it has a tongue and a slot, so it clicks into a chain like a module.' };
export const accessoriesFor = design => ACCESSORIES.filter(a => !a.design || a.design === design)
  .map(a => design === 'v3' && V3_HELP[a.key] ? { ...a, help: V3_HELP[a.key] } : a);
// Where a finished part lives under parts/. Both designs use the same file names, in their own folders.
export const partFolder = design => design === 'v3' ? 'v3' : 'accessories';

export function normalizeAccessories(input = {}) {
  const out = {};
  for (const a of ACCESSORIES) {
    const v = Math.round(Number(input?.[a.key]));
    out[a.key] = Number.isFinite(v) ? Math.min(12, Math.max(0, v)) : 0;
  }
  return out;
}
