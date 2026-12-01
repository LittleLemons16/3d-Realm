// ============================================================================
// 3D Realm MMO — world.js
// Procedural low-poly kingdom: terrain, river (water shader), castle, farm,
// forest, mine, crypt, Ashlands PvP zone, resources, NPCs, A* pathfinding,
// walkability grid, nameplates, HP bars and the minimap.
// ============================================================================
import * as THREE from 'three';
import { G, gfx, clamp, lerp, smoothstep, dist2d, log } from './config.js';
import { createHumanoid, createCreature, animateModel, setHumanoidGear, mat, boxGeo, cylGeo, coneGeo, sphGeo } from './player.js';
import { talkTo, openBank, openShop, openQuestBoard, farmAction, coffinAction } from './inventory.js';
import { TREE_DEFS, ROCK_DEFS, startChop, startMine, startFish, startCook, openFurnace, openAnvil, prospect } from './gathering.js';
import { prayAtAltar } from './combat.js';

export const HALF = 200;
const GRID = 400;
export const WATER_LEVEL = -1.0;
const TSEG = 200;            // terrain segments per side (2 units each)
const TSTEP = (HALF * 2) / TSEG;

// ---------------------------------------------------------------------------
// Deterministic RNG (identical world for every player)
// ---------------------------------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rng = mulberry32(1337);
const rr = (a, b) => a + rng() * (b - a);

// ---------------------------------------------------------------------------
// Noise
// ---------------------------------------------------------------------------
function hash2(x, z) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uz);
}
function fbm(x, z) {
  return vnoise(x * 0.018 + 11.3, z * 0.018 + 7.1) * 0.55 + vnoise(x * 0.045, z * 0.045) * 0.3 + vnoise(x * 0.12 + 3, z * 0.12 + 5) * 0.15;
}

// ---------------------------------------------------------------------------
// Layout: river, roads, ditch
// ---------------------------------------------------------------------------
export const riverX = (z) => 96 + 8 * Math.sin(z * 0.033) + 4 * Math.sin(z * 0.011 + 1.0);

const ROADS = [
  [[26, 0], [60, 0], [112, 0], [150, -6], [178, -10]],
  [[0, -26], [0, -55], [6, -82], [10, -112], [8, -150]],
  [[6, -82], [18, -80]],
  [[-26, 0], [-60, 4], [-90, 2], [-112, 0], [-138, 12]],
  [[0, 26], [6, 40], [34, 42]],
  [[-90, 2], [-96, -40], [-104, -70], [-112, -100]],
  [[-112, 0], [-132, -20], [-146, -36]],
  [[-60, 4], [-63, 30]],
  [[96, -44], [70, -40], [60, -20], [60, 0]],
];
const SEGS = [];
for (const r of ROADS) for (let i = 0; i < r.length - 1; i++) SEGS.push([r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]]);
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
function roadDist(x, z) {
  let m = 1e9;
  for (const s of SEGS) { const d = segDist(x, z, s[0], s[1], s[2], s[3]); if (d < m) m = d; }
  return m;
}
const WILD_X = -60, WILD_Z = -78;
const inWild = (x, z) => x < WILD_X && z < WILD_Z;
function ditchDist(x, z) {
  const a = x < WILD_X + 2 ? Math.abs(z - WILD_Z) : 1e9;
  const b = z < WILD_Z + 2 ? Math.abs(x - WILD_X) : 1e9;
  return Math.min(a, b);
}

function flatten(h, x, z, cx, cz, r, level) {
  return lerp(h, level, smoothstep(r, r * 0.65, dist2d(x, z, cx, cz)));
}

export function heightAt(x, z) {
  let h = (fbm(x, z) - 0.45) * 7;
  h = flatten(h, x, z, 0, 0, 42, 0.3);
  h = flatten(h, x, z, 40, 52, 24, 0.5);
  h = flatten(h, x, z, -56, 32, 32, 0.2);
  h = flatten(h, x, z, -104, 2, 26, 0.0);
  h = flatten(h, x, z, 24, -80, 16, 0.8);
  h = flatten(h, x, z, 8, -125, 42, 0.4);
  h = flatten(h, x, z, -150, -45, 20, -0.3);
  h = flatten(h, x, z, 140, -40, 10, 0.6);
  h = lerp(h, -1.2, smoothstep(44, 30, dist2d(x, z, -158, 18)));
  if (z < -50) {
    const d = Math.abs(x - 8);
    const ridge = smoothstep(34, 46, d) * (1 - smoothstep(60, 74, d)) * smoothstep(-50, -72, z);
    h += ridge * (14 + fbm(x * 2, z * 2) * 6);
  }
  const edge = Math.max(Math.abs(x), Math.abs(z));
  h += smoothstep(172, 197, edge) * 20;
  const rd = roadDist(x, z);
  if (rd < 5) h = lerp(h, h * 0.35 + 0.1, smoothstep(5, 1.5, rd));
  if (inWild(x, z)) {
    const w = smoothstep(0, 12, Math.min(WILD_X - x, WILD_Z - z));
    h += Math.abs(Math.sin(x * 0.19) * Math.cos(z * 0.23)) * 2.2 * w;
  }
  h -= smoothstep(3.2, 0.6, ditchDist(x, z)) * 1.8;
  const rv = Math.abs(x - riverX(z));
  if (rv < 12) h = lerp(h, -2.8, smoothstep(11, 5.5, rv));
  return h;
}

// ---------------------------------------------------------------------------
// Regions
// ---------------------------------------------------------------------------
export function regionAt(x, z) {
  if (inWild(x, z)) {
    const lvl = clamp(Math.floor(((WILD_Z - z) + (WILD_X - x)) / 8) + 1, 1, 40);
    return { id: 'wild', name: 'The Ashlands', wild: true, wildLevel: lvl, dark: 0.35 };
  }
  if (Math.abs(x) < 30 && Math.abs(z) < 30) return { id: 'castle', name: 'Lumhaven Castle', safe: true };
  if (dist2d(x, z, 42, 52) < 24) return { id: 'chapel', name: 'Lumhaven Chapel', safe: true };
  if (x < -32 && x > -82 && z > 8 && z < 58) return { id: 'farm', name: 'Giles\' Farm' };
  if (dist2d(x, z, -150, -45) < 22) return { id: 'ashen', name: 'The Ashen Circle', dark: 0.45 };
  if (x < -126 && z > -26 && z < 66) return { id: 'crypt', name: 'Hollowmere Crypt', dark: 0.7 };
  if (x < -82 && z > -40 && z < 40) return { id: 'goblin', name: 'Goblin Village' };
  if (z < -62 && x > -45 && x < 60) return { id: 'mine', name: 'Dwarven Mine' };
  if (Math.abs(x - riverX(z)) < 14) return { id: 'river', name: 'River Lum' };
  if (x > 38) return { id: 'woods', name: 'Lumhaven Woods' };
  return { id: 'fields', name: 'Lumhaven Fields' };
}

// ---------------------------------------------------------------------------
// Terrain colours (sRGB 0..255)
// ---------------------------------------------------------------------------
function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
const C = {
  grassA: [93, 143, 58], grassB: [116, 160, 66], forest: [62, 107, 44], farm: [127, 166, 76], wheat: [201, 169, 78],
  sand: [205, 185, 138], bed: [96, 98, 84], road: [140, 118, 82], cobble: [141, 138, 128], rock: [124, 116, 102],
  rock2: [93, 87, 77], ash: [61, 50, 44], ash2: [92, 70, 56], crypt: [72, 76, 66], ditch: [46, 37, 28], snow: [230, 232, 236],
};
function terrainColor(x, z, h, slope) {
  const n = vnoise(x * 0.08, z * 0.08);
  let c = mix3(C.grassA, C.grassB, n);
  const reg = regionAt(x, z);
  if (x > 40 && !inWild(x, z)) c = mix3(c, C.forest, smoothstep(40, 60, x) * 0.8);
  if (reg.id === 'farm') c = mix3(c, C.farm, 0.7);
  if (x > -78 && x < -62 && z > 12 && z < 28) c = C.wheat;
  if (reg.id === 'crypt') c = mix3(c, C.crypt, 0.85);
  if (reg.id === 'ashen') c = mix3(c, C.ash, 0.8);
  if (inWild(x, z)) c = mix3(C.ash, C.ash2, n);
  if (reg.id === 'mine' || h > 4) c = mix3(c, mix3(C.rock, C.rock2, n), clamp(0.6 + (h - 2) * 0.1, 0, 1));
  if (h > 13) c = mix3(c, C.snow, smoothstep(13, 17, h));
  if (slope > 0.8) c = mix3(c, C.rock2, clamp((slope - 0.8) * 1.5, 0, 0.8));
  const rv = Math.abs(x - riverX(z));
  if (rv < 13) c = mix3(c, C.sand, smoothstep(13, 9, rv));
  if (h < -1.2 && rv < 12) c = mix3(C.sand, C.bed, smoothstep(-1.2, -2.4, h));
  const rd = roadDist(x, z);
  if (rd < 3.2) {
    const inCastle = Math.abs(x) < 34 && Math.abs(z) < 34;
    c = mix3(c, inCastle ? C.cobble : C.road, smoothstep(3.2, 1.6, rd));
  }
  if (Math.abs(x) < 25 && Math.abs(z) < 25) c = mix3(C.cobble, [128, 124, 116], n);
  if (ditchDist(x, z) < 2.5) c = mix3(c, C.ditch, smoothstep(2.5, 0.8, ditchDist(x, z)));
  const v = 0.93 + vnoise(x * 0.5, z * 0.5) * 0.12;
  return [c[0] * v, c[1] * v, c[2] * v];
}

// ---------------------------------------------------------------------------
// Walkability grid + heights
// ---------------------------------------------------------------------------
const walk = new Uint8Array(GRID * GRID);
let vertH = null; // terrain vertex heights (TSEG+1)^2
const decks = []; // {x0,z0,x1,z1,y}
const cellOf = (v) => Math.floor(v + HALF);
const idx = (cx, cz) => cx + cz * GRID;

export function isWalkable(x, z) {
  const cx = cellOf(x), cz = cellOf(z);
  if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) return false;
  return walk[idx(cx, cz)] === 1;
}
function cellWalk(cx, cz) {
  if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) return false;
  return walk[idx(cx, cz)] === 1;
}
function setRect(x0, z0, x1, z1, v) {
  const a = Math.max(0, cellOf(Math.min(x0, x1))), b = Math.min(GRID - 1, cellOf(Math.max(x0, x1)));
  const c = Math.max(0, cellOf(Math.min(z0, z1))), d = Math.min(GRID - 1, cellOf(Math.max(z0, z1)));
  for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) walk[idx(x, z)] = v;
}
function blockRect(x0, z0, x1, z1) { setRect(x0, z0, x1, z1, 0); }
function blockCircle(x, z, r) {
  const a = cellOf(x - r), b = cellOf(x + r), c = cellOf(z - r), d = cellOf(z + r);
  for (let cz = c; cz <= d; cz++) for (let cx = a; cx <= b; cx++) {
    if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) continue;
    const wx = cx - HALF + 0.5, wz = cz - HALF + 0.5;
    if (Math.hypot(wx - x, wz - z) <= r + 0.2) walk[idx(cx, cz)] = 0;
  }
}
function blockSeg(x0, z0, x1, z1, thick = 0.6) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.ceil(len / 0.35));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    blockCircle(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, thick / 2);
  }
}

export function groundY(x, z) {
  for (const d of decks) if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return d.y;
  if (!vertH) return heightAt(x, z);
  const gx = clamp((x + HALF) / TSTEP, 0, TSEG - 0.0001), gz = clamp((z + HALF) / TSTEP, 0, TSEG - 0.0001);
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const W = TSEG + 1;
  const a = vertH[ix + iz * W], b = vertH[ix + 1 + iz * W], c = vertH[ix + (iz + 1) * W], d = vertH[ix + 1 + (iz + 1) * W];
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz);
}

/** Straight-line walkability (used for interaction LOS & path smoothing). */
export function lineWalkable(ax, az, bx, bz, loose = false) {
  const len = Math.hypot(bx - ax, bz - az);
  const stop = loose ? Math.max(0, len - 1.6) : len;
  const n = Math.ceil(stop / 0.4);
  for (let i = 1; i <= n; i++) {
    const t = (i * 0.4) / len;
    if (t * len > stop) break;
    if (!isWalkable(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
  }
  return true;
}
function clearLine(ax, az, bx, bz) {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.01) return true;
  const px = -(bz - az) / len * 0.38, pz = (bx - ax) / len * 0.38;
  const n = Math.ceil(len / 0.35);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    if (!isWalkable(x, z) || !isWalkable(x + px, z + pz) || !isWalkable(x - px, z - pz)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// A* pathfinding (8-dir, binary heap, stamped arrays, string-pulled)
// ---------------------------------------------------------------------------
const NCELLS = GRID * GRID;
const gS = new Float32Array(NCELLS);
const fS = new Float32Array(NCELLS);
const came = new Int32Array(NCELLS);
const seen = new Uint32Array(NCELLS);
const closedS = new Uint32Array(NCELLS);
const heap = new Int32Array(NCELLS);
let stampN = 0;

function nearestWalkableCell(cx, cz, maxR = 10) {
  if (cellWalk(cx, cz)) return [cx, cz];
  for (let r = 1; r <= maxR; r++) {
    let best = null, bd = 1e9;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      if (cellWalk(cx + dx, cz + dz)) { const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = [cx + dx, cz + dz]; } }
    }
    if (best) return best;
  }
  return null;
}

export function findPath(sx, sz, tx, tz, maxIter = 45000) {
  const s0 = nearestWalkableCell(cellOf(sx), cellOf(sz), 4);
  const t0 = nearestWalkableCell(cellOf(tx), cellOf(tz), 10);
  if (!s0 || !t0) return null;
  const targetExact = cellWalk(cellOf(tx), cellOf(tz));
  const start = idx(s0[0], s0[1]), goal = idx(t0[0], t0[1]);
  if (start === goal) return [{ x: targetExact ? tx : t0[0] - HALF + 0.5, z: targetExact ? tz : t0[1] - HALF + 0.5 }];
  // Fast path: direct line
  const gx = t0[0] - HALF + 0.5, gz = t0[1] - HALF + 0.5;
  const fx = targetExact ? tx : gx, fz = targetExact ? tz : gz;
  if (clearLine(sx, sz, fx, fz)) return [{ x: fx, z: fz }];

  stampN++;
  if (stampN > 4e9) { seen.fill(0); closedS.fill(0); stampN = 1; }
  const S = stampN;
  let hs = 0;
  const hcost = (i) => {
    const dx = Math.abs((i % GRID) - t0[0]), dz = Math.abs(((i / GRID) | 0) - t0[1]);
    return (dx + dz) + (1.4142 - 2) * Math.min(dx, dz);
  };
  const push = (i) => {
    let k = hs++;
    heap[k] = i;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (fS[heap[p]] <= fS[heap[k]]) break;
      const t = heap[p]; heap[p] = heap[k]; heap[k] = t; k = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    heap[0] = heap[--hs];
    let k = 0;
    for (;;) {
      const l = 2 * k + 1, r = l + 1;
      let m = k;
      if (l < hs && fS[heap[l]] < fS[heap[m]]) m = l;
      if (r < hs && fS[heap[r]] < fS[heap[m]]) m = r;
      if (m === k) break;
      const t = heap[m]; heap[m] = heap[k]; heap[k] = t; k = m;
    }
    return top;
  };
  seen[start] = S; gS[start] = 0; fS[start] = hcost(start); came[start] = -1;
  push(start);
  let bestNode = start, bestH = hcost(start), iter = 0, found = false;
  const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.4142], [1, -1, 1.4142], [-1, 1, 1.4142], [-1, -1, 1.4142]];
  while (hs > 0 && iter++ < maxIter) {
    const cur = pop();
    if (closedS[cur] === S) continue;
    closedS[cur] = S;
    if (cur === goal) { found = true; break; }
    const cx = cur % GRID, cz = (cur / GRID) | 0;
    const hc = fS[cur] - gS[cur];
    if (hc < bestH) { bestH = hc; bestNode = cur; }
    for (const [dx, dz, cost] of DIRS) {
      const nx = cx + dx, nz = cz + dz;
      if (!cellWalk(nx, nz)) continue;
      if (dx && dz && (!cellWalk(cx + dx, cz) || !cellWalk(cx, cz + dz))) continue;
      const ni = idx(nx, nz);
      if (closedS[ni] === S) continue;
      const g = gS[cur] + cost;
      if (seen[ni] !== S || g < gS[ni]) {
        seen[ni] = S; gS[ni] = g; fS[ni] = g + hcost(ni); came[ni] = cur;
        push(ni);
      }
    }
  }
  const end = found ? goal : bestNode;
  const cells = [];
  for (let c = end; c !== -1; c = came[c]) cells.push(c);
  cells.reverse();
  const pts = cells.map((c) => ({ x: (c % GRID) - HALF + 0.5, z: ((c / GRID) | 0) - HALF + 0.5 }));
  if (found && targetExact) pts[pts.length - 1] = { x: tx, z: tz };
  // String pulling
  const out = [];
  let ax = sx, az = sz, i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !clearLine(ax, az, pts[j].x, pts[j].z)) j--;
    out.push(pts[j]);
    ax = pts[j].x; az = pts[j].z;
    i = j + 1;
  }
  return out.length ? out : null;
}

