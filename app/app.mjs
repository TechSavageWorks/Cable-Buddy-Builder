// The window: settings panel, live 3D preview, print plates and saving the 3MF.
import { PARAMS, GROUPS, DEFAULTS, problems as problemsOf, paramsFor, usedBy, derive, stripLock } from './engine/params.mjs';
import { caseLayout, stripSlots, STORE } from './engine/case.mjs';
import { DEFAULT_CONFIG, normalizeConfig, normalizeSavedConfig, stripPlan, moduleCount, caseLanes } from './engine/build.mjs';
import { stripThickness } from './engine/slide-v3.mjs';
import { ACCESSORIES, ACCESSORY_GROUPS, accessoriesFor } from './engine/accessories.mjs';
import { Viewer } from './viewer.mjs';
import { partLists, stripSeats, slideUpright, fitSlideMatrices, FIT_UPRIGHT, LID, CLASP, TURN_Z_180, END_DIRECTION, claspMatrices, claspAngle, lidSlider, lidFromSlider, normalizeAssembly, assemblyPlan, multiply, translate, lidMatrix, rowBeside, fitStripMatrices } from './engine/assembly.mjs';
import { readAsset, parseStl, bounds } from './engine/mesh.mjs';
import { COLOR_GROUPS, COLOR_PARTS, partColor, groupColor, colorPattern } from './engine/colors.mjs';
import { zipSync } from '../node_modules/fflate/esm/browser.js';

const SCHEMA = 4; // 3: the universal rack mode is a string. 4: config.design; older versions would turn a v3 project into v2.
const desk = window.CableBuddyDesktop || null;
const $ = id => document.getElementById(id);
const App = window.CableBuddyApp = { ready: false, busy: false };

let config = normalizeConfig(DEFAULT_CONFIG);
let theme = 'system', lastFolder = '', tab = 'assembly', plateIndex = 0, showingAll = false;
let preview = null, previewKey = '', previewDesign = '', full = null, fullKey = '', lastSaved = '';
// Parts shown in the Assembled view. A view choice only: it is not part of the build config.
const PARTS = ['strips', 'numbers'];
let shown = Object.fromEntries(PARTS.map(k => [k, true]));
// Which main module and which part on each end the Assembled view shows.
let assembly = normalizeAssembly();

// The settings the chosen design uses, and what is wrong with them.
const activeParams = () => paramsFor(config.params, config.design);
const paramProblems = () => problemsOf(activeParams());
const titled = name => name + (isV3() ? ' v3' : '');
const isV3 = () => config.design === 'v3';

// ---------------------------------------------------------------- engine worker
const worker = new Worker(new URL('./engine/worker.mjs', import.meta.url), { type: 'module' });
let nextId = 1;
const pending = new Map();
worker.onmessage = ({ data }) => {
  if (data.ready) return;
  const job = pending.get(data.id);
  if (!job) return;
  if (data.progress) { busyText(data.progress); return; }
  pending.delete(data.id);
  if (data.error) job.reject(new Error(data.error)); else job.resolve(data.result);
};
worker.onerror = e => showProblems([{ message: 'The geometry engine stopped: ' + (e.message || 'unknown error') + '. Restart the app.' }]);
function run(type, cfg, view) {
  const id = nextId++;
  return new Promise((resolve, reject) => { pending.set(id, { resolve, reject }); worker.postMessage({ id, type, config: cfg, view }); });
}

// ---------------------------------------------------------------- busy indicator
let busyCount = 0;
function busyText(text) { $('busyText').textContent = text + '...'; }
async function withBusy(text, fn) {
  busyCount++; App.busy = true; busyText(text); $('busy').hidden = false; $('saveBtn').disabled = true; $('stlBtn').disabled = true; $('bambuBtn').disabled = true;
  try { return await fn(); }
  finally {
    busyCount--;
    if (!busyCount) { App.busy = false; $('busy').hidden = true; $('saveBtn').disabled = false; $('stlBtn').disabled = false; $('bambuBtn').disabled = false; }
  }
}

// ---------------------------------------------------------------- settings controls
const plainInputs = {
  modCount: [c => c.modules.count, (c, v) => { c.modules.count = v; }],
  capF: [c => c.caps.f, (c, v) => { c.caps.f = v; }],
  capM: [c => c.caps.m, (c, v) => { c.caps.m = v; }],
  startNum: [c => c.strips.start, (c, v) => { c.strips.start = v; }],
  blanks: [c => c.strips.blanks, (c, v) => { c.strips.blanks = v; }],
  hinges: [c => c.case.hinges, (c, v) => { c.case.hinges = v; }],
  locks: [c => c.case.locks, (c, v) => { c.case.locks = v; }],
  dividers: [c => c.case.dividers, (c, v) => { c.case.dividers = v; }],
  caseTextSize: [c => c.case.textSize, (c, v) => { c.case.textSize = v; }],
};
const checks = {
  fitTest: [c => c.fitTest.enabled, (c, v) => { c.fitTest.enabled = v; }],
  stripsOn: [c => c.strips.enabled, (c, v) => { c.strips.enabled = v; }],
  stripFlip: [c => c.strips.flip, (c, v) => { c.strips.flip = v; }],
  modulesOn: [c => c.modules.enabled, (c, v) => { c.modules.enabled = v; }],
  caseOn: [c => c.case.enabled, (c, v) => { c.case.enabled = v; }],
  hingeTest: [c => c.case.hingeTest, (c, v) => { c.case.hingeTest = v; }],
  holdDown: [c => c.case.holdDown, (c, v) => { c.case.holdDown = v; }],
};
const segments = {
  design: [c => c.design, (c, v) => { c.design = v; }],
  modOrient: [c => c.modules.orientation, (c, v) => { c.modules.orientation = v; }],
  stripTurn: [c => String(c.strips.turn), (c, v) => { c.strips.turn = Number(v); }],
  stripTurnBottom: [c => String(c.strips.turnBottom), (c, v) => { c.strips.turnBottom = Number(v); }],
  stripStyle: [c => c.strips.style, (c, v) => { c.strips.style = v; }],
  caseTextStyle: [c => c.case.textStyle, (c, v) => { c.case.textStyle = v; }],
};
// Odd and even follow the first number: from 0 the zigzag that starts on top puts the even numbers there.
const NUMBERING_NAMES = {
  oddEven: s => s % 2 ? 'Top odd, bottom even' : 'Top even, bottom odd',
  evenOdd: s => s % 2 ? 'Top even, bottom odd' : 'Top odd, bottom even',
  inOrder: () => 'In order on each module',
  rows: () => 'Top row first',
};
// Who numbers their ports this way. Switches start their port labels at 1 except Juniper, which starts
// at 0 (set the first number to 0 for it); 2-row patch panels number the whole top row first.
const NUMBERING_VENDORS = {
  oddEven: 'Cisco, UniFi, HPE Aruba, Netgear, vertical-numbered patch panels; Juniper from 0',
  evenOdd: 'MikroTik CRS326',
  inOrder: '',
  rows: 'standard 48-port patch panels',
};

function edit(change, { rebuild = true } = {}) {
  const c = structuredClone(config);
  change(c);
  const before = config.design;
  config = normalizeConfig(c);
  if (config.design !== before) { assembly = normalizeAssembly(assembly, config.design); fillPickers(); drawnView = ''; }
  render();
  saveSettings();
  if (rebuild) schedulePreview(); else redrawColors();
}

