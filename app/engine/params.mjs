// Every setting the user can change, with the same names and defaults as the Fusion scripts
// (Cable Buddy v2/fusion/CableBuddy_Module, _Strips and _LoopCaps). Lengths are millimeters.

export const GROUPS = [
  { id: 'fit', title: 'Strip fit', help: 'How the number strips slide into the module pockets. Print the fit test first and set the strip end gap to the test strip that slides in best.' },
  { id: 'key', title: 'Center key', help: 'Dovetail keys on the back of each strip hold its middle in the pocket, so it cannot bow out.' },
  { id: 'lock', title: 'Strip lock', help: 'What holds each strip down in its pocket. Print the fit test to try one before printing modules.' },
  { id: 'snap', title: 'Snap', help: 'With Key snap and no keys: the bump on the back of each strip clicks into a groove in the pocket.' },
  { id: 'numbers', title: 'Numbers', help: 'Size and depth of the engraved port numbers.' },
  { id: 'loop', title: 'Loop end caps', help: 'The flat tab with a hole for hanging a module by its end.' },
  { id: 'print', title: 'Printing', help: 'Settings that only change how parts print.' },
  { id: 'advanced', title: 'Pocket shape (advanced)', help: 'The pocket itself. Change these only if you know why; the strips follow automatically.' },
];

