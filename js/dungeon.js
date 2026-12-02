// ============================================================================
// 3D Realm MMO — dungeon.js
// Hard, multi-chamber dungeons. You need a key (earned from tough monsters)
// and a high combat level to enter, then fight through sealed chambers —
// each gate only opens once every monster in the chamber is dead — to reach
// the boss, who has a chance to drop a complete outfit chest.
// The dungeons live in their own sealed halls far out in the world's corners.
// ============================================================================
import * as THREE from 'three';
import { G, Bus, log } from './config.js';
import { Audio } from './audio.js';
import { hasItem, removeItem } from './inventory.js';
import { combatLevel } from './skills.js';
import { resetDungeonEnemies } from './combat.js';
import { WB, ENEMY_SPAWNS, DUNGEON_ZONES, MAP_LABELS, heightAt, isWalkable, regionAt } from './world.js';
import { mat, coneGeo } from './player.js';

const FLOOR_Y = 0.6;
const CORRIDOR = 8, CW = 5, WALL_H = 7, WALL_T = 1.2;

const DUNGEONS = [
  {
    id: 'frostfang', name: 'Frostfang Caverns', dir: 1, ox: 656, oz: 728, key: 'frozen_key', minCb: 50,
    keyHint: 'A wall of black ice seals the cavern. A Frozen key might open it — ice trolls in the Frostspire Peaks sometimes carry one.',
    entrance: { x: 175, z: -330, label: 'Frostfang Caverns entrance' },
    theme: { floor: '#7f9fb4', floor2: '#98b8cc', wall: '#5a7a90', wall2: '#86a8be', accent: '#bfe8ff', glow: '#9fe8ff', map: '#4a6a80', particle: 0xe8f8ff },
    rooms: [
      { L: 22, W: 22, mobs: [['frost_wolf', 5]] },
      { L: 26, W: 26, mobs: [['ice_troll', 3], ['frost_wolf', 2]] },
      { L: 26, W: 26, mobs: [['frost_wraith', 3], ['crystal_golem', 2]] },
      { L: 34, W: 32, boss: 'frostfang' },
    ],
  },
  {
    id: 'abyssal', name: 'The Abyssal Vault', dir: -1, ox: -656, oz: 728, key: 'abyssal_key', minCb: 70,
    keyHint: 'The stairs are sealed by a violet ward. An Abyssal key might break it — the Wraith Lord guards one.',
    entrance: { x: -450, z: 446, label: 'Abyssal Vault stairs' },
    theme: { floor: '#2a2236', floor2: '#352a44', wall: '#241c30', wall2: '#3a2e4a', accent: '#c060ff', glow: '#b050ff', map: '#2a1a3a', particle: 0xc890ff },
    rooms: [
      { L: 22, W: 22, mobs: [['ghost', 5]] },
      { L: 26, W: 26, mobs: [['lesser_demon', 3], ['fire_elemental', 2]] },
      { L: 26, W: 26, mobs: [['void_knight', 4]] },
      { L: 34, W: 32, boss: 'hollow_king' },
    ],
  },
];

const runs = {};   // id -> { kills: [], quotas: [], cleared }
let fxT = 0;

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------
export function buildDungeons() {
  for (const d of DUNGEONS) buildDungeon(d);
}

