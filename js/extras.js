// ============================================================================
// PureScape — extras.js
// More of the world: choppable groves, fenced animal pens, goblin camps, more
// monsters spread over the whole island, and extra buildings to walk into
// (Grand Exchange, tavern, library, cottages).
// ============================================================================
import * as THREE from 'three';
import { G, Bus } from './config.js';
import { WB, ENEMY_SPAWNS, MAP_LABELS, heightAt, isWalkable, regionAt, roadDist, unregisterEntity, addRoadSegment, nearestRoadPoint, recolorChunks, carveRoads } from './world.js';
import { openShop, registerNpcLines } from './inventory.js';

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
function placeBuilding(cx, cz, w, d, h, wall, roof, door, opts, maxR = 60) {
  // search outward from the wanted spot for ground that is clear AND flat, with room in front of the door
  for (let r = 0; r <= maxR; r += 4) for (let k = 0; k < (r ? 12 : 1); k++) {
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

// ---------------------------------------------------------------------------
// VILLAGES & TOWNSFOLK: dozens of hamlets across the island, each with houses,
// a well, a little market and villagers who live there. Townsfolk are created
// only when you are near (like monsters), so hundreds of them cost nothing.
// ---------------------------------------------------------------------------
const FIRST = ['Aldric', 'Bryn', 'Cedric', 'Dara', 'Edda', 'Fenn', 'Gwen', 'Hale', 'Isolde', 'Joren', 'Kira', 'Lorn', 'Mira', 'Nolan', 'Orla', 'Perrin', 'Quill', 'Rosa', 'Sten', 'Tilda', 'Ulric', 'Vesna', 'Wren', 'Yorick', 'Zara', 'Alma', 'Brom', 'Cora', 'Doran', 'Elsa', 'Finn', 'Greta', 'Hugo', 'Ines', 'Jasper', 'Kell', 'Lena', 'Marek', 'Nessa', 'Osric', 'Pia', 'Rolf', 'Sybil', 'Tomas', 'Una', 'Viggo', 'Willa', 'Xavi', 'Ysolde', 'Zeb'];
const VILLAGE_A = ['Oak', 'Elder', 'Stone', 'Willow', 'Raven', 'Fox', 'Mill', 'Brook', 'Amber', 'Thorn', 'Gold', 'Silver', 'Misty', 'Copper', 'High', 'Low', 'Pine', 'Clover', 'Ash', 'Crow', 'Wolf', 'Sun', 'Moon', 'Star', 'Iron', 'Salt', 'Heather', 'Bracken', 'Falcon', 'Hazel', 'Linden', 'Dusk', 'Dawn', 'Harrow', 'Tern', 'Quarry'];
const VILLAGE_B = ['hollow', 'ford', 'wick', 'stead', 'brook', 'haven', 'vale', 'moor', 'cross', 'bridge', 'field', 'gate', 'rest', 'watch', 'ton', 'by'];
const JOBS = {
  farmer: { title: 'Farmer', tunic: ['#6a8a3a', '#8a6a3a', '#7a7a3a'], lines: ['The soil here is good, if you mind the weather.', 'Keep an eye out for goblins near the fields.'] },
  woodcutter: { title: 'Woodcutter', tunic: ['#8a3a2a', '#6a4a2a'], lines: ['An axe is a woodcutter\'s best friend. Mind the oaks — they fight back.', 'There\'s plenty of timber in these parts.'] },
  miner: { title: 'Miner', tunic: ['#6a6a72', '#8a7a4a'], lines: ['Coal for the forge, copper for the pot. The Dwarven Mine never runs dry.', 'They say the richest veins are far below.'] },
  fisher: { title: 'Fisher', tunic: ['#3a5a7a', '#4a7a8a'], lines: ['The fish move on every so often. Keep your eyes on the ripples.', 'A good net and a bit of patience, that\'s all it takes.'] },
  baker: { title: 'Baker', tunic: ['#f0f0f0', '#e8e0d0'], lines: ['Fresh bread? Not today, I\'m afraid — the miller is late again.', 'Eggs, milk and flour. That\'s the whole secret.'] },
  smith: { title: 'Smith', tunic: ['#5a4a3a', '#6a4a2a'], lines: ['Bronze for beginners, rune for heroes. Take your ore to a furnace.', 'A reinforced blade cuts better. Try the anvil.'] },
  guard: { title: 'Guard', tunic: ['#2e4a7a'], lines: ['Keep your weapons sheathed in town and we\'ll get along fine.', 'The roads are safer near the settlements. Further out, mind the monsters.'] },
  hunter: { title: 'Hunter', tunic: ['#5a6a3a', '#6a5a3a'], lines: ['Wolves and bears further out. The deeper you go, the nastier they get.'] },
  priest: { title: 'Priest', tunic: ['#f0f0f0'], lines: ['May the light guide your path, traveller.', 'Bones buried with respect bring a blessing.'] },
  shepherd: { title: 'Shepherd', tunic: ['#a08a5a', '#8a7a5a'], lines: ['Quiet work, mostly. The fences keep the cows and chickens in.'] },
  scholar: { title: 'Scholar', tunic: ['#4a3a7a', '#5a4a8a'], lines: ['I am recording every settlement on the island. Have you been to many?'] },
  child: { title: 'Child', tunic: ['#d8a838', '#a8d868', '#d86868'], lines: ['Hi! Are you an adventurer? Have you seen a real monster?', 'My dad says I can\'t go past the fence.'], scale: 0.62 },
  merchant: { title: 'Merchant', tunic: ['#8a3a2a', '#3a3a8a'], lines: ['Wares for every traveller! Have a look.'], shop: 'general' },
  innkeeper: { title: 'Innkeeper', tunic: ['#8a3a3a', '#7a4a2a'], lines: ['Hot food and a warm hearth. What can I get you?'], shop: 'tavern' },
  elder: { title: 'Elder', tunic: ['#5a4a8a', '#3a5a6a'], lines: ['Welcome to our village. We are simple folk, but we look after travellers.'], beard: true },
};
const SKINS = ['#e0ac7e', '#c68e5e', '#f0c8a0', '#a8724a', '#8a5a3a'], HAIRS = ['#3b2414', '#1a1a1a', '#8a5a2a', '#c8a050', '#9a9a9a', '#6a3a1a'];
const LAZY = [];
let lazyId = 0;
function lazyNpc(job, name, x, z, wander = 3) {
  const j = JOBS[job], id = `vn_${++lazyId}`;
  const look = { skin: SKINS[Math.floor(rnd() * SKINS.length)], hair: HAIRS[Math.floor(rnd() * HAIRS.length)], tunic: j.tunic[Math.floor(rnd() * j.tunic.length)], legs: ['#4a3a28', '#3a3a4a', '#5a4a3a'][Math.floor(rnd() * 3)], scale: j.scale || 1 };
  if (j.beard) look.beard = '#c8c8c8';
  if (job === 'guard') look.gear = { head: 'bronze_med_helm', body: 'iron_platebody', weapon: 'iron_spear' };
  registerNpcLines({ [id]: [`${j.title} ${name}`, ...j.lines] }, j.shop ? { [id]: j.shop } : null);
  LAZY.push({ id, name: `${j.title} ${name}`, x, z, look, wander, shop: j.shop, live: null });
}
function styleAt(x, z) {
  if (z < -330) return { wall: ['#8a6a4a', '#7a5a3a', '#6a5a4a'], roof: ['#e8f0f6', '#dfe8f0', '#c8d4e0'] };      // frostlands: snow-capped roofs
  if (x < -280 && Math.abs(z) < 260) return { wall: ['#6a5a3a', '#5a4a30', '#7a6a4a'], roof: ['#3a4a2a', '#4a5a30', '#2a3a22'] };  // swamp
  if (z > 240 && Math.abs(x) < 320) return { wall: ['#d8b888', '#c8a878', '#e0c898'], roof: ['#c8a878', '#b89868', '#d8b078'], flat: true };  // desert sandstone
  if (x > 480) return { wall: ['#e8e0d0', '#d8d0c0', '#f0e8d8'], roof: ['#3a5a7a', '#4a6a8a', '#2a4a6a'] };    // coast: whitewashed
  return { wall: ['#d8c8a0', '#c8b898', '#e0d0a8', '#b8a888'], roof: ['#7a3a2a', '#8a4a2a', '#6a3a2a', '#3a5a7a', '#5a6a3a'] };
}
const pickOf = (a) => a[Math.floor(rnd() * a.length)];
function buildVillages() {
  const placed = [], bm = WB.W.buildingsMap;
  const cands = [];
  for (let gx = -760; gx <= 760; gx += 36) for (let gz = -760; gz <= 760; gz += 36) cands.push([gx + R(-12, 12), gz + R(-12, 12)]);
  cands.sort(() => rnd() - 0.5);
  const goodSite = (cx, cz) => {
    if (!isWalkable(cx, cz) || regionAt(cx, cz).dungeon) return false;
    if (cx < -60 && cz < -80) return false;                                       // Ashlands
    const nr = nearestRoadPoint(cx, cz); if (!nr || nr.d < 14 || nr.d > 90) return false;   // close enough to reach, not on the road itself
    if (Math.hypot(cx, cz) < 70) return false;
    if (bm.some((b) => Math.hypot((b.x0 + b.x1) / 2 - cx, (b.z0 + b.z1) / 2 - cz) < 36)) return false;
    if (placed.some(([px, pz]) => Math.hypot(px - cx, pz - cz) < 80)) return false;
    let lo = 1e9, hi = -1e9; for (let a = 0; a < 8; a++) { const h = heightAt(cx + Math.sin(a) * 14, cz + Math.cos(a) * 14); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    return hi - lo < 2.2;
  };
  let made = 0, houses = 0;
  for (const [cx, cz] of cands) {
    if (made >= 38) break;
    if (!goodSite(cx, cz)) continue;
    const n = 4 + Math.floor(rnd() * 6), st = styleAt(cx, cz);
    const vname = pickOf(VILLAGE_A) + pickOf(VILLAGE_B);
    const doors = [];
    let built = 0;
    for (let i = 0; i < n * 2 && built < n; i++) {
      const a = (i / (n * 1.6)) * Math.PI * 2 + rnd() * 0.5, r = 11 + rnd() * 7;
      const hx = cx + Math.sin(a) * r, hz = cz + Math.cos(a) * r, w = Math.round(R(6, 9)), d = Math.round(R(5, 8));
      const dx = cx - hx, dz = cz - hz, door = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? 'e' : 'w') : (dz > 0 ? 's' : 'n');
      const res = placeBuilding(hx, hz, w, d, R(3.4, 4.4), pickOf(st.wall), pickOf(st.roof), door, st.flat ? { flatRoof: true, dome: st.roof[0], chimney: false } : { chimney: rnd() < 0.5, floor: '#7a5a3a' }, 6);
      if (!res) continue;
      built++; houses++;
      doors.push({ x: res.cx, z: res.cz, door, w, d });
      const { b } = res;
      if (rnd() < 0.8) { WB.B.box(1.0, 0.5, 2.0, '#8a6a42', res.cx + w / 2 - 1.2, b.y + 0.3, res.cz + d / 2 - 1.5); table(res.cx - 1, res.cz - 0.4, b.y); }
    }
    if (built < 3) continue;                       // too cramped: skip this site
    placed.push([cx, cz]); made++;
    // well + lanterns at the green
    WB.B.cyl(1.0, 1.1, 0.8, 10, '#8a867c', cx, heightAt(cx, cz) + 0.4, cz); WB.B.cyl(0.6, 0.6, 0.12, 10, '#2a6a9a', cx, heightAt(cx, cz) + 0.78, cz);
    for (const s of [-1, 1]) { WB.B.box(0.15, 2.0, 0.15, '#4e3420', cx + s * 1.2, heightAt(cx, cz) + 1.0, cz); }
    WB.B.box(2.6, 0.15, 0.15, '#4e3420', cx, heightAt(cx, cz) + 2.0, cz);
    WB.blockCircle(cx, cz, 1.3);
    WB.lantern(cx + 3.2, cz + 1.2); WB.lantern(cx - 3.2, cz - 1.2);
    MAP_LABELS.push({ name: vname, x: cx, z: cz - 3, t: 'lm', min: 1.2 });
    // people: an elder, one or two residents per house, plus a merchant / innkeeper in the bigger ones
    const nm = () => pickOf(FIRST);
    lazyNpc('elder', nm(), cx + 2.6, cz + 2.4, 2);
    if (built >= 5) lazyNpc('merchant', nm(), cx - 2.6, cz + 2.2, 1);
    if (built >= 7) lazyNpc('innkeeper', nm(), cx + 3, cz - 2.8, 1);
    const resident = (st.flat ? ['farmer', 'shepherd', 'merchant', 'child', 'guard', 'baker', 'miner', 'scholar'] : ['farmer', 'woodcutter', 'miner', 'fisher', 'baker', 'smith', 'guard', 'hunter', 'priest', 'shepherd', 'scholar', 'child']).filter((j) => j !== 'merchant' || true);
    for (const dd of doors) {
      const job = pickOf(resident), ox = dd.door === 'e' ? dd.w / 2 + 2 : dd.door === 'w' ? -dd.w / 2 - 2 : 0, oz = dd.door === 's' ? dd.d / 2 + 2 : dd.door === 'n' ? -dd.d / 2 - 2 : 0;
      lazyNpc(job === 'merchant' ? 'farmer' : job, nm(), dd.x + ox + R(-1, 1), dd.z + oz + R(-1, 1), 4);
      if (rnd() < 0.45) lazyNpc(rnd() < 0.4 ? 'child' : pickOf(resident.filter((j) => j !== 'merchant')), nm(), cx + R(-6, 6), cz + R(-6, 6), 6);
    }
  }
  // Townsfolk for the existing towns: group the hand-built buildings into clusters and add citizens
  const clusters = [];
  for (const b of bm.slice(0, 40)) { const bx = (b.x0 + b.x1) / 2, bz = (b.z0 + b.z1) / 2; const c = clusters.find((c) => Math.hypot(c.x - bx, c.z - bz) < 60); if (c) { c.n++; c.x = (c.x * (c.n - 1) + bx) / c.n; c.z = (c.z * (c.n - 1) + bz) / c.n; } else clusters.push({ x: bx, z: bz, n: 1 }); }
  for (const c of clusters) if (c.n >= 3) for (let i = 0; i < 9; i++) {
    const job = pickOf(['farmer', 'woodcutter', 'miner', 'fisher', 'baker', 'smith', 'guard', 'hunter', 'priest', 'scholar', 'child', 'child']);
    lazyNpc(job, pickOf(FIRST), c.x + R(-28, 28), c.z + R(-28, 28), 8);
  }
  return { villages: made, houses };
}
let lazyT = 0;
/** Creates townsfolk when you get near and removes them again when you leave (hundreds exist, ~60 at a time). */
export function updateLazyNpcs(dt, px, pz) {
  lazyT -= dt;
  if (lazyT > 0 || !LAZY.length) return;
  lazyT = 0.9;
  let live = 0;
  for (const n of LAZY) {
    const d = Math.hypot(n.x - px, n.z - pz);
    if (n.live) {
      live++;
      if (d > 170 && G.time > (n.live.holdUntil || 0)) { n.live.plate?.userData?.dispose?.(); G.scene.remove(n.live.model.root); unregisterEntity(n.live); const k = G.npcs.indexOf(n.live); if (k >= 0) G.npcs.splice(k, 1); n.live = null; }
    } else if (d < 110 && live < 90) {
      let x = n.x, z = n.z;
      for (let r = 0; r < 8 && !isWalkable(x, z); r++) { x = n.x + R(-2, 2) * (r + 1); z = n.z + R(-2, 2) * (r + 1); }
      if (!isWalkable(x, z)) continue;
      n.live = WB.addNPC(n.id, n.name, x, z, n.look, { wander: n.wander, face: rnd() * 6.283, extra: n.shop ? [{ label: 'Trade', range: 3.4, fn: () => openShop(n.shop) }] : [], examine: `${n.name}, a resident of these parts.` });
      live++;
    }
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
  buildVillages();
  connectDoors();
  clearTreesFromPaths();
  carveRoads();
  recolorChunks();
}

/** How many townsfolk exist in total (most are created only when you are near). */
export const townsfolkTotal = () => LAZY.length;
