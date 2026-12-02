// ============================================================================
// PureScape — cursors.js
// Custom mouse cursors (PC): a game-styled pointer plus a cursor that changes with what you hover:
// sword (enemies), pickaxe (ore), axe (trees), fishing hook, speech bubble (talk), grabbing hand,
// flame (cooking / fires), hammer (smithing & crafting), coin (bank & shops), key (doors etc.).
// All are tiny inline SVGs, so there are no extra files to load.
// ============================================================================
import { G } from './config.js';

const OUT = '#14100a', GOLD = '#ffd24a', STEEL = '#dfe6ee', WOOD = '#8a5a2a';
const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32" stroke-linejoin="round" stroke-linecap="round">${inner}</svg>`;
const rot = (inner) => `<g transform="rotate(-45 16 16)">${inner}</g>`;
const st = (w = 1.6) => `stroke="${OUT}" stroke-width="${w}"`;

// name: [svg markup, hotspot x, hotspot y, css fallback]
const CURSORS = {
  default: [svg(`<path d="M5 3 L5 24 L10.5 19 L14.5 28 L18.5 26.2 L14.6 17.4 L22 17.4 Z" fill="#f4e6b8" ${st(2)}/><path d="M7.5 8.5 L7.5 18.5 L10.4 16" fill="none" stroke="${GOLD}" stroke-width="1.4"/>`), 5, 3, 'default'],
  pointer: [svg(`<path d="M5 3 L5 24 L10.5 19 L14.5 28 L18.5 26.2 L14.6 17.4 L22 17.4 Z" fill="${GOLD}" ${st(2)}/><path d="M7.5 8.5 L7.5 18.5 L10.4 16" fill="none" stroke="#fff6cf" stroke-width="1.4"/>`), 5, 3, 'pointer'],
  attack: [svg(rot(`<path d="M16 1.5 L19 6 L19 20 L13 20 L13 6 Z" fill="${STEEL}" ${st()}/><path d="M16 4 L16 19" stroke="#8a97a6" stroke-width="1.2"/><rect x="8.5" y="20" width="15" height="3.4" rx="1.2" fill="#c0392b" ${st()}/><rect x="14.3" y="23.4" width="3.4" height="6" fill="${WOOD}" ${st(1.2)}/><circle cx="16" cy="30" r="1.8" fill="${GOLD}" ${st(1)}/>`)), 7, 7, 'crosshair'],
  mine: [svg(rot(`<rect x="14.4" y="9" width="3.2" height="21" rx="1" fill="${WOOD}" ${st(1.2)}/><path d="M2 12 Q16 -3 30 12 L27.5 14.5 Q16 5 4.5 14.5 Z" fill="${STEEL}" ${st()}/><path d="M6 12 Q16 3 26 12" fill="none" stroke="#fff" stroke-width="1" opacity=".7"/>`)), 9, 7, 'crosshair'],
  chop: [svg(`<g transform="translate(2.5 4.5) scale(.86)">${rot(`<rect x="14.4" y="6" width="3.2" height="24" rx="1" fill="${WOOD}" ${st(1.2)}/><path d="M17.6 4 L28 3 Q31 9 28 15 L17.6 13 Z" fill="${STEEL}" ${st()}/><path d="M20 6 L26.5 6 M20 10 L26.5 10" stroke="#8a97a6" stroke-width="1"/>`)}</g>`), 10, 6, 'crosshair'],
  fish: [svg(`<path d="M20 3 L20 17 Q20 26 12 26 Q6 26 6 20 L6 18" fill="none" stroke="${OUT}" stroke-width="5"/><path d="M20 3 L20 17 Q20 26 12 26 Q6 26 6 20 L6 18" fill="none" stroke="${STEEL}" stroke-width="2.4"/><path d="M3.5 16 L6 20 L8.6 16" fill="${STEEL}" ${st(1.2)}/><circle cx="20" cy="4" r="2" fill="#c0392b" ${st(1.2)}/>`), 6, 18, 'crosshair'],
  talk: [svg(`<path d="M4 4 H27 Q29 4 29 6 V19 Q29 21 27 21 H15 L8 28 L9.5 21 H6 Q4 21 4 19 V6 Q4 4 6 4 Z" fill="#fffbe9" ${st(2)}/><circle cx="11" cy="12.5" r="1.7" fill="${OUT}"/><circle cx="16.5" cy="12.5" r="1.7" fill="${OUT}"/><circle cx="22" cy="12.5" r="1.7" fill="${OUT}"/>`), 5, 5, 'help'],
  grab: [svg(`<path d="M9 14 V7 Q9 5 11 5 Q13 5 13 7 V13 V5 Q13 3 15 3 Q17 3 17 5 V13 V6 Q17 4 19 4 Q21 4 21 6 V14 V9 Q21 7 23 7 Q25 7 25 9 V19 Q25 28 17 28 H15 Q10 28 7.5 22 L4.5 16.5 Q3.6 14.6 5.5 14 Q7.5 13.6 9 16 Z" fill="#f4d9a0" ${st(1.8)}/><path d="M13 13 V8 M17 13 V8 M21 14 V10" stroke="${OUT}" stroke-width="1" opacity=".5"/>`), 14, 5, 'grab'],
  flame: [svg(`<path d="M16 2 Q18 9 23 13 Q27 17 25 22.5 Q23 29 16 29.5 Q8 29 7 22.5 Q6.5 17 11 13.5 Q10 18 13 19 Q12 11 16 2 Z" fill="#ff8a1c" ${st(1.8)}/><path d="M16 14 Q20 18 19.5 23 Q18.5 27 16 27 Q12.5 27 12.5 23 Q12.5 19 16 14 Z" fill="#ffe27a"/>`), 16, 12, 'pointer'],
  hammer: [svg(rot(`<rect x="14.4" y="10" width="3.2" height="20" rx="1" fill="${WOOD}" ${st(1.2)}/><rect x="6" y="3" width="20" height="9" rx="1.6" fill="#9aa6b3" ${st()}/><rect x="6" y="3" width="6" height="9" rx="1.2" fill="#c3ccd6" ${st(1)}/>`)), 8, 8, 'pointer'],
  coin: [svg(`<circle cx="16" cy="16" r="12" fill="${GOLD}" ${st(2)}/><circle cx="16" cy="16" r="8.4" fill="none" stroke="#b78a10" stroke-width="1.6"/><path d="M16 9.5 V22.5 M19.6 12.6 Q19.6 10.8 16 10.8 Q12.4 10.8 12.4 13.3 Q12.4 15.6 16 16 Q19.6 16.4 19.6 18.7 Q19.6 21.2 16 21.2 Q12.4 21.2 12.4 19.4" fill="none" stroke="#7a5a08" stroke-width="1.7"/>`), 16, 16, 'pointer'],
  use: [svg(`<circle cx="10" cy="10" r="6.2" fill="${GOLD}" ${st(1.8)}/><circle cx="10" cy="10" r="2.2" fill="${OUT}"/><path d="M14.5 14.5 L27 27" stroke="${OUT}" stroke-width="6"/><path d="M14.5 14.5 L27 27" stroke="${GOLD}" stroke-width="3"/><path d="M22 22 L25.4 18.6 M25.5 25.5 L29 22" stroke="${OUT}" stroke-width="5"/><path d="M22 22 L25.4 18.6 M25.5 25.5 L29 22" stroke="${GOLD}" stroke-width="2.2"/>`), 6, 6, 'pointer'],
};