function buildDungeon(d) {
  const t = d.theme;
  const Bd = new WB.Batcher();
  d.meshes = [];
  d.gates = [];
  d.roomRects = [];
  // Lay rooms out in a line, joined by corridors
  let x = d.ox;
  const lo = (a, b) => Math.min(a, b), hi = (a, b) => Math.max(a, b);
  d.rooms.forEach((r, i) => {
    const x0 = lo(x, x + d.dir * r.L), x1 = hi(x, x + d.dir * r.L);
    const z0 = d.oz - r.W / 2, z1 = d.oz + r.W / 2;
    d.roomRects.push({ x0, x1, z0, z1 });
    x += d.dir * r.L;
    if (i < d.rooms.length - 1) {
      const c0 = lo(x, x + d.dir * CORRIDOR), c1 = hi(x, x + d.dir * CORRIDOR);
      r.corridor = { x0: c0, x1: c1, z0: d.oz - CW / 2, z1: d.oz + CW / 2 };
      x += d.dir * CORRIDOR;
    }
  });
  const fy = FLOOR_Y;
  const floorRect = (r, tile) => {
    for (let fx = r.x0; fx < r.x1 - 0.01; fx += tile) for (let fz = r.z0; fz < r.z1 - 0.01; fz += tile) {
      const w = Math.min(tile, r.x1 - fx), dd = Math.min(tile, r.z1 - fz);
      const odd = (Math.floor(fx / tile) + Math.floor(fz / tile)) % 2;
      Bd.box(w - 0.06, 0.3, dd - 0.06, odd ? t.floor : t.floor2, fx + w / 2, fy - 0.15, fz + dd / 2, 0, 'solid', 0.08);
    }
    WB.decks.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, y: fy });
    WB.setRect(r.x0 + 0.6, r.z0 + 0.6, r.x1 - 0.6, r.z1 - 0.6, 1);
    WB.W.mapFloors.push({ x0: r.x0, z0: r.z0, x1: r.x1, z1: r.z1, color: t.map });
  };
  const wall = (ax, az, bx, bz) => {
    const horiz = az === bz;
    const L = horiz ? Math.abs(bx - ax) : Math.abs(bz - az);
    if (L < 0.2) return;
    const n = Math.max(1, Math.round(L / 3));
    for (let i = 0; i < n; i++) {
      const f0 = i / n, f1 = (i + 1) / n;
      const sx = ax + (bx - ax) * (f0 + f1) / 2, sz = az + (bz - az) * (f0 + f1) / 2;
      const h = WALL_H + ((i * 7) % 3) * 0.6;
      if (horiz) Bd.box(L / n + 0.05, h, WALL_T, i % 2 ? t.wall : t.wall2, sx, fy + h / 2, sz, 0, 'solid', 0.06);
      else Bd.box(WALL_T, h, L / n + 0.05, i % 2 ? t.wall : t.wall2, sx, fy + h / 2, sz, 0, 'solid', 0.06);
    }
    WB.blockSeg(ax, az, bx, bz, WALL_T + 0.5);
    WB.W.wallsMap.push([ax, az, bx, bz]);
  };
  d.roomRects.forEach((r, i) => {
    floorRect(r, 2);
    const doorLo = d.oz - CW / 2, doorHi = d.oz + CW / 2;
    // Entry side (toward previous room) and exit side (toward next room) have openings
    const westOpen = (d.dir === 1 && i > 0) || (d.dir === -1 && i < d.rooms.length - 1);
    const eastOpen = (d.dir === 1 && i < d.rooms.length - 1) || (d.dir === -1 && i > 0);
    wall(r.x0, r.z0, r.x1, r.z0);
    wall(r.x0, r.z1, r.x1, r.z1);
    if (westOpen) { wall(r.x0, r.z0, r.x0, doorLo); wall(r.x0, doorHi, r.x0, r.z1); } else wall(r.x0, r.z0, r.x0, r.z1);
    if (eastOpen) { wall(r.x1, r.z0, r.x1, doorLo); wall(r.x1, doorHi, r.x1, r.z1); } else wall(r.x1, r.z0, r.x1, r.z1);
    // Pillars, torches and themed decor
    for (const [px, pz] of [[r.x0 + 3, r.z0 + 3], [r.x1 - 3, r.z0 + 3], [r.x0 + 3, r.z1 - 3], [r.x1 - 3, r.z1 - 3]]) {
      Bd.cyl(0.9, 1.1, WALL_H + 1, 8, t.wall2, px, fy + (WALL_H + 1) / 2, pz);
      Bd.box(0.5, 0.7, 0.5, t.glow, px, fy + 4, pz + (pz < d.oz ? 1.0 : -1.0), 0, 'glow', 0);
      WB.blockCircle(px, pz, 1.1);
    }
    for (let k = 0; k < 6; k++) {
      const tx = r.x0 + (k + 0.5) * (r.x1 - r.x0) / 6;
      Bd.box(0.35, 0.6, 0.35, t.glow, tx, fy + 4.2, r.z0 + 0.9, 0, 'glow', 0);
      Bd.box(0.35, 0.6, 0.35, t.glow, tx, fy + 4.2, r.z1 - 0.9, 0, 'glow', 0);
    }
    if (d.id === 'frostfang') {
      for (let k = 0; k < 7; k++) {
        const ax = r.x0 + 2 + ((k * 37) % 100) / 100 * (r.x1 - r.x0 - 4), az = (k % 2 ? r.z0 + 1.8 : r.z1 - 1.8);
        Bd.add(coneGeo(1, 1, 5), t.accent, ax, fy + 1.2, az, 0.15 * (k % 3 - 1), k, 0, 0.5, 2.6, 0.5, 'glow', 0);
        Bd.add(coneGeo(1, 1, 5), '#e8f8ff', ax, fy + WALL_H - 0.6, (k % 2 ? r.z0 + 0.8 : r.z1 - 0.8), Math.PI, 0, 0, 0.3, 1.6, 0.3);
      }
    } else {
      for (let k = 0; k < 8; k++) {
        const ax = r.x0 + 2 + ((k * 41) % 100) / 100 * (r.x1 - r.x0 - 4), az = (k % 2 ? r.z0 + 1.6 : r.z1 - 1.6);
        Bd.box(0.18, 0.5, 0.18, '#f0e8d0', ax, fy + 0.25, az);
        Bd.box(0.12, 0.18, 0.12, '#ffb060', ax, fy + 0.6, az, 0, 'glow', 0);
      }
    }
    const rr = d.rooms[i];
    if (rr.boss) {
      Bd.add(new THREE.RingGeometry(8, 9, 40), t.glow, (r.x0 + r.x1) / 2, fy + 0.03, d.oz, -Math.PI / 2, 0, 0, 1, 1, 1, 'lava', 0);
      Bd.add(new THREE.RingGeometry(3.5, 4, 24), t.accent, (r.x0 + r.x1) / 2, fy + 0.03, d.oz, -Math.PI / 2, 0, 0, 1, 1, 1, 'lava', 0);
    }
    // Corridor (with its gate at the start)
    if (rr.corridor) {
      const c = rr.corridor;
      floorRect(c, 1);
      wall(c.x0, c.z0, c.x1, c.z0);
      wall(c.x0, c.z1, c.x1, c.z1);
      const gx = d.dir === 1 ? c.x0 + 1.2 : c.x1 - 1.2;
      const gate = new THREE.Group();
      gate.position.set(gx, fy, d.oz);
      for (let b = 0; b < 7; b++) { const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 6, 6), mat('#2a2a30')); bar.position.set(0, 3, -2.4 + b * 0.8); gate.add(bar); }
      for (const yy of [1.2, 4.8]) { const cross = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 5.6), mat('#2a2a30')); cross.position.y = yy; gate.add(cross); }
      const rune = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.9, 0.9), new THREE.MeshBasicMaterial({ color: new THREE.Color(t.glow) }));
      rune.position.y = 3;
      rune.rotation.x = Math.PI / 4;
      gate.add(rune);
      gate.visible = false;
      WB.scene.add(gate);
      d.gates.push({ room: i, mesh: gate, rect: { x0: gx - 0.8, x1: gx + 0.8, z0: c.z0, z1: c.z1 }, open: false, y: 0 });
    }
  });
  d.meshes = Bd.build(WB.scene, WB.W.materials, false);
  for (const m of d.meshes) m.visible = false;
  for (const g of d.gates) WB.blockRect(g.rect.x0, g.rect.z0, g.rect.x1, g.rect.z1);
  // Monsters
  d.quotas = d.rooms.map(() => 0);
  d.rooms.forEach((r, i) => {
    const rc = d.roomRects[i];
    const cx = (rc.x0 + rc.x1) / 2;
    if (r.boss) {
      ENEMY_SPAWNS.push({ type: r.boss, x: cx + d.dir * 4, z: d.oz, dg: d.id, room: i });
      d.quotas[i] = 1;
      return;
    }
    let n = 0;
    for (const [type, count] of r.mobs) {
      for (let k = 0; k < count; k++) {
        const a = (n / 5) * Math.PI * 2, rad = 4 + (n % 2) * 3;
        ENEMY_SPAWNS.push({ type, x: cx + d.dir * 2 + Math.sin(a) * rad, z: d.oz + Math.cos(a) * rad, dg: d.id, room: i });
        n++;
      }
    }
    d.quotas[i] = n;
  });
  // Start point, portals, zone
  const first = d.roomRects[0], last = d.roomRects[d.roomRects.length - 1];
  const entryX = d.dir === 1 ? first.x0 + 2.5 : first.x1 - 2.5;
  d.start = { x: entryX, z: d.oz };
  portal(d, entryX, d.oz - 6, 'Leave');
  portal(d, (last.x0 + last.x1) / 2 + d.dir * 12, d.oz + 10, 'Leave');
  const zx0 = Math.min(...d.roomRects.map((r) => r.x0)) - 2, zx1 = Math.max(...d.roomRects.map((r) => r.x1)) + 2;
  const zw = Math.max(...d.rooms.map((r) => r.W)) / 2 + 2;
  DUNGEON_ZONES.push({ id: d.id, name: d.name, x0: zx0, x1: zx1, z0: d.oz - zw, z1: d.oz + zw });
  MAP_LABELS.push({ name: `${d.name} (Dungeon)`, x: (zx0 + zx1) / 2, z: d.oz - zw - 6, t: 'danger', min: 0 });
  // Entrance in the open world
  entrance(d);
}

