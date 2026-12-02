// ============================================================================
// PureScape — cursors.js
// Custom mouse cursors (PC): a game-styled pointer plus a cursor that changes with what you hover:
// sword (enemies), pickaxe (ore), axe (trees), fishing hook, speech bubble (talk), grabbing hand,
// flame (cooking / fires), hammer (smithing & crafting), coin (bank & shops), key (doors etc.).
// All are tiny inline SVGs, so there are no extra files to load.
// ============================================================================
import { G } from './config.js';

const OUT = '#1c120a';   // dark umber outline, like the game's stone/wood UI
const DEFS = `<defs>
<linearGradient id="st" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f7fa"/><stop offset=".5" stop-color="#a9b4c0"/><stop offset="1" stop-color="#5d6773"/></linearGradient>
<linearGradient id="go" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0a0"/><stop offset=".5" stop-color="#e8b422"/><stop offset="1" stop-color="#8f6208"/></linearGradient>
<linearGradient id="wd" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b8803c"/><stop offset="1" stop-color="#5c3716"/></linearGradient>
<linearGradient id="lt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8a5a30"/><stop offset="1" stop-color="#4a2a12"/></linearGradient>
<linearGradient id="pc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbefc8"/><stop offset="1" stop-color="#d9bd80"/></linearGradient>
</defs>`;
const SIZE = 24;   // on-screen cursor size in px (drawn on a 32-unit grid, then scaled)
const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 32 32" stroke-linejoin="round" stroke-linecap="round">${DEFS}${inner}</svg>`;
const rot = (inner, a = -45) => `<g transform="rotate(${a} 16 16)">${inner}</g>`;
const st = (w = 1.6) => `stroke="${OUT}" stroke-width="${w}"`;
const ARROW = 'M5 3 L5 24.5 L10.4 19.4 L14.4 28.6 L18.8 26.6 L14.8 17.6 L22.4 17.6 Z';
const sword = (a) => rot(`<path d="M16 1.5 L19.2 6 L19.2 20 L12.8 20 L12.8 6 Z" fill="url(#st)" ${st(1.5)}/><path d="M16 3.5 L16 19.5" stroke="#6d7886" stroke-width="1.1"/><rect x="8" y="19.6" width="16" height="3.4" rx="1.4" fill="url(#go)" ${st(1.4)}/><rect x="14.2" y="23" width="3.6" height="5.6" fill="url(#lt)" ${st(1.2)}/><circle cx="16" cy="29.6" r="2" fill="url(#go)" ${st(1.2)}/>`, a);

