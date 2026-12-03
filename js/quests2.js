// ============================================================================
// PureScape — quests2.js
// A data-driven quest engine plus a big batch of new quests spread over the
// whole island. Each quest is a list of steps:
//   talk  – speak to an NPC            bring – hand items to an NPC
//   kill  – defeat N monsters          goto  – reach a place
//   skill – reach a skill level        have  – gather items (no hand-in yet)
// ============================================================================
import { G, Bus, log } from './config.js';
import { Audio } from './audio.js';
import { QUESTS, sortQuests, QUEST_BY_ID, ITEMS, talk, choose, closeDialogue, hasItem, removeItem, addItem, setQuestStage, completeQuest, questDone, questStage, renderQuests, setQuestTalkHook } from './inventory.js';
import { addXp, SKILL_BY_ID, combatLevel } from './skills.js';
import { spawnGroundItem } from './combat.js';

// ---- step helpers ---------------------------------------------------------
const T = (npc, text, lines) => ({ kind: 'talk', npc, text, lines });
const K = (mon, n, text) => ({ kind: 'kill', mon, n, text });
const B = (npc, items, text, lines) => ({ kind: 'bring', npc, items, text, lines });
const G2 = (x, z, r, text) => ({ kind: 'goto', x, z, r, text });
const S = (skill, lvl, text) => ({ kind: 'skill', skill, lvl, text });
const H = (items, text) => ({ kind: 'have', items, text });

