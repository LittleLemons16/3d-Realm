// ============================================================================
// 3D Realm MMO — friends.js
// Friends list: search by name, add, and see who is online (via PeerJS presence).
// ============================================================================
import { G, Bus, $, log, sanitizeName, escapeHtml } from './config.js';
import { checkOnline } from './network.js';
import { Audio } from './audio.js';

const status = {};      // lowercase name -> {online, world, t} | null (unknown)
let result = null;      // search result {name, state: 'busy'|'online'|'offline'|'unknown'|'self'|'dup', world}
let timer = 0;
let panelActive = false;

const key = (n) => n.toLowerCase();
const isFriend = (n) => (G.friends || []).some((f) => key(f) === key(n));

export function addFriend(name) {
  name = sanitizeName(name);
  if (!name) return;
  if (key(name) === key(G.profile.username)) { log("You can't add yourself as a friend.", { color: '#ff9f6a' }); return; }
  if (isFriend(name)) { log(`${name} is already on your friends list.`, { color: '#ff9f6a' }); return; }
  if ((G.friends || []).length >= 100) { log('Your friends list is full.', { color: '#ff9f6a' }); return; }
  (G.friends = G.friends || []).push(name);
  G.dirty = true;
  log(`${name} has been added to your friends list.`, { color: '#9fe0ff' });
  Audio.click();
  refreshOne(name);
  if (panelActive) render();
}
function removeFriend(name) {
  G.friends = (G.friends || []).filter((f) => key(f) !== key(name));
  delete status[key(name)];
  G.dirty = true;
  render();
}

async function refreshOne(name) {
  const prev = status[key(name)];
  const r = await checkOnline(name);
  status[key(name)] = r && { ...r, t: Date.now() };
  if (r && r.online && prev && prev.online === false) log(`${name} has logged in${r.world ? ' on ' + r.world : ''}.`, { color: '#6fe08a' });
  if (panelActive) render();
}
export async function refreshAll() {
  await Promise.all((G.friends || []).map((f) => refreshOne(f)));
}

async function search(name) {
  name = sanitizeName(name);
  if (!name) return;
  if (key(name) === key(G.profile.username)) { result = { name, state: 'self' }; render(); return; }
  if (isFriend(name)) { result = { name, state: 'dup' }; render(); return; }
  result = { name, state: 'busy' };
  render();
  const r = await checkOnline(name);
  if (!result || key(result.name) !== key(name)) return;
  result = r === null ? { name, state: 'unknown' } : r.online ? { name, state: 'online', world: r.world } : { name, state: 'offline' };
  render();
}

function render() {
  const panel = $('panel-friends');
  if (!panel) return;
  const list = (G.friends || []).slice().sort((a, b) => {
    const oa = status[key(a)]?.online ? 0 : 1, ob = status[key(b)]?.online ? 0 : 1;
    return oa - ob || a.localeCompare(b);
  });
  const online = list.filter((f) => status[key(f)]?.online).length;
  let res = '';
  if (result) {
    const n = escapeHtml(result.name);
    const msg = { busy: `Searching for <b>${n}</b>…`, self: "That's you!", dup: `<b>${n}</b> is already your friend.`, unknown: `Couldn't check <b>${n}</b> (multiplayer unreachable). You can still add them.`,
      online: `<b>${n}</b> is <span class="fr-on">online</span>${result.world ? ' on ' + escapeHtml(result.world) : ''}.`, offline: `No online player named <b>${n}</b>. They may be offline.` }[result.state];
    const canAdd = result.state === 'online' || result.state === 'offline' || result.state === 'unknown';
    res = `<div class="fr-result">${msg}${canAdd ? ` <button class="btn btn-small" id="fr-add">${result.state === 'online' ? 'Add friend' : 'Add anyway'}</button>` : ''}</div>`;
  }
  panel.innerHTML = `<div class="panel-title">Friends <span class="muted small">${online}/${list.length} online</span></div>
    <div class="fr-search"><input id="fr-input" maxlength="12" placeholder="Search player name" autocomplete="off"><button class="btn btn-small" id="fr-go">Search</button></div>
    ${res}
    <div class="fr-list">${list.length ? list.map((f) => {
      const st = status[key(f)];
      const txt = st === undefined ? '<span class="muted">checking…</span>' : st === null ? '<span class="muted">unknown</span>' : st.online ? `<span class="fr-on">● Online${st.world ? ' · ' + escapeHtml(st.world) : ''}</span>` : '<span class="fr-off">○ Offline</span>';
      return `<div class="fr-row"><span class="fr-name">${escapeHtml(f)}</span>${txt}<button class="btn btn-small fr-del" data-f="${escapeHtml(f)}" title="Remove">✕</button></div>`;
    }).join('') : '<div class="muted small" style="padding:8px">No friends yet. Search a name above, or right-click a player and choose Add friend.</div>'}</div>
    <button class="btn btn-small" id="fr-refresh" style="margin-top:6px">⟳ Refresh</button>`;
  const inp = panel.querySelector('#fr-input');
  if (result && result.state !== 'busy') inp.value = result.name;
  const go = () => search(inp.value);
  panel.querySelector('#fr-go').onclick = go;
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); });
  inp.addEventListener('keyup', (e) => e.stopPropagation());
  panel.querySelector('#fr-add')?.addEventListener('click', () => { addFriend(result.name); result = null; render(); });
  panel.querySelector('#fr-refresh').onclick = () => { for (const f of list) delete status[key(f)]; render(); refreshAll(); };
  panel.querySelectorAll('.fr-del').forEach((b) => b.addEventListener('click', () => removeFriend(b.dataset.f)));
}

export function renderFriendsTab() { panelActive = true; render(); refreshAll(); }
export function friendsTabHidden() { panelActive = false; }

export function initFriends() {
  Bus.on('addFriend', addFriend);
  // Background check so you get "X has logged in" even with the tab closed
  clearInterval(timer);
  timer = setInterval(() => { if ((G.friends || []).length) refreshAll(); }, 45000);
  setTimeout(() => { if ((G.friends || []).length) refreshAll(); }, 6000);
}
