// ============================================================================
// 3D Realm MMO — attention.js
// Active play is rewarded, not mashing: while you gather, a golden glimmer now and
// then appears by your resource. Tap it for bonus XP and a short "Focus" boost
// (faster gathering). Ignoring glimmers never hurts you — except that a long AFK
// stretch (3 missed in a row) makes you stop gathering, which keeps bots out.
// Nothing here rewards rapid clicking, and nothing runs on a daily timer.
// ============================================================================
import * as THREE from 'three';
import { G, Bus, log, popText } from './config.js';
import { Audio } from './audio.js';
import { addXp, getLevel } from './skills.js';
import { registerEntity, unregisterEntity, groundY, isWalkable } from './world.js';

const SKILL = { chop: 'woodcutting', mine: 'mining', fish: 'fishing' };
let cue = null, nextAt = 0, misses = 0, lastTick = -99, tex = null;

function glowTexture() {
  if (tex) return tex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,210,1)'); g.addColorStop(0.35, 'rgba(255,210,80,0.85)'); g.addColorStop(1, 'rgba(255,180,40,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  x.strokeStyle = 'rgba(255,255,230,0.9)'; x.lineWidth = 2; x.beginPath(); x.moveTo(32, 6); x.lineTo(32, 58); x.moveTo(6, 32); x.lineTo(58, 32); x.stroke();
  tex = new THREE.CanvasTexture(c);
  return tex;
}

function removeCue() {
  if (!cue) return;
  G.scene.remove(cue.group); unregisterEntity(cue.ent);
  cue = null;
}
function spawnCue(target, skill) {
  // somewhere beside the resource, in reach of where you are standing
  for (let k = 0; k < 12; k++) {
    const a = Math.random() * Math.PI * 2, r = 1.8 + Math.random() * 1.6;
    const x = target.pos.x + Math.sin(a) * r, z = target.pos.z + Math.cos(a) * r;
    if (!isWalkable(x, z) && target.kind !== 'fishspot') continue;
    const y = groundY(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.scale.set(1.3, 1.3, 1); sp.position.y = 1.1; sp.renderOrder = 9;
    group.add(sp);
    G.scene.add(group);
    const ent = {
      kind: 'object', name: 'Glimmer', pos: new THREE.Vector3(x, y, z), radius: 0.6, hitR: 1.3, height: 1.8, range: 3.4, minimap: '#ffe060',
      options: () => [{ label: 'Focus', target: 'Glimmer', color: '#ffe060', fn: () => collect(skill) }],
    };
    registerEntity(ent);
    cue = { group, sp, ent, expires: G.time + 14, skill };
    log('✨ A golden glimmer appears nearby — tap it for bonus XP and a Focus boost!', { color: '#ffe060' });
    Audio.chat?.();
    return;
  }
}
function collect(skill) {
  if (!cue) return;
  const xp = Math.max(25, getLevel(skill) * 7);
  addXp(skill, xp, { raw: true });
  G.focusUntil = G.time + 40;
  misses = 0;
  nextAt = G.time + 60 + Math.random() * 50;
  removeCue();
  Audio.levelUp?.();
  log(`You focus on the glimmer: +${xp} ${skill} XP and faster gathering for 40 seconds!`, { color: '#ffe060' });
  popText('Focused! Faster gathering');
}

Bus.on('skillTick', (type, ent) => {
  const skill = SKILL[type];
  if (!skill) return;
  if (G.time - lastTick > 6) { misses = 0; nextAt = G.time + 45 + Math.random() * 40; removeCue(); }   // a fresh session
  lastTick = G.time;
  if (cue) {
    cue.sp.material.opacity = 0.7 + Math.sin(G.time * 6) * 0.3;
    cue.sp.scale.setScalar(1.2 + Math.sin(G.time * 5) * 0.2);
    if (G.fx && Math.random() < 0.5) G.fx.burst(cue.group.position.x, cue.group.position.y + 1, cue.group.position.z, { count: 2, color: 0xffe080, speed: 0.6, up: 1.4, life: 0.7, size: 0.12, gravity: -0.2 });
    if (G.time > cue.expires) {
      removeCue(); misses++;
      nextAt = G.time + 30;
      if (misses >= 3) {
        misses = 0; nextAt = G.time + 60;
        if (G.player.action && SKILL[G.player.action.type]) { G.player.action = null; G.player.setTool?.(null); }
        log('You drift off and stop for a moment. Click your resource again to carry on — tap the glimmers to stay in the zone!', { color: '#9fe0ff' });
      }
    }
  } else if (ent && G.time >= nextAt) spawnCue(ent, skill);
});
// Pulse the glow every frame so it is easy to spot even between ticks
export function updateAttention() {
  if (cue) { cue.sp.material.opacity = 0.7 + Math.sin(G.time * 6) * 0.3; cue.sp.scale.setScalar(1.2 + Math.sin(G.time * 5) * 0.2); }
  if (cue && G.time > cue.expires + 2) removeCue();
}
