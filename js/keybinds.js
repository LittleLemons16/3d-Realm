// ============================================================================
// PureScape — keybinds.js
// PC keyboard configuration: every action has up to two keys that the player can change in
// Settings → Keyboard controls. Saved with the other settings (G.settings.keys).
// ============================================================================
import { G } from './config.js';

export const ACTIONS = [
  { id: 'forward',    label: 'Move forward',        def: ['w', 'arrowup'] },
  { id: 'back',       label: 'Move backward',       def: ['s', 'arrowdown'] },
  { id: 'left',       label: 'Move left',           def: ['a', 'arrowleft'] },
  { id: 'right',      label: 'Move right',          def: ['d', 'arrowright'] },
  { id: 'rotL',       label: 'Turn camera left',    def: ['q', ''] },
  { id: 'rotR',       label: 'Turn camera right',   def: ['e', ''] },
  { id: 'run',        label: 'Toggle run / walk',   def: ['shift', ''] },
  { id: 'interact',   label: 'Interact with nearest', def: [' ', ''] },
  { id: 'chat',       label: 'Open chat',           def: ['enter', ''] },
  { id: 'map',        label: 'World map',           def: ['m', ''] },
  { id: 'fullscreen', label: 'Full screen',         def: ['f', ''] },
];

const RESERVED = new Set(['escape', 'tab', 'control', 'alt', 'meta', 'contextmenu', 'dead', 'unidentified']);

export function getKeys(id) {
  const a = ACTIONS.find((x) => x.id === id);
  const set = G.settings.keys && G.settings.keys[id];
  return Array.isArray(set) ? [set[0] || '', set[1] || ''] : [...a.def];
}
export const matches = (id, k) => !!k && getKeys(id).includes(k);
/** Is any key bound to this action currently held? `down` is a Set of lower-case keys. */
export const isDown = (id, down) => getKeys(id).some((k) => k && down.has(k));
/** Every key used by one of the "held" actions (movement + camera turning). */
export function heldKeys() {
  const s = new Set();
  for (const id of ['forward', 'back', 'left', 'right', 'rotL', 'rotR']) getKeys(id).forEach((k) => k && s.add(k));
  return s;
}

export function canBind(k) { return !!k && !RESERVED.has(k); }

/** Bind key k to slot (0|1) of an action; the key is removed from any other action first. */
export function setKey(id, slot, k) {
  const all = {};
  for (const a of ACTIONS) all[a.id] = getKeys(a.id);
  if (k) for (const a of ACTIONS) all[a.id] = all[a.id].map((x) => (x === k ? '' : x));
  all[id][slot] = k || '';
  G.settings.keys = all;
}
export function resetKeys() { delete G.settings.keys; }

export function keyLabel(k) {
  if (!k) return '—';
  const names = { ' ': 'Space', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', enter: 'Enter', shift: 'Shift', backspace: 'Backspace', capslock: 'Caps' };
  return names[k] || (k.length === 1 ? k.toUpperCase() : k.charAt(0).toUpperCase() + k.slice(1));
}