const DEFS = [
  { id: 'hens', name: 'The Great Hen Heist', giver: 'farmer', who: 'Farmer Giles',
    start: 'Talk to Farmer Giles on his farm west of the castle.',
    intro: ['Goblins have been nicking my eggs! Those green thieves from the village to the west.', 'Teach them a lesson — five of them should do — then bring me three eggs to restock.'],
    steps: [K('goblin', 5, 'Defeat <b>5 goblins</b> in Goblin Village (west of the farm).'), H([['egg', 3]], 'Collect <b>3 eggs</b> from the hens\' nests.'), B('farmer', [['egg', 3]], 'Give the eggs to <b>Farmer Giles</b>.', ['Splendid! The hens will be laying again in no time. Take this for your trouble.'])],
    reward: { xp: { strength: 700, hitpoints: 500 }, coins: 150, items: [['farmer_hat', 1]] } },
  { id: 'pike', name: "Old Pike's Supper", giver: 'fisher', who: 'Old Pike',
    start: 'Talk to Old Pike on the river dock in Lumhaven.',
    intro: ['My belly\'s rumbling and my bones are too old to cook. Net me some shrimp and cook them on the dock fire.', 'Four well-cooked shrimp will do.'],
    steps: [H([['shrimp', 4]], 'Net shrimp at the river and <b>cook 4 shrimp</b> on a fire.'), B('fisher', [['shrimp', 4]], 'Bring <b>4 cooked shrimp</b> to Old Pike.', ['Ahh, perfect! Not a burnt one among them. You\'ll make a fine angler.'])],
    reward: { xp: { fishing: 800, cooking: 600 }, coins: 100 } },
  { id: 'bronze', name: "Thrain's Bronze Order", giver: 'smith', who: 'Thrain the Smith',
    start: 'Talk to Thrain the Smith at the Dwarven Mine furnace.',
    intro: ['A big order for the castle guard and I\'m out of bars! Mine copper and tin, smelt them at my furnace.', 'Bring me six bronze bars and I\'ll make it worth your while.'],
    steps: [H([['bronze_bar', 6]], 'Mine copper and tin, then <b>smelt 6 bronze bars</b> at the furnace.'), B('smith', [['bronze_bar', 6]], 'Bring <b>6 bronze bars</b> to Thrain.', ['Fine, even bars. You have a smith\'s hand! Here, a pickaxe worth having.'])],
    reward: { xp: { smithing: 1500, mining: 800 }, coins: 200, items: [['iron_pickaxe', 1]] } },
  { id: 'bramfire', name: "The Hermit's Fire", giver: 'bram', who: 'Hermit Bram',
    start: 'Talk to Hermit Bram in Lumhaven Woods (east, over the river).',
    intro: ['Cold nights out here. A man needs a proper fire, and I\'ve no tinder and my axe is blunt.', 'Bring me eight logs, and get yourself skilled at firelighting first — Firemaking level 5.'],
    steps: [S('firemaking', 5, 'Reach <b>Firemaking level 5</b> (light logs with your tinderbox).'), H([['logs', 8]], 'Chop <b>8 logs</b>.'), B('bram', [['logs', 8]], 'Give the logs to <b>Hermit Bram</b>.', ['Warm at last! The woods thank you.'])],
    reward: { xp: { firemaking: 1000, woodcutting: 800 }, coins: 120 } },
  { id: 'hunger', name: "Hestia's Hunger", giver: 'cook', who: 'Cook Hestia',
    start: 'Talk to Cook Hestia in the Lumhaven castle kitchen.',
    intro: ['The Duke\'s guests have eaten me out of meat! Cows graze west of the castle.', 'Fetch five pieces of cooked meat — cook the raw beef on a fire.'],
    steps: [K('cow', 5, 'Defeat <b>5 cows</b> west of the castle.'), H([['cooked_meat', 5]], 'Cook <b>5 pieces of meat</b>.'), B('cook', [['cooked_meat', 5]], 'Deliver the meat to <b>Cook Hestia</b>.', ['Wonderful! The kitchen is saved.'])],
    reward: { xp: { cooking: 1800, attack: 500 }, coins: 250, items: [['chef_hat', 1]] } },
  { id: 'courier', name: "The Courier's Round", giver: 'citizen', who: 'Citizen', req: {},
    start: 'Talk to a Citizen in Highmarch.',
    intro: ['I\'ve a sealed letter that must cross the whole island, but my knees are done for.', 'Take it to the Harbour Master in Saltmere, then on to the merchant in Qadir Oasis, and finally Old Mother Moss in Bogwater.'],
    steps: [T('harbormaster', 'Deliver the letter to <b>Harbour Master Coralie</b> in Saltmere Harbor (east).', ['A letter from Highmarch? Ah — thank you. Take this reply to Qadir.']), T('oasis_merchant', 'Take the reply to <b>Merchant Zahra</b> in Qadir Oasis (south).', ['Hmm, yes, I\'ve been expecting this. Please carry my answer to Bogwater.']), T('mossmother', 'Take the answer to <b>Old Mother Moss</b> in Bogwater (west).', ['Heh heh, news from the whole island, and in your hands! You travel well, dearie.']), T('citizen', 'Report back to the <b>Citizen</b> in Highmarch.', ['All delivered? You\'re a marvel! Here\'s your payment.'])],
    reward: { xp: { thieving: 1500, hitpoints: 800 }, coins: 600 } },
  { id: 'cryptgate', name: 'Trouble at the Crypt Gate', giver: 'guard', who: 'Castle Guard', req: { cb: 15 }, reqText: 'Requires Combat level 15.',
    start: 'Talk to a Castle Guard on the castle walls.',
    intro: ['The skeletons of Hollowmere Crypt are stirring — far too many of them.', 'If you\'re up to it, break eight of those bone-rattlers and report back.'],
    steps: [K('skeleton', 8, 'Defeat <b>8 skeletons</b> in Hollowmere Crypt (far west).'), T('guard', 'Report to a <b>Castle Guard</b>.', ['Eight? The captain will hear of this. Here — the castle\'s thanks.'])],
    reward: { xp: { attack: 2000, defence: 2000 }, coins: 500 } },
  { id: 'wolves', name: 'Wolves at the Door', giver: 'jarl', who: 'Jarl Hjalmar', req: { cb: 25 }, reqText: 'Requires Combat level 25.',
    start: 'Talk to Jarl Hjalmar in Hjalmar\'s Rest (north).',
    intro: ['The frost wolves have grown bold; they took two of my hounds last night.', 'Slay six of them in the snows, and my hall will feast in your name.'],
    steps: [K('frost_wolf', 6, 'Defeat <b>6 frost wolves</b> around Hjalmar\'s Rest.'), T('jarl', 'Return to <b>Jarl Hjalmar</b>.', ['The wolves howl no more! A true shield-maiden — or shield-bearer — of the north.'])],
    reward: { xp: { defence: 2500, strength: 1500 }, coins: 800 } },
  { id: 'wisps', name: "The Queen's Lanterns", giver: 'faequeen', who: 'Queen Elowen', req: { cb: 25 }, reqText: 'Requires Combat level 25.',
    start: 'Talk to Queen Elowen in the Fae Circle (Glimmerwood).',
    intro: ['The glimmer wisps have gone wild — they snuff out my lanterns and spoil the elder trees.', 'Quiet eight of them, mortal, and I will teach you a little of the old magic.'],
    steps: [K('wisp', 8, 'Defeat <b>8 glimmer wisps</b> in Glimmerwood.'), T('faequeen', 'Return to <b>Queen Elowen</b>.', ['The lanterns glow again. Take this gift of starlight.'])],
    reward: { xp: { magic: 3000, woodcutting: 1500 }, coins: 1000 } },
  { id: 'smugglers', name: "Smuggler's Reckoning", giver: 'harbormaster', who: 'Harbour Master Coralie', req: { cb: 30 }, reqText: 'Requires Combat level 30.',
    start: 'Talk to Harbour Master Coralie in Saltmere Harbor.',
    intro: ['Smugglers have been stealing from our ships and hiding in the cove to the south.', 'Deal with six of them and I\'ll see you rewarded handsomely.'],
    steps: [K('pirate', 6, 'Defeat <b>6 smugglers</b> in the cove south of Saltmere.'), T('harbormaster', 'Return to <b>Harbour Master Coralie</b>.', ['The docks are safe again. Here\'s the harbour\'s purse.'])],
    reward: { xp: { ranged: 3000, hitpoints: 1500 }, coins: 1200 } },
  { id: 'sands', name: "Kasim's Buried Secret", giver: 'oasis_elder', who: 'Elder Kasim', req: { cb: 35 }, reqText: 'Requires Combat level 35.',
    start: 'Talk to Elder Kasim in Qadir Oasis.',
    intro: ['Bandits and scorpions plague the dunes, and they have found a way into the old tombs.', 'Clear six scorpions and six bandits from the sands and I will tell you what lies beneath.'],
    steps: [K('scorpion', 6, 'Defeat <b>6 sand scorpions</b> in the Sandreach Desert.'), K('bandit', 6, 'Defeat <b>6 desert bandits</b>.'), T('oasis_elder', 'Return to <b>Elder Kasim</b>.', ['The tombs are quiet at last. The desert remembers its friends.'])],
    reward: { xp: { strength: 4000, defence: 2000 }, coins: 1500 } },
  { id: 'brew', name: "Mother Moss's Brew", giver: 'mossmother', who: 'Old Mother Moss', req: { cb: 35, skills: { mining: 30 } }, reqText: 'Requires Combat level 35 and Mining level 30.',
    start: 'Talk to Old Mother Moss in Bogwater (west).',
    intro: ['A proper swamp brew needs a lurker\'s bile and a bit of coal for the cauldron, dearie.', 'Slay five bog lurkers and bring me six lumps of coal — the good stuff lies deep in the Dwarven Mine.'],
    steps: [K('bog_lurker', 5, 'Defeat <b>5 bog lurkers</b> in Bogwater.'), H([['coal', 6]], 'Mine <b>6 coal</b> (found in the Deep Mine, down the ladder in the Dwarven Mine).'), B('mossmother', [['coal', 6]], 'Bring the coal to <b>Old Mother Moss</b>.', ['Heh heh, delicious! You\'ve a witch\'s patience.'])],
    reward: { xp: { magic: 2500, mining: 2500 }, coins: 900 } },
  { id: 'deepdelve', name: 'Delve Deeper', giver: 'smith', who: 'Thrain the Smith', req: { skills: { mining: 40 } }, reqText: 'Requires Mining level 40.',
    start: 'Talk to Thrain the Smith at the Dwarven Mine.',
    intro: ['The richest veins are beneath us — the Deep Mine, reached by the ladder in the canyon.', 'Climb down, mine five coal and three gold ore, and bring them to me. Gold needs Mining level 40, mind.'],
    steps: [G2(-100, 744, 60, 'Climb down the <b>mine shaft ladder</b> into the Deep Mine.'), H([['coal', 5], ['gold_ore', 3]], 'Mine <b>5 coal</b> and <b>3 gold ore</b> in the Deep Mine.'), B('smith', [['coal', 5], ['gold_ore', 3]], 'Bring the ore to <b>Thrain the Smith</b>.', ['Gold! Real gold. The deep has treated you well.'])],
    reward: { xp: { mining: 5000, smithing: 3000 }, coins: 2000 } },
  { id: 'abbeycandle', name: "The Abbey's Last Candle", giver: 'abbey_monk', who: 'Brother Ansel', req: { cb: 60, quests: ['ashfall'] }, reqText: 'Requires Combat level 60 and the quest "The Demon of Ashfall".',
    start: 'Talk to Brother Ansel at Duskhollow Abbey (south-west).',
    intro: ['The Wraith Lord drains the abbey\'s light. Our last candle still burns, but not for long.', 'First thin the ghosts that serve him. Then, if you dare, end the Wraith Lord himself.'],
    steps: [K('ghost', 6, 'Defeat <b>6 Duskhollow ghosts</b>.'), K('wraith_lord', 1, 'Slay the <b>Wraith Lord</b> in Duskhollow Abbey.'), T('abbey_monk', 'Return to <b>Brother Ansel</b>.', ['The abbey is free... the candle burns bright. Bless you, hero.'])],
    reward: { xp: { prayer: 6000, defence: 4000 }, coins: 3000 }, qp: 2 },
  { id: 'forge', name: 'Heart of the Forge', giver: 'frostsmith', who: 'Brynja the Smith', req: { cb: 70, skills: { smithing: 40 } }, reqText: 'Requires Combat level 70 and Smithing level 40.',
    start: 'Talk to Brynja the Smith in Hjalmar\'s Rest.',
    intro: ['My forge needs fire from a living flame — the fire elementals of the Ashlands carry it.', 'Defeat three, and bring me four gold bars to temper the new crucible.'],
    steps: [K('fire_elemental', 3, 'Defeat <b>3 fire elementals</b>.'), H([['gold_bar', 4]], 'Smelt <b>4 gold bars</b>.'), B('frostsmith', [['gold_bar', 4]], 'Bring the gold bars to <b>Brynja</b>.', ['The crucible sings! Take this, you have earned every coin.'])],
    reward: { xp: { smithing: 5000, attack: 3000 }, coins: 5000 }, qp: 2 },
  { id: 'drake', name: 'The Ember Drake', giver: 'highmarch_mayor', who: 'Lord Aldric', req: { cb: 80, quests: ['ashfall'] }, reqText: 'Requires Combat level 80 and the quest "The Demon of Ashfall".',
    start: 'Talk to Lord Aldric in Highmarch.',
    intro: ['A great Ember Drake nests in the volcano and its fire reaches even our walls.', 'Only the strongest dare face it. Slay the drake, and Highmarch will name you its champion.'],
    steps: [K('ember_drake', 1, 'Slay the <b>Ember Drake</b> at the volcano.'), T('highmarch_mayor', 'Return to <b>Lord Aldric</b>.', ['The drake is dead! Highmarch bows to you, champion.'])],
    reward: { xp: { attack: 6000, strength: 6000, defence: 6000 }, coins: 10000, items: [['amulet_of_power', 1]] }, qp: 3 },
  { id: 'grandtour', name: 'The Grand Tour', giver: 'tutor_tip', who: 'Lumhaven Guide',
    start: 'Talk to the Lumhaven Guide in the castle courtyard.',
    intro: ['You\'ve seen Lumhaven — now see the realm! Three great walled cities stand far from here.', 'Visit Thornbury in the east, Greymantle in the northern highlands and Duskhaven in the south-west. Touch each city\'s waystone and you can travel back any time.'],
    steps: [G2(320, -120, 22, 'Visit the city of <b>Thornbury</b> (east, in Glimmerwood).'), G2(440, -360, 22, 'Visit the city of <b>Greymantle</b> (north-east, in the Stormcrown Highlands).'), G2(-500, 360, 22, 'Visit the city of <b>Duskhaven</b> (south-west, in Duskhollow).'), T('tutor_tip', 'Tell the <b>Lumhaven Guide</b> about your travels.', ['All three? You\'re a true traveller now. Take this for the road.'])],
    reward: { xp: { hitpoints: 1500, thieving: 1000 }, coins: 1000 } },
];

