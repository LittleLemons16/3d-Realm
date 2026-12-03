// ============================================================================
// PureScape — hudedit.js
// "Configure HUD": drag any on-screen element to where you want it. Positions
// are stored as a fraction of the screen so they survive resizes and rotation.
// ============================================================================
import { G, $ } from './config.js';
import { saveSettings } from './save.js';

const PARTS = [
  ['minimap-wrap', 'Minimap'], ['quest-tracker', 'Quest tracker'], ['target-bar', 'Target bar'], ['top-buttons', 'Top buttons'],
  ['xp-tracker', 'XP counter'], ['chatbox', 'Chat'], ['side-panel', 'Tabs & backpack'], ['joystick', 'Joystick'],
  ['action-btn', 'Action button'], ['btn-chat-toggle', 'Chat button'], ['btn-panel-toggle', 'Panel button'],
];
let editing = false;

const layout = () => (G.settings.hud = G.settings.hud || {});

/** Apply saved offsets (called at start, on resize, and after every drag). */
export function applyHudLayout() {
  const L = layout();
  for (const [id] of PARTS) {
    const el = $(id);
    if (!el) continue;
    const o = L[id];
    el.style.translate = o ? `${(o[0] * window.innerWidth).toFixed(1)}px ${(o[1] * window.innerHeight).toFixed(1)}px` : '';
    if (o && id === 'chatbox' && !editing) { const [cx, cy] = clampIntoScreen(el, o[0] * window.innerWidth, o[1] * window.innerHeight); el.style.translate = `${cx}px ${cy}px`; }
  }
}

function clampIntoScreen(el, dx, dy) {
  // dx/dy are the offsets that would be applied; keep the whole element on screen
  const r = el.getBoundingClientRect();
  const cur = (el.style.translate || '0px 0px').split(' ').map((v) => parseFloat(v) || 0);
  const baseL = r.left - cur[0], baseT = r.top - cur[1];
  const minX = -baseL, maxX = window.innerWidth - r.width - baseL;
  const minY = -baseT, maxY = window.innerHeight - r.height - baseT;
  return [Math.min(Math.max(maxX, minX), Math.max(minX, dx)), Math.min(Math.max(maxY, minY), Math.max(minY, dy))];
}

function enableDrag(el, id) {
  let sx = 0, sy = 0, ox = 0, oy = 0, drag = false;
  el._hudDown = (e) => {
    if (!editing) return;
    e.preventDefault(); e.stopPropagation();
    drag = true;
    const cur = (el.style.translate || '0px 0px').split(' ').map((v) => parseFloat(v) || 0);
    ox = cur[0]; oy = cur[1]; sx = e.clientX; sy = e.clientY;
    el.setPointerCapture?.(e.pointerId);
    el.classList.add('hud-dragging');
  };
  el._hudMove = (e) => {
    if (!drag) return;
    const [x, y] = clampIntoScreen(el, ox + e.clientX - sx, oy + e.clientY - sy);
    el.style.translate = `${x}px ${y}px`;
  };
  el._hudUp = () => {
    if (!drag) return;
    drag = false;
    el.classList.remove('hud-dragging');
    const cur = (el.style.translate || '0px 0px').split(' ').map((v) => parseFloat(v) || 0);
    layout()[id] = [cur[0] / window.innerWidth, cur[1] / window.innerHeight];
    saveSettings();
  };
  el.addEventListener('pointerdown', el._hudDown);
  el.addEventListener('pointermove', el._hudMove);
  el.addEventListener('pointerup', el._hudUp);
  el.addEventListener('pointercancel', el._hudUp);
}

let bar = null;
export function enterHudEdit() {
  if (editing) return;
  editing = true;
  document.body.classList.add('hud-editing');
  document.body.classList.remove('panel-collapsed');
  // show every element so it can be placed (even mobile-only ones)
  for (const [id, label] of PARTS) {
    const el = $(id);
    if (!el) continue;
    el.classList.add('hud-movable');
    el.dataset.hudLabel = label;
    if (!el._hudDown) enableDrag(el, id);
  }
  bar = document.createElement('div');
  bar.id = 'hud-edit-bar';
  bar.innerHTML = '<span>Drag any element to move it</span><button class="btn btn-small" id="hud-reset">Reset all</button><button class="btn btn-primary btn-small" id="hud-done">Done</button>';
  document.body.appendChild(bar);
  bar.querySelector('#hud-reset').onclick = () => { G.settings.hud = {}; saveSettings(); applyHudLayout(); };
  bar.querySelector('#hud-done').onclick = exitHudEdit;
}
export function exitHudEdit() {
  editing = false;
  document.body.classList.remove('hud-editing');
  for (const [id] of PARTS) $(id)?.classList.remove('hud-movable');
  bar?.remove(); bar = null;
  applyHudLayout();
}
export function resetHudPart(id) { delete layout()[id]; saveSettings(); applyHudLayout(); }
export const isHudEditing = () => editing;

/** The ✥ handle on the chat box lets you drag it anywhere at any time (no need for Configure HUD). */
function initChatHandle() {
  const h = $('chat-move'), box = $('chatbox');
  if (!h || !box || h._ready) return;
  h._ready = true;
  let sx = 0, sy = 0, ox = 0, oy = 0, drag = false;
  h.addEventListener('pointerdown', (e) => {
    e.preventDefault(); e.stopPropagation();
    drag = true;
    const cur = (box.style.translate || '0px 0px').split(' ').map((v) => parseFloat(v) || 0);
    ox = cur[0]; oy = cur[1]; sx = e.clientX; sy = e.clientY;
    h.setPointerCapture?.(e.pointerId);
    box.classList.add('hud-dragging');
  });
  h.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [x, y] = clampIntoScreen(box, ox + e.clientX - sx, oy + e.clientY - sy);
    box.style.translate = `${x}px ${y}px`;
  });
  const end = () => {
    if (!drag) return;
    drag = false;
    box.classList.remove('hud-dragging');
    const cur = (box.style.translate || '0px 0px').split(' ').map((v) => parseFloat(v) || 0);
    layout().chatbox = [cur[0] / window.innerWidth, cur[1] / window.innerHeight];
    saveSettings();
  };
  h.addEventListener('pointerup', end);
  h.addEventListener('pointercancel', end);
  h.addEventListener('dblclick', () => resetHudPart('chatbox'));   // double-click the handle to put the chat back
}

export function initHudEdit() {
  delete layout().chatbox;     // the chat box always starts in its default spot; moving it only lasts for this session
  applyHudLayout();
  initChatHandle();
  window.addEventListener('resize', applyHudLayout);
}