function bindControls() {
  for (const [id, [get, set]] of Object.entries(plainInputs)) {
    const el = $(id);
    el.addEventListener('change', () => edit(c => set(c, Number(el.value))));
    const stepper = el.closest('.stepper');
    if (stepper) stepper.addEventListener('click', e => {
      const b = e.target.closest('button[data-step]');
      if (b) edit(c => set(c, get(c) + Number(b.dataset.step)));
    });
  }
  $('prefix').addEventListener('change', () => edit(c => { c.strips.prefix = $('prefix').value; }));
  $('caseText').addEventListener('change', () => edit(c => { c.case.text = $('caseText').value; }));
  $('lanes').addEventListener('change', () => edit(c => { c.case.lanes = Number($('lanes').value); }));
  $('rackSlots').addEventListener('change', () => edit(c => { c.case.rackSlots = $('rackSlots').value; }));
  $('numbering').addEventListener('change', () => edit(c => { c.strips.numbering = $('numbering').value; }));
  for (const [id, [, set]] of Object.entries(checks)) $(id).addEventListener('change', () => edit(c => set(c, $(id).checked)));
  for (const [id, [, set]] of Object.entries(segments)) {
    const group = $(id);
    group.addEventListener('click', e => { const b = e.target.closest('button[data-value]'); if (b) edit(c => set(c, b.dataset.value)); });
    group.addEventListener('keydown', e => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const opts = [...group.querySelectorAll('button')], i = opts.findIndex(b => b.getAttribute('aria-checked') === 'true');
      const next = opts[(i + (e.key === 'ArrowRight' ? 1 : opts.length - 1)) % opts.length];
      next.focus(); edit(c => set(c, next.dataset.value)); e.preventDefault();
    });
  }
  $('resetAll').addEventListener('click', async () => {
    const ok = await dialog('Reset everything?', [p('Every part count, number setting, color and measurement goes back to its default.')],
      [{ label: 'Cancel' }, { label: 'Reset all', value: 'yes', kind: 'danger' }]);
    if (ok === 'yes') edit(c => Object.assign(c, structuredClone(DEFAULT_CONFIG)));
  });
}

// The loop end caps are built by the engine (their tab follows the Loop end caps settings), but they are
// listed with the other end caps. Their steppers use data-step, so plainInputs drives them.
const LOOP_CAPS = [
  { id: 'capF', name: 'Loop end cap F', help: 'Fits the tongue end of a module chain and adds a tab with a 16 mm hole for hanging it on a hook, nail or carabiner.' },
  { id: 'capM', name: 'Loop end cap M', help: 'Fits the slot end of a module chain. Print the loop flat like the F cap. Snap off the thin support under the tongue before assembly.' },
];
function stepperRow(id, name, help) {
  const row = document.createElement('div'); row.className = 'row';
  const label = document.createElement('label'); label.htmlFor = id; label.textContent = name;
  if (help) label.append(' ', tipButton(help));
  const stepper = document.createElement('div'); stepper.className = 'stepper';
  const minus = document.createElement('button'); minus.type = 'button'; minus.textContent = '-'; minus.setAttribute('aria-label', 'Fewer ' + name);
  const input = document.createElement('input'); Object.assign(input, { type: 'number', id, min: 0, max: 12, step: 1 });
  const plus = document.createElement('button'); plus.type = 'button'; plus.textContent = '+'; plus.setAttribute('aria-label', 'More ' + name);
  stepper.append(minus, input, plus); row.append(label, stepper);
  return { row, minus, input, plus };
}

function buildAccessories() {
  const host = $('accList');
  for (const g of ACCESSORY_GROUPS) {
    const h = document.createElement('div'); h.className = 'acc-group'; h.textContent = g.title;
    h.append(' ', tipButton(g.help)); host.append(h);
    if (g.id === 'caps') for (const l of LOOP_CAPS) {
      const r = stepperRow(l.id, l.name, l.help);
      r.minus.dataset.step = '-1'; r.plus.dataset.step = '1';
      host.append(r.row);
    }
    for (const a of ACCESSORIES.filter(x => x.group === g.id)) {
      const { row, minus, input, plus } = stepperRow('acc_' + a.key, a.name, a.help); host.append(row);
      const set = v => edit(c => { c.accessories = { ...c.accessories, [a.key]: v }; });
      minus.addEventListener('click', () => set(config.accessories[a.key] - 1));
      plus.addEventListener('click', () => set(config.accessories[a.key] + 1));
      input.addEventListener('change', () => set(Number(input.value)));
    }
  }
  $('accAll').addEventListener('click', () => edit(c => {
    c.accessories = { ...c.accessories, ...Object.fromEntries(accessoriesFor(c.design).map(a => [a.key, Math.max(1, c.accessories[a.key])])) };
    c.caps = { f: Math.max(1, c.caps.f), m: Math.max(1, c.caps.m) };
  }));
  $('accNone').addEventListener('click', () => edit(c => { c.accessories = {}; c.caps = { f: 0, m: 0 }; }));
}

// The Colors card: one color for each group, and under Each part a color for every kind of part.
// A part follows its group until it is given its own color; Case, Attachments and Strip fit test follow Modules and caps.
function editColors(change) {
  const before = colorPattern(config.colors);
  edit(change, { rebuild: false });
  // Which parts share a color sets which plates keep room for the prime tower, so the plates are laid out again.
  if (colorPattern(config.colors) !== before && tab === 'plates') schedulePreview();
}

function colorRow(id, text, onInput, onReset, resetTitle) {
  const row = document.createElement('div'); row.className = 'param color-row';
  const head = document.createElement('div'); head.className = 'param-head';
  const label = document.createElement('label'); label.htmlFor = id; label.textContent = text;
  const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'reset'; reset.textContent = 'Reset'; reset.title = resetTitle;
  const input = document.createElement('input'); input.type = 'color'; input.id = id;
  input.addEventListener('input', () => onInput(input.value.toUpperCase()));
  reset.addEventListener('click', onReset);
  head.append(label, reset, input); row.append(head);
  const follows = document.createElement('div'); follows.className = 'follows'; row.append(follows);
  return row;
}

function buildColorCard() {
  for (const g of COLOR_GROUPS) {
    const followsBody = g.def === null;
    $('colorGroups').append(colorRow('cg_' + g.id, g.title,
      v => editColors(c => { c.colors[g.id] = v; }),
      () => editColors(c => { c.colors[g.id] = g.def; }),
      g.id === 'case' ? 'Back to the default case colors' : followsBody ? 'Back to the Modules and caps color' : 'Back to ' + g.def));
  }
  for (const g of COLOR_GROUPS) {
    const h = document.createElement('h3'); h.textContent = g.title; $('colorParts').append(h);
    for (const part of COLOR_PARTS.filter(x => x.group === g.id)) {
      $('colorParts').append(colorRow('cp_' + part.key, part.name,
        v => editColors(c => { c.colors.parts[part.key] = v; }),
        () => editColors(c => { delete c.colors.parts[part.key]; }),
        'Back to the ' + g.title + ' color'));
    }
  }
}

function renderColors() {
  const c = config.colors;
  for (const g of COLOR_GROUPS) {
    const input = $('cg_' + g.id), row = input.closest('.param');
    input.value = groupColor(c, g.id).toLowerCase();
    row.classList.toggle('changed', g.def === null ? c[g.id] !== null : c[g.id] !== g.def);
    row.querySelector('.follows').textContent = g.id === 'case' && c.shellPalette && !c.case
      ? 'MakerWorld case colors' : g.def === null && c[g.id] === null ? 'Same as Modules and caps' : '';
  }
  let own = 0;
  for (const part of COLOR_PARTS) {
    const input = $('cp_' + part.key), row = input.closest('.param'), set = Boolean(c.parts[part.key]);
    input.value = partColor(c, part.key).toLowerCase();
    row.classList.toggle('changed', set);
    const profileLid = part.key === 'caseLid' && c.shellPalette === 'split' && !c.case;
    row.querySelector('.follows').textContent = set ? '' : profileLid ? 'MakerWorld lid color' : 'Same as ' + COLOR_GROUPS.find(x => x.id === part.group).title;
    if (set) own++;
  }
  $('colorPartsCount').textContent = own ? own + ' set' : '';
  const n = new Set(COLOR_PARTS.map(x => partColor(c, x.key))).size;
  $('colorHint').textContent = n + (n === 1 ? ' color' : ' different colors') + ' set. Each different color the chosen parts use becomes one filament slot in Bambu Studio (up to 16). You can change them there too.';
}

