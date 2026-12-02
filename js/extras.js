// ============================================================================
// 3D Realm MMO — extras.js
// More of the world: choppable groves, fenced animal pens, goblin camps, more
// monsters spread over the whole island, and extra buildings to walk into
// (Grand Exchange, tavern, library, cottages).
// ============================================================================
import * as THREE from 'three';
import { G, Bus } from './config.js';
import { WB, ENEMY_SPAWNS, MAP_LABELS, heightAt, isWalkable } from './world.js';
import { openShop } from './inventory.js';

let seed = 90210;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const R = (a, b) => a + rnd() * (b - a);

// ---- trees -----------------------------------------------------------------
function scatterTrees(type, cx, cz, rad, n) {
  const spots = [...WB.W.trees.map((t) => t.pos)];
  let placed = 0;
  for (let tries = 0; tries < n * 30 && placed < n; tries++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * rad;
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (!isWalkable(x, z) || !isWalkable(x + 1.2, z) || !isWalkable(x, z + 1.2)) continue;
    if (spots.some((p) => Math.hypot(p.x - x, p.z - z) < 4)) continue;
    if (WB.W.buildingsMap.some((b) => x > b.x0 - 3 && x < b.x1 + 3 && z > b.z0 - 3 && z < b.z1 + 3)) continue;
    WB.addTree(type, x, z);
    spots.push({ x, z });
    placed++;
  }
}
// ---- spawns ----------------------------------------------------------------
const spawnGroup = (type, cx, cz, rad, n) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * rad; ENEMY_SPAWNS.push({ type, x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d }); } };
function pen(cx, cz, w, d, type, n) {
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  WB.fence(x0, z0, x1, z0); WB.fence(x0, z1, x1, z1, undefined, { gapAt: cx }); WB.fence(x0, z0, x0, z1); WB.fence(x1, z0, x1, z1);
  const y = heightAt(cx, z1);
  WB.B.box(2.6, 0.12, 0.3, '#5e3e22', cx, y + 0.06, z1 + 0.8);               // gate step
  for (let i = 0; i < n; i++) ENEMY_SPAWNS.push({ type, x: R(x0 + 1.5, x1 - 1.5), z: R(z0 + 1.5, z1 - 1.5) });
  WB.B.box(1.4, 0.7, 0.9, '#c8a84a', x0 + 1.2, heightAt(x0 + 1.2, z0 + 1.2) + 0.35, z0 + 1.2); // hay bale
}

// ---- buildings ---------------------------------------------------------------
function clearSpot(cx, cz, w, d) {
  for (let x = cx - w / 2 - 1; x <= cx + w / 2 + 1; x += 2) for (let z = cz - d / 2 - 1; z <= cz + d / 2 + 1; z += 2) if (!isWalkable(x, z)) return false;
  return !WB.W.buildingsMap.some((b) => cx + w / 2 + 2 > b.x0 && cx - w / 2 - 2 < b.x1 && cz + d / 2 + 2 > b.z0 && cz - d / 2 - 2 < b.z1);
}
function table(x, z, y) { const B = WB.B; B.box(1.4, 0.12, 0.9, '#6e4a28', x, y + 0.85, z); for (const [dx, dz] of [[-0.6, -0.35], [0.6, -0.35], [-0.6, 0.35], [0.6, 0.35]]) B.box(0.1, 0.8, 0.1, '#4e321c', x + dx, y + 0.4, z + dz); B.box(0.5, 0.45, 0.5, '#5e3e22', x, y + 0.25, z - 1.0); B.box(0.5, 0.45, 0.5, '#5e3e22', x, y + 0.25, z + 1.0); WB.blockRect(x - 0.7, z - 0.45, x + 0.7, z + 0.45); }
function bookshelf(x, z, y, alongX, len) {
  const B = WB.B;
  const cols = ['#8a2a2a', '#2a5a8a', '#2a7a3a', '#c8a030', '#6a3a8a'];
  if (alongX) { B.box(len, 2.6, 0.5, '#4e321c', x, y + 1.3, z); for (let i = 0; i < len * 2; i++) B.box(0.35, 0.5, 0.34, cols[i % 5], x - len / 2 + 0.3 + i * 0.5, y + 0.9 + (i % 3) * 0.6, z + (z > 0 ? -0.05 : 0.05)); WB.blockRect(x - len / 2, z - 0.4, x + len / 2, z + 0.4); }
  else { B.box(0.5, 2.6, len, '#4e321c', x, y + 1.3, z); for (let i = 0; i < len * 2; i++) B.box(0.34, 0.5, 0.35, cols[i % 5], x, y + 0.9 + (i % 3) * 0.6, z - len / 2 + 0.3 + i * 0.5); WB.blockRect(x - 0.4, z - len / 2, x + 0.4, z + len / 2); }
}
function placeBuilding(cx, cz, w, d, h, wall, roof, door, opts, tries = 8) {
  // nudge outward until the footprint is clear
  for (let k = 0; k < tries; k++) {
    const ox = (k % 2 ? 1 : -1) * Math.floor((k + 1) / 2) * 4, oz = (k % 3 - 1) * 3;
    if (clearSpot(cx + ox, cz + oz, w, d)) return { b: WB.building(cx + ox, cz + oz, w, d, h, wall, roof, door, opts), cx: cx + ox, cz: cz + oz };
  }
  return null;
}

