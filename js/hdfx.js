// ============================================================================
// 3D Realm MMO — hdfx.js
// The detailed graphics options: every HD effect can be tuned or switched off on
// its own (shadows, dynamic lights, ambient shading, ground texture, water, fog,
// draw distance, brightness, saturation, shadow strength, animation snappiness).
// Also the pooled coloured lights for spells and glowing weapons.
// ============================================================================
import * as THREE from 'three';
import { G, $ } from './config.js';
import { ITEMS, openModal } from './inventory.js';
import { setTerrainDetail, setAoVisible } from './world.js';

export const FX_DEFAULTS = { shadows: true, dyn: true, ao: true, water: true, ground: 'subtle', draw: 1, fog: 1, bright: 1, sat: 1, shadowStr: 1, snap: true };
export const fx = () => Object.assign({}, FX_DEFAULTS, G.settings.fx || {});

let hooks = { apply: () => {} };
/** main.js registers its applyGraphics so a change here re-applies everything. */
export function setFxApplyHook(fn) { hooks.apply = fn; }

/** Called by main.applyGraphics after the quality preset: applies every per-effect option. */
export function applyFx(renderer, sun, camera) {
  const o = fx(), hd = G.settings.hd !== false;
  if (!o.shadows) { renderer.shadowMap.enabled = false; sun.castShadow = false; }
  setTerrainDetail(hd ? o.ground : 'off');
  setAoVisible(o.ao && hd);
  camera.far = (camera.far || 600) * 1;   // far plane scaled in main (draw distance)
  const cv = $('game-canvas');
  if (cv) {
    const f = (o.bright !== 1 ? `brightness(${o.bright})` : '') + (o.sat !== 1 ? ` saturate(${o.sat})` : '');
    cv.style.filter = f.trim();
  }
}

// ---------------------------------------------------------------------------
// Coloured lights from spells and glowing weapons (a small pool, so it stays fast)
// ---------------------------------------------------------------------------
const pool = [];
let wield = null;
export function initFxLights(scene) {
  for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffffff, 0, 11, 1.6); l.position.set(0, -100, 0); scene.add(l); pool.push(l); }
  wield = new THREE.PointLight(0xffffff, 0, 7, 1.8); wield.position.set(0, -100, 0); scene.add(wield);
}
/** combat.js passes the live magic projectiles every frame: [{x,y,z,color}] */
export function setProjectileLights(list) {
  const on = fx().dyn && G.settings.hd !== false;
  pool.forEach((l, i) => {
    const p = list[i];
    if (on && p) { l.position.set(p.x, p.y, p.z); l.color.setHex(p.color); l.intensity = p.flash ? 4.2 : 2.4; }
    else l.intensity = 0;
  });
}
const GLOW_WEAPONS = (id) => { const d = ITEMS[id]; return d && (d.icon.glow || d.element || id === 'emberbrand' || id === 'sun_scimitar' || id === 'hag_staff'); };
export function updateFxLights(dt) {
  if (!wield || !G.player) return;
  const w = G.equipment && G.equipment.weapon && G.equipment.weapon.id;
  if (fx().dyn && G.settings.hd !== false && w && GLOW_WEAPONS(w)) {
    const d = ITEMS[w], col = d.element ? ({ air: 0xe8f4ff, water: 0x3a8ae8, earth: 0xb08a3a, fire: 0xff6a1a }[d.element]) : new THREE.Color(d.icon.color || '#ffcc60').getHex();
    wield.color.setHex(col);
    wield.position.set(G.player.pos.x + Math.sin(G.player.rotY) * 0.5, G.player.pos.y + 1.5, G.player.pos.z + Math.cos(G.player.rotY) * 0.5);
    wield.intensity = 1.1 + Math.sin(G.time * 5) * 0.15;
  } else wield.intensity = 0;
}

// ---------------------------------------------------------------------------
// The settings window
// ---------------------------------------------------------------------------
const row = (label, ctl, hint = '') => `<div class="set-row"><span>${label}${hint ? `<br><span class="muted small">${hint}</span>` : ''}</span>${ctl}</div>`;
const tog = (id, on) => `<button class="toggle ${on ? 'on' : ''}" data-fxt="${id}" aria-label="${id}"></button>`;
const sld = (id, min, max, step, v) => `<input type="range" data-fxs="${id}" min="${min}" max="${max}" step="${step}" value="${v}">`;

export function openGraphicsSettings() {
  openModal('Graphics settings', (body) => {
    const o = fx();
    body.innerHTML = `<div class="muted small" style="margin-bottom:6px">Tune each effect to your taste and your device. Everything is saved.</div><div class="settings-list">
      ${row('HD graphics (master switch)', tog('hd', G.settings.hd !== false), 'Off = the classic flat low-poly look')}
      ${row('Shadows', tog('shadows', o.shadows))}
      ${row('Shadow strength', sld('shadowStr', 0, 1, 0.05, o.shadowStr), 'Softer shadows = more fill light')}
      ${row('Coloured lights (fires, spells, glowing weapons)', tog('dyn', o.dyn))}
      ${row('Ambient shading (soft shade under trees, rocks, houses)', tog('ao', o.ao))}
      ${row('Ground texture', `<span>${['off', 'subtle', 'full'].map((k) => `<button class="btn btn-small ${o.ground === k ? 'on' : ''}" data-fxg="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join(' ')}</span>`, 'Subtle keeps the terrain clean')}
      ${row('Water effects (reflections & ripples)', tog('water', o.water))}
      ${row('Draw distance', sld('draw', 0.6, 1.8, 0.1, o.draw), 'See further across the map (uses more power)')}
      ${row('Fog amount', sld('fog', 0.5, 1.6, 0.1, o.fog), 'More fog hides the edge of the world')}
      ${row('Brightness', sld('bright', 0.7, 1.3, 0.05, o.bright))}
      ${row('Saturation', sld('sat', 0.5, 1.5, 0.05, o.sat))}
      ${row('Snappy animations', tog('snap', o.snap), 'Crisp, classic movement — turn off for smoother blending')}
      <div class="set-btns"><button class="btn" id="fx-reset">Reset to defaults</button></div></div>`;
    const set = (k, v) => { G.settings.fx = Object.assign({}, G.settings.fx || {}, { [k]: v }); import('./save.js').then((m) => m.saveSettings()); hooks.apply(); };
    body.querySelectorAll('[data-fxt]').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.fxt;
      if (k === 'hd') { G.settings.hd = G.settings.hd === false; import('./save.js').then((m) => m.saveSettings()); hooks.apply(); }
      else set(k, !fx()[k]);
      b.classList.toggle('on', k === 'hd' ? G.settings.hd !== false : fx()[k]);
    }));
    body.querySelectorAll('[data-fxs]').forEach((r) => r.addEventListener('input', () => set(r.dataset.fxs, Number(r.value))));
    body.querySelectorAll('[data-fxg]').forEach((b) => b.addEventListener('click', () => { set('ground', b.dataset.fxg); body.querySelectorAll('[data-fxg]').forEach((x) => x.classList.toggle('on', x === b)); }));
    body.querySelector('#fx-reset').onclick = () => { G.settings.fx = {}; G.settings.hd = true; import('./save.js').then((m) => m.saveSettings()); hooks.apply(); openGraphicsSettings(); };
  }, { type: 'gfx', cls: 'small' });
}