// ---------------------------------------------------------------------------
// Static geometry batcher (merges static scenery into a few draw calls)
// ---------------------------------------------------------------------------
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1);
const _col = new THREE.Color();
class Batcher {
  constructor() { this.parts = new Map(); }
  add(geo, color, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, group = 'solid', jitter = 0.06) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    _e.set(rx, ry, rz);
    _q.setFromEuler(_e);
    _v.set(x, y, z);
    _s.set(sx, sy, sz);
    _m4.compose(_v, _q, _s);
    g.applyMatrix4(_m4);
    _col.set(color);
    if (jitter) _col.offsetHSL(0, 0, (rng() - 0.5) * jitter);
    const key = group + ':' + Math.floor((x + HALF) / 100) + ',' + Math.floor((z + HALF) / 100);
    if (!this.parts.has(key)) this.parts.set(key, { group, list: [] });
    this.parts.get(key).list.push({ g, r: _col.r, gg: _col.g, b: _col.b });
  }
  box(w, h, d, color, x, y, z, ry = 0, group, jitter) { this.add(boxGeo(1, 1, 1), color, x, y, z, 0, ry, 0, w, h, d, group, jitter); }
  boxR(w, h, d, color, x, y, z, rx, ry, rz, group, jitter) { this.add(boxGeo(1, 1, 1), color, x, y, z, rx, ry, rz, w, h, d, group, jitter); }
  cyl(rt, rb, h, seg, color, x, y, z, group, jitter) { this.add(cylGeo(rt, rb, h, seg), color, x, y, z, 0, 0, 0, 1, 1, 1, group, jitter); }
  cone(r, h, seg, color, x, y, z, ry = 0, group, jitter) { this.add(coneGeo(r, h, seg), color, x, y, z, 0, ry, 0, 1, 1, 1, group, jitter); }
  blob(r, color, x, y, z, sx = 1, sy = 1, sz = 1, group, jitter) { this.add(dodecaGeo, color, x, y, z, rng() * 3, rng() * 3, 0, r * sx, r * sy, r * sz, group, jitter); }
  build(scene, materials) {
    for (const { group, list } of this.parts.values()) {
      let n = 0;
      for (const p of list) n += p.g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
      let o = 0;
      for (const p of list) {
        const pa = p.g.attributes.position.array, na = p.g.attributes.normal.array;
        pos.set(pa, o * 3);
        nor.set(na, o * 3);
        const cnt = p.g.attributes.position.count;
        for (let i = 0; i < cnt; i++) { col[(o + i) * 3] = p.r; col[(o + i) * 3 + 1] = p.gg; col[(o + i) * 3 + 2] = p.b; }
        o += cnt;
        p.g.dispose();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, materials[group]);
      mesh.castShadow = group === 'solid';
      mesh.receiveShadow = group === 'solid';
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      scene.add(mesh);
    }
    this.parts.clear();
  }
}
const dodecaGeo = new THREE.DodecahedronGeometry(1, 0);
const icoGeo = new THREE.IcosahedronGeometry(1, 0);

// ---------------------------------------------------------------------------
// Entities & pickable proxies
// ---------------------------------------------------------------------------
const proxyGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
let entSeq = 0;
export function registerEntity(ent) {
  ent.id = ent.id || 'e' + (++entSeq);
  const r = Math.max(0.75, (ent.hitR || ent.radius || 0.6) * 1.3);
  const h = ent.height || 2;
  const proxy = new THREE.Mesh(proxyGeo, proxyMat);
  proxy.scale.set(r, h, r);
  proxy.userData.entity = ent;
  ent.proxy = proxy;
  syncProxy(ent);
  G.scene.add(proxy);
  G.pickables.push(proxy);
  G.entities.push(ent);
  return ent;
}
export function unregisterEntity(ent) {
  ent.removed = true;
  if (ent.proxy) {
    G.scene.remove(ent.proxy);
    const i = G.pickables.indexOf(ent.proxy);
    if (i >= 0) G.pickables.splice(i, 1);
  }
  const j = G.entities.indexOf(ent);
  if (j >= 0) G.entities.splice(j, 1);
}
export function syncProxy(ent) {
  if (!ent.proxy) return;
  ent.proxy.position.set(ent.pos.x, ent.pos.y + ent.proxy.scale.y / 2, ent.pos.z);
}

// ---------------------------------------------------------------------------
// Text sprites & HP bars
// ---------------------------------------------------------------------------
export function makeTextSprite(text, opts = {}) {
  const parts = opts.parts || [{ text, color: opts.color || '#ffff00' }];
  const fs = opts.size || 30;
  const font = `bold ${fs}px "Trebuchet MS", Arial, sans-serif`;
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  ctx.font = font;
  const widths = parts.map((p) => ctx.measureText(p.text).width);
  const tw = widths.reduce((a, b) => a + b, 0);
  const w = Math.ceil(tw) + 14, h = fs + 14;
  cv.width = w; cv.height = h;
  ctx.font = font;
  ctx.textBaseline = 'middle';
  if (opts.bg) {
    ctx.fillStyle = opts.bg;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(1, 1, w - 2, h - 2, 8); else ctx.rect(1, 1, w - 2, h - 2);
    ctx.fill();
  }
  let x = 7;
  parts.forEach((p, i) => {
    ctx.lineWidth = 5; ctx.strokeStyle = '#000';
    ctx.strokeText(p.text, x, h / 2 + 1);
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, x, h / 2 + 1);
    x += widths[i];
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const sm = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: opts.depthTest ?? true, depthWrite: false });
  const s = new THREE.Sprite(sm);
  const k = (opts.worldHeight || 0.34) / h;
  s.scale.set(w * k, h * k, 1);
  s.renderOrder = 5;
  s.userData.dispose = () => { tex.dispose(); sm.dispose(); };
  return s;
}

export function makeHpBar(width = 1.0) {
  const bg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xcc1010, depthTest: false }));
  const fg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x10d010, depthTest: false }));
  bg.scale.set(width, 0.13, 1);
  fg.scale.set(width, 0.13, 1);
  bg.renderOrder = 8; fg.renderOrder = 9;
  const group = new THREE.Group();
  group.add(bg, fg);
  group.visible = false;
  return {
    group,
    set(r) {
      r = clamp(r, 0, 1);
      fg.visible = r > 0.001;
      const rr2 = Math.max(r, 0.001);
      fg.scale.x = width * rr2;
      fg.center.set(0.5 / rr2, 0.5);
    },
  };
}

// ---------------------------------------------------------------------------
// WORLD BUILD
// ---------------------------------------------------------------------------
const B = new Batcher();
const W = {
  waterMats: [], trees: [], rocks: [], spots: [], fires: [], roofs: [], buildingsMap: [], wallsMap: [],
  glowMat: null, lights: [], flames: [], fountain: null, mapCanvas: null, spawnPoints: [], dayLight: 1,
};
export const ENEMY_SPAWNS = [];

export async function buildWorld(scene, progress = () => {}) {
  rng = mulberry32(1337);
  G.world = W;
  W.glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const materials = {
    solid: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    glow: W.glowMat,
    lava: new THREE.MeshBasicMaterial({ vertexColors: true }),
  };
  progress(0.1, 'Shaping the land...');
  await tick();
  buildTerrain(scene);
  progress(0.3, 'Filling the river...');
  await tick();
  buildWater(scene);
  progress(0.4, 'Raising Lumhaven Castle...');
  await tick();
  buildCastle(scene);
  buildChapel(scene);
  buildFarm(scene);
  progress(0.5, 'Planting forests...');
  await tick();
  buildRiverside(scene);
  buildWoods(scene);
  progress(0.6, 'Digging the Dwarven Mine...');
  await tick();
  buildMine(scene);
  buildWest(scene);
  buildAshlands(scene);
  progress(0.7, 'Scattering details...');
  await tick();
  buildDecor();
  B.build(scene, materials);
  progress(0.8, 'Drawing the map...');
  await tick();
  buildMinimap();
  return W;
}
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---- Terrain -----------------------------------------------------------------
function buildTerrain(scene) {
  const geo = new THREE.PlaneGeometry(HALF * 2, HALF * 2, TSEG, TSEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const n = pos.count;
  vertH = new Float32Array(n);
  // PlaneGeometry after rotation: rows go from z=-HALF to +HALF; reindex to (ix + iz*W)
  const W1 = TSEG + 1;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const ix = Math.round((x + HALF) / TSTEP), iz = Math.round((z + HALF) / TSTEP);
    vertH[ix + iz * W1] = h;
  }
  const colors = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = pos.getY(i);
    const hx = heightAt(x + 1.5, z), hz = heightAt(x, z + 1.5);
    const slope = Math.max(Math.abs(hx - h), Math.abs(hz - h)) / 1.5;
    const rgb = terrainColor(x, z, h, slope);
    c.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  terrain.receiveShadow = true;
  terrain.name = 'terrain';
  scene.add(terrain);
  W.terrain = terrain;

  // Walk grid from cell-centre heights
  const ch = new Float32Array(GRID * GRID);
  for (let cz = 0; cz < GRID; cz++) for (let cx = 0; cx < GRID; cx++) ch[idx(cx, cz)] = heightAt(cx - HALF + 0.5, cz - HALF + 0.5);
  W.cellH = ch;
  for (let cz = 0; cz < GRID; cz++) {
    for (let cx = 0; cx < GRID; cx++) {
      const i = idx(cx, cz);
      const x = cx - HALF + 0.5, z = cz - HALF + 0.5;
      let ok = Math.abs(x) < 192 && Math.abs(z) < 192;
      const h = ch[i];
      if (ok && h < WATER_LEVEL + 0.15 && Math.abs(x - riverX(z)) < 12.5) ok = false;
      if (ok && h > 10) ok = false;
      if (ok && cx > 0 && cz > 0 && cx < GRID - 1 && cz < GRID - 1) {
        const m = Math.max(Math.abs(h - ch[i + 1]), Math.abs(h - ch[i - 1]), Math.abs(h - ch[i + GRID]), Math.abs(h - ch[i - GRID]));
        if (m > 1.15) ok = false;
      }
      walk[i] = ok ? 1 : 0;
    }
  }
}