// ---- "where do I get that?" hints, so nobody has to tab out to a wiki ----------------------
const SOURCES = {
  egg: "from the hens' nests at Giles' farm (west of the castle)", shrimp: 'net them at the river and cook them on a fire', raw_shrimp: 'net them at the river',
  bronze_bar: 'smelt 1 copper ore + 1 tin ore at the furnace in the Dwarven Mine', iron_bar: 'smelt iron ore at a furnace (Smithing 15)', logs: 'chop any normal tree',
  cooked_meat: 'kill cows, then cook the raw beef on a fire', coal: 'mine coal rocks in the Deep Mine (ladder in the Dwarven Mine)', gold_ore: 'mine gold rocks in the Deep Mine (Mining 40)',
  gold_bar: 'smelt gold ore at a furnace (Smithing 40)', bucket_of_milk: 'milk the dairy cow with a bucket', sack_of_flour: 'pick wheat, then grind it at the millstone',
};
const hintFor = (items) => {
  const bits = (items || []).map(([id]) => SOURCES[id] && `${ITEMS[id].name.toLowerCase()}: ${SOURCES[id]}`).filter(Boolean);
  return bits.length ? ` <span class="q-hint">(${bits.join('; ')})</span>` : '';
};
// ---- build quest objects ---------------------------------------------------
function rewardText(r, qp) {
  const out = [`${qp} Quest Point${qp > 1 ? 's' : ''}`];
  for (const [sk, n] of Object.entries(r.xp || {})) out.push(`${n.toLocaleString('en-US')} ${SKILL_BY_ID[sk]?.name || sk} XP`);
  if (r.coins) out.push(`${r.coins.toLocaleString('en-US')} Coins`);
  for (const [id, n] of r.items || []) out.push(`${n > 1 ? n + ' ' : ''}${ITEMS[id]?.name || id}`);
  return out;
}
export function initQuestDefs() {
  for (const d of DEFS) {
    if (QUEST_BY_ID[d.id]) continue;
    const q = {
      id: d.id, name: d.name, start: d.start, stages: d.steps.length, reqText: d.reqText, qp: d.qp || 1, def: d,
      rewards: rewardText(d.reward, d.qp || 1),
      journal: (st) => [[st >= 1, d.intro[0]], ...d.steps.map((s, i) => [st >= i + 2, s.text + ((s.kind === 'have' || s.kind === 'bring') ? hintFor(s.items) : '')])],
    };
    QUESTS.push(q);
    QUEST_BY_ID[d.id] = q;
    if (G.quests && !G.quests[d.id]) G.quests[d.id] = { stage: 0, done: false, kc: 0 };
  }
  sortQuests();            // keep the quest list in play order
}
export function isNewQuest(id) { return DEFS.some((d) => d.id === id); }