function portal(d, x, z, label) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.22, 8, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(d.theme.glow) }));
  ring.position.set(x, FLOOR_Y + 1.8, z);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1.25, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(d.theme.accent), transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }));
  ring.add(disc);
  ring.visible = false;
  WB.scene.add(ring);
  d.meshes.push(ring);
  (d.portals = d.portals || []).push(ring);
  WB.registerEntity({
    kind: 'object', name: 'Exit portal', pos: new THREE.Vector3(x, FLOOR_Y, z), radius: 1, hitR: 1.6, height: 3.4, range: 2.4,
    options: () => [{ label, target: 'Exit portal', color: '#00ffff', fn: () => leave(d) }],
  });
}

function entrance(d) {
  const e = d.entrance;
  const y = heightAt(e.x, e.z);
  const B = WB.B;
  if (d.id === 'frostfang') {
    B.box(6, 6, 1.2, '#4a6a80', e.x + 1.6, y + 3, e.z);
    B.box(4, 4.4, 1.4, '#05080c', e.x + 1.5, y + 2.2, e.z);
    for (let i = 0; i < 5; i++) B.add(coneGeo(1, 1, 5), '#bfe8ff', e.x + 1.2, y + 5.2, e.z - 2 + i, Math.PI, 0, 0, 0.25, 1.2, 0.25, 'glow', 0);
    WB.blockRect(e.x + 0.9, e.z - 3, e.x + 2.3, e.z + 3);
  } else {
    B.box(4, 0.2, 3, '#05030a', e.x, y + 0.12, e.z);
    for (let i = 0; i < 4; i++) B.box(4, 0.25, 0.6, '#3a2e4a', e.x, y + 0.05 - i * 0.2, e.z - 1.2 + i * 0.6);
    B.box(4.4, 0.15, 0.15, d.theme.glow, e.x, y + 0.25, e.z - 1.55, 0, 'glow', 0);
    B.box(4.4, 0.15, 0.15, d.theme.glow, e.x, y + 0.25, e.z + 1.55, 0, 'glow', 0);
  }
  WB.registerEntity({
    kind: 'object', name: e.label, pos: new THREE.Vector3(e.x, y, e.z), radius: 1.4, hitR: 2, height: 3, range: 3, minimap: d.theme.glow,
    options: () => [
      { label: 'Enter', target: d.name, color: '#ff8040', fn: () => enter(d) },
      { label: 'Examine', target: d.name, color: '#ff8040', instant: true, fn: () => log(`${d.name}: a deadly dungeon. Requires Combat level ${d.minCb} and a ${d.key === 'frozen_key' ? 'Frozen' : 'Abyssal'} key. Its master may drop a complete outfit.`) },
    ],
  });
  MAP_LABELS.push({ name: e.label, x: e.x, z: e.z - 6, t: 'danger', min: 1.2 });
}