function buildParamCards() {
  const host = $('paramCards');
  for (const g of GROUPS) {
    const card = document.createElement('details');
    card.className = 'card'; card.dataset.group = g.id;
    if (g.id === 'fit') card.open = true;
    const summary = document.createElement('summary');
    const h = document.createElement('h2'); h.textContent = g.title;
    const count = document.createElement('span'); count.className = 'changed-count';
    summary.append(h, count); card.append(summary);
    const help = document.createElement('p'); help.className = 'group-help'; help.textContent = g.help; card.append(help);
    for (const prm of PARAMS.filter(x => x.group === g.id)) card.append(paramRow(prm));
    host.append(card);
  }
}

function paramRow(prm) {
  if (prm.choices) return choiceRow(prm);
  const row = document.createElement('div'); row.className = 'param'; row.dataset.key = prm.key;
  const head = document.createElement('div'); head.className = 'param-head';
  const label = document.createElement('label'); label.htmlFor = 'p_' + prm.key; label.textContent = prm.label;
  if (prm.help) label.append(' ', tipButton(prm.help));
  const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'reset'; reset.textContent = 'Reset';
  reset.title = 'Back to ' + prm.def;
  const input = document.createElement('input'); input.type = 'number'; input.id = 'p_' + prm.key;
  Object.assign(input, { min: prm.min, max: prm.max, step: prm.step });
  const unit = document.createElement('span'); unit.className = 'unit'; unit.textContent = (prm.unit ?? (/Slope/.test(prm.key) ? '' : 'mm'));
  head.append(label, reset, input, unit);
  const range = document.createElement('input'); range.type = 'range';
  Object.assign(range, { min: prm.min, max: prm.max, step: prm.step }); range.setAttribute('aria-label', prm.label);
  const def = document.createElement('div'); def.className = 'default';
  def.textContent = 'Default ' + prm.def + (unit.textContent ? ' mm' : '') + '. Range ' + prm.min + ' to ' + prm.max + '.';
  row.append(head, range, def);
  const set = v => edit(c => { c.params = { ...c.params, [prm.key]: v }; });
  input.addEventListener('change', () => set(Number(input.value)));
  range.addEventListener('input', () => { input.value = range.value; });
  range.addEventListener('change', () => set(Number(range.value)));
  reset.addEventListener('click', () => set(prm.def));
  return row;
}

// A setting with named choices (StripLock) is a segmented control; its value is the choice's index.
function choiceRow(prm) {
  const row = document.createElement('div'); row.className = 'param choice'; row.dataset.key = prm.key;
  const head = document.createElement('div'); head.className = 'param-head';
  const label = document.createElement('span'); label.className = 'label'; label.textContent = prm.label;
  if (prm.help) label.append(' ', tipButton(prm.help));
  head.append(label);
  const group = document.createElement('div'); group.className = 'segmented'; group.id = 'p_' + prm.key;
  group.setAttribute('role', 'radiogroup'); group.setAttribute('aria-label', prm.label);
  prm.choices.forEach((name, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.value = String(i); b.textContent = name;
    group.append(b);
  });
  const set = v => edit(c => { c.params = { ...c.params, [prm.key]: v }; });
  group.addEventListener('click', e => { const b = e.target.closest('button[data-value]'); if (b) set(Number(b.dataset.value)); });
  group.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const opts = [...group.querySelectorAll('button')], i = opts.findIndex(b => b.getAttribute('aria-checked') === 'true');
    const next = opts[(i + (e.key === 'ArrowRight' ? 1 : opts.length - 1)) % opts.length];
    next.focus(); set(Number(next.dataset.value)); e.preventDefault();
  });
  const def = document.createElement('div'); def.className = 'default'; def.textContent = 'Default ' + prm.choices[prm.def] + '.';
  row.append(head, group, def);
  return row;
}

function tipButton(text) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'tip'; b.textContent = '?';
  b.dataset.tip = text; b.setAttribute('aria-label', text);
  return b;
}

// What the words on the page say depends on the design.
const DESIGN_TEXT = {
  v2: {
    note: 'The design on MakerWorld. Its parts join v1 modules too.',
    print: 'Port side down prints with no supports. Port side up gives the port face a smooth top finish and adds a thin snap-off support under the connector tongue.',
    acc: 'End caps, adapters and other parts for the ends of a module chain. They join v1 and v2 modules alike.',
    pocket: 'A short pocket block and four short strips with different end gaps. Print it first, then set the strip end gap to the strip that slides in best.',
  },
  v3: {
    note: 'Stronger connectors and number slides with a pull tab. New: print the fit test first. v3 parts and slides do not fit v1 or v2 modules.',
    print: 'v3 modules print either way up with no supports. Port side up gives the port face a smooth top finish.',
    acc: 'End caps, adapters and other parts with the v3 connector. Use them with v3 modules only.',
    pocket: 'A short pocket block and four short slides with different end gaps. Push each one in until its tab clicks. Set the strip end gap to the one that goes in with a light push and does not rattle.',
  },
};
function renderDesign() {
  const t = DESIGN_TEXT[config.design];
  $('designNote').textContent = t.note; $('accHelp').textContent = t.acc;
  for (const [id, text] of [['printTip', t.print], ['fitTip', t.pocket]]) { $(id).dataset.tip = text; $(id).setAttribute('aria-label', text); }
}