// ---- requirements ----------------------------------------------------------
function missingReq(d) {
  const r = d.req || {};
  if (r.cb && combatLevel() < r.cb) return `You need Combat level ${r.cb}.`;
  for (const [sk, lv] of Object.entries(r.skills || {})) if ((G.skills[sk]?.level || 1) < lv) return `You need ${SKILL_BY_ID[sk].name} level ${lv}.`;
  for (const qid of r.quests || []) if (!questDone(qid)) return `You must first complete "${QUEST_BY_ID[qid]?.name}".`;
  return null;
}

// ---- stage progress --------------------------------------------------------
const cur = (d) => d.steps[questStage(d.id) - 1];
function advance(d, quiet) {
  const st = questStage(d.id);
  G.quests[d.id].kc = 0;
  if (st >= d.steps.length) { finish(d); return; }
  setQuestStage(d.id, st + 1);
  if (!quiet) Audio.click();
  const nx = d.steps[st];
  log(`Quest updated: ${d.name}`, { color: '#ffd24a' });
  // The next step may already be satisfied
  if (nx && autoDone(d, nx)) advance(d, true);
}
function finish(d) {
  const r = d.reward;
  for (const [sk, n] of Object.entries(r.xp || {})) addXp(sk, n, { raw: true });
  if (r.coins) { if (!addItem('coins', r.coins)) spawnGroundItem('coins', r.coins, G.player.pos.x, G.player.pos.z, { owner: 'me' }); }
  for (const [id, n] of r.items || []) if (!addItem(id, n)) spawnGroundItem(id, n, G.player.pos.x, G.player.pos.z, { owner: 'me' });
  completeQuest(d.id);
}
function autoDone(d, s) {
  if (s.kind === 'skill') return (G.skills[s.skill]?.level || 1) >= s.lvl;
  if (s.kind === 'have') return s.items.every(([id, n]) => hasItem(id, n));
  if (s.kind === 'goto') return !!G.player && Math.hypot(G.player.pos.x - s.x, G.player.pos.z - s.z) <= s.r;
  return false;
}
function poll() {
  if (!G.player || !G.quests) return;
  for (const d of DEFS) {
    const q = G.quests[d.id];
    if (!q || q.done || q.stage < 1) continue;
    const s = cur(d);
    if (s && autoDone(d, s)) advance(d);
  }
}
Bus.on('kill', (type) => {
  for (const d of DEFS) {
    const q = G.quests[d.id];
    if (!q || q.done || q.stage < 1) continue;
    const s = cur(d);
    if (s && s.kind === 'kill' && s.mon === type) {
      q.kc = (q.kc | 0) + 1;
      G.dirty = true;
      if (q.kc >= s.n) { log(`${d.name}: objective complete.`, { color: '#9fe0ff' }); advance(d); }
      else log(`${d.name}: ${q.kc} / ${s.n}`, { color: '#9fe0ff' });
    }
  }
});
Bus.on('inventory', () => poll());