// ---------------------------------------------------------------------------
// Runs: enter, chamber gates, boss, leave
// ---------------------------------------------------------------------------
function enter(d) {
  const p = G.player;
  if (!p || p.dead) return;
  if (combatLevel() < d.minCb) { Audio.error(); log(`You need a Combat level of ${d.minCb} to brave ${d.name}.`, { color: '#ff6060' }); return; }
  if (!hasItem(d.key)) { Audio.error(); log(d.keyHint, { color: '#ff9060' }); return; }
  removeItem(d.key, 1);
  runs[d.id] = { kills: d.rooms.map(() => 0), cleared: false };
  for (const g of d.gates) setGate(g, false, true);
  resetDungeonEnemies(d.id);
  Audio.teleport();
  if (G.fx) G.fx.levelUp(p.pos);
  p.teleport(d.start.x, d.start.z);
  log(`The key crumbles as you descend into ${d.name}. Clear each chamber to break its seal.`, { color: '#ffd24a' });
  toast(d.name);
}
function leave(d) {
  const p = G.player;
  if (!p) return;
  const e = d.entrance;
  let x = e.x + (d.id === 'frostfang' ? 4.5 : 0), z = e.z + (d.id === 'frostfang' ? 0 : -4);
  if (!isWalkable(x, z)) { for (let r = 1; r < 10 && !isWalkable(x, z); r++) z += 1; }
  Audio.teleport();
  p.teleport(x, z);
  log(`You leave ${d.name}.`);
}
function setGate(g, open, instant) {
  g.open = open;
  if (open) WB.setRect(g.rect.x0, g.rect.z0, g.rect.x1, g.rect.z1, 1);
  else WB.blockRect(g.rect.x0, g.rect.z0, g.rect.x1, g.rect.z1);
  if (instant) { g.y = open ? -7 : 0; g.mesh.position.y = FLOOR_Y + g.y; }
}
Bus.on('enemyKilled', (e) => {
  if (!e.dg) return;
  const d = DUNGEONS.find((x) => x.id === e.dg);
  const run = runs[e.dg];
  if (!d || !run) return;
  run.kills[e.room]++;
  const quota = d.quotas[e.room];
  const left = quota - run.kills[e.room];
  if (d.rooms[e.room].boss) {
    if (!run.cleared) {
      run.cleared = true;
      Audio.questComplete();
      if (G.fx && G.player) G.fx.levelUp(G.player.pos);
      log(`You have conquered ${d.name}! Claim your loot, then step through the exit portal.`, { color: '#ffd24a' });
      toast(`${d.name} conquered!`);
    }
    return;
  }
  if (left > 0) { log(`${left} more to slay before the seal breaks.`, { color: '#ffb060' }); return; }
  const g = d.gates.find((x) => x.room === e.room);
  if (g && !g.open) {
    setGate(g, true, false);
    Audio.furnace();
    log(e.room === d.rooms.length - 2 ? 'The final seal shatters. Something enormous stirs ahead...' : 'The chamber is clear — the gate grinds open!', { color: '#9fe0ff' });
  }
});

