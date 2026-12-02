// ============================================================================
// 3D Realm MMO — extras.js
// More of the world: choppable groves, fenced animal pens, goblin camps, more
// monsters spread over the whole island, and extra buildings to walk into
// (Grand Exchange, tavern, library, cottages).
// ============================================================================
import * as THREE from 'three';
import { G, Bus } from './config.js';
import { WB, ENEMY_SPAWNS, MAP_LABELS, heightAt, isWalkable, regionAt, roadDist, unregisterEntity, addRoadSegment, nearestRoadPoint, recolorChunks, carveRoads } from './world.js';
import { openShop } from './inventory.js';

let seed = 90210;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const R = (a, b) => a + rnd() * (b - a);

// ---- trees -----------------------------------------------------------------
const onWalkway = (x, z, m) => [...WB.W.bridges, ...WB.W.docks, ...WB.decks].some((r) => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m);
function scatterTrees(type, cx, cz, rad, n) {
  const spots = [...WB.W.trees.map((t) => t.pos)];
  let placed = 0;
  for (let tries = 0; tries < n * 30 && placed < n; tries++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * rad;
    const x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (!isWalkable(x, z) || !isWalkable(x + 1.2, z) || !isWalkable(x, z + 1.2)) continue;
    if (spots.some((p) => Math.hypot(p.x - x, p.z - z) < 4)) continue;
    if (WB.W.buildingsMap.some((b) => x > b.x0 - 3 && x < b.x1 + 3 && z > b.z0 - 3 && z < b.z1 + 3)) continue;
    if (onWalkway(x, z, 3.5) || roadDist(x, z) < 7) continue;  // never on bridges, docks or roads
    WB.addTree(type, x, z);
    spots.push({ x, z });
    placed++;
  }
}
// ---- spawns ----------------------------------------------------------------
const spawnGroup = (type, cx, cz, rad, n) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * rad; ENEMY_SPAWNS.push({ type, x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d }); } };
/** Finds clear, flat ground near (wx, wz) and builds a fenced pen there. */
const PENS = [];
function roadFree(cx, cz, w, d, m) {
  for (let x = cx - w / 2 - m; x <= cx + w / 2 + m; x += 3) for (let z = cz - d / 2 - m; z <= cz + d / 2 + m; z += 3) if (roadDist(x, z) < 4) return false;
  return true;
}
function placePen(wx, wz, w, d, type, n) {
  for (const k0 of [1, 0.8, 0.65]) {
    const ww = Math.round(w * k0), dd = Math.round(d * k0);
    for (let r = 0; r <= 160; r += 6) for (let k = 0; k < (r ? 14 : 1); k++) {
      const a = (k / 14) * Math.PI * 2, x = wx + Math.sin(a) * r, z = wz + Math.cos(a) * r;
      if (Math.hypot(x, z) < 45 || onWalkway(x, z, ww / 2 + 4)) continue;
      if (clearSpot(x, z, ww, dd) && flat(x, z, ww, dd) && roadFree(x, z, ww, dd, 3)) { PENS.push([x, z, ww, dd]); pen(x, z, ww, dd, type, Math.max(6, Math.round(n * k0))); return true; }
    }
  }
  return false;
}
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
  if (WB.W.trees.some((t) => t.pos.x > cx - w / 2 - 2 && t.pos.x < cx + w / 2 + 2 && t.pos.z > cz - d / 2 - 2 && t.pos.z < cz + d / 2 + 2)) return false;
  return !WB.W.buildingsMap.some((b) => cx + w / 2 + 2 > b.x0 && cx - w / 2 - 2 < b.x1 && cz + d / 2 + 2 > b.z0 && cz - d / 2 - 2 < b.z1);
}
function table(x, z, y) { const B = WB.B; B.box(1.4, 0.12, 0.9, '#6e4a28', x, y + 0.85, z); for (const [dx, dz] of [[-0.6, -0.35], [0.6, -0.35], [-0.6, 0.35], [0.6, 0.35]]) B.box(0.1, 0.8, 0.1, '#4e321c', x + dx, y + 0.4, z + dz); B.box(0.5, 0.45, 0.5, '#5e3e22', x, y + 0.25, z - 1.0); B.box(0.5, 0.45, 0.5, '#5e3e22', x, y + 0.25, z + 1.0); WB.blockRect(x - 0.7, z - 0.45, x + 0.7, z + 0.45); }
function bookshelf(x, z, y, alongX, len) {
  const B = WB.B;
  const cols = ['#8a2a2a', '#2a5a8a', '#2a7a3a', '#c8a030', '#6a3a8a'];
  if (alongX) { B.box(len, 2.6, 0.5, '#4e321c', x, y + 1.3, z); for (let i = 0; i < len * 2; i++) B.box(0.35, 0.5, 0.34, cols[i % 5], x - len / 2 + 0.3 + i * 0.5, y + 0.9 + (i % 3) * 0.6, z + (z > 0 ? -0.05 : 0.05)); WB.blockRect(x - len / 2, z - 0.4, x + len / 2, z + 0.4); }
  else { B.box(0.5, 2.6, len, '#4e321c', x, y + 1.3, z); for (let i = 0; i < len * 2; i++) B.box(0.34, 0.5, 0.35, cols[i % 5], x, y + 0.9 + (i % 3) * 0.6, z - len / 2 + 0.3 + i * 0.5); WB.blockRect(x - 0.4, z - len / 2, x + 0.4, z + len / 2); }
}
function flat(cx, cz, w, d) {
  let lo = 1e9, hi = -1e9;
  for (const [x, z] of [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx - w / 2, cz + d / 2], [cx + w / 2, cz + d / 2], [cx, cz], [cx - w / 2 - 2, cz], [cx + w / 2 + 2, cz]]) { const h = heightAt(x, z); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  return hi - lo <= 0.7;
}
function placeBuilding(cx, cz, w, d, h, wall, roof, door, opts) {
  // search outward from the wanted spot for ground that is clear AND flat, with room in front of the door
  for (let r = 0; r <= 60; r += 4) for (let k = 0; k < (r ? 12 : 1); k++) {
    const a = (k / 12) * Math.PI * 2, x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
    if (Math.hypot(x, z) < 40) continue;                      // keep the courtyard free
    if (clearSpot(x, z, w, d) && flat(x, z, w, d) && roadFree(x, z, w, d, 2)) return { b: WB.building(x, z, w, d, h, wall, roof, door, opts), cx: x, cz: z };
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

// ---- difficulty by distance from home (like RuneScape: easy near Lumhaven, deadlier the further you go) ----
function pickType(x, z, d) {
  const r = rnd();
  if (z < -330) return d < 560 ? (r < 0.45 ? 'frost_wolf' : r < 0.7 ? 'wolf' : 'frost_imp') : (r < 0.45 ? 'ice_troll' : r < 0.75 ? 'frost_wolf' : 'frost_imp');
  if (x < -280 && Math.abs(z) < 260) return r < 0.32 ? 'bog_lurker' : r < 0.55 ? 'giant_spider' : r < 0.75 ? 'zombie' : 'swamp_witch';
  if (x < -300 && z > 260) return r < 0.3 ? 'ghost' : r < 0.5 ? 'zombie' : r < 0.7 ? 'dark_wizard' : 'ghoul';
  if (z > 480 && Math.abs(x) < 300) return r < 0.4 ? 'sand_wraith' : r < 0.8 ? 'scorpion' : 'bandit';
  if (z > 240 && Math.abs(x) < 300) return r < 0.35 ? 'scorpion' : r < 0.65 ? 'bandit' : 'sand_scarab';
  if (x > 480) return r < 0.5 ? 'pirate' : 'rock_crab';
  if (x > 230 && Math.abs(z) < 220) return r < 0.5 ? 'wisp' : 'bear';
  if (x > 230 && z > 230) return r < 0.4 ? 'hill_giant' : r < 0.7 ? 'wolf' : 'black_knight';
  if (d < 135) return r < 0.5 ? 'rat' : r < 0.9 ? 'goblin' : 'giant_spider';
  if (d < 240) return r < 0.34 ? 'goblin' : r < 0.55 ? 'rat' : r < 0.75 ? 'giant_spider' : 'zombie';
  if (d < 350) return r < 0.22 ? 'skeleton' : r < 0.38 ? 'dark_wizard' : r < 0.54 ? 'bear' : r < 0.7 ? 'wolf' : r < 0.85 ? 'hill_giant' : 'ogre';
  return r < 0.25 ? 'hill_giant' : r < 0.45 ? 'black_knight' : r < 0.7 ? 'ogre' : 'moss_giant';
}
/** Packs of monsters across the whole island, created lazily when you get close. */
function populateWorld() {
  const avoid = [];
  for (const n of G.npcs) if (n.pos) avoid.push([n.pos.x, n.pos.z, 26]);
  for (const sp of ENEMY_SPAWNS) avoid.push([sp.x, sp.z, 14]);
  const STEP = 26;
  let packs = 0;
  for (let gx = -780; gx < 780; gx += STEP) for (let gz = -780; gz < 780; gz += STEP) {
    if (rnd() > 0.8) continue;
    const cx = gx + R(0, STEP), cz = gz + R(0, STEP);
    if (Math.hypot(cx, cz) < 38) continue;                                  // castle courtyard stays safe
    if (cx < -60 && cz < -80) continue;                                      // Ashlands (hand-placed)
    if (!isWalkable(cx, cz) || roadDist(cx, cz) < 9 || regionAt(cx, cz).dungeon || avoid.some(([ax, az, ar]) => Math.hypot(ax - cx, az - cz) < ar)) continue;
    if (WB.W.buildingsMap.some((b) => cx > b.x0 - 4 && cx < b.x1 + 4 && cz > b.z0 - 4 && cz < b.z1 + 4)) continue;
    const type = pickType(cx, cz, Math.hypot(cx, cz));
    const n = type === 'hill_giant' || type === 'ogre' || type === 'moss_giant' || type === 'black_knight' || type === 'ice_troll' ? 1 + Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) ENEMY_SPAWNS.push({ type, x: cx + R(-6, 6), z: cz + R(-6, 6), lazy: true });
    packs++;
  }
  return packs;
}

/** Clears trees (hand-placed or scattered) that stand on a road or path. */
function clearTreesFromPaths() {
  let n = 0;
  for (const t of WB.W.trees) {
    if (t.removed || roadDist(t.pos.x, t.pos.z) >= 5.5) continue;
    t.removed = true; t.depleted = false;
    t.group.removeFromParent();
    t.ao?.removeFromParent();
    unregisterEntity(t);
    const r = (t.radius || 0.6) + 0.5;
    WB.setRect(t.pos.x - r, t.pos.z - r, t.pos.x + r, t.pos.z + r, 0);   // un-block the trunk's tile
    n++;
  }
  return n;
}

/** A footpath from every door to the nearest road, so every building is easy to reach. */
function connectDoors() {
  let n = 0;
  for (const d of WB.W.doors || []) {
    if (Math.abs(d.x) < 30 && Math.abs(d.z) < 30) continue;                    // castle courtyard is paved
    if (Math.hypot(d.x - 420, d.z - 420) < 62) continue;                        // Highmarch plaza is paved
    if (roadDist(d.x, d.z) < 2.5) continue;
    const near = nearestRoadPoint(d.x, d.z);
    if (!near || near.d > 70) continue;
    // step straight out of the door first so the path never cuts through its own building
    const out = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[d.side] || [0, 1];
    const ox = d.x + out[0] * 3.5, oz = d.z + out[1] * 3.5;
    addRoadSegment(d.x, d.z, ox, oz);
    addRoadSegment(ox, oz, near.x, near.z);
    n++;
  }
  return n;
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
  // Farm animals live ONLY in fenced pens (big ones, so fewer are needed)
  const inBox = (sp, x0, z0, x1, z1) => sp.x > x0 && sp.x < x1 && sp.z > z0 && sp.z < z1;
  for (let i = ENEMY_SPAWNS.length - 1; i >= 0; i--) {
    const sp = ENEMY_SPAWNS[i];
    if ((sp.type === 'cow' || sp.type === 'chicken') && !inBox(sp, -76, 32, -50, 54) && !inBox(sp, -48, 14, -32, 30)) ENEMY_SPAWNS.splice(i, 1);
  }
  placePen(-20, 72, 36, 24, 'cow', 14);         // Lumhaven pastures
  placePen(34, 78, 28, 18, 'chicken', 14);      // Lumhaven chicken run
  placePen(60, 110, 34, 22, 'cow', 12);
  placePen(430, 482, 36, 24, 'cow', 12);        // Highmarch
  placePen(484, 432, 28, 18, 'chicken', 12);
  placePen(312, 612, 34, 22, 'cow', 10);        // Qadir farmland
  placePen(502, 506, 28, 18, 'chicken', 10);
  populateWorld();
  buildTown();
  connectDoors();
  clearTreesFromPaths();
  carveRoads();
  recolorChunks();
}
