// Colours: every kind of part has its own colour, which follows its group's colour until it is set.
// The first three groups are the filament slots the app always had; the others follow Modules and caps
// until they are given their own colour. Every different colour in a project is one filament in Bambu Studio.
import { ACCESSORIES } from './accessories.mjs';

export const COLOUR_GROUPS = [
  { id: 'body', title: 'Modules and caps', def: '#5E43B7' },
  { id: 'strip', title: 'Number strips', def: '#FFFFFF' },
  { id: 'numbers', title: 'Numbers', def: '#000000' },
  { id: 'case', title: 'Case', def: null },
  { id: 'attachments', title: 'Attachments', def: null },
  { id: 'fitTest', title: 'Strip fit test', def: null },
];

export const COLOUR_PARTS = [
  { key: 'module', group: 'body', name: 'Modules' },
  { key: 'capF', group: 'body', name: 'Loop end cap F' },
  { key: 'capM', group: 'body', name: 'Loop end cap M' },
  { key: 'strip', group: 'strip', name: 'Numbered strips' },
  { key: 'blank', group: 'strip', name: 'Blank strips' },
  { key: 'numbers', group: 'numbers', name: 'Numbers' },
  { key: 'caseBase', group: 'case', name: 'Case base' },
  { key: 'caseLid', group: 'case', name: 'Case lid' },
  { key: 'clasp', group: 'case', name: 'Clasps' },
  { key: 'divider', group: 'case', name: 'Lane dividers' },
  { key: 'hingeTest', group: 'case', name: 'Hinge test' },
  ...ACCESSORIES.map(a => ({ key: a.key, group: 'attachments', name: a.name })),
  { key: 'fitBlock', group: 'fitTest', name: 'Fit test block' },
  { key: 'fitStrip', group: 'fitTest', name: 'Fit test strips' },
];

// The most filaments a project may use (four AMS units of four).
export const MAX_COLOURS = 16;

const HEX = /^#[0-9a-fA-F]{6}$/;
const hex = v => HEX.test(String(v || '')) ? String(v).toUpperCase() : null;

// { body, strip, numbers: '#RRGGBB'; case, attachments, fitTest: '#RRGGBB' or null; parts: { key: '#RRGGBB' } }
export function normaliseColours(c = {}) {
  const out = {};
  for (const g of COLOUR_GROUPS) out[g.id] = hex(c?.[g.id]) || g.def;
  out.parts = {};
  for (const p of COLOUR_PARTS) { const v = hex(c?.parts?.[p.key]); if (v) out.parts[p.key] = v; }
  return out;
}

export const groupColour = (c, id) => c[id] || c.body;
export function partColour(c, key) {
  const p = COLOUR_PARTS.find(x => x.key === key);
  return c.parts?.[key] || groupColour(c, p ? p.group : 'body');
}

// Which parts share a colour, without the colours themselves: the build lays plates out by it (a plate with
// more than one colour keeps room for the prime tower), so only a change to it needs a new layout.
export function colourPattern(c) {
  const seen = [];
  return COLOUR_PARTS.map(p => { const v = partColour(c, p.key); if (!seen.includes(v)) seen.push(v); return seen.indexOf(v); }).join(',');
}