function toast(text) {
  const t = document.getElementById('region-toast');
  if (!t || G.settings.areaToast === false) return;
  t.textContent = text;
  t.classList.remove('hidden');
  t.style.animation = 'none';
  void t.offsetWidth;
  t.style.animation = '';
}

// ---------------------------------------------------------------------------
// Per-frame
// ---------------------------------------------------------------------------
export function updateDungeons(dt, px, pz) {
  const reg = regionAt(px, pz);
  for (const d of DUNGEONS) {
    const inside = reg.dungeon && reg.dungeonId === d.id;
    if (d._inside !== inside) {
      d._inside = inside;
      for (const m of d.meshes) m.visible = inside;
      for (const g of d.gates) g.mesh.visible = inside;
    }
    if (!inside) continue;
    for (const g of d.gates) {
      const target = g.open ? -7 : 0;
      if (g.y !== target) { g.y += Math.sign(target - g.y) * Math.min(Math.abs(target - g.y), dt * 3); g.mesh.position.y = FLOOR_Y + g.y; }
    }
    for (const r of d.portals || []) r.rotation.z += dt * 0.8;
    fxT += dt;
    if (G.fx && fxT > 0.1) {
      fxT = 0;
      G.fx.burst(px + (Math.random() - 0.5) * 24, FLOOR_Y + 0.5 + Math.random() * 4, pz + (Math.random() - 0.5) * 24, { count: 1, color: d.theme.particle, speed: 0.2, up: 0.2, life: 3, size: 0.18, gravity: d.id === 'frostfang' ? 0.25 : -0.05 });
    }
  }
}