function render() {
  for (const [id, [get]] of Object.entries(plainInputs)) $(id).value = get(config);
  $('prefix').value = config.strips.prefix;
  $('caseText').value = config.case.text;
  $('lanes').value = String(config.case.lanes);
  $('rackSlots').value = String(config.case.rackSlots);
  $('numbering').value = config.strips.numbering;
  // Each numbering choice shows the first module's numbers from the chosen first number.
  for (const o of $('numbering').options) {
    const [top, bottom] = stripPlan(normalizeConfig({ ...config, strips: { ...config.strips, enabled: true, style: 'twoColor', numbering: o.value } }));
    o.textContent = NUMBERING_NAMES[o.value](config.strips.start) + ': ' + top.labels.slice(0, 3).join(' ') + ' / ' + bottom.labels.slice(0, 3).join(' ')
      + (NUMBERING_VENDORS[o.value] ? ' (' + NUMBERING_VENDORS[o.value] + ')' : '');
  }
  for (const [id, [get]] of Object.entries(checks)) $(id).checked = get(config);
  for (const [id, [get]] of Object.entries(segments)) {
    for (const b of $(id).querySelectorAll('button')) {
      const on = b.dataset.value === get(config);
      b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1;
    }
  }
  renderColors();
  const stripControls = ['startNum', 'prefix', 'numbering', 'stripFlip'].map($).concat([...$('stripTurn').querySelectorAll('button'), ...$('stripTurnBottom').querySelectorAll('button'), ...$('stripStyle').querySelectorAll('button')]);
  // Blank strips have no numbers, so the numbering settings rest until a numbered style is picked again.
  const blankOnly = config.strips.style === 'blank';
  for (const el of stripControls) el.disabled = !config.strips.enabled || (blankOnly && !$('stripStyle').contains(el));
  const stepper = id => [$(id), ...$(id).parentElement.querySelectorAll('button')];
  // The Modules count also sets how many strips print, so it stays live when the modules themselves are off.
  for (const el of $('modOrient').querySelectorAll('button')) el.disabled = !config.modules.enabled;
  const caseOn = config.case.enabled;
  for (const el of [$('lanes'), $('rackSlots'), $('holdDown'), ...['hinges', 'locks', 'dividers'].flatMap(stepper), ...$('caseTextStyle').querySelectorAll('button')]) el.disabled = !caseOn;
  const textOn = caseOn && config.case.textStyle !== 'none';
  for (const el of [$('caseText'), ...stepper('caseTextSize')]) el.disabled = !textOn;
  const slots = stripSlots(stripThickness(derive(activeParams()), config.design), config.case.rackSlots);
  const layout = caseLayout(config.case.lanes, slots);
  const widthNote = slots.span > STORE.band ? ' Use the matching wider base and lid.' : '';
  $('slotNote').textContent = !caseOn ? '' : slots.count + (slots.count === 1 ? ' slot' : ' slots') + ' at ' + round(slots.width)
    + ' mm for ' + (slots.count * 2) + ' spare strips. Case width ' + round(layout.width) + ' mm.' + widthNote;
  $('claspNote').textContent = !caseOn ? 'No case. Tick Print the case to print one.'
    : config.case.locks ? config.case.locks + ' clasp' + (config.case.locks > 1 ? 's' : '') + ', one for each lock.' : 'No locks, so no clasps.';

  const bad = new Set(paramProblems().map(x => x.key));
  renderDesign();
  for (const g of GROUPS) {
    let changed = 0;
    document.querySelector('details[data-group="' + g.id + '"]').hidden = !PARAMS.some(x => x.group === g.id && usedBy(x.key, config.design));
    for (const prm of PARAMS.filter(x => x.group === g.id)) {
      const v = config.params[prm.key], row = document.querySelector('.param[data-key="' + prm.key + '"]');
      row.hidden = !usedBy(prm.key, config.design);
      if (row.hidden) continue;
      const isChanged = Math.abs(v - DEFAULTS[prm.key]) > 1e-9;
      changed += isChanged;
      row.classList.toggle('changed', isChanged); row.classList.toggle('bad', bad.has(prm.key));
      if (prm.choices) {
        for (const b of row.querySelectorAll('button[data-value]')) { const on = Number(b.dataset.value) === v; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; }
        continue;
      }
      row.querySelector('input[type=number]').value = round(v);
      row.querySelector('input[type=range]').value = v;
      // Settings for one lock rest while another is picked; the key snap height and the snap group go with Key snap.
      const lock = stripLock(config.params);
      const idle = (prm.lock !== undefined && ![].concat(prm.lock).includes(lock)) || ((prm.key === 'KeyBump' || prm.group === 'snap') && lock !== 0);
      row.classList.toggle('idle', idle);
      for (const el of row.querySelectorAll('input, button.reset')) el.disabled = idle;
    }
    document.querySelector('details[data-group="' + g.id + '"] .changed-count').textContent = changed ? changed + ' changed' : '';
  }

  let accTotal = config.caps.f + config.caps.m;
  const offered = accessoriesFor(config.design);
  for (const a of ACCESSORIES) {
    const input = $('acc_' + a.key), now = offered.find(x => x.key === a.key), row = input.closest('.row');
    row.hidden = !now; input.value = config.accessories[a.key];
    if (now) { accTotal += config.accessories[a.key]; const tip = row.querySelector('.tip'); tip.dataset.tip = now.help; tip.setAttribute('aria-label', now.help); }
  }
  $('accCount').textContent = accTotal ? accTotal + ' chosen' : '';
  const plan = stripPlan(config), labeled = plan.filter(s => s.labels);
  $('stripSummary').textContent = !plan.length ? (config.strips.enabled ? 'No strips.' : 'No number strips.')
    : !labeled.length ? plan.length + ' blank strip' + (plan.length > 1 ? 's' : '') + '.'
    : plan.length + ' strip' + (plan.length > 1 ? 's' : '') + (labeled.length ? ': ' + labeled.slice(0, 4).map(s => s.name.replace('Strip ', '')).join(', ') + (labeled.length > 4 ? ' and ' + (labeled.length - 4) + ' more' : '') : '') + '.';
  renderSummary();
}

const round = v => Math.round(v * 1000) / 1000;

function partCounts() {
  const c = config, plan = stripPlan(c), out = [];
  if (c.fitTest.enabled) out.push('fit test');
  const mods = moduleCount(c), lanes = caseLanes(c);
  if (mods) out.push(mods + ' module' + (mods > 1 ? 's' : ''));
  if (plan.length) out.push(plan.length + ' strip' + (plan.length > 1 ? 's' : ''));
  if (lanes) out.push(lanes + '-lane case');
  if (lanes && c.case.locks) out.push(c.case.locks + ' clasp' + (c.case.locks > 1 ? 's' : ''));
  if (lanes && c.case.dividers) out.push(c.case.dividers + ' divider' + (c.case.dividers > 1 ? 's' : ''));
  if (c.case.hingeTest) out.push('hinge test');
  const acc = accessoriesFor(c.design).reduce((n, a) => n + c.accessories[a.key], c.caps.f + c.caps.m);
  if (acc) out.push(acc + ' attachment' + (acc > 1 ? 's' : ''));
  return out;
}

function renderSummary() {
  const parts = partCounts();
  let text = parts.length ? 'Printing ' + parts.join(', ') + '.' : 'Nothing chosen to print yet.';
  if (full && fullKey === key()) text += ' ' + full.plates.length + ' plate' + (full.plates.length > 1 ? 's' : '') + ' ready.';
  $('summary').textContent = text;
}

// ---------------------------------------------------------------- problems
function showProblems(list) {
  const box = $('problems');
  box.replaceChildren();
  if (!list?.length) { box.classList.remove('show'); return; }
  const ul = document.createElement('ul');
  for (const x of list) { const li = document.createElement('li'); li.textContent = x.message; ul.append(li); }
  box.append(ul); box.classList.add('show');
}

// ---------------------------------------------------------------- preview and plates
let viewer = null, previewTimer = 0, previewSeq = 0;
const key = () => JSON.stringify(config);

function schedulePreview() {
  if (tab === 'plates') $('plateStrip').hidden = true;
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => refresh(), 350);
}

async function refresh() {
  const errs = paramProblems();
  showProblems(errs);
  if (errs.length) return;
  if (tab === 'plates') return showPlates();
  const seq = ++previewSeq, cfg = config;
  try {
    const r = await withBusy('Building the preview', () => run('preview', cfg));
    if (seq !== previewSeq) return;
    if (!r.ok) { showProblems(r.problems); return; }
    preview = r; previewKey = stripColors(JSON.stringify(cfg)); previewDesign = cfg.design; drawAssembly();
  } catch (error) { showProblems([{ message: error.message }]); }
}

// Attachment meshes for the Assembled view, loaded once from the shipped STLs.
const fileMeshes = new Map();
function fileMesh(file) {
  if (!fileMeshes.has(file)) fileMeshes.set(file, readAsset('../../parts/' + file + '.stl').then(b => {
    const m = parseStl(b);
    return { positions: m.vertProperties, indices: m.triVerts };
  }));
  return fileMeshes.get(file);
}

// The meshes of a view other than the module chain, built once for each view and set of choices.
const viewCache = new Map();
function viewData(view) {
  const k = view + '|' + stripColors(key()), cfg = config;
  if (!viewCache.has(k)) {
    if (viewCache.size > 8) viewCache.delete(viewCache.keys().next().value);
    const job = withBusy('Building the view', () => run('view', cfg, view));
    job.then(r => { if (!r.ok) viewCache.delete(k); }, () => viewCache.delete(k));
    viewCache.set(k, job);
  }
  return viewCache.get(k);
}
const boundsOf = mesh => bounds([mesh]);