// ---- Water -------------------------------------------------------------------
function makeWaterMaterial() {
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uDeep: { value: new THREE.Color('#1d5d8c') }, uShallow: { value: new THREE.Color('#5fb3d4') }, uLight: { value: 1 },
    }]),
    vertexShader: `
      uniform float uTime;
      varying vec3 vW;
      varying float vWave;
      #include <fog_pars_vertex>
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float w = sin(wp.x * 0.35 + uTime * 1.6) * 0.06 + sin(wp.z * 0.25 - uTime * 1.2) * 0.08;
        wp.y += w;
        vWave = w;
        vW = wp.xyz;
        vec4 mvPosition = viewMatrix * wp;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform float uLight;
      varying vec3 vW;
      varying float vWave;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float n = sin(vW.x * 0.9 + uTime * 1.3 + sin(vW.z * 0.5)) * sin(vW.z * 0.7 - uTime * 1.7);
        float f = 0.5 + 0.5 * n;
        vec3 col = mix(uDeep, uShallow, clamp(f * 0.55 + vWave * 2.5, 0.0, 1.0));
        float spark = pow(max(0.0, sin(vW.x * 2.3 + uTime * 3.0) * sin(vW.z * 2.1 - uTime * 2.4)), 14.0);
        col += vec3(spark) * 0.55;
        col *= uLight;
        gl_FragColor = vec4(col, 0.84);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true,
    fog: true,
    depthWrite: false,
  });
  W.waterMats.push(m);
  return m;
}

function buildWater(scene) {
  const rows = 120;
  const pos = [], ind = [];
  for (let r = 0; r <= rows; r++) {
    const z = -HALF + (r / rows) * HALF * 2;
    const cx = riverX(z);
    for (let c = 0; c <= 4; c++) pos.push(cx - 11 + c * 5.5, WATER_LEVEL, z);
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < 4; c++) {
    const a = r * 5 + c, b = a + 1, d = a + 5, e = d + 1;
    ind.push(a, d, b, b, d, e);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(ind);
  const water = new THREE.Mesh(geo, makeWaterMaterial());
  water.renderOrder = 2;
  scene.add(water);

  // Bridges
  for (const bz of [0, -44]) {
    const cx = riverX(bz);
    const x0 = cx - 12, x1 = cx + 12, y = 0.45;
    for (let x = x0; x <= x1; x += 1.0) B.box(0.95, 0.18, 4.2, '#8a6038', x + 0.5, y - 0.09, bz, 0, 'solid', 0.12);
    for (let x = x0; x <= x1 + 0.1; x += 3) {
      B.box(0.2, 1.1, 0.2, '#5e3e22', x, y + 0.45, bz - 2.05);
      B.box(0.2, 1.1, 0.2, '#5e3e22', x, y + 0.45, bz + 2.05);
      B.box(0.3, 2.6, 0.3, '#4e3420', x, y - 1.3, bz - 1.6);
      B.box(0.3, 2.6, 0.3, '#4e3420', x, y - 1.3, bz + 1.6);
    }
    B.box(x1 - x0, 0.12, 0.12, '#6b4a2a', (x0 + x1) / 2, y + 0.95, bz - 2.05);
    B.box(x1 - x0, 0.12, 0.12, '#6b4a2a', (x0 + x1) / 2, y + 0.95, bz + 2.05);
    decks.push({ x0, x1, z0: bz - 1.9, z1: bz + 1.9, y });
    setRect(x0, bz - 1.6, x1, bz + 1.6, 1);
    W.bridges = (W.bridges || []).concat([{ x0, x1, z0: bz - 2, z1: bz + 2 }]);
  }
  // Docks (west bank)
  for (const dz of [22, -14, 58]) {
    const cx = riverX(dz);
    const x0 = cx - 11, x1 = cx - 4, y = 0.3;
    for (let x = x0; x <= x1; x += 0.9) B.box(0.85, 0.15, 3, '#9a7048', x + 0.45, y - 0.08, dz, 0, 'solid', 0.14);
    for (const px of [x1, x1 - 3]) for (const s of [-1, 1]) B.box(0.25, 2.8, 0.25, '#4e3420', px, y - 1.2, dz + s * 1.4);
    decks.push({ x0, x1: x1 + 0.4, z0: dz - 1.5, z1: dz + 1.5, y });
    setRect(x0, dz - 1.2, x1, dz + 1.2, 1);
    W.docks = (W.docks || []).concat([{ x0, x1, z0: dz - 1.5, z1: dz + 1.5 }]);
  }
  // Reeds, lily pads
  for (let i = 0; i < 160; i++) {
    const z = rr(-180, 180);
    const side = rng() < 0.5 ? -1 : 1;
    const x = riverX(z) + side * rr(7.5, 10);
    const y = heightAt(x, z);
    if (y > 0.5) continue;
    for (let k = 0; k < 3; k++) B.box(0.06, rr(0.8, 1.4), 0.06, '#5a7a2a', x + rr(-0.4, 0.4), Math.max(y, WATER_LEVEL) + 0.5, z + rr(-0.4, 0.4));
    if (rng() < 0.5) B.box(0.12, 0.3, 0.12, '#6a3a1a', x, Math.max(y, WATER_LEVEL) + 1.2, z);
  }
  for (let i = 0; i < 70; i++) {
    const z = rr(-180, 180);
    const x = riverX(z) + rr(-6, 6);
    B.add(cylGeo(0.5, 0.5, 0.04, 7), '#3f7a2a', x, WATER_LEVEL + 0.03, z, 0, rng() * 3, 0, rr(0.6, 1.1), 1, rr(0.6, 1.1));
    if (rng() < 0.3) B.add(sphGeo(0.14, 5, 3), rng() < 0.5 ? '#f0f0f0' : '#f0a0c0', x, WATER_LEVEL + 0.1, z, 0, 0, 0, 1, 0.6, 1, 'glow', 0);
  }
}

// ---- Buildings -----------------------------------------------------------------
/** Axis-aligned building with a door gap. door: 'n'|'s'|'e'|'w' */
function building(cx, cz, w, d, h, wall, roof, door, opts = {}) {
  const y = opts.floorY ?? heightAt(cx, cz);
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  const t = 0.4, dw = 2.0;
  const seg = (ax, az, bx, bz, side) => {
    const len = Math.hypot(bx - ax, bz - az);
    const horiz = az === bz;
    const mid = horiz ? (ax + bx) / 2 : (az + bz) / 2;
    const hasDoor = side === door;
    const pieces = hasDoor ? [[horiz ? ax : az, mid - dw / 2], [mid + dw / 2, horiz ? bx : bz]] : [[horiz ? ax : az, horiz ? bx : bz]];
    for (const [a, b] of pieces) {
      const L = b - a;
      if (L <= 0.05) continue;
      const m2 = (a + b) / 2;
      if (horiz) { B.box(L, h, t, wall, m2, y + h / 2, az, 0, 'solid', 0.05); blockSeg(a, az, b, az, 0.7); }
      else { B.box(t, h, L, wall, ax, y + h / 2, m2, 0, 'solid', 0.05); blockSeg(ax, a, ax, b, 0.7); }
    }
    if (hasDoor) {
      if (horiz) { B.box(dw + 0.4, 0.4, t + 0.05, '#5e3e22', mid, y + 2.4, az); B.box(0.15, 2.3, t + 0.1, '#5e3e22', mid - dw / 2, y + 1.15, az); B.box(0.15, 2.3, t + 0.1, '#5e3e22', mid + dw / 2, y + 1.15, az); }
      else { B.box(t + 0.05, 0.4, dw + 0.4, '#5e3e22', ax, y + 2.4, mid); B.box(t + 0.1, 2.3, 0.15, '#5e3e22', ax, y + 1.15, mid - dw / 2); B.box(t + 0.1, 2.3, 0.15, '#5e3e22', ax, y + 1.15, mid + dw / 2); }
    }
    void len;
  };
  seg(x0, z0, x1, z0, 'n');
  seg(x0, z1, x1, z1, 's');
  seg(x0, z0, x0, z1, 'w');
  seg(x1, z0, x1, z1, 'e');
  // timber frame corners
  for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) B.box(0.5, h + 0.2, 0.5, opts.trim || '#4e3420', px, y + h / 2, pz);
  // floor
  B.box(w - 0.3, 0.1, d - 0.3, opts.floor || '#8a6a48', cx, y + 0.06, cz, 0, 'solid', 0.04);
  // windows (glow at night)
  const win = (x, z, rot) => B.box(rot ? 0.08 : 0.8, 0.7, rot ? 0.8 : 0.08, '#ffd27a', x, y + h * 0.6, z, 0, 'glow', 0);
  if (door !== 'n') win(cx, z0 - 0.22, false); if (door !== 's') win(cx, z1 + 0.22, false);
  if (door !== 'w') win(x0 - 0.22, cz, true); if (door !== 'e') win(x1 + 0.22, cz, true);
  // Roof: separate so it can hide when the player is inside
  const rh = opts.roofH || Math.max(2, Math.min(w, d) * 0.45);
  const roofM = new THREE.Mesh(coneGeo(1, 1, 4), mat(roof));
  roofM.rotation.y = Math.PI / 4;
  roofM.scale.set((w / Math.SQRT2) * 1.18, rh, (d / Math.SQRT2) * 1.18);
  roofM.position.set(cx, y + h + rh / 2, cz);
  roofM.castShadow = true;
  roofM.receiveShadow = true;
  scene_.add(roofM);
  W.roofs.push({ mesh: roofM, x0, x1, z0, z1 });
  W.buildingsMap.push({ x0, z0, x1, z1, color: '#6e5440' });
  if (opts.chimney) { B.box(0.8, rh + 1.6, 0.8, '#6a6a6a', x1 - 1.2, y + h + rh / 2 + 0.6, z0 + 1.2); }
  return { x0, x1, z0, z1, y };
}
let scene_ = null;

function lantern(x, z, hgt = 2.6) {
  const y = heightAt(x, z);
  B.box(0.18, hgt, 0.18, '#2a2a2a', x, y + hgt / 2, z);
  B.box(0.5, 0.08, 0.5, '#2a2a2a', x, y + hgt + 0.02, z);
  B.box(0.34, 0.42, 0.34, '#ffcf6a', x, y + hgt + 0.28, z, 0, 'glow', 0);
  B.cone(0.32, 0.3, 4, '#2a2a2a', x, y + hgt + 0.62, z, Math.PI / 4);
  blockCircle(x, z, 0.3);
}

// ---- Castle -----------------------------------------------------------------
function buildCastle(scene) {
  scene_ = scene;
  const S = 26, wallH = 5.5, th = 1.6, gate = 3.5;
  const stone = '#8f8a80', stoneD = '#77726a';
  const y = 0.3;
  const wallSeg = (ax, az, bx, bz) => {
    const horiz = az === bz;
    const L = horiz ? Math.abs(bx - ax) : Math.abs(bz - az);
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    if (horiz) B.box(L, wallH, th, stone, mx, y + wallH / 2, mz, 0, 'solid', 0.05);
    else B.box(th, wallH, L, stone, mx, y + wallH / 2, mz, 0, 'solid', 0.05);
    // crenellations
    const n = Math.floor(L / 2);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
      B.box(horiz ? 0.9 : th + 0.1, 0.8, horiz ? th + 0.1 : 0.9, stoneD, px, y + wallH + 0.4, pz);
    }
    blockSeg(ax, az, bx, bz, th + 0.4);
    W.wallsMap.push([ax, az, bx, bz]);
  };
  // four sides with gates in the middle
  wallSeg(-S, -S, -gate, -S); wallSeg(gate, -S, S, -S);
  wallSeg(-S, S, -gate, S); wallSeg(gate, S, S, S);
  wallSeg(-S, -S, -S, -gate); wallSeg(-S, gate, -S, S);
  wallSeg(S, -S, S, -gate); wallSeg(S, gate, S, S);
  // gatehouses
  const gates = [[0, -S, true], [0, S, true], [-S, 0, false], [S, 0, false]];
  for (const [gx, gz, horiz] of gates) {
    for (const s of [-1, 1]) {
      const tx = horiz ? gx + s * (gate + 1.2) : gx, tz = horiz ? gz : gz + s * (gate + 1.2);
      B.cyl(1.8, 2.0, 7.5, 8, stone, tx, y + 3.75, tz);
      B.cone(2.3, 2.6, 8, '#4a5a7a', tx, y + 8.8, tz);
      blockCircle(tx, tz, 2.0);
    }
    if (horiz) B.box(gate * 2, 1.4, th + 0.2, stoneD, gx, y + 5.0, gz);
    else B.box(th + 0.2, 1.4, gate * 2, stoneD, gx, y + 5.0, gz);
  }
  // corner towers
  for (const [tx, tz] of [[-S, -S], [S, -S], [-S, S], [S, S]]) {
    B.cyl(3.2, 3.5, 9, 10, stone, tx, y + 4.5, tz);
    B.cyl(3.6, 3.6, 0.6, 10, stoneD, tx, y + 9.2, tz);
    B.cone(3.9, 4.2, 10, '#4a5a7a', tx, y + 11.6, tz);
    B.box(0.12, 2.2, 0.12, '#3a3a3a', tx, y + 14.6, tz);
    B.box(1.4, 0.8, 0.06, tx > 0 ? '#c0302a' : '#d4a017', tx + 0.7, y + 15.2, tz);
    blockCircle(tx, tz, 3.6);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + 0.4; B.box(0.3, 0.6, 0.3, '#ffcf6a', tx + Math.sin(a) * 3.3, y + 6, tz + Math.cos(a) * 3.3, 0, 'glow', 0); }
  }
  // Keep
  building(0, -17, 22, 11, 7, '#9a958a', '#3f4f70', 's', { floorY: y, roofH: 4, trim: '#6a655c', floor: '#6a6258' });
  B.box(1.2, 2.4, 0.1, '#a0302a', -4, y + 4.5, -11.25); B.box(1.2, 2.4, 0.1, '#a0302a', 4, y + 4.5, -11.25);
  // Kitchen
  building(-18, -8, 9, 8, 4, '#b8a888', '#7a3a2a', 'e', { floorY: y, chimney: true });
  // Fountain
  const fx = 0, fz = 4;
  B.cyl(3.1, 3.3, 0.7, 14, '#a8a49a', fx, y + 0.35, fz);
  B.cyl(0.5, 0.6, 2.2, 8, '#a8a49a', fx, y + 1.4, fz);
  B.cyl(1.2, 0.6, 0.4, 10, '#a8a49a', fx, y + 2.5, fz);
  const fw = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 0.1, 18), makeWaterMaterial());
  fw.position.set(fx, y + 0.74, fz);
  scene.add(fw);
  blockCircle(fx, fz, 3.3);
  W.fountain = { x: fx, y: y + 2.7, z: fz };
  // Bank booth
  const bx = -16, bz = 8;
  B.box(1.6, 1.15, 6, '#6a4a2a', bx, y + 0.58, bz);
  B.box(1.8, 0.1, 6.2, '#8a6a3a', bx, y + 1.2, bz);
  for (const s of [-1, 1]) B.box(0.25, 3.2, 0.25, '#4e3420', bx - 0.6, y + 1.6, bz + s * 2.9);
  B.box(2.6, 0.2, 6.8, '#2e4a7a', bx - 0.6, y + 3.25, bz);
  B.box(0.1, 0.8, 3, '#d4a017', bx + 0.75, y + 2.6, bz, 0, 'glow', 0);
  blockRect(bx - 1, bz - 3, bx + 0.6, bz + 3);
  registerEntity({
    kind: 'object', name: 'Bank booth', pos: new THREE.Vector3(bx + 0.8, y, bz), radius: 1.2, hitR: 1.6, height: 2.2, range: 2.4,
    options: () => [
      { label: 'Bank', target: 'Bank booth', color: '#00ffff', fn: () => openBank() },
      { label: 'Trading Post', target: 'Bank booth', color: '#00ffff', fn: () => openShop('tradingpost') },
      { label: 'Examine', target: 'Bank booth', color: '#00ffff', instant: true, fn: () => log('A secure place to store your items, and trade them at fair prices.') },
    ],
  });
  // General store stall
  const sx = 16, sz = 8;
  B.box(1.6, 1.15, 6, '#7a5a32', sx, y + 0.58, sz);
  B.box(1.8, 0.1, 6.2, '#9a7a4a', sx, y + 1.2, sz);
  for (const s of [-1, 1]) B.box(0.25, 3.2, 0.25, '#4e3420', sx + 0.6, y + 1.6, sz + s * 2.9);
  for (let i = 0; i < 6; i++) B.box(2.6, 0.2, 1.1, i % 2 ? '#e8e0d0' : '#b03030', sx + 0.6, y + 3.25, sz - 2.75 + i * 1.1);
  for (let i = 0; i < 5; i++) B.box(0.4, 0.3, 0.4, ['#c0702a', '#8a8a8a', '#3a8ae8', '#d0b040', '#6a4a2a'][i], sx, y + 1.4, sz - 2 + i);
  blockRect(sx - 0.6, sz - 3, sx + 1, sz + 3);
  // Quest board
  const qx = -6, qz = 16;
  B.box(0.2, 2.6, 0.2, '#4e3420', qx - 1.2, y + 1.3, qz); B.box(0.2, 2.6, 0.2, '#4e3420', qx + 1.2, y + 1.3, qz);
  B.box(2.8, 1.6, 0.15, '#7a5a32', qx, y + 1.9, qz);
  for (let i = 0; i < 4; i++) B.box(0.55, 0.65, 0.05, '#efe2bf', qx - 0.95 + i * 0.63, y + 1.9 + (i % 2) * 0.15, qz + 0.1, 0, 'solid', 0.08);
  B.boxR(3.2, 0.12, 0.6, '#5e3e22', qx, y + 2.85, qz, 0.4, 0, 0);
  blockRect(qx - 1.3, qz - 0.2, qx + 1.3, qz + 0.2);
  registerEntity({
    kind: 'object', name: 'Quest Board', pos: new THREE.Vector3(qx, y, qz + 0.6), radius: 1.0, hitR: 1.5, height: 2.6, range: 2.4,
    options: () => [
      { label: 'Read', target: 'Quest Board', color: '#00ffff', fn: () => openQuestBoard() },
      { label: 'Examine', target: 'Quest Board', color: '#00ffff', instant: true, fn: () => log('Notices from folk who need help.') },
    ],
  });
  // Seer tent
  B.cone(2.4, 3.2, 6, '#6a3a8a', -10, y + 1.6, -4);
  B.box(0.1, 0.8, 0.1, '#d4a017', -10, y + 3.4, -4);
  blockCircle(-10, -4, 2.2);
  // Training dummies
  for (const [dx, dz] of [[15, 17], [15, 13], [19, 15]]) {
    B.box(0.2, 1.8, 0.2, '#6b4a2a', dx, y + 0.9, dz);
    B.box(0.6, 0.8, 0.4, '#c8b080', dx, y + 1.5, dz);
    B.box(1.2, 0.15, 0.15, '#6b4a2a', dx, y + 1.6, dz);
    B.box(0.35, 0.35, 0.35, '#c8b080', dx, y + 2.1, dz);
    blockCircle(dx, dz, 0.4);
  }
  // Lanterns, banners, planters
  for (const [lx, lz] of [[-8, -2], [8, -2], [-8, 10], [8, 10], [-20, 20], [20, 20], [-20, -20], [20, -20], [4, 24], [-4, 24]]) lantern(lx, lz);
  for (const [px, pz] of [[-22, 14], [22, -14], [-12, 22], [12, 22]]) {
    B.box(1.6, 0.6, 1.6, '#7a7266', px, y + 0.3, pz);
    for (let k = 0; k < 5; k++) B.blob(0.35, ['#d03050', '#f0d040', '#a050d0', '#f08030'][k % 4], px + rr(-0.5, 0.5), y + 0.75, pz + rr(-0.5, 0.5));
    blockCircle(px, pz, 0.8);
  }
  // Castle light at night
  addPointLight(0, y + 5, 4, '#ffd8a0', 0.0, 26, 'night');
  addPointLight(fx, y + 2, fz, '#7fd0ff', 0.0, 9, 'night');

  // NPCs
  addNPC('banker', 'Banker Osric', -17.6, 8, { tunic: '#2e4a7a', legs: '#2a2a2a', hair: '#d0d0d0' }, { wander: 0, extra: [{ label: 'Bank', fn: () => openBank() }, { label: 'Trade', fn: () => openShop('tradingpost') }], face: Math.PI / 2 });
  addNPC('shopkeeper', 'Shopkeeper Edda', 17.8, 8, { tunic: '#8a3a2a', legs: '#4a3a28', hair: '#a0602a' }, { wander: 0, extra: [{ label: 'Trade', fn: () => openShop('general') }], face: -Math.PI / 2 });
  addNPC('reyna', 'Captain Reyna', 11, 15, { tunic: '#8a1a1a', legs: '#3a3a3a', hair: '#1a1a1a', gear: { body: 'steel_platebody', legs: 'steel_platelegs', weapon: 'steel_sword', shield: 'steel_kiteshield', cape: 'adventurer_cape' }, capeColor: '#8a1a1a' }, { wander: 2, extra: [{ label: 'Trade', fn: () => openShop('armoury') }] });
  addNPC('seer', 'Seer Mirela', -7.5, -3, { tunic: '#5a2a7a', legs: '#3a1a4a', hair: '#e8e8e8', gear: { head: 'wizard_hat' } }, { wander: 1.2 });
  addNPC('cook', 'Cook Hestia', -19, -7, { tunic: '#f0f0f0', legs: '#6a6a6a', hair: '#8a4a1a' }, { wander: 1.5 });
  addNPC('tutor_tip', 'Lumhaven Guide', 3, 21, { tunic: '#2a7a3a', legs: '#4a3a28', hair: '#d4a017' }, { wander: 2 });
  addNPC('guard', 'Castle Guard', 6, 29.5, { tunic: '#2e4a7a', legs: '#2a2a2a', gear: { head: 'iron_med_helm', body: 'iron_platebody', legs: 'iron_platelegs', weapon: 'iron_sword', shield: 'iron_kiteshield' } }, { wander: 1 });
  addNPC('guard', 'Castle Guard', -29.5, -6, { tunic: '#2e4a7a', legs: '#2a2a2a', gear: { head: 'iron_med_helm', body: 'iron_platebody', legs: 'iron_platelegs', weapon: 'iron_sword', shield: 'iron_kiteshield' } }, { wander: 1 });
  addNPC('guard', 'Castle Guard', 29.5, 6, { tunic: '#2e4a7a', legs: '#2a2a2a', gear: { head: 'iron_med_helm', body: 'iron_platebody', legs: 'iron_platelegs', weapon: 'iron_sword', shield: 'iron_kiteshield' } }, { wander: 1 });

  // Kitchen range
  const rx = -20.5, rz = -10.5;
  B.box(2.2, 1.0, 1.1, '#3a3a3a', rx, y + 0.5, rz);
  B.box(1.6, 0.35, 0.05, '#ff7a20', rx, y + 0.45, rz + 0.57, 0, 'lava', 0);
  B.box(0.5, 1.8, 0.5, '#4a4a4a', rx - 0.7, y + 1.9, rz - 0.2);
  blockRect(rx - 1.1, rz - 0.55, rx + 1.1, rz + 0.55);
  addFireEntity(rx, rz + 0.6, true);
}

// ---- Chapel & graveyard --------------------------------------------------------
function buildChapel(scene) {
  const cx = 34, cz = 52;
  const b = building(cx, cz, 12, 14, 6, '#c8c0b0', '#5a4a6a', 'n', { roofH: 4.5, floor: '#9a9488' });
  B.box(3, 9, 3, '#c8c0b0', cx, b.y + 4.5, b.z0 + 1.5);
  B.cone(2.4, 3.5, 4, '#5a4a6a', cx, b.y + 10.7, b.z0 + 1.5, Math.PI / 4);
  B.box(0.2, 1.4, 0.2, '#d4a017', cx, b.y + 13.0, b.z0 + 1.5); B.box(0.8, 0.2, 0.2, '#d4a017', cx, b.y + 13.2, b.z0 + 1.5);
  blockRect(cx - 1.5, b.z0, cx + 1.5, b.z0 + 3);
  // Altar
  const ax = cx, az = cz + 4.5;
  B.box(3, 1.1, 1.3, '#d8d4cc', ax, b.y + 0.55, az);
  B.box(3.1, 0.06, 1.4, '#f0f0f0', ax, b.y + 1.13, az);
  B.box(0.12, 0.5, 0.12, '#fff8e0', ax - 1.1, b.y + 1.4, az, 0, 'glow', 0);
  B.box(0.12, 0.5, 0.12, '#fff8e0', ax + 1.1, b.y + 1.4, az, 0, 'glow', 0);
  B.box(0.15, 0.9, 0.15, '#d4a017', ax, b.y + 1.6, az); B.box(0.6, 0.15, 0.15, '#d4a017', ax, b.y + 1.8, az);
  blockRect(ax - 1.5, az - 0.6, ax + 1.5, az + 0.6);
  registerEntity({
    kind: 'object', name: 'Altar', pos: new THREE.Vector3(ax, b.y, az - 1.1), radius: 1.2, hitR: 1.6, height: 1.8, range: 2.2,
    options: () => [
      { label: 'Pray-at', target: 'Altar', color: '#00ffff', fn: () => prayAtAltar() },
      { label: 'Examine', target: 'Altar', color: '#00ffff', instant: true, fn: () => log('An altar to Saradin. Praying here restores prayer points.') },
    ],
  });
  for (let i = 0; i < 4; i++) { B.box(2.2, 0.5, 0.5, '#7a5a32', cx - 2.2, b.y + 0.25, cz - 3 + i * 1.6); B.box(2.2, 0.5, 0.5, '#7a5a32', cx + 2.2, b.y + 0.25, cz - 3 + i * 1.6); }
  addNPC('aldous', 'Father Aldous', cx, cz + 2.6, { tunic: '#f0f0f0', legs: '#f0f0f0', hair: '#c0c0c0' }, { wander: 1.5 });

  // Graveyard
  const gx0 = 44, gx1 = 60, gz0 = 42, gz1 = 66;
  fence(gx0, gz0, gx1, gz0, '#3a3a3a', { gapAt: 52 });
  fence(gx0, gz1, gx1, gz1, '#3a3a3a');
  fence(gx0, gz0, gx0, gz1, '#3a3a3a');
  fence(gx1, gz0, gx1, gz1, '#3a3a3a');
  for (let i = 0; i < 16; i++) {
    const tx = gx0 + 2 + (i % 4) * 3.6 + rr(-0.3, 0.3), tz = gz0 + 3 + Math.floor(i / 4) * 4.5;
    if (Math.abs(tx - 52) < 2 && tz > 57) continue;
    const ty = heightAt(tx, tz);
    if (rng() < 0.5) { B.box(0.9, 1.1, 0.25, '#8a8a88', tx, ty + 0.55, tz, rr(-0.15, 0.15)); B.cyl(0.45, 0.45, 0.25, 8, '#8a8a88', tx, ty + 1.1, tz); }
    else { B.box(0.2, 1.4, 0.2, '#7a7a78', tx, ty + 0.7, tz); B.box(0.8, 0.2, 0.2, '#7a7a78', tx, ty + 1.0, tz); }
    B.box(0.9, 0.08, 1.8, '#4a3a28', tx, ty + 0.04, tz + 1.1);
    blockCircle(tx, tz, 0.4);
  }
  const ox = 52, oz = 61;
  const oy = heightAt(ox, oz);
  B.box(1.1, 0.6, 2.4, '#4a2e1a', ox, oy + 0.3, oz);
  B.box(1.2, 0.12, 2.5, '#5e3e22', ox + 0.2, oy + 0.66, oz, 0.05);
  blockRect(ox - 0.6, oz - 1.2, ox + 0.6, oz + 1.2);
  registerEntity({
    kind: 'object', name: 'Coffin', pos: new THREE.Vector3(ox, oy, oz), radius: 1.0, hitR: 1.4, height: 1.2, range: 2.4,
    options: () => [
      { label: 'Search', target: 'Coffin', color: '#00ffff', fn: () => coffinAction() },
      { label: 'Examine', target: 'Coffin', color: '#00ffff', instant: true, fn: () => log('An old wooden coffin.') },
    ],
  });
  addNPC('ghost', 'Restless spirit', 50, 59, { build: 'ghost', tunic: '#bfe8ff', legs: '#bfe8ff', skin: '#d8f4ff', hair: null }, { wander: 1.2, anim: 'float' });
}

function fence(x0, z0, x1, z1, color = '#7a5a32', opts = {}) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 2));
  const ang = Math.atan2(x1 - x0, z1 - z0);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    if (opts.gapAt !== undefined && Math.abs((z0 === z1 ? x : z) - opts.gapAt) < 1.6) continue;
    const y = heightAt(x, z);
    B.box(0.18, 1.2, 0.18, color, x, y + 0.6, z);
    if (i < n) {
      const xm = x0 + (x1 - x0) * (t + 0.5 / n), zm = z0 + (z1 - z0) * (t + 0.5 / n);
      if (opts.gapAt !== undefined && Math.abs((z0 === z1 ? xm : zm) - opts.gapAt) < 1.6) continue;
      const ym = heightAt(xm, zm);
      B.boxR(0.08, 0.12, len / n, color, xm, ym + 0.85, zm, 0, ang, 0);
      B.boxR(0.08, 0.12, len / n, color, xm, ym + 0.45, zm, 0, ang, 0);
    }
  }
  // block, leaving the gap open
  const steps = Math.ceil(len / 0.35);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    if (opts.gapAt !== undefined && Math.abs((z0 === z1 ? x : z) - opts.gapAt) < 1.6) continue;
    blockCircle(x, z, 0.25);
  }
}

// ---- Farm -----------------------------------------------------------------------
function buildFarm(scene) {
  // Chicken coop
  fence(-46, 16, -34, 16); fence(-46, 28, -34, 28); fence(-46, 16, -46, 28); fence(-34, 16, -34, 28, '#7a5a32', { gapAt: 22 });
  const hy = heightAt(-43, 26);
  B.box(3, 1.6, 2, '#a0603a', -43, hy + 0.8, 26.5);
  B.cone(2.3, 1.2, 4, '#7a3a2a', -43, hy + 2.2, 26.5, Math.PI / 4);
  B.cyl(0.7, 0.5, 0.3, 8, '#c8a84a', -40, hy + 0.15, 26.2);
  for (let i = 0; i < 3; i++) B.add(sphGeo(0.12, 5, 4), '#f4ecd8', -40 + rr(-0.3, 0.3), hy + 0.35, 26.2 + rr(-0.3, 0.3), 0, 0, 0, 1, 1.3, 1);
  blockRect(-44.5, 25.5, -41.5, 27.5);
  registerEntity({
    kind: 'object', name: 'Hen nest', pos: new THREE.Vector3(-40, hy, 26.2), radius: 0.6, hitR: 1.0, height: 0.8, range: 1.8,
    options: () => [
      { label: 'Take-egg', target: 'Hen nest', color: '#00ffff', fn: () => farmAction('nest') },
      { label: 'Examine', target: 'Hen nest', color: '#00ffff', instant: true, fn: () => log('Hens lay their eggs here.') },
    ],
  });
  // Cow pen
  fence(-74, 34, -52, 34, '#7a5a32', { gapAt: -63 }); fence(-74, 52, -52, 52); fence(-74, 34, -74, 52); fence(-52, 34, -52, 52);
  B.box(2.4, 0.5, 0.9, '#6a5a3a', -70, heightAt(-70, 49) + 0.25, 49);
  blockRect(-71.2, 48.5, -68.8, 49.5);
  addNPC('dairycow', 'Dairy cow', -58, 46, null, { creature: 'cow', creatureColor: '#e8d8c0', wander: 4, extra: [{ label: 'Milk', fn: () => farmAction('milk') }], noTalk: true, examine: 'Bessie looks happy to be milked.' });
  // Wheat field
  for (let i = 0; i < 360; i++) {
    const x = rr(-77.5, -62.5), z = rr(12.5, 27.5);
    const y = heightAt(x, z);
    B.box(0.07, rr(0.8, 1.1), 0.07, '#c9a94e', x, y + 0.45, z, 0, 'solid', 0.15);
    B.box(0.12, 0.22, 0.12, '#e0c060', x, y + 1.0, z, 0, 'solid', 0.1);
  }
  for (const [wx, wz] of [[-74, 16], [-70, 23], [-65, 18]]) {
    registerEntity({
      kind: 'object', name: 'Wheat', pos: new THREE.Vector3(wx, heightAt(wx, wz), wz), radius: 0.8, hitR: 1.6, height: 1.2, range: 2.0,
      options: () => [
        { label: 'Pick', target: 'Wheat', color: '#00ffff', fn: () => farmAction('wheat') },
        { label: 'Examine', target: 'Wheat', color: '#00ffff', instant: true, fn: () => log('Ripe wheat, ready for the millstone.') },
      ],
    });
  }
  // Millstone shelter
  const mx = -56, mz = 14, my = heightAt(mx, mz);
  B.cyl(1.4, 1.4, 0.5, 10, '#9a968a', mx, my + 0.6, mz);
  B.cyl(1.5, 1.6, 0.4, 10, '#7a766a', mx, my + 0.2, mz);
  B.box(0.15, 1.2, 0.15, '#6b4a2a', mx, my + 1.3, mz);
  for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) B.box(0.25, 3, 0.25, '#5e3e22', mx + px, my + 1.5, mz + pz);
  B.cone(3.3, 1.5, 4, '#7a3a2a', mx, my + 3.7, mz, Math.PI / 4);
  blockCircle(mx, mz, 1.6);
  registerEntity({
    kind: 'object', name: 'Millstone', pos: new THREE.Vector3(mx, my, mz), radius: 1.5, hitR: 1.8, height: 1.5, range: 2.6,
    options: () => [
      { label: 'Grind', target: 'Millstone', color: '#00ffff', fn: () => farmAction('mill') },
      { label: 'Examine', target: 'Millstone', color: '#00ffff', instant: true, fn: () => log('Grinds wheat into flour.') },
    ],
  });
  building(-40, 44, 8, 7, 3.5, '#d8c8a0', '#7a3a2a', 'w', { chimney: true });
  for (let i = 0; i < 6; i++) B.box(0.6, 0.6, 0.6, '#c8a84a', -48 + (i % 3) * 0.7, heightAt(-48, 38) + 0.3 + Math.floor(i / 3) * 0.6, 38);
  addNPC('farmer', 'Farmer Giles', -48, 30, { tunic: '#6a8a3a', legs: '#4a5a8a', hair: '#8a6a3a', beard: '#8a6a3a' }, { wander: 3 });
  ENEMY_SPAWNS.push(...[[-42, 19], [-38, 24], [-44, 22], [-37, 18], [-40, 21], [-43, 17]].map(([x, z]) => ({ type: 'chicken', x, z })));
  ENEMY_SPAWNS.push(...[[-70, 38], [-64, 44], [-56, 38], [-68, 48], [-60, 50]].map(([x, z]) => ({ type: 'cow', x, z })));
}

// ---- River side: fishing spots, fire, fisherman -------------------------------------
function buildRiverside() {
  const spots = [['net', 26], ['net', 33], ['bait', -10], ['bait', -19], ['cage', 54], ['cage', 63]];
  for (const [kind, z] of spots) addFishSpot(kind, riverX(z) - 6, z);
  // East bank harpoon/cage spot too
  addFishSpot('cage', riverX(84) + 6, 84);
  addFishSpot('net', riverX(-70) - 6, -70);
  const fx = riverX(17) - 14, fz = 17;
  addFireEntity(fx, fz, false);
  addNPC('fisher', 'Old Pike', riverX(22) - 12.5, 24.5, { tunic: '#3a5a7a', legs: '#4a3a28', hair: '#d0d0d0', beard: '#d0d0d0' }, { wander: 1.5 });
  addPointLight(fx, heightAt(fx, fz) + 1.5, fz, '#ff9a40', 1.2, 14, 'fire');
}

function addFishSpot(kind, x, z) {
  const g = new THREE.Group();
  g.position.set(x, WATER_LEVEL + 0.06, z);
  const rings = [];
  for (let i = 0; i < 2; i++) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 18), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    g.add(ring);
    rings.push(ring);
  }
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 16), new THREE.MeshBasicMaterial({ color: kind === 'cage' ? 0x9ad0ff : 0xbff0ff, transparent: true, opacity: 0.25, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2;
  g.add(glow);
  scene_.add(g);
  const opts = {
    net: [['Net', 'net']],
    bait: [['Bait', 'bait']],
    cage: [['Cage', 'cage'], ['Harpoon', 'harpoon']],
  }[kind];
  const ent = {
    kind: 'fishspot', spotType: kind, name: 'Fishing spot', pos: new THREE.Vector3(x, WATER_LEVEL, z), radius: 0.9, hitR: 1.3, height: 1.2, range: 4.2,
    group: g, rings, glow, phase: rng() * 5, minimap: '#59c6ff',
    options: () => [
      ...opts.map(([label, method]) => ({ label, target: 'Fishing spot', color: '#00ffff', fn: () => startFish(ent, method) })),
      { label: 'Examine', target: 'Fishing spot', color: '#00ffff', instant: true, fn: () => log(kind === 'net' ? 'Small fish are swimming here. (Net — level 1)' : kind === 'bait' ? 'Trout and salmon jump here. (Bait — level 20+)' : 'Lobsters and swordfish lurk here. (Cage 40 / Harpoon 50)') },
    ],
  };
  registerEntity(ent);
  W.spots.push(ent);
}

function addFireEntity(x, z, isRange) {
  const y = heightAt(x, z);
  if (!isRange) {
    for (let i = 0; i < 4; i++) B.boxR(0.18, 0.18, 1.1, '#5e3e22', x, y + 0.12, z, 0, i * Math.PI / 4, 0);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; B.blob(0.22, '#6a6a6a', x + Math.sin(a) * 0.8, y + 0.1, z + Math.cos(a) * 0.8); }
    const flames = [];
    const fm = new THREE.MeshBasicMaterial({ color: 0xff8a20, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const fm2 = new THREE.MeshBasicMaterial({ color: 0xffe060, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(coneGeo(0.32 - i * 0.07, 0.9 - i * 0.15, 5), i === 2 ? fm2 : fm);
      f.position.set(x + (i - 1) * 0.12, y + 0.55, z + (i % 2) * 0.1);
      scene_.add(f);
      flames.push(f);
    }
    W.flames.push({ flames, x, y, z, phase: rng() * 6 });
    blockCircle(x, z, 0.7);
  }
  const ent = {
    kind: 'fire', isRange, name: isRange ? 'Range' : 'Fire', pos: new THREE.Vector3(x, y, z), radius: 0.8, hitR: 1.2, height: 1.4, range: 2.2,
    options: () => [
      { label: 'Cook-at', target: isRange ? 'Range' : 'Fire', color: '#00ffff', fn: () => startCook(ent) },
      { label: 'Examine', target: isRange ? 'Range' : 'Fire', color: '#00ffff', instant: true, fn: () => log(isRange ? 'A cooking range. Burns less food than a fire.' : 'A hot fire, perfect for cooking.') },
    ],
  };
  registerEntity(ent);
  W.fires.push(ent);
  return ent;
}

function addPointLight(x, y, z, color, intensity, distance, kind) {
  const l = new THREE.PointLight(color, intensity, distance, 1.6);
  l.position.set(x, y, z);
  l.userData.base = intensity;
  l.userData.kind = kind;
  scene_.add(l);
  W.lights.push(l);
  return l;
}

// ---- Woods (trees) ------------------------------------------------------------------
const treeAssets = {};
function treeParts(type) {
  if (treeAssets[type]) return treeAssets[type];
  const a = {};
  const trunkM = (c) => mat(c);
  if (type === 'tree') {
    a.trunk = [[cylGeo(0.18, 0.28, 2.2, 6), trunkM('#6b4a2a'), 0, 1.1, 0]];
    a.leaves = [[dodecaGeo, mat('#4f8a32'), 0, 2.7, 0, 1.3], [dodecaGeo, mat('#5a9a3a'), 0.5, 3.4, 0.2, 0.95]];
  } else if (type === 'oak') {
    a.trunk = [[cylGeo(0.3, 0.45, 2.4, 7), trunkM('#5e4026'), 0, 1.2, 0]];
    a.leaves = [[dodecaGeo, mat('#3f7a2c'), 0, 3.1, 0, 1.6], [dodecaGeo, mat('#4a8634'), 1.0, 3.0, 0.3, 1.2], [dodecaGeo, mat('#467f30'), -0.8, 3.3, -0.4, 1.2], [dodecaGeo, mat('#4a8634'), 0.1, 4.0, 0.1, 1.0]];
  } else if (type === 'willow') {
    a.trunk = [[cylGeo(0.25, 0.38, 2.8, 7), trunkM('#5a4a30'), 0, 1.4, 0]];
    a.leaves = [[dodecaGeo, mat('#8bb04a'), 0, 3.4, 0, 1.7]];
    for (let i = 0; i < 9; i++) { const ang = i / 9 * Math.PI * 2; a.leaves.push([boxGeo(0.16, 2.0, 0.16), mat('#9cc058'), Math.sin(ang) * 1.45, 2.4, Math.cos(ang) * 1.45, 1]); }
  } else if (type === 'maple') {
    a.trunk = [[cylGeo(0.25, 0.36, 2.5, 6), trunkM('#6a4428'), 0, 1.25, 0]];
    a.leaves = [[coneGeo(1.7, 2.3, 7), mat('#d0602a'), 0, 3.2, 0, 1], [coneGeo(1.25, 1.7, 7), mat('#e07a30'), 0, 4.3, 0, 1], [dodecaGeo, mat('#c8502a'), 0, 2.6, 0, 1.2]];
  } else if (type === 'yew') {
    a.trunk = [[cylGeo(0.42, 0.6, 2.8, 8), trunkM('#4a2e1a'), 0, 1.4, 0]];
    a.leaves = [[coneGeo(2.4, 2.2, 8), mat('#2c4f2a'), 0, 3.0, 0, 1], [coneGeo(1.9, 2.0, 8), mat('#335a30'), 0, 4.1, 0, 1], [coneGeo(1.35, 1.8, 8), mat('#3a6435'), 0, 5.1, 0, 1]];
  }
  a.stump = [cylGeo(0.3, 0.42, 0.45, 7), mat('#5e4026')];
  treeAssets[type] = a;
  return a;
}

function addTree(type, x, z) {
  const def = TREE_DEFS[type];
  if (!def) return;
  const y = heightAt(x, z);
  const a = treeParts(type);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rng() * Math.PI * 2;
  const sc = def.scale * rr(0.9, 1.12);
  g.scale.setScalar(sc);
  const standing = new THREE.Group();
  g.add(standing);
  for (const [geo, m, px, py, pz] of a.trunk) { const t = new THREE.Mesh(geo, m); t.position.set(px, py, pz); t.castShadow = true; standing.add(t); }
  const canopy = new THREE.Group();
  standing.add(canopy);
  for (const [geo, m, px, py, pz, s] of a.leaves) {
    const l = new THREE.Mesh(geo, m);
    l.position.set(px, py, pz);
    l.scale.setScalar(s);
    l.rotation.set(rng() * 2, rng() * 2, 0);
    if (geo.type === 'BoxGeometry') l.rotation.set(0, 0, 0);
    l.castShadow = true;
    canopy.add(l);
  }
  const stump = new THREE.Mesh(a.stump[0], a.stump[1]);
  stump.position.y = 0.22;
  stump.visible = false;
  g.add(stump);
  scene_.add(g);
  const ent = {
    kind: 'tree', type, def, name: def.name, pos: new THREE.Vector3(x, y, z), radius: def.r * sc, hitR: def.r * sc + 0.3, height: 4 * sc, range: def.r * sc + 1.2,
    group: g, standing, canopy, stump, depleted: false, respawnAt: 0, fall: -1, grow: -1, sway: rng() * 6, minimap: '#2ecc40',
    options: () => ent.depleted
      ? [{ label: 'Examine', target: 'Tree stump', color: '#00ffff', instant: true, fn: () => log('This tree has been cut down.') }]
      : [
        { label: 'Chop down', target: def.name, color: '#00ffff', fn: () => startChop(ent) },
        { label: 'Examine', target: def.name, color: '#00ffff', instant: true, fn: () => log(`${def.examine} (Woodcutting level ${def.level})`) },
      ],
  };
  blockCircle(x, z, Math.max(0.5, def.r * sc * 0.7));
  registerEntity(ent);
  G.resources.push(ent);
  W.trees.push(ent);
}

function buildWoods() {
  const reg = [[42, -16], [46, 12], [50, -26], [55, 20], [48, 32], [60, -14], [40, 24], [57, -36], [44, -34], [64, 28], [36, -22], [66, -26], [-14, 40], [-22, 48], [12, 62], [-8, -40], [12, -42]];
  reg.forEach(([x, z]) => addTree('tree', x, z));
  [[72, 10], [72, -12], [77, 24], [69, -30], [80, -20], [74, 38], [82, 8], [66, 42]].forEach(([x, z]) => addTree('oak', x, z));
  for (const [z, side] of [[12, -1], [-22, -1], [-34, -1], [40, -1], [47, -1], [-8, 1], [28, 1]]) addTree('willow', riverX(z) + side * 12.2, z);
  [[122, -20], [128, -8], [126, 14], [134, 24], [120, 32], [138, -26], [132, 6]].forEach(([x, z]) => addTree('maple', x, z));
  [[156, -14], [164, 4], [158, 22], [168, -26], [150, 36]].forEach(([x, z]) => addTree('yew', x, z));
  // Hermit hut
  building(140, -40, 6, 5, 3, '#8a6a48', '#5a6a3a', 'w');
  addNPC('bram', 'Hermit Bram', 136, -40, { tunic: '#6a5a3a', legs: '#5a4a2a', hair: '#9a9a9a', beard: '#b0b0b0' }, { wander: 1.5 });
}

// ---- Mine ------------------------------------------------------------------------------
function addRock(type, x, z) {
  const def = ROCK_DEFS[type];
  const y = heightAt(x, z);
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rng() * 6;
  const body = new THREE.Mesh(dodecaGeo, mat('#7a7468'));
  body.scale.set(1.05, 0.75, 0.95);
  body.position.y = 0.45;
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);
  const veins = new THREE.Group();
  const vm = def.glow ? mat(def.color, { emissive: new THREE.Color(def.color).multiplyScalar(0.25) }) : mat(def.color);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rng() * 0.5;
    const v = new THREE.Mesh(icoGeo, vm);
    v.scale.setScalar(rr(0.12, 0.2));
    v.position.set(Math.sin(a) * 0.82, 0.35 + rng() * 0.45, Math.cos(a) * 0.72);
    veins.add(v);
  }
  g.add(veins);
  scene_.add(g);
  const ent = {
    kind: 'rock', type, def, name: def.name, pos: new THREE.Vector3(x, y, z), radius: 0.9, hitR: 1.2, height: 1.4, range: 2.1,
    group: g, body, veins, depleted: false, respawnAt: 0, minimap: def.mapColor,
    options: () => ent.depleted
      ? [{ label: 'Examine', target: 'Rocks', color: '#00ffff', instant: true, fn: () => log('There is currently no ore available in this rock.') }]
      : [
        { label: 'Mine', target: def.name, color: '#00ffff', fn: () => startMine(ent) },
        { label: 'Prospect', target: def.name, color: '#00ffff', instant: true, fn: () => prospect(ent) },
      ],
  };
  blockCircle(x, z, 0.8);
  registerEntity(ent);
  G.resources.push(ent);
  W.rocks.push(ent);
}

function buildMine() {
  // Blacksmith
  const b = building(24, -80, 12, 10, 5, '#8a7a6a', '#4a4a4a', 'w', { roofH: 3, chimney: true, floor: '#5a5450' });
  const fx = 27.5, fz = -83;
  B.box(2.4, 2.4, 2.0, '#5a5048', fx, b.y + 1.2, fz);
  B.box(1.2, 0.9, 0.1, '#ff6a10', fx, b.y + 0.9, fz + 1.02, 0, 'lava', 0);
  B.box(1.0, 4.5, 1.0, '#4a4440', fx, b.y + 4.4, fz - 0.4);
  blockRect(fx - 1.2, fz - 1.0, fx + 1.2, fz + 1.0);
  registerEntity({
    kind: 'object', name: 'Furnace', pos: new THREE.Vector3(fx, b.y, fz + 1.5), radius: 1.2, hitR: 1.5, height: 2.4, range: 2.3,
    options: () => [
      { label: 'Smelt', target: 'Furnace', color: '#00ffff', fn: () => openFurnace() },
      { label: 'Examine', target: 'Furnace', color: '#00ffff', instant: true, fn: () => log('A red hot furnace for smelting ore into bars.') },
    ],
  });
  addPointLight(fx, b.y + 1.4, fz + 1.6, '#ff7a2a', 1.6, 12, 'fire');
  const ax = 23.5, az = -77.5;
  B.box(0.7, 0.6, 0.7, '#4a3a2a', ax, b.y + 0.3, az);
  B.box(0.5, 0.35, 1.3, '#3a3a40', ax, b.y + 0.78, az);
  B.cone(0.22, 0.5, 4, '#3a3a40', ax, b.y + 0.82, az + 0.85, 0);
  blockRect(ax - 0.4, az - 0.7, ax + 0.4, az + 0.7);
  registerEntity({
    kind: 'object', name: 'Anvil', pos: new THREE.Vector3(ax, b.y, az), radius: 0.8, hitR: 1.2, height: 1.2, range: 2.0,
    options: () => [
      { label: 'Smith', target: 'Anvil', color: '#00ffff', fn: () => openAnvil() },
      { label: 'Examine', target: 'Anvil', color: '#00ffff', instant: true, fn: () => log('Used to forge bars into weapons and armour.') },
    ],
  });
  addNPC('smith', 'Thrain the Smith', 21.5, -82.5, { build: 'dwarf', tunic: '#6a4a2a', legs: '#4a4a4a', hair: '#c0602a', beard: '#c0602a', scale: 0.82, gear: { body: 'iron_platebody' } }, { wander: 1.2 });
  // Rocks
  const R = {
    copper: [[-6, -98], [-3, -103], [-10, -104], [2, -97], [-13, -99]],
    tin: [[16, -98], [20, -102], [13, -104], [23, -96], [18, -108]],
    iron: [[-10, -118], [-5, -122], [-14, -124], [0, -116]],
    coal: [[16, -118], [21, -122], [14, -127], [25, -116]],
    gold: [[-8, -138], [-2, -142], [-12, -144]],
    mithril: [[14, -140], [20, -144], [10, -146]],
    adamant: [[4, -157], [12, -159]],
  };
  for (const [type, list] of Object.entries(R)) list.forEach(([x, z]) => addRock(type, x, z));
  // Rails & carts
  for (let z = -92; z > -165; z -= 1.2) {
    const x = 4 + Math.sin(z * 0.05) * 1.5;
    const y = heightAt(x, z);
    B.box(1.6, 0.1, 0.25, '#5e3e22', x, y + 0.05, z);
  }
  for (let z = -92; z > -165; z -= 3) {
    const x = 4 + Math.sin(z * 0.05) * 1.5;
    const y = heightAt(x, z);
    B.box(0.08, 0.08, 3, '#6a6a6a', x - 0.55, y + 0.13, z - 1.5);
    B.box(0.08, 0.08, 3, '#6a6a6a', x + 0.55, y + 0.13, z - 1.5);
  }
  for (const cz of [-110, -133, -152]) {
    const cx = 4 + Math.sin(cz * 0.05) * 1.5, cy = heightAt(cx, cz);
    B.box(1.3, 0.7, 1.8, '#5a4a3a', cx, cy + 0.65, cz);
    B.box(1.1, 0.3, 1.6, '#3a3a3a', cx, cy + 1.05, cz);
    for (const [wx, wz] of [[-0.65, -0.6], [0.65, -0.6], [-0.65, 0.6], [0.65, 0.6]]) B.add(cylGeo(0.25, 0.25, 0.1, 8), '#2a2a2a', cx + wx, cy + 0.3, cz + wz, 0, 0, Math.PI / 2);
    blockRect(cx - 0.7, cz - 1, cx + 0.7, cz + 1);
  }
  // Timber supports and lanterns
  for (const [tx, tz] of [[-18, -110], [30, -110], [-20, -135], [32, -135], [-6, -164], [20, -164]]) {
    const y = heightAt(tx, tz);
    B.box(0.4, 4, 0.4, '#5e3e22', tx - 1.5, y + 2, tz); B.box(0.4, 4, 0.4, '#5e3e22', tx + 1.5, y + 2, tz); B.box(3.6, 0.4, 0.5, '#5e3e22', tx, y + 4, tz);
    B.box(0.3, 0.4, 0.3, '#ffcf6a', tx, y + 3.6, tz + 0.3, 0, 'glow', 0);
    blockCircle(tx - 1.5, tz, 0.35); blockCircle(tx + 1.5, tz, 0.35);
  }
  // Cave mouth
  const cy = heightAt(8, -168);
  B.box(8, 6, 1, '#4a4540', 8, cy + 3, -170);
  B.box(4.5, 4.5, 1.2, '#0a0806', 8, cy + 2.2, -169.6);
  B.box(5.4, 0.6, 1.4, '#5e3e22', 8, cy + 4.6, -169.4);
  blockRect(3, -171, 13, -169);
  // Boulders along canyon
  for (let i = 0; i < 40; i++) {
    const z = rr(-160, -70), x = rng() < 0.5 ? rr(-26, -20) : rr(34, 40);
    B.blob(rr(0.8, 1.8), '#7a7466', x, heightAt(x, z) + 0.3, z, 1, 0.7, 1);
    blockCircle(x, z, 1.2);
  }
}

// ---- West: goblin village, crypt, ashen circle ------------------------------------------------
function buildWest() {
  // Goblin huts
  for (const [hx, hz] of [[-96, -11], [-113, -9], [-116, 11], [-97, 13], [-106, -18]]) {
    const y = heightAt(hx, hz);
    B.cyl(2.6, 2.8, 2.4, 9, '#6a5a3a', hx, y + 1.2, hz);
    B.cone(3.3, 2.6, 9, '#8a7a4a', hx, y + 3.7, hz);
    B.box(1.0, 1.6, 0.2, '#2a1a0a', hx, y + 0.8, hz + 2.75 * Math.sign(2 - hz));
    blockCircle(hx, hz, 2.9);
  }
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    if (Math.abs(Math.sin(a)) < 0.25) continue;
    const x = -104 + Math.cos(a) * 22, z = 2 + Math.sin(a) * 22;
    const y = heightAt(x, z);
    B.boxR(0.3, 2.2, 0.3, '#6a4a2a', x, y + 1, z, 0, 0, 0.15);
    B.cone(0.2, 0.5, 4, '#6a4a2a', x, y + 2.3, z);
    blockCircle(x, z, 0.4);
  }
  B.box(0.6, 4, 0.6, '#7a5a3a', -104, heightAt(-104, -4) + 2, -4);
  B.box(1, 1, 0.7, '#3a6a2a', -104, heightAt(-104, -4) + 4.4, -4);
  blockCircle(-104, -4, 0.6);
  addFireEntity(-104, 3, false);
  addPointLight(-104, heightAt(-104, 3) + 1.5, 3, '#ff9a40', 1.2, 14, 'fire');
  ENEMY_SPAWNS.push(...[[-96, -4], [-110, -2], [-100, 8], [-108, 12], [-92, 4], [-112, 6], [-100, -18], [-118, -2]].map(([x, z]) => ({ type: 'goblin', x, z })));

  // Hollowmere Crypt ruins
  for (let i = 0; i < 24; i++) {
    const x = rr(-176, -132), z = rr(-14, 56);
    if (dist2d(x, z, -178, 8) < 9) continue;
    const y = heightAt(x, z);
    const h = rr(1.5, 5);
    B.cyl(0.6, 0.7, h, 7, '#6a6a64', x, y + h / 2, z);
    if (h > 3.5) B.box(1.6, 0.4, 1.6, '#6a6a64', x, y + h + 0.2, z);
    blockCircle(x, z, 0.8);
  }
  for (let i = 0; i < 10; i++) {
    const x = rr(-172, -138), z = rr(-8, 50), y = heightAt(x, z);
    B.box(1.2, 0.6, 2.4, '#5a5a56', x, y + 0.3, z, rr(0, 3));
    blockCircle(x, z, 0.9);
  }
  // Crypt walls & arch
  const archX = -130, archZ = 14, ay = heightAt(archX, archZ);
  B.box(1.2, 6, 1.2, '#5a5a56', archX, ay + 3, archZ - 3.5); B.box(1.2, 6, 1.2, '#5a5a56', archX, ay + 3, archZ + 3.5);
  B.box(1.4, 1.2, 8.2, '#5a5a56', archX, ay + 6.4, archZ);
  B.box(0.3, 0.5, 0.3, '#ff8a30', archX + 0.7, ay + 4.2, archZ - 3.5, 0, 'lava', 0);
  B.box(0.3, 0.5, 0.3, '#ff8a30', archX + 0.7, ay + 4.2, archZ + 3.5, 0, 'lava', 0);
  blockCircle(archX, archZ - 3.5, 0.8); blockCircle(archX, archZ + 3.5, 0.8);
  addPointLight(-150, heightAt(-150, 15) + 3, 15, '#ff7a3a', 1.0, 22, 'fire');
  // Gravewarden dais
  const dy = heightAt(-178, 8);
  B.cyl(6, 6.3, 0.18, 12, '#3a3440', -178, dy + 0.09, 8);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; B.cyl(0.4, 0.5, 4, 6, '#3a3440', -178 + Math.sin(a) * 6.5, dy + 2, 8 + Math.cos(a) * 6.5); B.box(0.3, 0.4, 0.3, '#b060ff', -178 + Math.sin(a) * 6.5, dy + 4.2, 8 + Math.cos(a) * 6.5, 0, 'lava', 0); blockCircle(-178 + Math.sin(a) * 6.5, 8 + Math.cos(a) * 6.5, 0.5); }
  ENEMY_SPAWNS.push(...[[-138, 4], [-145, 22], [-152, 0], [-140, 36], [-158, 28], [-148, 46]].map(([x, z]) => ({ type: 'skeleton', x, z })));
  ENEMY_SPAWNS.push(...[[-168, 38], [-174, 46], [-164, 50]].map(([x, z]) => ({ type: 'lesser_demon', x, z })));
  ENEMY_SPAWNS.push({ type: 'gravewarden', x: -178, z: 8 });

  // Ashen Circle
  const ccx = -150, ccz = -45, cy = heightAt(ccx, ccz);
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    const x = ccx + Math.sin(a) * 11, z = ccz + Math.cos(a) * 11;
    B.boxR(1.2, rr(3, 4.5), 0.8, '#3a3430', x, heightAt(x, z) + 1.8, z, 0, a, rr(-0.1, 0.1));
    blockCircle(x, z, 0.9);
  }
  B.add(new THREE.RingGeometry(6.5, 7.2, 32), '#ff3a1a', ccx, cy + 0.06, ccz, -Math.PI / 2, 0, 0, 1, 1, 1, 'lava', 0);
  B.add(new THREE.RingGeometry(2.2, 2.6, 16), '#ff6a1a', ccx, cy + 0.06, ccz, -Math.PI / 2, 0, 0, 1, 1, 1, 'lava', 0);
  ENEMY_SPAWNS.push({ type: 'vazgoroth', x: ccx, z: ccz });
}

// ---- Ashlands (PvP) ---------------------------------------------------------------------------
function buildAshlands() {
  for (let i = 0; i < 70; i++) {
    const x = rr(-185, -66), z = rr(-185, -84);
    if (!isWalkable(x, z)) continue;
    const y = heightAt(x, z);
    const h = rr(2, 4);
    B.cyl(0.15, 0.3, h, 5, '#2a2420', x, y + h / 2, z);
    B.boxR(0.1, 1.4, 0.1, '#2a2420', x + 0.4, y + h * 0.7, z, 0, rng() * 3, 0.9);
    B.boxR(0.1, 1.0, 0.1, '#2a2420', x - 0.3, y + h * 0.8, z, 0, rng() * 3, -0.8);
    blockCircle(x, z, 0.35);
  }
  for (let i = 0; i < 18; i++) {
    const x = rr(-180, -75), z = rr(-180, -95);
    if (!isWalkable(x, z)) continue;
    const r = rr(1.2, 3);
    B.add(cylGeo(1, 1, 0.08, 9), '#ff5a10', x, heightAt(x, z) + 0.05, z, 0, rng() * 3, 0, r, 1, r * rr(0.6, 1), 'lava', 0);
    blockCircle(x, z, r * 0.8);
  }
  for (let i = 0; i < 12; i++) {
    const x = rr(-170, -80), z = rr(-170, -100);
    if (!isWalkable(x, z)) continue;
    const L = rr(3, 7), y = heightAt(x, z);
    const ang = rng() * 3;
    B.boxR(L, rr(0.8, 2.4), 0.8, '#4a423c', x, y + 0.6, z, 0, ang, 0);
    blockSeg(x - Math.cos(ang) * L / 2, z + Math.sin(ang) * L / 2, x + Math.cos(ang) * L / 2, z - Math.sin(ang) * L / 2, 1.0);
  }
  // Warning signs along the ditch
  for (const [x, z] of [[-70, -74], [-90, -74], [-110, -74], [-56, -95], [-56, -120]]) {
    const y = heightAt(x, z);
    B.box(0.18, 2, 0.18, '#4e3420', x, y + 1, z);
    B.box(1.4, 0.8, 0.1, '#8a1a1a', x, y + 1.8, z);
    B.box(0.5, 0.5, 0.12, '#f0e0c0', x, y + 1.8, z);
    blockCircle(x, z, 0.3);
  }
  [[-96, -112], [-90, -118]].forEach(([x, z]) => addRock('mithril', x, z));
  [[-122, -150], [-128, -145], [-140, -160]].forEach(([x, z]) => addRock('adamant', x, z));
  ENEMY_SPAWNS.push(...[[-104, -112], [-118, -124], [-96, -134]].map(([x, z]) => ({ type: 'skeleton', x, z })));
  ENEMY_SPAWNS.push(...[[-140, -132], [-150, -150]].map(([x, z]) => ({ type: 'lesser_demon', x, z })));
}

// ---- Decorative scatter -----------------------------------------------------------------------
function decoTree(x, z, kind) {
  const y = heightAt(x, z);
  if (kind === 'pine') {
    B.cyl(0.18, 0.28, 1.6, 5, '#5a3e24', x, y + 0.8, z);
    B.cone(1.5, 2.4, 7, '#2f5a2e', x, y + 2.4, z);
    B.cone(1.1, 1.9, 7, '#386a34', x, y + 3.4, z);
  } else if (kind === 'dead') {
    B.cyl(0.15, 0.25, 2.6, 5, '#3a3028', x, y + 1.3, z);
    B.boxR(0.1, 1.2, 0.1, '#3a3028', x + 0.3, y + 2.1, z, 0, rng() * 3, 0.8);
  } else {
    B.cyl(0.2, 0.3, 2.0, 6, '#6b4a2a', x, y + 1.0, z);
    B.blob(rr(1.2, 1.6), rng() < 0.5 ? '#4f8a32' : '#5a9440', x, y + 2.7, z);
    B.blob(rr(0.8, 1.1), '#5a9a3a', x + rr(-0.6, 0.6), y + 3.3, z + rr(-0.6, 0.6));
  }
  blockCircle(x, z, 0.5);
}

function okForDecor(x, z, clearance = 3) {
  if (!isWalkable(x, z)) return false;
  if (roadDist(x, z) < clearance) return false;
  if (Math.abs(x) < 34 && Math.abs(z) < 34) return false;
  if (Math.abs(x - riverX(z)) < 11) return false;
  for (const e of G.entities) if (Math.abs(e.pos.x - x) < 4 && Math.abs(e.pos.z - z) < 4) return false;
  for (const s of ENEMY_SPAWNS) if (Math.abs(s.x - x) < 3 && Math.abs(s.z - z) < 3) return false;
  return true;
}

function buildDecor() {
  // Forest filler trees
  for (let i = 0; i < 260; i++) {
    let x, z, kind;
    const r = rng();
    if (r < 0.45) { x = rr(40, 186); z = rr(-60, 70); kind = x > 140 ? 'pine' : 'round'; }
    else if (r < 0.65) { x = rr(-186, 186); z = rr(80, 186); kind = rng() < 0.4 ? 'pine' : 'round'; }
    else if (r < 0.8) { x = rr(-186, -60); z = rr(-70, 80); kind = 'round'; if (x < -128 && z > -26) kind = 'dead'; }
    else if (r < 0.9) { x = rr(-50, 186); z = rr(-186, -62); kind = 'pine'; }
    else { x = rr(-186, -62); z = rr(-186, -80); kind = 'dead'; }
    if (!okForDecor(x, z, 4)) continue;
    if (regionAt(x, z).id === 'farm' || regionAt(x, z).id === 'goblin' || regionAt(x, z).id === 'chapel') continue;
    if (dist2d(x, z, 8, -125) < 40 || dist2d(x, z, 24, -80) < 12) continue;
    decoTree(x, z, kind);
  }
  // Fallen logs in woods
  for (let i = 0; i < 18; i++) {
    const x = rr(42, 180), z = rr(-55, 65);
    if (!okForDecor(x, z, 4)) continue;
    const ang = rng() * 3;
    B.add(cylGeo(0.35, 0.4, rr(3, 5), 7), '#5e4026', x, heightAt(x, z) + 0.3, z, 0, ang, Math.PI / 2);
    blockCircle(x, z, 1.2);
  }
  // Bushes, boulders, grass, flowers
  for (let i = 0; i < 170; i++) {
    const x = rr(-185, 185), z = rr(-185, 185);
    if (!okForDecor(x, z, 2.5)) continue;
    const y = heightAt(x, z);
    if (inWild(x, z)) { B.blob(rr(0.5, 1.1), '#4a423c', x, y + 0.2, z, 1, 0.6, 1); continue; }
    if (rng() < 0.55) B.blob(rr(0.5, 0.9), rng() < 0.5 ? '#3f7a2c' : '#4a8a34', x, y + 0.35, z, 1, 0.75, 1);
    else { B.blob(rr(0.4, 1.2), '#8a8478', x, y + 0.15, z, 1, 0.6, 1); }
    blockCircle(x, z, 0.4);
  }
  const flowerCols = ['#e84a5a', '#f0d040', '#f4f4f4', '#a05ad0', '#f08a30'];
  for (let i = 0; i < 900; i++) {
    const x = rr(-180, 180), z = rr(-180, 180);
    if (!isWalkable(x, z) || roadDist(x, z) < 2 || (Math.abs(x) < 28 && Math.abs(z) < 28) || inWild(x, z)) continue;
    if (Math.abs(x - riverX(z)) < 10 || (z < -62 && x > -45 && x < 60) || (x < -126)) continue;
    const y = heightAt(x, z);
    if (rng() < 0.75) {
      for (let k = 0; k < 3; k++) B.add(coneGeo(0.06, rr(0.3, 0.5), 3), rng() < 0.5 ? '#4f8a30' : '#62a03a', x + rr(-0.25, 0.25), y + 0.18, z + rr(-0.25, 0.25), rr(-0.3, 0.3), 0, rr(-0.3, 0.3), 1, 1, 1, 'solid', 0.1);
    } else {
      const c = flowerCols[Math.floor(rng() * flowerCols.length)];
      B.box(0.03, 0.3, 0.03, '#3f7a2c', x, y + 0.15, z, 0, 'solid', 0);
      B.box(0.14, 0.1, 0.14, c, x, y + 0.32, z, rng() * 3, 'solid', 0.1);
    }
  }
}

// ---------------------------------------------------------------------------
// NPCs
// ---------------------------------------------------------------------------
function addNPC(npcId, name, x, z, look, opts = {}) {
  let model;
  if (opts.creature) model = createCreature(opts.creature, { color: opts.creatureColor });
  else {
    model = createHumanoid(look);
    const gear = look.gear || {};
    setHumanoidGear(model, gear, { tunic: look.tunic, legs: look.legs, cape: look.capeColor });
  }
  const y = heightAt(x, z);
  model.root.position.set(x, y, z);
  if (opts.face !== undefined) model.root.rotation.y = opts.face;
  scene_.add(model.root);
  const plate = makeTextSprite(name, { color: '#ffff00', worldHeight: 0.3 });
  plate.position.y = (model.height || 1.9) / (model.root.scale.y || 1) + 0.25 / (model.root.scale.y || 1);
  plate.scale.multiplyScalar(1 / (model.root.scale.y || 1));
  model.root.add(plate);
  const ent = {
    kind: 'npc', npcId, name, pos: new THREE.Vector3(x, y, z), home: { x, z }, wander: opts.wander ?? 2, model, plate, anim: opts.anim,
    radius: opts.creature ? 0.9 : 0.45, hitR: opts.creature ? 1.1 : 0.6, height: opts.creature ? 1.6 : 2.0, range: opts.creature ? 2.2 : 1.9, moves: true,
    target: null, nextMove: G.time + rng() * 4, holdUntil: 0, faceRot: opts.face, minimap: '#ffff00',
    options: () => {
      const list = [];
      if (!opts.noTalk) list.push({ label: 'Talk-to', target: name, color: '#ffff00', fn: () => talkTo(npcId, ent.pos) });
      for (const e of opts.extra || []) list.push({ label: e.label, target: name, color: '#ffff00', fn: e.fn });
      list.push({ label: 'Examine', target: name, color: '#ffff00', instant: true, fn: () => log(opts.examine || `It's ${name}.`) });
      return list;
    },
  };
  registerEntity(ent);
  G.npcs.push(ent);
  return ent;
}

