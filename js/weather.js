// ============================================================================
// PureScape — weather.js
// Rain and storms any time of year; snow only during real-life winter (Dec–Feb).
// The weather follows the real-world clock in 8-minute slots, so every player in
// the same world sees the same sky. Everything can be switched off in Settings.
// ============================================================================
import * as THREE from 'three';
import { G, Bus, log, clamp, lerp } from './config.js';
import { regionAt } from './world.js';

const SLOT_MS = 8 * 60 * 1000;
export const WEATHER = { type: 'clear', k: 0, target: 0 };   // k = 0..1 current intensity (smoothly fades in/out)
let rain = null, snow = null, last = '', area = { x: 0, z: 0 }, snowTex = null;

const hash = (n) => { let h = (n * 2654435761) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return h >>> 0; };
/** Real-life winter in the northern hemisphere. */
export const isWinter = () => { const m = new Date().getMonth(); return m === 11 || m === 0 || m === 1; };
export function weatherAt(ms = Date.now()) {
  const slot = Math.floor(ms / SLOT_MS), r = hash(slot) % 100;
  if (isWinter()) return r < 32 ? { type: 'snow', i: r < 12 ? 1 : 0.65 } : { type: 'clear', i: 0 };
  return r < 12 ? { type: 'rain', i: 0.45 } : r < 20 ? { type: 'rain', i: 0.8 } : r < 24 ? { type: 'rain', i: 1.2 } : { type: 'clear', i: 0 };
}

function makeSnowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 1, 16, 16, 15);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}
const BOX = { w: 44, h: 30 };
function build(scene) {
  const N = G.isMobile ? 700 : 1500;
  // rain: short vertical streaks
  const rp = new Float32Array(N * 6), rs = [];
  for (let i = 0; i < N; i++) { const x = (Math.random() - 0.5) * BOX.w, y = Math.random() * BOX.h, z = (Math.random() - 0.5) * BOX.w; rp.set([x, y, z, x, y - 0.7, z], i * 6); rs.push(18 + Math.random() * 8); }
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xb8d4ee, transparent: true, opacity: 0.0, depthWrite: false, fog: false }));
  rain.userData = { N, speeds: rs }; rain.frustumCulled = false; rain.visible = false; rain.renderOrder = 20;
  scene.add(rain);
  // snow: soft round flakes that drift
  const sp = new Float32Array(N * 3), ss = [];
  for (let i = 0; i < N; i++) { sp.set([(Math.random() - 0.5) * BOX.w, Math.random() * BOX.h, (Math.random() - 0.5) * BOX.w], i * 3); ss.push([1.4 + Math.random() * 1.6, Math.random() * 6]); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  snowTex = makeSnowTex();
  snow = new THREE.Points(sg, new THREE.PointsMaterial({ map: snowTex, size: 0.34, color: 0xffffff, transparent: true, opacity: 0.0, depthWrite: false, fog: false, sizeAttenuation: true }));
  snow.userData = { N, speeds: ss }; snow.frustumCulled = false; snow.visible = false; snow.renderOrder = 20;
  scene.add(snow);
}

export function initWeather() { if (G.scene && !rain) build(G.scene); }

const on = (k) => G.settings.weather !== false && G.settings[k] !== false;
/** Called every frame from main.js with the camera focus point. */
export function updateWeather(dt, cx, cy, cz) {
  if (!rain) return;
  const wa = G.weatherForce || weatherAt();
  let want = wa.type === 'rain' && on('rain') ? wa.i : wa.type === 'snow' && on('snow') && (isWinter() || G.weatherForce) ? wa.i : 0;
  const reg = regionAt(cx, cz);
  let indoors = !!reg.dungeon;
  if (!indoors && G.world && G.world.roofs) for (const r of G.world.roofs) if (!r.mesh.visible && cx > r.x0 - 0.5 && cx < r.x1 + 0.5 && cz > r.z0 - 0.5 && cz < r.z1 + 0.5) { indoors = true; break; }
  const type = want > 0 ? wa.type : WEATHER.type === 'clear' ? 'clear' : WEATHER.type;
  WEATHER.target = indoors ? 0 : want;
  WEATHER.k = lerp(WEATHER.k, WEATHER.target, 1 - Math.exp(-0.5 * dt));
  if (want > 0) WEATHER.type = wa.type;
  else if (WEATHER.k < 0.02) WEATHER.type = 'clear';
  G.weather = { type: WEATHER.type, k: WEATHER.k };
  // a short chat note when the weather turns (not while indoors)
  const label = want > 0 ? wa.type : 'clear';
  if (label !== last) {
    if (last !== '' && !indoors) {
      if (label === 'rain') log('☔ It starts to rain.', { color: '#9fd0ff' });
      else if (label === 'snow') log('❄️ Snow begins to fall — a winter treat!', { color: '#e8f4ff' });
      else if (last === 'rain') log('The rain eases off.', { color: '#9fd0ff' });
      else if (last === 'snow') log('The snow stops falling.', { color: '#e8f4ff' });
    }
    last = label;
  }
  const isRain = WEATHER.type === 'rain', isSnow = WEATHER.type === 'snow';
  const k = WEATHER.k;
  rain.visible = isRain && k > 0.01; snow.visible = isSnow && k > 0.01;
  if (!rain.visible && !snow.visible) return;
  const half = BOX.w / 2;
  if (rain.visible) {
    rain.material.opacity = Math.min(0.55, 0.12 + k * 0.4);
    const pos = rain.geometry.attributes.position, sp = rain.userData.speeds, n = Math.floor(rain.userData.N * clamp(k / 1.2 + 0.25, 0.25, 1));
    rain.geometry.setDrawRange(0, n * 2);
    for (let i = 0; i < n; i++) {
      let y = pos.getY(i * 2) - sp[i] * dt * (0.8 + k * 0.4);
      if (y < 0) y += BOX.h;
      const x = pos.getX(i * 2), z = pos.getZ(i * 2);
      pos.setXYZ(i * 2, x, y, z); pos.setXYZ(i * 2 + 1, x - 0.06, y - 0.7, z);
    }
    pos.needsUpdate = true;
    rain.position.set(Math.round(cx / BOX.w) * BOX.w, cy - 4, Math.round(cz / BOX.w) * BOX.w);
    // keep the box centred on the camera without every drop shifting: wrap in local space
    rain.position.set(cx - 0, cy - 6, cz);
  }
  if (snow.visible) {
    snow.material.opacity = Math.min(0.95, 0.35 + k * 0.6);
    const pos = snow.geometry.attributes.position, sp = snow.userData.speeds, n = Math.floor(snow.userData.N * clamp(k + 0.2, 0.25, 1)), t = G.time;
    snow.geometry.setDrawRange(0, n);
    for (let i = 0; i < n; i++) {
      let y = pos.getY(i) - sp[i][0] * dt * 0.7;
      let x = pos.getX(i) + Math.sin(t * 0.8 + sp[i][1]) * dt * 0.6;
      if (y < 0) y += BOX.h;
      pos.setXYZ(i, x, y, pos.getZ(i));
    }
    pos.needsUpdate = true;
    snow.position.set(cx, cy - 6, cz);
  }
}