// What the Assembled view draws: [{ mesh, color, matrix }]. null when there is nothing to draw yet.
async function assemblyItems(v) {
  const a = assembly, col = key => partColor(config.colors, key);
  if (v.file) return [{ mesh: await fileMesh(v.file), color: col(v.key), matrix: null }];
  if (v.key === 'chain') {
    if (!preview || previewDesign !== config.design) return null;   // never one design's strips in the other's places
    const parts = preview.parts, items = [];
    const keys = Object.keys(parts).filter(k => k.startsWith('strip:')).map(k => k.slice(6));
    const strips = shown.strips ? [keys[0] || null, keys[1] || keys[0] || null] : [];
    const twoColor = config.strips.style === 'twoColor' && shown.numbers, lift = translate(0, 0, a.out);
    const seats = stripSeats(config.design);
    for (const e of assemblyPlan(a, config.design)) {
      // A part on an end, and anything beyond it, slides off along the joint.
      const at = e.end && a.ends ? multiply(translate(0, 0, END_DIRECTION[e.end] * a.ends), e.matrix || translate(0, 0, 0)) : e.matrix;
      if (e.source.strips) {
        strips.forEach((key, i) => {
          const s = key && parts['strip:' + key];
          if (!s) return;
          // Both pockets open at the port face, so both strips slide out upwards: lift after seating them, not before.
          const m = multiply(lift, at ? multiply(at, seats[i]) : seats[i]);
          items.push({ mesh: s.body, color: col(key === 'blank' || key === 'preview' ? 'blank' : 'strip'), matrix: m });
          if (twoColor && s.numbers) items.push({ mesh: s.numbers, color: col('numbers'), matrix: m });
        });
      } else if (e.source.engine) {
        if (parts[e.source.engine]) items.push({ mesh: parts[e.source.engine], color: col(e.colorKey), matrix: at });
      } else items.push({ mesh: await fileMesh(e.source.file), color: col(e.colorKey), matrix: at });
    }
    return items;
  }
  const r = await viewData(v.key);
  if (!r.ok) { showProblems(r.problems); return null; }
  if (v.key === 'case' || v.key === 'hingeTest') {
    const test = v.key === 'hingeTest', bb = boundsOf(r.base);
    const lm = lidMatrix(bb, boundsOf(r.lid), a.lid);
    const items = [{ mesh: r.base, color: col(test ? 'hingeTest' : 'caseBase'), matrix: null }, { mesh: r.lid, color: col(test ? 'hingeTest' : 'caseLid'), matrix: lm, host: !!r.lidInlay }];
    if (r.lidInlay) items.push({ mesh: r.lidInlay, color: col('caseText'), matrix: lm });
    // A clasp on each lock, hinged on the lid; the lane dividers lie in a row in front of the case.
    if (r.clasps) for (const m of claspMatrices(bb, boundsOf(r.lid), r.clasps, a.lid, claspAngle(a))) items.push({ mesh: r.clasp, color: col('clasp'), matrix: m });
    const loose = Array(r.dividers || 0).fill(r.divider);
    rowBeside(loose.map(boundsOf), bb.lo[1] - 14).forEach((m, i) => items.push({ mesh: loose[i], color: col('divider'), matrix: m }));
    // Turned round, so the camera looks at the front of the case with the hinge at the back.
    return items.map(it => ({ ...it, matrix: multiply(TURN_Z_180, it.matrix || translate(0, 0, 0)) }));
  }
  if (v.key === 'fitTest') {
    const items = [{ mesh: r.block, color: col('fitBlock'), matrix: null }];
    (isV3() ? fitSlideMatrices(r.strips.length, boundsOf(r.block), a.out) : fitStripMatrices(r.strips.length, a.out)).forEach((m, i) => items.push({ mesh: r.strips[i], color: col('fitStrip'), matrix: m }));
    // Stood ports up, with the v3 block's pocket toward the camera.
    return isV3() ? items.map(it => ({ ...it, matrix: multiply(FIT_UPRIGHT, it.matrix || translate(0, 0, 0)) })) : items;
  }
  if (v.key === 'strips') {
    if (!r.strips.length) { showProblems([{ message: 'No strips to show: set Modules to 1 or more, or add blank strips.' }]); return null; }
    // Two columns, the strips of each module side by side, as they read from the front.
    const v3 = isV3(), b = boundsOf(r.strips[0].body), up = v3 ? 1 : 2, w = b.hi[0] - b.lo[0] + 8, h = b.hi[up] - b.lo[up] + 5, items = [];
    const two = shown.numbers;
    r.strips.forEach((s, i) => {
      let m = translate(-(i % 2) * w, 0, -Math.floor(i / 2) * h);   // the view looks at the strips with +x to the left
      if (v3) m = multiply(m, slideUpright(!s.blank && s.bottom !== config.strips.flip));
      items.push({ mesh: s.body, color: col(s.blank ? 'blank' : 'strip'), matrix: m });
      if (two && s.numbers) items.push({ mesh: s.numbers, color: col('numbers'), matrix: m });
    });
    return items;
  }
  return null;
}

// move: only a slider changed, so the parts stay and only their places change. A new view fits the camera to it.
const currentView = () => { const list = partLists(config.design).view; return list.find(x => x.key === assembly.view) || list[0]; };
let drawSeq = 0, drawnView = '';
async function drawAssembly({ move = false } = {}) {
  if (!viewer) return;
  const v = currentView();
  const seq = ++drawSeq;
  let items;
  try { items = await assemblyItems(v); } catch (error) { showProblems([{ message: error.message }]); return; }
  if (!items || seq !== drawSeq || tab !== 'assembly') return;
  // A new view, or the same view of the other design, starts from its own camera.
  const drawing = config.design + ':' + v.key;
  if (!(move && drawnView === drawing && viewer.moveAssembly(items))) viewer.showAssembly(items, drawnView !== drawing);
  drawnView = drawing;
  markToggles();
}

function markToggles() {
  const two = config.strips.style === 'twoColor', rj45 = assembly.main === 'module', v = currentView();
  for (const el of $('partToggles').querySelectorAll('[data-for]')) {
    const on = el.dataset.for.split(' ').some(f => f === v.key || (f === 'lid' && v.lid) || (f === 'slide' && v.slide));
    el.hidden = !on;
  }
  for (const b of $('partToggles').querySelectorAll('.toggle-chip[data-part]')) {
    const k = b.dataset.part, chain = v.key === 'chain';
    b.setAttribute('aria-pressed', String(shown[k]));
    if (k === 'strips') { b.disabled = !rj45; b.title = rj45 ? 'Show the number strips' : 'The SFP modules have no strip pockets'; }
    if (k === 'numbers') { b.disabled = !two || (chain && (!rj45 || !shown.strips)); b.title = two ? 'Show the 2 color numbers on the strips' : 'Engraved strips have no separate numbers'; }
  }
  for (const [id, key] of [['showMain', 'main'], ['showTongue', 'tongue'], ['showSlot', 'slot'], ['showView', 'view']]) $(id).value = assembly[key];
  // The hinge test has no clasps, so there the Lid slider is the lid angle alone.
  const clasped = v.key === 'case';
  $('lidAngle').max = (clasped ? CLASP.unlatch : 0) + LID.max; $('lidAngle').value = clasped ? lidSlider(assembly) : assembly.lid;
  $('lidText').value = assembly.lid ? assembly.lid + '\u00b0' : clasped && claspAngle(assembly) ? 'Clasps ' + claspAngle(assembly) + '\u00b0' : 'Closed';
  $('lidClosed').setAttribute('aria-pressed', String(assembly.lid === 0));
  $('slideOut').value = assembly.out; $('slideText').value = assembly.out + ' mm';
  $('endsOut').value = assembly.ends; $('endsText').value = assembly.ends + ' mm';
  $('endsOut').disabled = assembly.tongue === 'none' && assembly.slot === 'none';
  const canSlide = v.key !== 'chain' || (rj45 && shown.strips);
  $('slideOut').disabled = !canSlide;
  const cut = assembly.section !== 'off';
  $('sectionAxis').value = assembly.section;
  $('sectionCutPick').hidden = !cut; $('sectionFlip').hidden = !cut;
  $('sectionCut').value = assembly.cut; $('sectionText').value = assembly.cut + '%';
  $('sectionFlip').setAttribute('aria-pressed', String(assembly.flip));
}

// The Assembled view's pickers list the parts of the chosen design.
const PICKERS = [['showView', 'view'], ['showMain', 'main'], ['showTongue', 'tongue'], ['showSlot', 'slot']];
function fillPickers() {
  const lists = partLists(config.design);
  for (const [id, key] of PICKERS) $(id).replaceChildren(...lists[key].map(p => { const o = document.createElement('option'); o.value = p.key; o.textContent = p.name; return o; }));
}