function updateNPCs(dt) {
  const p = G.player;
  for (const n of G.npcs) {
    const d = p ? dist2d(n.pos.x, n.pos.z, p.pos.x, p.pos.z) : 0;
    const near = d < 70;
    n.model.root.visible = d < 95;
    n.plate.visible = d < 28;
    if (!near) continue;
    let moving = false;
    if (n.holdUntil > G.time && p) {
      const want = Math.atan2(p.pos.x - n.pos.x, p.pos.z - n.pos.z);
      n.model.root.rotation.y += (((want - n.model.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 6);
      n.target = null;
    } else if (n.target) {
      const dx = n.target.x - n.pos.x, dz = n.target.z - n.pos.z;
      const dd = Math.hypot(dx, dz);
      const sp = 1.3 * dt;
      if (dd < sp) { n.target = null; n.nextMove = G.time + 3 + rng() * 6; }
      else {
        const nx = n.pos.x + dx / dd * sp, nz = n.pos.z + dz / dd * sp;
        if (isWalkable(nx, nz)) { n.pos.x = nx; n.pos.z = nz; moving = true; }
        else n.target = null;
        const want = Math.atan2(dx, dz);
        n.model.root.rotation.y += (((want - n.model.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 8);
      }
    } else if (n.wander > 0 && G.time > n.nextMove) {
      const a = rng() * Math.PI * 2, r = rng() * n.wander;
      const tx = n.home.x + Math.sin(a) * r, tz = n.home.z + Math.cos(a) * r;
      if (isWalkable(tx, tz) && lineWalkable(n.pos.x, n.pos.z, tx, tz)) n.target = { x: tx, z: tz };
      n.nextMove = G.time + 2 + rng() * 5;
    }
    n.pos.y = groundY(n.pos.x, n.pos.z);
    n.model.root.position.copy(n.pos);
    animateModel(n.model, dt, n.anim || (moving ? 'walk' : 'idle'), 1.3);
    syncProxy(n);
  }
}

// ---------------------------------------------------------------------------
// Resource state changes (called by gathering.js)
// ---------------------------------------------------------------------------
export function depleteResource(ent, respawnSeconds) {
  ent.depleted = true;
  ent.respawnAt = G.time + respawnSeconds;
  if (ent.kind === 'tree') { ent.fall = 0; }
  else if (ent.kind === 'rock') { ent.veins.visible = false; ent.body.material = mat('#5d584f'); }
}
export function restoreResource(ent) {
  ent.depleted = false;
  if (ent.kind === 'tree') {
    ent.stump.visible = false;
    ent.standing.visible = true;
    ent.standing.rotation.set(0, 0, 0);
    ent.standing.position.set(0, 0, 0);
    ent.grow = 0;
    ent.standing.scale.setScalar(0.01);
  } else if (ent.kind === 'rock') { ent.veins.visible = true; ent.body.material = mat('#7a7468'); }
}

// ---------------------------------------------------------------------------
// Per-frame world update
// ---------------------------------------------------------------------------
let fountainT = 0;
export function updateWorld(dt, night) {
  const t = G.time;
  for (const m of W.waterMats) { m.uniforms.uTime.value = t; m.uniforms.uLight.value = lerp(1.0, 0.45, night); }
  const p = G.player;
  const px = p ? p.pos.x : 0, pz = p ? p.pos.z : 0;
  // Trees
  for (const tr of W.trees) {
    const near = Math.abs(tr.pos.x - px) < 60 && Math.abs(tr.pos.z - pz) < 60;
    if (tr.fall >= 0) {
      tr.fall += dt;
      const k = Math.min(1, tr.fall / 0.9);
      tr.standing.rotation.z = k * k * 1.45;
      if (tr.fall > 1.4) { tr.standing.visible = false; tr.stump.visible = true; tr.fall = -1; }
    } else if (tr.grow >= 0) {
      tr.grow += dt;
      const k = Math.min(1, tr.grow / 1.2);
      tr.standing.scale.setScalar(Math.max(0.01, k));
      if (k >= 1) tr.grow = -1;
    } else if (near && !tr.depleted) {
      tr.canopy.rotation.z = Math.sin(t * 0.9 + tr.sway) * 0.025;
      tr.canopy.rotation.x = Math.cos(t * 0.7 + tr.sway) * 0.02;
    }
  }
  // Respawns
  for (const r of G.resources) if (r.depleted && t >= r.respawnAt) restoreResource(r);
  // Fishing spots shimmer
  for (const s of W.spots) {
    const ph = (t * 0.8 + s.phase) % 1;
    s.rings[0].scale.setScalar(0.6 + ph * 1.6);
    s.rings[0].material.opacity = 0.7 * (1 - ph);
    const ph2 = (ph + 0.5) % 1;
    s.rings[1].scale.setScalar(0.6 + ph2 * 1.6);
    s.rings[1].material.opacity = 0.7 * (1 - ph2);
    s.glow.material.opacity = 0.18 + Math.sin(t * 3 + s.phase) * 0.08;
    if (G.fx && Math.random() < dt * 1.5 && Math.abs(s.pos.x - px) < 40 && Math.abs(s.pos.z - pz) < 40) {
      G.fx.burst(s.pos.x, WATER_LEVEL + 0.1, s.pos.z, { count: 3, color: 0xdff6ff, speed: 1.2, up: 2, life: 0.6, size: 0.12, gravity: 6 });
    }
  }
  // Fire flicker & embers
  for (const f of W.flames) {
    f.flames.forEach((fl, i) => {
      const s = 0.85 + Math.sin(t * (9 + i * 3) + f.phase + i) * 0.15 + Math.sin(t * 23 + i) * 0.06;
      fl.scale.set(1, s, 1);
      fl.rotation.y = t * (1 + i);
    });
    if (G.fx && Math.random() < dt * 8 && Math.abs(f.x - px) < 40 && Math.abs(f.z - pz) < 40) {
      G.fx.burst(f.x, f.y + 0.8, f.z, { count: 1, color: Math.random() < 0.5 ? 0xffa030 : 0xffe070, speed: 0.4, up: 1.8, life: 1.1, size: 0.12, gravity: -0.5 });
    }
  }
  for (const l of W.lights) {
    if (l.userData.kind === 'fire') l.intensity = l.userData.base * (0.85 + Math.sin(t * 11 + l.id) * 0.1 + Math.sin(t * 27) * 0.05) * (gfx().lights ? 1 : 0);
    else if (l.userData.kind === 'night') l.intensity = night * (l.color.b > 0.8 ? 1.2 : 1.6) * (gfx().lights ? 1 : 0);
  }
  // Fountain spray
  fountainT += dt;
  if (G.fx && W.fountain && fountainT > 0.06 && Math.abs(px) < 50 && Math.abs(pz) < 50) {
    fountainT = 0;
    G.fx.burst(W.fountain.x, W.fountain.y, W.fountain.z, { count: 2, color: 0xbfe8ff, speed: 1.4, up: 3.2, life: 0.9, size: 0.14, gravity: 9 });
  }
  // Night glow
  if (W.glowMat) W.glowMat.color.setScalar(lerp(0.55, 1.35, night));
  // Roofs hide when the player is inside
  for (const r of W.roofs) r.mesh.visible = !(px > r.x0 && px < r.x1 && pz > r.z0 && pz < r.z1);
  updateNPCs(dt);
}

// ---------------------------------------------------------------------------
// Minimap
// ---------------------------------------------------------------------------
function buildMinimap() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = GRID;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(GRID, GRID);
  for (let cz = 0; cz < GRID; cz++) {
    for (let cx = 0; cx < GRID; cx++) {
      const x = cx - HALF + 0.5, z = cz - HALF + 0.5;
      const h = W.cellH[idx(cx, cz)];
      let c;
      if (h < WATER_LEVEL + 0.1 && Math.abs(x - riverX(z)) < 12.5) c = [52, 110, 190];
      else {
        const hx = W.cellH[idx(Math.min(GRID - 1, cx + 1), cz)];
        c = terrainColor(x, z, h, Math.abs(hx - h));
        if (!walk[idx(cx, cz)] && h > 3) c = [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8];
      }
      const o = (cx + cz * GRID) * 4;
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  ctx.fillStyle = '#8a6038';
  for (const b of W.bridges || []) ctx.fillRect(b.x0 + HALF, b.z0 + HALF, b.x1 - b.x0, b.z1 - b.z0);
  for (const d of W.docks || []) ctx.fillRect(d.x0 + HALF, d.z0 + HALF, d.x1 - d.x0, d.z1 - d.z0);
  for (const b of W.buildingsMap) {
    ctx.fillStyle = '#7a6250';
    ctx.fillRect(b.x0 + HALF, b.z0 + HALF, b.x1 - b.x0, b.z1 - b.z0);
    ctx.strokeStyle = '#2a1e14';
    ctx.lineWidth = 0.8;
    ctx.strokeRect(b.x0 + HALF, b.z0 + HALF, b.x1 - b.x0, b.z1 - b.z0);
  }
  ctx.strokeStyle = '#d8d0c0';
  ctx.lineWidth = 1.6;
  for (const [ax, az, bx, bz] of W.wallsMap) { ctx.beginPath(); ctx.moveTo(ax + HALF, az + HALF); ctx.lineTo(bx + HALF, bz + HALF); ctx.stroke(); }
  // Ditch line
  ctx.strokeStyle = '#1a0a05';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, WILD_Z + HALF); ctx.lineTo(WILD_X + HALF, WILD_Z + HALF); ctx.lineTo(WILD_X + HALF, 0); ctx.stroke();
  W.mapCanvas = cv;
}

const MM_SCALE = 2.2;
export function drawMinimap(ctx, size, yaw) {
  const p = G.player;
  if (!p || !W.mapCanvas) return;
  const r = size / 2;
  ctx.save();
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(r, r, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.translate(r, r);
  ctx.rotate(yaw);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(W.mapCanvas, (-(p.pos.x + HALF)) * MM_SCALE, (-(p.pos.z + HALF)) * MM_SCALE, GRID * MM_SCALE, GRID * MM_SCALE);
  const range = r / MM_SCALE + 2;
  const dot = (x, z, color, s = 3) => {
    const dx = x - p.pos.x, dz = z - p.pos.z;
    if (Math.abs(dx) > range || Math.abs(dz) > range) return;
    ctx.fillStyle = color;
    ctx.fillRect(dx * MM_SCALE - s / 2, dz * MM_SCALE - s / 2, s, s);
  };
  for (const tr of W.trees) if (!tr.depleted) dot(tr.pos.x, tr.pos.z, '#1fbf3a', 4);
  for (const rk of W.rocks) dot(rk.pos.x, rk.pos.z, rk.depleted ? '#555' : rk.minimap, 4);
  for (const s of W.spots) dot(s.pos.x, s.pos.z, '#59c6ff', 4);
  for (const gi of G.groundItems) dot(gi.pos.x, gi.pos.z, '#ff5a3a', 3);
  for (const n of G.npcs) dot(n.pos.x, n.pos.z, '#ffff00', 4);
  for (const e of G.enemies) if (!e.dead) dot(e.pos.x, e.pos.z, '#ff2020', 4);
  for (const rp of G.remotePlayers.values()) dot(rp.pos.x, rp.pos.z, '#ffffff', 4);
  if (G.flag) {
    const dx = G.flag.x - p.pos.x, dz = G.flag.z - p.pos.z;
    ctx.fillStyle = '#ff3030';
    ctx.fillRect(dx * MM_SCALE - 1, dz * MM_SCALE - 7, 2, 8);
    ctx.fillRect(dx * MM_SCALE, dz * MM_SCALE - 7, 5, 3);
  }
  ctx.restore();
  // Player arrow (screen space)
  ctx.save();
  ctx.translate(r, r);
  ctx.rotate(-(p.rotY) + yaw + Math.PI);
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#000';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, -7); ctx.lineTo(5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5, 6); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
}

/** Convert a minimap click (pixels from top-left) to world coordinates. */
export function minimapToWorld(sx, sy, size, yaw) {
  const p = G.player;
  const dx = (sx - size / 2) / MM_SCALE, dy = (sy - size / 2) / MM_SCALE;
  const c = Math.cos(-yaw), s = Math.sin(-yaw);
  return { x: p.pos.x + dx * c - dy * s, z: p.pos.z + dx * s + dy * c };
}

// ---------------------------------------------------------------------------
// World map labels. t: town | area | danger | water | road | svc | res | mon | lm
// min: smallest map zoom at which the label is shown.
// ---------------------------------------------------------------------------
const rv = riverX;
export const MAP_LABELS = [
  // Towns & regions
  { name: 'LUMHAVEN', x: 0, z: -2, t: 'town', min: 0 },
  { name: 'Lumhaven Chapel', x: 36, z: 44, t: 'area', min: 0 },
  { name: 'Giles\' Farm', x: -57, z: 33, t: 'area', min: 0 },
  { name: 'Goblin Village', x: -104, z: 2, t: 'area', min: 0 },
  { name: 'Hollowmere Crypt', x: -155, z: 28, t: 'danger', min: 0 },
  { name: 'The Ashen Circle', x: -150, z: -60, t: 'danger', min: 0 },
  { name: 'THE ASHLANDS (PvP)', x: -128, z: -132, t: 'danger', min: 0 },
  { name: 'Dwarven Mine', x: 8, z: -125, t: 'area', min: 0 },
  { name: 'Lumhaven Woods', x: 105, z: 18, t: 'area', min: 0 },
  { name: 'Lumhaven Fields', x: -10, z: 100, t: 'area', min: 0 },
  { name: 'Ironcrag Ridge', x: -52, z: -108, t: 'area', min: 0.8 },
  { name: 'Ironcrag Ridge', x: 68, z: -108, t: 'area', min: 0.8 },
  { name: 'River Lum', x: rv(100), z: 100, t: 'water', min: 0 },
  { name: 'River Lum', x: rv(-120), z: -120, t: 'water', min: 0 },
  { name: 'Lum Bridge', x: rv(0), z: -4, t: 'water', min: 1.6 },
  { name: 'North Bridge', x: rv(-44), z: -48, t: 'water', min: 1.6 },
  { name: 'Fisherman\'s Pier', x: rv(22) - 7, z: 17, t: 'water', min: 1.6 },
  { name: 'South Pier', x: rv(58) - 7, z: 53, t: 'water', min: 2.2 },
  { name: 'North Pier', x: rv(-14) - 7, z: -19, t: 'water', min: 2.2 },
  { name: 'Ashlands Border (Warning Ditch)', x: -60, z: -76, t: 'danger', min: 1.4 },
  { name: 'East Road', x: 82, z: -4, t: 'road', min: 2.4 },
  { name: 'North Road', x: 8, z: -62, t: 'road', min: 2.4 },
  { name: 'West Road', x: -62, z: 8, t: 'road', min: 2.4 },
  // Lumhaven landmarks & services
  { name: 'Bank & Trading Post', x: -16, z: 8, t: 'svc', min: 1.8 },
  { name: 'General Store', x: 16, z: 8, t: 'svc', min: 1.8 },
  { name: 'Quest Board', x: -6, z: 16, t: 'svc', min: 1.8 },
  { name: 'Captain Reyna (Combat Tutor / Armoury)', x: 11, z: 15, t: 'svc', min: 2.6 },
  { name: 'Seer Mirela', x: -10, z: -4, t: 'svc', min: 2.6 },
  { name: 'Castle Kitchen & Range', x: -19, z: -9, t: 'svc', min: 2.2 },
  { name: 'Fountain', x: 0, z: 5, t: 'lm', min: 2.6 },
  { name: 'The Keep', x: 0, z: -17, t: 'lm', min: 2.2 },
  { name: 'Training Dummies', x: 17, z: 15, t: 'lm', min: 3 },
  { name: 'Altar (restores Prayer)', x: 34, z: 56, t: 'svc', min: 1.8 },
  { name: 'Graveyard & Coffin', x: 52, z: 54, t: 'lm', min: 1.8 },
  { name: 'Cooking Fire', x: rv(17) - 14, z: 17, t: 'svc', min: 1.8 },
  // Farm
  { name: 'Chicken Coop', x: -43, z: 24, t: 'mon', min: 2.2 },
  { name: 'Cow Pen', x: -63, z: 43, t: 'mon', min: 2.2 },
  { name: 'Wheat Field', x: -70, z: 20, t: 'res', min: 2.2 },
  { name: 'Millstone', x: -56, z: 14, t: 'svc', min: 2.2 },
  { name: 'Farmhouse', x: -40, z: 44, t: 'lm', min: 2.4 },
  // Woods
  { name: 'Tree Grove', x: 49, z: 4, t: 'res', min: 2.2 },
  { name: 'Oak Grove', x: 75, z: 8, t: 'res', min: 2.2 },
  { name: 'Willow Bank', x: rv(12) - 12, z: 4, t: 'res', min: 2.6 },
  { name: 'Maple Grove', x: 128, z: 5, t: 'res', min: 2.2 },
  { name: 'Yew Grove', x: 160, z: 10, t: 'res', min: 2.2 },
  { name: 'Hermit Bram\'s Hut', x: 140, z: -40, t: 'svc', min: 2.2 },
  // Mine
  { name: 'Blacksmith: Furnace & Anvil', x: 24, z: -80, t: 'svc', min: 1.8 },
  { name: 'Copper Rocks', x: -6, z: -100, t: 'res', min: 2.4 },
  { name: 'Tin Rocks', x: 17, z: -102, t: 'res', min: 2.4 },
  { name: 'Iron Rocks', x: -7, z: -121, t: 'res', min: 2.4 },
  { name: 'Coal Rocks', x: 19, z: -121, t: 'res', min: 2.4 },
  { name: 'Gold Rocks', x: -7, z: -142, t: 'res', min: 2.4 },
  { name: 'Mithril Rocks', x: 15, z: -143, t: 'res', min: 2.4 },
  { name: 'Adamantite Rocks', x: 8, z: -158, t: 'res', min: 2.4 },
  { name: 'Mine Entrance', x: 8, z: -167, t: 'lm', min: 2.4 },
  { name: 'Mithril Rocks (Ashlands)', x: -93, z: -115, t: 'res', min: 2.8 },
  { name: 'Adamantite Rocks (Ashlands)', x: -128, z: -148, t: 'res', min: 2.8 },
  // West
  { name: 'Goblin Camp Fire', x: -104, z: 3, t: 'lm', min: 2.6 },
  { name: 'Goblins', x: -102, z: -6, t: 'mon', min: 2.2 },
  { name: 'Crypt Gate', x: -130, z: 14, t: 'lm', min: 2 },
  { name: 'Skeletons', x: -146, z: 14, t: 'mon', min: 2.2 },
  { name: 'Lesser Demons', x: -168, z: 44, t: 'mon', min: 2.2 },
  { name: 'Gravewarden (Boss)', x: -178, z: 8, t: 'mon', min: 1.6 },
  { name: 'Vaz\'goroth (Demon)', x: -150, z: -45, t: 'mon', min: 1.6 },
  { name: 'Ashlands Skeletons', x: -108, z: -122, t: 'mon', min: 2.4 },
  { name: 'Ashlands Demons', x: -145, z: -141, t: 'mon', min: 2.4 },
];