/** What cursor does an action label (e.g. "Chop down", "Talk-to") get? */
export function kindFor(label) {
  const l = String(label || '').toLowerCase();
  if (/^(attack|duel|fight|cast)/.test(l)) return 'attack';
  if (/^(mine|prospect)/.test(l)) return 'mine';
  if (/^(chop|cut)/.test(l)) return 'chop';
  if (/^(fish|net|cage|harpoon|bait|lure|catch)/.test(l)) return 'fish';
  if (/^(talk|speak|chat|trade with|add friend)/.test(l)) return 'talk';
  if (/^(take|pick|collect|gather|harvest|milk|steal|loot|grab|grind|bury)/.test(l)) return 'grab';
  if (/^(cook|light|burn|fire)/.test(l)) return 'flame';
  if (/^(smith|smelt|craft|hammer|tan|spin|fletch|make|forge)/.test(l)) return 'hammer';
  if (/^(bank|trade|buy|sell|shop|exchange|trading|stash)/.test(l)) return 'coin';
  if (/^(open|enter|climb|use|search|pull|push|read|descend|ascend|travel|teleport|pray|drink|fill|check|focus|inspect)/.test(l)) return 'use';
  return 'pointer';
}

let built = false;
export function initCursors() {
  if (built || G.isMobile) return;
  built = true;
  const root = document.documentElement;
  for (const [name, [markup, x, y, fb]] of Object.entries(CURSORS)) {
    root.style.setProperty(`--cur-${name}`, `url("data:image/svg+xml,${encodeURIComponent(markup)}") ${x} ${y}, ${fb}`);
  }
  applyCursorSetting();
}
export function applyCursorSetting() {
  document.body.classList.toggle('cursors-on', !G.isMobile && G.settings.cursors !== false);
}

let cur = '';
/** Called while hovering the 3D world: kind is a key above, or '' for the normal pointer. */
export function setWorldCursor(kind) {
  if (kind === cur) return;
  cur = kind;
  const c = document.getElementById('game-canvas');
  if (c) { if (kind) c.dataset.cur = kind; else delete c.dataset.cur; }
}