let lastOpen = LID.default;
function bindToggles() {
  for (const b of $('partToggles').querySelectorAll('.toggle-chip[data-part]')) {
    b.addEventListener('click', () => { shown[b.dataset.part] = !shown[b.dataset.part]; saveSettings(); drawAssembly(); markToggles(); });
  }
  fillPickers();
  for (const [id, key] of PICKERS) {
    const sel = $(id);
    sel.addEventListener('change', () => { assembly = normalizeAssembly({ ...assembly, [key]: sel.value }, config.design); saveSettings(); drawAssembly(); markToggles(); });
  }
  // The sliders move the parts as they are dragged, and save once they are let go.
  for (const [id, key] of [['lidAngle', 'lid'], ['slideOut', 'out'], ['endsOut', 'ends']]) {
    $(id).addEventListener('input', () => {
      // The Lid slider swings the clasps open first, then opens the lid; back down it shuts the lid and snaps them.
      const clasped = assembly.view === 'case';
      const v = key !== 'lid' ? { [key]: $(id).value } : clasped ? lidFromSlider($(id).value) : { lid: $(id).value, clasp: Number($(id).value) > 0 ? CLASP.open : 0 };
      assembly = normalizeAssembly({ ...assembly, ...v }, config.design);
      if (key === 'lid' && assembly.lid) lastOpen = assembly.lid;
      markToggles(); drawAssembly({ move: true });
    });
    $(id).addEventListener('change', () => saveSettings());
  }
  // Cross section: the plane moves without rebuilding or moving any part.
  const section = () => { viewer?.setSection({ axis: assembly.section, cut: assembly.cut, flip: assembly.flip }); markToggles(); };
  $('sectionAxis').addEventListener('change', () => { assembly = normalizeAssembly({ ...assembly, section: $('sectionAxis').value }, config.design); section(); saveSettings(); });
  $('sectionCut').addEventListener('input', () => { assembly = normalizeAssembly({ ...assembly, cut: $('sectionCut').value }, config.design); section(); });
  $('sectionCut').addEventListener('change', () => saveSettings());
  $('sectionFlip').addEventListener('click', () => { assembly = normalizeAssembly({ ...assembly, flip: !assembly.flip }, config.design); section(); saveSettings(); });
  $('lidClosed').addEventListener('click', () => {
    if (assembly.lid) lastOpen = assembly.lid;
    assembly = normalizeAssembly({ ...assembly, lid: assembly.lid ? 0 : lastOpen }, config.design);
    // Closed shuts the lid and snaps the clasps; opening it again opens them.
    assembly.clasp = assembly.lid ? CLASP.open : 0;
    saveSettings(); markToggles(); drawAssembly({ move: true });
  });
  markToggles();
}

function redrawColors() {
  if (tab === 'assembly') drawAssembly();
  else if (full && fullKey === stripColors(key())) drawPlate();
}
// Colors do not change the geometry, so a built project stays valid when only colors change.
// Which parts share a color does change the plates (a plate with two colors keeps room for the prime tower), so the key keeps that.
const stripColors = k => { const c = JSON.parse(k); c.colors = colorPattern(c.colors); return JSON.stringify(c); };

async function ensureFull() {
  const k = stripColors(key());
  if (full && fullKey === k) return full;
  const cfg = config;
  const r = await withBusy('Building the print plates', () => run('full', cfg));
  if (!r.ok) {
    showProblems(r.problems);
    // Nothing to print: take the old plates off the view so they are not mistaken for the current ones.
    full = null; fullKey = '';
    if (tab === 'plates' && viewer) { viewer.clear(); $('plateStrip').hidden = true; $('plateTitle').textContent = 'No plates'; }
    return null;
  }
  if (stripColors(JSON.stringify(cfg)) !== stripColors(key())) return null; // settings changed while building
  full = r; fullKey = k; plateIndex = Math.min(plateIndex, r.plates.length - 1);
  renderSummary();
  return r;
}

async function showPlates() {
  try {
    const r = await ensureFull();
    if (r && tab === 'plates') drawPlate();
  } catch (error) { showProblems([{ message: error.message }]); }
}

// Every plate in the 3D view, as in Bambu Studio, and a numbered thumbnail for each down the right side.
function drawPlate() {
  if (!full || !viewer) return;
  const thumbs = viewer.showPlates(full.plates, config.colors, plateIndex, undefined, showingAll);
  const strip = $('plateStrip');
  const all = document.createElement('button');
  all.type = 'button'; all.className = 'plate-tile all'; all.textContent = 'All plates'; all.title = 'Show every plate';
  all.addEventListener('click', () => { showingAll = true; viewer.showAllPlates(); markStrip(); });
  const tiles = full.plates.map((pl, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'plate-tile'; b.dataset.index = i;
    b.title = 'Plate ' + (i + 1) + ': ' + pl.title + ' (' + pl.entries.length + ' part' + (pl.entries.length > 1 ? 's' : '') + ')';
    b.setAttribute('aria-label', b.title);
    const img = document.createElement('img'); img.src = thumbs[i]; img.alt = '';
    const num = document.createElement('span'); num.className = 'num'; num.textContent = i + 1;
    b.append(img, num);
    const used = new Set(pl.entries.flatMap(e => e.parts.map(q => partColor(config.colors, q.colorKey)))).size;
    if (used > 1) { const badge = document.createElement('span'); badge.className = 'badge'; badge.textContent = used + ' colors'; b.append(badge); }
    b.addEventListener('click', () => selectPlate(i));
    return b;
  });
  strip.replaceChildren(all, ...tiles);
  strip.hidden = false;
  markStrip();
}

function selectPlate(i) {
  if (!full) return;
  plateIndex = Math.max(0, Math.min(full.plates.length - 1, i));
  showingAll = false;
  viewer.selectPlate(plateIndex);
  markStrip();
}

function markStrip() {
  if (!full) return;
  const n = full.plates.length, pl = full.plates[plateIndex];
  $('plateTitle').textContent = showingAll ? 'All ' + n + ' plates' : 'Plate ' + (plateIndex + 1) + ' of ' + n + ': ' + pl.title;
  $('prevPlate').disabled = !showingAll && plateIndex === 0; $('nextPlate').disabled = !showingAll && plateIndex === n - 1;
  for (const t of $('plateStrip').querySelectorAll('.plate-tile')) {
    const on = t.classList.contains('all') ? showingAll : !showingAll && Number(t.dataset.index) === plateIndex;
    t.setAttribute('aria-current', String(on));
    if (on && !t.classList.contains('all')) t.scrollIntoView({ block: 'nearest' });
  }
}

function setTab(next) {
  tab = next;
  $('tabAssembly').setAttribute('aria-selected', String(tab === 'assembly'));
  $('tabPlates').setAttribute('aria-selected', String(tab === 'plates'));
  $('pager').hidden = tab !== 'plates';
  $('partToggles').hidden = tab !== 'assembly';
  $('plateStrip').hidden = tab !== 'plates' || !full;
  // Settings changed on the plates tab did not rebuild the preview, so do that now.
  if (tab === 'assembly') { if (preview) drawAssembly(); if (previewKey !== stripColors(key())) refresh(); }
  else showPlates();
}

// ---------------------------------------------------------------- saving
// The full project with the current colors, and its file name; null when it cannot be built.
async function projectToWrite() {
  if (paramProblems().length) { showProblems(paramProblems()); return null; }
  const r = await ensureFull();
  if (!r) return null;
  // Colors only change the project settings, so a fresh project is written when they differ.
  const project = r.config && JSON.stringify(r.config.colors) === JSON.stringify(config.colors) ? r : await withBusy('Writing the 3MF', () => run('full', config));
  if (!project.ok) { showProblems(project.problems); return null; }
  const name = titled('Cable Buddy') + ' - ' + (partCounts().join(', ') || 'parts') + '.3mf';
  return { project, name: name.length > 120 ? titled('Cable Buddy') + '.3mf' : name };
}