function buildTown() {
  const B = WB.B;
  // Grand Exchange (west of the castle) -----------------------------------
  const ge = placeBuilding(-47, -14, 14, 10, 5, '#cfc6b0', '#2a4a6a', 'e', { roofH: 3.5, floor: '#8a8478', trim: '#6a655c' });
  if (ge) {
    const { b, cx, cz } = ge;
    // long counter with two clerks behind it
    B.box(0.9, 1.1, 8, '#5e3e22', cx + 1.5, b.y + 0.55, cz); B.box(1.1, 0.12, 8.2, '#8a6a42', cx + 1.5, b.y + 1.15, cz);
    WB.blockRect(cx + 1.0, cz - 4.1, cx + 2.0, cz + 4.1);
    for (const dz of [-2.4, 2.4]) WB.addNPC('ge_clerk', 'Exchange Clerk', cx - 0.5, cz + dz, { tunic: '#2a4a8a', legs: '#2a2a3a', hair: '#c0a060' }, { wander: 0, face: Math.PI / 2, noTalk: true, extra: [{ label: 'Exchange', range: 3.6, fn: () => Bus.emit('openGE') }, { label: 'Collect', range: 3.6, fn: () => Bus.emit('openGE') }], examine: 'A clerk of the Grand Exchange.' });
    B.box(0.2, 2.4, 4.0, '#2a4a6a', cx - 6.7, b.y + 3.4, cz); B.box(0.12, 1.0, 3.0, '#d4a017', cx - 6.6, b.y + 3.4, cz);
    for (const [px, pz] of [[cx - 4, cz - 3.5], [cx - 4, cz + 3.5]]) { B.box(0.6, 1.2, 0.6, '#6a655c', px, b.y + 0.6, pz); B.box(0.5, 0.5, 0.5, '#d4a017', px, b.y + 1.5, pz, 0, 'glow', 0); }
    WB.lantern(cx + 9, cz - 3); WB.lantern(cx + 9, cz + 3);
    MAP_LABELS.push({ name: 'Grand Exchange', x: cx, z: cz - 8, t: 'svc', min: 0.5 });
  }
  // Tavern: The Gilded Goose ------------------------------------------------
  const tv = placeBuilding(-47, -32, 13, 10, 4.5, '#b89a6a', '#6a3a2a', 'e', { roofH: 4, chimney: true, floor: '#7a5a3a' });
  if (tv) {
    const { b, cx, cz } = tv;
    B.box(0.8, 1.1, 6, '#4e321c', cx - 4.8, b.y + 0.55, cz); B.box(1.0, 0.12, 6.2, '#7a5a32', cx - 4.8, b.y + 1.15, cz); WB.blockRect(cx - 5.3, cz - 3.1, cx - 4.3, cz + 3.1);
    for (const dz of [-2.4, 0, 2.4]) { B.cyl(0.45, 0.45, 0.9, 8, '#6e4a28', cx - 6.0, b.y + 0.45, cz + dz); }
    table(cx, cz - 2.2, b.y); table(cx + 1.6, cz + 2.4, b.y);
    B.box(0.6, 0.5, 0.15, '#d4a017', cx + 6.45, b.y + 3.2, cz - 1.5, 0, 'glow', 0);
    WB.addNPC('tavern_keeper', 'Barkeep Tilda', cx - 6.0, cz, { tunic: '#8a3a3a', legs: '#4a3a28', hair: '#a0602a' }, { wander: 0, face: Math.PI / 2, extra: [{ label: 'Trade', range: 3.6, fn: () => openShop('tavern') }] });
    MAP_LABELS.push({ name: 'The Gilded Goose (Tavern)', x: cx, z: cz - 7, t: 'lm', min: 0.9 });
  }
  // Library ------------------------------------------------------------------
  const lb = placeBuilding(-47, -49, 12, 9, 4.5, '#c8c0b0', '#3a4a6a', 'e', { roofH: 3.5, floor: '#8a7a68' });
  if (lb) {
    const { b, cx, cz } = lb;
    bookshelf(cx, cz - 3.8, b.y, true, 8); bookshelf(cx - 5.3, cz, b.y, false, 6);
    table(cx + 0.5, cz + 0.5, b.y);
    WB.addNPC('scholar', 'Scholar Quill', cx - 2, cz + 2.6, { tunic: '#4a3a7a', legs: '#2a2a2a', hair: '#d0d0d0', beard: '#d0d0d0' }, { wander: 1 });
    MAP_LABELS.push({ name: 'Lumhaven Library', x: cx, z: cz - 7, t: 'lm', min: 0.9 });
  }
  // Cottages with furniture, scattered around the fields --------------------
  const cottages = [[30, 70, 'n'], [-22, 78, 'n'], [58, -60, 'w'], [-30, 100, 's'], [70, 80, 'w']];
  for (const [x, z, door] of cottages) {
    const c = placeBuilding(x, z, 9, 8, 3.8, '#d8c8a0', Math.floor(x) % 2 ? '#7a3a2a' : '#3a5a7a', door, { chimney: true, floor: '#7a5a3a' });
    if (!c) continue;
    const { b, cx, cz } = c;
    B.box(1.0, 0.5, 2.0, '#8a6a42', cx + 3, b.y + 0.3, cz + 2.4); B.box(1.0, 0.25, 0.9, '#c8c0e0', cx + 3, b.y + 0.62, cz + 1.9);   // bed
    table(cx - 1.5, cz - 0.5, b.y);
    B.box(1.4, 0.9, 0.7, '#5e3e22', cx - 3.2, b.y + 0.5, cz + 3.0); WB.blockRect(cx - 3.9, cz + 2.65, cx - 2.5, cz + 3.35);
    WB.addNPC('villager', 'Villager', cx + 0.5, cz + 1.5, { tunic: ['#6a8a3a', '#8a5a3a', '#3a6a8a'][Math.floor(rnd() * 3)], legs: '#4a3a28', hair: '#6a4a2a' }, { wander: 2 });
  }
}