// name: [svg markup, hotspot x, hotspot y, css fallback]
const CURSORS = {
  // a bevelled steel arrowhead with a gold rivet; the "pointer" version is gilded with a ruby
  default: [svg(`<path d="${ARROW}" fill="url(#st)" ${st(2)}/><path d="M7.4 8 L7.4 18.4 L10.6 15.4" fill="none" stroke="#fff" stroke-width="1.3" opacity=".85"/><path d="M5 3 L22.4 17.6 L14.8 17.6 L10.4 19.4 Z" fill="#4a5461" opacity=".28"/><circle cx="8.6" cy="9.6" r="1.35" fill="url(#go)" ${st(.8)}/>`), 5, 3, 'default'],
  pointer: [svg(`<path d="${ARROW}" fill="url(#go)" ${st(2)}/><path d="M7.4 8 L7.4 18.4 L10.6 15.4" fill="none" stroke="#fff8d0" stroke-width="1.3" opacity=".9"/><path d="M5 3 L22.4 17.6 L14.8 17.6 L10.4 19.4 Z" fill="#7a4a00" opacity=".25"/><circle cx="8.6" cy="9.6" r="1.4" fill="#d02a2a" ${st(.8)}/>`), 5, 3, 'pointer'],
  // two crossed swords: the classic battle emblem
  attack: [svg(`${sword(-45)}${sword(45)}`), 16, 16, 'crosshair'],
  mine: [svg(rot(`<rect x="14.2" y="9" width="3.6" height="21" rx="1" fill="url(#wd)" ${st(1.2)}/><path d="M14.2 22 H17.8 M14.2 25 H17.8" stroke="#3a2008" stroke-width="1"/><path d="M1.5 12.5 Q16 -4 30.5 12.5 L27.6 15.6 Q16 5.4 4.4 15.6 Z" fill="url(#st)" ${st()}/><path d="M6 11.6 Q16 3 26 11.6" fill="none" stroke="#fff" stroke-width="1" opacity=".8"/><rect x="13.2" y="7.4" width="5.6" height="5" rx="1.2" fill="url(#lt)" ${st(1.1)}/>`)), 9, 7, 'crosshair'],
  chop: [svg(`<g transform="translate(2.5 4.5) scale(.86)">${rot(`<rect x="14.2" y="6" width="3.6" height="24" rx="1" fill="url(#wd)" ${st(1.2)}/><path d="M17.8 3.4 L29 2.4 Q32.4 9 29 15.6 L17.8 13.4 Z" fill="url(#st)" ${st()}/><path d="M20.4 5.6 L27 5 M20.4 10.4 L27 11" stroke="#6d7886" stroke-width="1"/><rect x="14.2" y="3.6" width="3.6" height="11" fill="url(#lt)" ${st(1)}/>`)}</g>`), 10, 6, 'crosshair'],
  // a bronze fish-hook on a twine line
  fish: [svg(`<path d="M20 3 L20 17 Q20 26 12 26 Q6 26 6 20 L6 18" fill="none" stroke="${OUT}" stroke-width="5.2"/><path d="M20 3 L20 17 Q20 26 12 26 Q6 26 6 20 L6 18" fill="none" stroke="#d2a05a" stroke-width="2.4"/><path d="M3.4 16 L6 20.4 L8.8 16" fill="#d2a05a" ${st(1.2)}/><path d="M20 3 V10" stroke="#f1e0b0" stroke-width="1" stroke-dasharray="2 1.5"/><circle cx="20" cy="4" r="2.1" fill="#c0392b" ${st(1.2)}/>`), 6, 18, 'crosshair'],
  // a parchment speech scroll with ink dots
  talk: [svg(`<path d="M4 5 Q4 3.5 5.5 3.5 H26.5 Q28 3.5 28 5 V19 Q28 20.5 26.5 20.5 H16 L8.4 28 L9.8 20.5 H5.5 Q4 20.5 4 19 Z" fill="url(#pc)" ${st(2)}/><path d="M6.4 6 H25.6" stroke="#c9a85c" stroke-width="1"/><circle cx="11" cy="12.4" r="1.7" fill="#3a2410"/><circle cx="16" cy="12.4" r="1.7" fill="#3a2410"/><circle cx="21" cy="12.4" r="1.7" fill="#3a2410"/>`), 5, 5, 'help'],
  // steel gauntlet with a leather cuff and gold rivets
  grab: [svg(`<path d="M9 14 V7 Q9 5 11 5 Q13 5 13 7 V13 V5 Q13 3 15 3 Q17 3 17 5 V13 V6 Q17 4 19 4 Q21 4 21 6 V14 V9 Q21 7 23 7 Q25 7 25 9 V19 Q25 28 17 28 H15 Q10 28 7.5 22 L4.5 16.5 Q3.6 14.6 5.5 14 Q7.5 13.6 9 16 Z" fill="url(#st)" ${st(1.8)}/><path d="M13 13 V8 M17 13 V8 M21 14 V10" stroke="#5d6773" stroke-width="1.1"/><path d="M8 24.6 Q16 28.4 25 23.6 L25.6 28.4 Q16 31.6 8.6 28.4 Z" fill="url(#lt)" ${st(1.3)}/><circle cx="12" cy="27.4" r=".9" fill="#ffd24a"/><circle cx="20" cy="27" r=".9" fill="#ffd24a"/>`), 14, 5, 'grab'],
  // a lit torch
  flame: [svg(`<rect x="14" y="16" width="4" height="14" rx="1" fill="url(#wd)" ${st(1.2)}/><rect x="12.6" y="14.4" width="6.8" height="3.8" rx="1" fill="url(#st)" ${st(1.1)}/><path d="M16 1.6 Q17.8 6.4 21.4 9.2 Q24 12 22.2 14.6 H9.8 Q8 11.8 11 9.4 Q10.4 12.6 12.6 13 Q11.8 6.6 16 1.6 Z" fill="#ff8a1c" ${st(1.6)}/><path d="M16 8 Q19 11 18.6 14 H13.4 Q13 11 16 8 Z" fill="#ffe27a"/>`), 16, 10, 'pointer'],
  // blacksmith's hammer
  hammer: [svg(rot(`<rect x="14.2" y="10" width="3.6" height="20" rx="1" fill="url(#wd)" ${st(1.2)}/><rect x="5" y="3" width="22" height="9.4" rx="1.8" fill="url(#st)" ${st()}/><rect x="5" y="3" width="6.4" height="9.4" rx="1.4" fill="#d3dbe3" ${st(1)}/><path d="M13 5 H25" stroke="#6d7886" stroke-width="1"/>`)), 8, 8, 'pointer'],
  // a gold crown piece
  coin: [svg(`<circle cx="16" cy="16" r="12.4" fill="url(#go)" ${st(2)}/><circle cx="16" cy="16" r="9" fill="none" stroke="#8f6208" stroke-width="1.5"/><path d="M10.4 21 L10.2 12.4 L13.4 15.4 L16 10.4 L18.6 15.4 L21.8 12.4 L21.6 21 Z" fill="#fff0a0" stroke="#7a5200" stroke-width="1.4"/><path d="M10.6 22.4 H21.4" stroke="#7a5200" stroke-width="1.6"/>`), 16, 16, 'pointer'],
  // an old bronze key
  use: [svg(`<circle cx="9" cy="9" r="6" fill="url(#go)" ${st(1.7)}/><circle cx="9" cy="9" r="2.6" fill="${OUT}"/><path d="M13 13 L26.6 26.6" stroke="${OUT}" stroke-width="6.2"/><path d="M13 13 L26.6 26.6" stroke="#d9a63c" stroke-width="3.2"/><path d="M20.4 20.4 L24.2 16.6 M24.4 24.4 L28.4 20.4" stroke="${OUT}" stroke-width="5.4"/><path d="M20.4 20.4 L24.2 16.6 M24.4 24.4 L28.4 20.4" stroke="#d9a63c" stroke-width="2.4"/>`), 5, 5, 'pointer'],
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
    const k = SIZE / 32;
    root.style.setProperty(`--cur-${name}`, `url("data:image/svg+xml,${encodeURIComponent(markup)}") ${Math.round(x * k)} ${Math.round(y * k)}, ${fb}`);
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