async function save() {
  try {
    const got = await projectToWrite();
    if (!got) return;
    const { project, name } = got;
    if (!desk) { downloadInBrowser(name, project.bytes); return; }
    const res = await desk.saveFile(name, project.bytes, lastFolder);
    if (!res?.saved) return;
    lastFolder = res.folder; lastSaved = res.path; saveSettings();
    savedDialog(res.path, project);
  } catch (error) {
    dialog('The 3MF was not saved', [p(error.message || String(error))], [{ label: 'Close', kind: 'primary' }]);
  }
}

// Straight into Bambu Studio: the project is written to Documents\Cable Buddy Builder, no save dialog.
async function openBambu() {
  try {
    const got = await projectToWrite();
    if (!got) return;
    if (!desk) { downloadInBrowser(got.name, got.project.bytes); return; }
    const res = await withBusy('Opening Bambu Studio', () => desk.openInBambu(got.name, got.project.bytes));
    lastSaved = res.path; saveSettings();
    if (!res.opened) await bambuMissing(res.path, res.error);
  } catch (error) {
    dialog('Could not open Bambu Studio', [p(error.message || String(error))], [{ label: 'Close', kind: 'primary' }]);
  }
}

async function bambuMissing(file, error) {
  const choice = await dialog('Bambu Studio was not found', [
    p('The project is written, but Bambu Studio could not be started' + (error ? ': ' + error : '.')),
    p('If Bambu Studio is installed somewhere else, find bambu-studio.exe and the app will use it from now on.'),
    copyLine(file),
  ], [{ label: 'Show in folder', value: 'folder' }, { label: 'Close', value: 'close' }, { label: 'Find Bambu Studio', value: 'find', kind: 'primary' }]);
  if (choice === 'folder') desk.showFile(file);
  if (choice === 'find') {
    const found = await desk.findBambu();
    if (!found?.found) return;
    const err = await desk.openFile(file);
    if (err) dialog('Could not open the project', [p(err), p('Open Bambu Studio and use File, then Open Project, to open it.'), copyLine(file)], [{ label: 'Close', kind: 'primary' }]);
  }
}

// Every distinct part as its own STL, in print position, into a new folder (a ZIP in a browser).
async function saveStls() {
  if (paramProblems().length) { showProblems(paramProblems()); return; }
  try {
    const cfg = config, k = key();
    const r = await withBusy('Building STL files', () => run('stl', cfg));
    if (key() !== k) return;
    if (!r.ok) { showProblems(r.problems); return; }
    const files = r.files;
    if (!files.length) { dialog('Nothing to save', [p('Choose some parts to print first.')], [{ label: 'Close', kind: 'primary' }]); return; }
    const folderName = titled('Cable Buddy') + ' STLs - ' + (partCounts().join(', ') || 'parts');
    if (!desk) { downloadInBrowser(folderName + '.zip', zipSync(Object.fromEntries(files.map(f => [f.name, f.bytes]))), 'application/zip'); return; }
    const res = await desk.saveFiles(files, folderName.length > 100 ? titled('Cable Buddy') + ' STLs' : folderName, lastFolder);
    if (!res?.saved) return;
    lastFolder = res.parent; saveSettings();
    const list = document.createElement('ul'); list.className = 'plate-list';
    for (const f of files) { const li = document.createElement('li'); li.textContent = (f.count > 1 ? f.count + ' x ' : '') + f.name; list.append(li); }
    const choice = await dialog('Saved ' + files.length + ' STL file' + (files.length > 1 ? 's' : ''), [
      p('One file for each different part, in print position. Where a part is needed more than once, the list shows how many to print. A 2 color strip has a file for the strip and one for its numbers.'),
      copyLine(res.folder), list,
    ], [{ label: 'Close', value: 'close' }, { label: 'Show in folder', value: 'folder', kind: 'primary' }]);
    if (choice === 'folder') desk.showFile(res.first);
  } catch (error) {
    dialog('The STL files were not saved', [p(error.message || String(error))], [{ label: 'Close', kind: 'primary' }]);
  }
}

function downloadInBrowser(name, bytes, type = 'model/3mf') {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function savedDialog(file, project) {
  const list = document.createElement('ol'); list.className = 'plate-list';
  for (const s of project.summary) { const li = document.createElement('li'); li.textContent = s.title + ' (' + s.parts.length + ')'; list.append(li); }
  const body = [p('Open it in Bambu Studio, check each plate, then slice and print. Print the fit test plate first if you have not chosen your strip end gap yet.'), copyLine(file), list];
  const choice = await dialog('Saved the print project', body, [
    { label: 'Show in folder', value: 'folder' }, { label: 'Close', value: 'close' }, { label: 'Open in Bambu Studio', value: 'open', kind: 'primary' },
  ]);
  if (choice === 'folder') desk.showFile(file);
  if (choice === 'open') {
    const err = await desk.openFile(file);
    if (err) await bambuMissing(file, err);
  }
}

// ---------------------------------------------------------------- dialogs
function p(text) { const el = document.createElement('p'); el.textContent = text; return el; }
function copyLine(text) {
  const el = document.createElement('div'); el.className = 'copy'; el.title = 'Click to copy';
  const span = document.createElement('span'); span.textContent = text;
  const done = document.createElement('em');
  el.append(span, done);
  el.addEventListener('click', async () => {
    for (let i = 0; i < 3; i++) {
      try { await navigator.clipboard.writeText(text); done.textContent = 'Copied'; setTimeout(() => { done.textContent = ''; }, 1500); return; }
      catch { await new Promise(r => setTimeout(r, 150)); }
    }
    done.textContent = 'Copy failed';
  });
  return el;
}
function dialog(title, body, buttons) {
  const dlg = $('dialog');
  $('dlgTitle').textContent = title;
  $('dlgBody').replaceChildren(...body);
  $('dlgActions').replaceChildren(...buttons.map(b => {
    const el = document.createElement('button');
    el.value = b.value || 'close'; el.textContent = b.label;
    el.className = 'btn' + (b.kind ? ' ' + b.kind : '');
    return el;
  }));
  return new Promise(resolve => {
    dlg.addEventListener('close', () => resolve(dlg.returnValue), { once: true });
    dlg.returnValue = '';
    dlg.showModal();
    const primary = dlg.querySelector('.btn.primary') || dlg.querySelector('.btn:last-child');
    primary?.focus();
  });
}

function helpDialog() {
  const steps = document.createElement('ol');
  for (const t of [
    'Choose what to print on the left: how many modules, the number strips and the case. End caps, adapters and the other attachments are in Attachments.',
    'Print the strip fit test first. Each test strip has its end gap printed on it. Slide each one into the test block and pick the one that goes in with a light push and stays put.',
    'Open Strip fit and set Strip end gap to that number. Turn the fit test off.',
    'Look over the Assembled view (Show above it picks any part that can print; the sliders open the case lid and slide the strips out), then Print plates. Pick a plate from the numbered list on the right, or click it in the view. The red corner on each plate is the area Bambu printers keep clear.',
    'Click Save 3MF. Open the file in Bambu Studio, check the filaments for each plate, then slice and print.',
  ]) { const li = document.createElement('li'); li.textContent = t; steps.append(li); }
  const keys = document.createElement('ul');
  for (const t of ['Drag in the 3D view to turn it, right-drag to move it, use the wheel to zoom.', 'The view stays where you leave it when you change a setting. Double-click or press Home to fit it again. Arrow keys turn it when it has focus.', 'Page Up and Page Down step through the plates.', 'Ctrl+B opens the project straight in Bambu Studio. Ctrl+S saves the 3MF. Ctrl+Shift+S saves each part as its own STL. F1 opens this guide.']) {
    const li = document.createElement('li'); li.textContent = t; keys.append(li);
  }
  const body = [steps, p('In the 3D view'), keys, p('Your choices are saved automatically and come back next time.')];
  dialog('How to use Cable Buddy Builder', body, [{ label: 'Close', kind: 'primary' }]);
}

// ---------------------------------------------------------------- tooltips
function bindTooltips() {
  const tip = $('tooltip');
  const show = el => {
    tip.textContent = el.dataset.tip; tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    tip.style.top = (r.bottom + h + 12 > window.innerHeight ? r.top - h - 8 : r.bottom + 8) + 'px';
  };
  const hide = () => { tip.hidden = true; };
  document.addEventListener('mouseover', e => { const el = e.target.closest('[data-tip]'); if (el) show(el); });
  document.addEventListener('mouseout', e => { if (e.target.closest('[data-tip]')) hide(); });
  document.addEventListener('focusin', e => { const el = e.target.closest('[data-tip]'); if (el) show(el); else hide(); });
  document.addEventListener('click', e => { if (e.target.closest('.tip')) e.preventDefault(); });
  document.addEventListener('scroll', hide, true);
}

// ---------------------------------------------------------------- theme
const THEMES = ['system', 'light', 'dark'];
function applyTheme() {
  document.documentElement.dataset.theme = theme;
  $('themeBtn').title = 'Theme: ' + theme[0].toUpperCase() + theme.slice(1) + ' (click to change)';
  viewer?.refreshTheme();
  if (tab === 'plates') drawPlate();
}

// ---------------------------------------------------------------- remembered settings
let saveTimer = 0;
function saveSettings() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const value = { schema: SCHEMA, config, theme, lastFolder, shown, assembly };
    if (desk) desk.saveSettings(value).catch(() => {});
    else try { localStorage.setItem('cbb-settings', JSON.stringify(value)); } catch { /* private mode */ }
  }, 300);
}
async function loadSettings() {
  let s = null;
  try { s = desk ? await desk.loadSettings() : JSON.parse(localStorage.getItem('cbb-settings') || 'null'); } catch { s = null; }
  if (!s || typeof s !== 'object') return;
  if (s.config) config = normalizeSavedConfig(s.config);
  if (THEMES.includes(s.theme)) theme = s.theme;
  if (typeof s.lastFolder === 'string') lastFolder = s.lastFolder;
  if (s.shown && typeof s.shown === 'object') for (const k of PARTS) if (typeof s.shown[k] === 'boolean') shown[k] = s.shown[k];
  // Before the end pickers, the Assembled view had on/off chips for the module and the two loop caps.
  const old = s.shown && typeof s.shown === 'object' ? s.shown : {};
  assembly = normalizeAssembly(s.assembly && typeof s.assembly === 'object' ? s.assembly
    : { main: old.module === false ? 'none' : 'module', tongue: old.capF === false ? 'none' : 'loopF', slot: old.capM === false ? 'none' : 'loopM' }, config.design);
}