export function buildExtras() {
  // Groves of choppable trees (Lumhaven fields & woods, Highmarch vale, coast, Glimmerwood, Bogwater)
  scatterTrees('tree', -30, 64, 22, 12); scatterTrees('tree', 24, 76, 20, 10); scatterTrees('tree', -66, -34, 22, 10); scatterTrees('tree', 28, -60, 22, 10);
  scatterTrees('tree', 58, 4, 34, 16); scatterTrees('oak', 90, 4, 30, 10); scatterTrees('oak', -20, 120, 24, 7); scatterTrees('tree', 8, 112, 22, 9);
  scatterTrees('tree', 460, 380, 42, 12); scatterTrees('tree', 380, 460, 42, 10); scatterTrees('oak', 440, 330, 32, 8); scatterTrees('willow', 520, 430, 30, 6);
  scatterTrees('palm', 600, 60, 34, 10); scatterTrees('palm', 640, 150, 30, 8);
  scatterTrees('willow', 340, 10, 40, 10); scatterTrees('maple', 300, -30, 36, 6); scatterTrees('elder', 380, 60, 30, 3);
  scatterTrees('willow', -470, 60, 50, 12); scatterTrees('tree', -330, 100, 36, 8);
  scatterTrees('oak', 160, 60, 30, 8); scatterTrees('yew', 190, -40, 24, 4);
  // Animal pens next to Lumhaven
  pen(14, 66, 16, 12, 'chicken', 10);
  pen(-22, 60, 22, 16, 'cow', 9);
  pen(66, 62, 14, 12, 'chicken', 8);
  // Goblin camps and wandering low-level monsters around the kingdom
  spawnGroup('goblin', -120, -30, 16, 9); spawnGroup('goblin', -88, 42, 14, 7); spawnGroup('goblin', -10, 105, 16, 7); spawnGroup('goblin', 62, 96, 16, 7);
  spawnGroup('goblin', -62, -66, 14, 6); spawnGroup('goblin', 108, -70, 16, 6); spawnGroup('goblin', 150, 40, 14, 5);
  spawnGroup('cow', 120, 70, 20, 7); spawnGroup('chicken', 20, 130, 14, 6); spawnGroup('cow', 420, 470, 24, 6); spawnGroup('chicken', 470, 420, 20, 6);
  spawnGroup('skeleton', -140, 8, 24, 6); spawnGroup('bandit', 0, 360, 40, 6); spawnGroup('scorpion', 0, 520, 50, 6);
  spawnGroup('frost_wolf', 60, -380, 50, 6); spawnGroup('wisp', 380, 20, 50, 6); spawnGroup('bog_lurker', -440, 60, 70, 6);
  spawnGroup('pirate', 610, 150, 40, 5); spawnGroup('ghost', -430, 440, 50, 5);
  // Thicken every existing low/mid-level group so busy worlds have enough to kill
  const MORE = new Set(['goblin', 'skeleton', 'cow', 'chicken', 'frost_wolf', 'wisp', 'pirate', 'scorpion', 'bandit', 'bog_lurker', 'ghost', 'ice_troll']);
  const base = ENEMY_SPAWNS.filter((s) => !s.dg && MORE.has(s.type));
  for (const s of base) if (rnd() < 0.5) ENEMY_SPAWNS.push({ type: s.type, x: s.x + R(-7, 7), z: s.z + R(-7, 7) });
  buildTown();
}