export const PARAMS = [
  { key: 'StripGap', group: 'fit', label: 'Strip end gap', def: 0.20, min: 0.05, max: 0.60, step: 0.01,
    help: 'Gap at each dovetail end of a strip, square to the slope. Bigger slides in more easily; smaller holds tighter. The fit test prints this value and the ones around it.' },
  { key: 'StripFootChamfer', group: 'fit', label: 'Face end chamfer', def: 0.30, min: 0.00, max: 0.60, step: 0.05,
    help: 'Chamfer on the two short edges of the numbered face. The face prints on the bed, where the first layer spreads a little; without it the strip ends bind in the pocket mouth and the strip bows out.' },
  { key: 'StripBackGap', group: 'fit', label: 'Gap behind the strip', def: 0.10, min: 0.00, max: 0.30, step: 0.01,
    help: 'Space between the back of the strip and the pocket wall.' },
  { key: 'StripRecess', group: 'fit', label: 'Strip face recess', def: 0.10, min: 0.00, max: 0.30, step: 0.01,
    help: 'How far the strip face sits below the side of the module.' },
  { key: 'StripTopGap', group: 'fit', label: 'Strip top gap', def: 0.10, min: 0.00, max: 1.00, step: 0.05,
    help: 'How far the top of the strip sits below the port face of the module.' },
  { key: 'StripThick', group: 'fit', label: 'Strip thickness', def: 1.40, min: 1.20, max: 1.80, step: 0.05,
    help: 'Thickness of a number strip. The pocket gets deeper to match.' },
  { key: 'StripLeadIn', group: 'fit', label: 'Lead-in chamfer', def: 0.40, min: 0.00, max: 0.80, step: 0.05,
    help: 'A small slope cut along the back edges of a strip, top and bottom, like the bevel on a key. It lets the strip find the pocket and slide in instead of catching on the lip, whichever way up it goes in.' },

  { key: 'KeyCount', group: 'key', label: 'Keys per strip', unit: '', def: 1, min: 0, max: 3, step: 1,
    help: 'Dovetail keys on the back of each strip that slide down matching channels in the pocket wall and hold the middle of the strip in. 1 is one key in the middle, 2 puts one behind each of the walls either side of it, 3 is the middle and two further out. 0 turns them off.' },
  { key: 'KeyWidth', group: 'key', label: 'Key width', def: 4.0, min: 2.5, max: 6.0, step: 0.1,
    help: 'Width of a key where it leaves the back of the strip. It widens behind that at the dovetail slope.' },
  { key: 'KeyDepth', group: 'key', label: 'Key depth', def: 1.0, min: 0.6, max: 1.4, step: 0.05,
    help: 'How far a key stands out from the back of the strip. The channel in the pocket wall gets deeper to match.' },
  { key: 'KeyLength', group: 'key', label: 'Key length', def: 8.0, min: 4.0, max: 8.5, step: 0.5,
    help: 'Length of a key up the strip, centered on the strip. Both ends are cut at 45 degrees and the channel ends the same way, so it prints without support.' },
  { key: 'KeyGap', group: 'key', label: 'Key gap', def: 0.15, min: 0.05, max: 0.40, step: 0.01,
    help: 'Gap round each key in its channel, square to the slope. Bigger slides in more easily; smaller holds the middle tighter. The fit test uses it.' },

  { key: 'KeyBump', group: 'key', label: 'Key snap height', def: 0.90, min: 0.00, max: 1.20, step: 0.05,
    help: 'How far the snap bump stands out from the back of the middle key. The channel is cut away behind the bump, so it slides down free and only clicks over a short lip at the bottom. The key lets the strip move out about 0.3 mm and the bump slope takes about 0.2 mm, so below 0.5 it never catches. 0.90 catches by about 0.4 mm, a firm click; taller holds harder but takes a harder push over the lip. 0 leaves the bump off.' },

  { key: 'StripLock', group: 'lock', label: 'Lock', unit: '', def: 2, min: 0, max: 2, step: 1, choices: ['Key snap', 'Dovetail key', 'Spring latch'],
    help: 'Key snap: a bump on the middle key (or on the strip back without keys) clicks over a lip near the bottom of the pocket. Dovetail key: the dovetail keys alone hold the strip in, with no snap bump and nothing at the pocket floor; the strip slides down free and stays by the fit of its keys. Needs at least one key. Spring latch: the center dovetail key holds the strip in, and a level spring beam across the back of its channel, held at both ends, carries a ridge that clicks into a notch in the key at mid-height. The beam lies in the print layers, so it bends without splitting them. Needs a center key (Keys per strip 1 or 3). Lift the strip by its top or push it up from the slot underneath. Every lock works with the strip either way up and in either pocket.' },
  { key: 'LatchCatch', group: 'lock', label: 'Latch catch', def: 0.12, min: 0.08, max: 0.30, step: 0.01, lock: 2,
    help: 'How far the ridge on the spring beam reaches into the notch in the center key. More holds harder, but the beam must bend further, so go up in small steps. 0.12 to 0.20 suits PLA and PETG.' },

  { key: 'BumpClear', group: 'snap', label: 'Snap bump clearance', def: 0.20, min: 0.00, max: 0.60, step: 0.05,
    help: 'Clearance between the snap bump and the tip of the groove. Smaller gives a firmer click.' },
  { key: 'DetentDepth', group: 'snap', label: 'Snap groove depth', def: 1.10, min: 0.60, max: 1.40, step: 0.05,
    help: 'Depth of the V groove in the pocket wall. The bump grows with it.' },
  { key: 'BumpLength', group: 'snap', label: 'Snap bump length', def: 4.0, min: 1.0, max: 10.0, step: 0.5,
    help: 'Length of the bump along the strip. Keep it shorter than the groove.' },
  { key: 'DetentLength', group: 'snap', label: 'Snap groove length', def: 6.0, min: 2.0, max: 12.0, step: 0.5,
    help: 'Length of the groove along the pocket.' },

  { key: 'NumberHeight', group: 'numbers', label: 'Number height', def: 7.2, min: 4.0, max: 9.0, step: 0.1,
    help: 'Height of the digits. Long labels shrink to fit their port.' },
  { key: 'StripEngrave', group: 'numbers', label: 'Number depth', def: 0.60, min: 0.20, max: 1.00, step: 0.05,
    help: 'How deep the numbers are engraved. In 2-color strips this is also the thickness of the colored inlay.' },

  { key: 'LoopHole', group: 'loop', label: 'Hole diameter', def: 16.0, min: 5.0, max: 20.0, step: 0.5,
    help: 'For a hook, nail, screw or carabiner.' },
  { key: 'LoopTab', group: 'loop', label: 'Tab thickness', def: 3.0, min: 2.0, max: 5.0, step: 0.5, help: '' },
  { key: 'LoopWidth', group: 'loop', label: 'Tab width', def: 28.0, min: 16.0, max: 31.0, step: 0.5,
    help: 'The tab end is a half circle this wide.' },
  { key: 'LoopReach', group: 'loop', label: 'Hole distance', def: 13.0, min: 8.0, max: 30.0, step: 0.5,
    help: 'From the end cap\'s outer face to the middle of the hole.' },

  { key: 'TongueSupportWall', group: 'print', label: 'Snap-off support thickness', def: 0.50, min: 0.30, max: 1.00, step: 0.05,
    help: 'Blade thickness of the breakaway support under the connector tongue (modules printed port side up, and loop end cap M).' },

  { key: 'PocketLength', group: 'advanced', label: 'Pocket length', def: 104.64, min: 90.0, max: 106.0, step: 0.01,
    help: 'Length of the pocket along its back wall. The strips follow.' },
  { key: 'PocketFloor', group: 'advanced', label: 'Pocket floor height', def: 2.0, min: 1.0, max: 4.0, step: 0.1,
    help: 'Height of the pocket floor above the module back.' },
  { key: 'DovetailSlope', group: 'advanced', label: 'Dovetail slope', def: 0.7, min: 0.3, max: 1.0, step: 0.05,
    help: 'Sideways run of the dovetail ends per unit of depth (0.7 is 35 degrees).' },
  { key: 'PocketLipFlat', group: 'advanced', label: 'Flat floor strip', def: 0.5, min: 0.3, max: 1.0, step: 0.05,
    help: 'Flat part of the pocket floor next to its back wall. Outside it the floor slopes at 45 degrees so it prints without support.' },
  { key: 'PushSlotLength', group: 'advanced', label: 'Push-out slot length', def: 8.0, min: 4.0, max: 20.0, step: 0.5,
    help: 'Slot under each pocket for pushing a strip out from below.' },
  { key: 'PushSlotWidth', group: 'advanced', label: 'Push-out slot width', def: 1.2, min: 0.8, max: 2.0, step: 0.1, help: '' },
];