// ---------------------------------------------------------------- updates
function bindUpdates() {
  if (!desk?.onUpdateStatus) return;
  const banner = $('updateBanner'), text = $('updateText'), actions = $('updateActions');
  const show = t => { text.textContent = t; banner.hidden = false; };
  const button = (label, action, kind = '') => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn' + (kind ? ' ' + kind : ''); b.textContent = label;
    b.onclick = async () => {
      b.disabled = true;
      try { await action(); } catch (error) { show(String(error?.message || error).slice(0, 240)); } finally { b.disabled = false; }
    };
    return b;
  };
  const dismiss = () => button('Dismiss', () => { banner.hidden = true; });
  const offer = info => {
    if (!info?.available) return;
    if (info.readMore) actions.append(button('Release notes', () => desk.openReleaseInfo(info.readMore)));
    actions.append(button('Download', () => desk.downloadUpdate(), 'primary'));
  };
  const install = () => button('Install and restart', async () => {
    const ok = await dialog('Install the update?', [p('Cable Buddy Builder closes and opens again on the new version. Your settings are kept. Save any 3MF you still need first.')],
      [{ label: 'Cancel' }, { label: 'Install and restart', value: 'yes', kind: 'primary' }]);
    if (ok === 'yes') await desk.installUpdate();
  }, 'primary');
  function render(s) {
    if (!s || (s.state === 'checking' && !s.manual)) return;
    actions.replaceChildren();
    if (s.state === 'checking') show('Checking for updates...');
    else if (s.state === 'available') {
      show('Installed ' + s.info.installedVersion + '. New version ' + s.info.latestVersion + (s.info.notes?.[0] ? ': ' + s.info.notes[0] : '.'));
      offer(s.info);
    } else if (s.state === 'downloading') show('Downloading and checking the update: ' + s.percent + '%');
    else if (s.state === 'downloaded') { show('Version ' + s.version + ' is downloaded and checked.'); actions.append(install()); }
    else if (s.state === 'installing') show('Getting the update ready...');
    else if (s.state === 'install-error') { show(s.message); if (s.retry) actions.append(install()); }
    else if (s.state === 'download-error') { show('The download failed: ' + s.message); offer(s.info); }
    else if (s.state === 'error') { show(s.message + '. Could not tell whether an update is out.'); offer(s.cachedInfo); }
    else if (s.state === 'cooldown') { show('Checked a moment ago.' + (s.retryAfter ? ' Try again after ' + new Date(s.retryAfter).toLocaleTimeString() + '.' : '')); offer(s.cachedInfo); }
    else if (s.state === 'current') { if (s.manual) show('Cable Buddy Builder ' + s.info.installedVersion + ' is up to date.'); else { banner.hidden = true; return; } }
    else if (s.state === 'installed') show('Updated to version ' + s.version + '.');
    else return;
    if (!['downloading', 'installing'].includes(s.state)) actions.append(dismiss());
  }
  desk.onUpdateStatus(render);
  desk.getUpdateStatus().then(render).catch(() => {});
}

// ---------------------------------------------------------------- start
async function start() {
  await loadSettings();
  applyTheme();
  buildAccessories();
  buildParamCards();
  buildColorCard();
  bindControls();
  bindTooltips();
  bindUpdates();
  bindToggles();
  render();
  viewer = new Viewer($('view'));
  viewer.setSection({ axis: assembly.section, cut: assembly.cut, flip: assembly.flip });
  viewer.onPick = i => { if (tab === 'plates') selectPlate(i); };
  $('themeBtn').addEventListener('click', () => { theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length]; applyTheme(); saveSettings(); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (theme === 'system') applyTheme(); });
  $('helpBtn').addEventListener('click', helpDialog);
  $('tabAssembly').addEventListener('click', () => setTab('assembly'));
  $('tabPlates').addEventListener('click', () => setTab('plates'));
  $('prevPlate').addEventListener('click', () => selectPlate(showingAll ? plateIndex : plateIndex - 1));
  $('nextPlate').addEventListener('click', () => selectPlate(showingAll ? plateIndex : plateIndex + 1));
  $('saveBtn').addEventListener('click', save);
  $('stlBtn').addEventListener('click', saveStls);
  $('bambuBtn').addEventListener('click', openBambu);
  document.addEventListener('keydown', e => {
    if (e.key === 'F1') { e.preventDefault(); helpDialog(); }
    if (e.key.toLowerCase() === 's' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!App.busy) (e.shiftKey ? saveStls : save)(); }
    if (e.key.toLowerCase() === 'b' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!App.busy) openBambu(); }
    if (tab === 'plates' && full && (e.key === 'PageUp' || e.key === 'PageDown') && !e.target.closest('input, select')) {
      e.preventDefault(); selectPlate(plateIndex + (e.key === 'PageDown' ? 1 : -1));
    }
  });
  if (desk) desk.appInfo().then(i => { $('version').textContent = 'v' + i.version + (i.packaged ? '' : ' dev'); }).catch(() => {});
  else { $('version').textContent = 'browser'; $('bambuBtn').hidden = true; }
  await refresh();
  App.ready = true;
}

start().catch(error => showProblems([{ message: 'The app could not start: ' + error.message }]));