// ---- dialogue --------------------------------------------------------------
function actionsFor(npcId, pos) {
  const acts = [];
  for (const d of DEFS) {
    const q = G.quests[d.id];
    if (!q || q.done) continue;
    if (q.stage === 0 && d.giver === npcId) {
      acts.push([d.name, () => {
        const miss = missingReq(d);
        const lines = d.intro.map((t) => [d.who, t]);
        if (miss) talk([[d.who, d.intro[0]], [d.who, `But you aren't ready yet. ${miss}`]], null, pos);
        else talk(lines, () => choose(`Start the quest <b>${d.name}</b>?`, [['Yes, I\'ll help.', () => { closeDialogue(); setQuestStage(d.id, 1); Audio.click(); log(`Quest started: ${d.name}`, { color: '#ffd24a' }); poll(); }], ['Not now.', () => closeDialogue()]], pos), pos);
      }]);
    } else if (q.stage > 0) {
      const s = cur(d);
      if (!s || s.npc !== npcId) continue;
      if (s.kind === 'talk') acts.push([d.name, () => talk(s.lines.map((t) => [d.who === 'x' ? '' : npcName(npcId), t]), () => { closeDialogue(); advance(d); }, pos)]);
      else if (s.kind === 'bring') {
        acts.push([d.name, () => {
          if (s.items.every(([id, n]) => hasItem(id, n))) {
            talk(s.lines.map((t) => [npcName(npcId), t]), () => { closeDialogue(); for (const [id, n] of s.items) removeItem(id, n); advance(d); }, pos);
          } else talk([[npcName(npcId), `Bring me ${s.items.map(([id, n]) => n + ' ' + (ITEMS[id]?.name || id).toLowerCase()).join(' and ')}, please.`]], null, pos);
        }]);
      }
    }
  }
  return acts;
}
const NAMES = {};
function npcName(id) { return NAMES[id] || (G.npcs.find((n) => n.npcId === id)?.name) || 'Villager'; }

initQuestDefs(); // register before any save is loaded
export function initQuests2() {
  setQuestTalkHook((npcId, pos, fallback) => {
    const acts = actionsFor(npcId, pos);
    if (!acts.length) return false;
    if (acts.length === 1) { acts[0][1](); return true; }
    choose('What would you like to discuss?', [...acts.map(([n, fn]) => [n, fn]), ['Something else.', () => { closeDialogue(); fallback(); }]], pos);
    return true;
  });
  setInterval(poll, 800);
  renderQuests();
}