export const DEFAULTS = Object.freeze(Object.fromEntries(PARAMS.map(p => [p.key, p.def])));
export const stripLock = p => Math.round(p.StripLock ?? DEFAULTS.StripLock);

export function clampParams(input = {}) {
  const out = {};
  for (const p of PARAMS) {
    let v = Number(input[p.key]);
    if (!Number.isFinite(v)) v = p.def;
    out[p.key] = Math.min(p.max, Math.max(p.min, v));
  }
  return out;
}

// The part designs. v3 has stronger connectors, print-either-way modules and spring finger number slides. Its module,
// caps and attachments are finished shapes, so only these settings change a v3 part; the others keep their defaults.
export const DESIGNS = ['v2', 'v3'];
export const V3_PARAMS = ['StripGap', 'NumberHeight', 'StripEngrave'];
export const usedBy = (key, design) => design !== 'v3' || V3_PARAMS.includes(key);
export const paramsFor = (p, design) => design === 'v3' ? { ...DEFAULTS, ...Object.fromEntries(V3_PARAMS.map(k => [k, p[k]])) } : p;

// Values the Fusion scripts compute from the user parameters.
export function derive(p) {
  const d = { ...p };
  d.PocketDepth = p.StripThick + p.StripBackGap + p.StripRecess;
  d.BumpHeight = p.DetentDepth + p.StripBackGap - p.BumpClear;
  d.SlopeK = Math.sqrt(1 + p.DovetailSlope ** 2);
  d.EndRun = p.StripBackGap * p.DovetailSlope + p.StripGap * d.SlopeK;
  d.StripBackLength = p.PocketLength - 2 * d.EndRun;
  d.StripFrontLength = d.StripBackLength - 2 * p.StripThick * p.DovetailSlope;
  d.StripHeight = 17.0 - p.PocketFloor - p.StripTopGap;
  // The strip at its thickest, for the case's spare strip slots: the center key with its snap bump on it, other
  // keys, or the snap bump on the strip back (only without a center key).
  const keys = Math.round(p.KeyCount), center = keys === 1 || keys === 3;
  const snap = stripLock(p) === 0;
  const keyOut = keys > 0 ? p.KeyDepth + (center && snap ? Math.max(0, p.KeyBump) : 0) : 0;
  const bumpOut = snap && !center && d.BumpHeight > 0 ? d.BumpHeight : 0;
  d.StripMaxThick = p.StripThick + Math.max(keyOut, bumpOut);
  return d;
}

// Problems that would make a part that cannot work. Each is { key, message }.
export function problems(p) {
  const d = derive(p), out = [];
  if (stripLock(p) === 0) {
    if (d.BumpHeight <= 0.05) out.push({ key: 'BumpClear', message: 'The snap bump would have no height. Make the bump clearance smaller or the groove deeper.' });
    if (p.BumpLength > p.DetentLength - 0.5) out.push({ key: 'BumpLength', message: 'The snap bump must be at least 0.5 mm shorter than the groove.' });
  }
  if (p.StripLeadIn > p.StripThick / 2) out.push({ key: 'StripLeadIn', message: 'The lead-in chamfer can be at most half the strip thickness.' });
  if (p.StripEngrave > p.StripThick - 0.5) out.push({ key: 'StripEngrave', message: 'Leave at least 0.5 mm of strip behind the numbers.' });
  if (p.LoopWidth / 2 - p.LoopHole / 2 < 2) out.push({ key: 'LoopHole', message: 'Leave at least 2 mm of tab beside the hole: make the hole smaller or the tab wider.' });
  if (p.LoopReach - p.LoopHole / 2 < 2.5) out.push({ key: 'LoopReach', message: 'Leave at least 2.5 mm between the hole and the end cap: move the hole out or make it smaller.' });
  if (stripLock(p) === 1 && !(Math.round(p.KeyCount) > 0)) out.push({ key: 'StripLock', message: 'The dovetail key lock needs keys: set Keys per strip to 1, 2 or 3.' });
  if (stripLock(p) === 2 && ![1, 3].includes(Math.round(p.KeyCount))) out.push({ key: 'StripLock', message: 'The spring latch sits in the center key channel: set Keys per strip to 1 or 3.' });
  if (p.PocketLipFlat >= d.PocketDepth) out.push({ key: 'PocketLipFlat', message: 'The flat floor strip must be narrower than the pocket depth.' });
  return out;
}
