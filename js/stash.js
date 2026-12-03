// ============================================================================
// PureScape — stash.js
// The Shared Stash: storage that every character on this device can use.
// Handy for alts and for passing gear between characters without trading.
// ============================================================================
import { G, Bus, log, formatNum, escapeHtml } from './config.js';
import { Audio } from './audio.js';
import { ITEMS, openModal, refreshModal, addItem, removeItem, countItem, slotHtml, promptNumber, BELT, tipAttr, enableStorageUi } from './inventory.js';

const KEY = 'purescape_shared_stash_v1';
const SIZE = 120;
let qty = 1;

export function loadStash() {
  try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter((s) => s && ITEMS[s.id] && s.qty > 0) : []; } catch (e) { return []; }
}
function saveStash(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); localStorage.setItem(KEY + '_ts', String(Date.now())); } catch (e) { /* storage unavailable */ }
  Bus.emit('stashSaved');
}
/** Raw access for the cloud sync (js/cloud.js). */
export function stashSnapshot() { return { list: loadStash(), ts: Number(localStorage.getItem(KEY + '_ts') || 0) }; }
export function applyStash(list, ts) { try { localStorage.setItem(KEY, JSON.stringify(list)); localStorage.setItem(KEY + '_ts', String(ts)); } catch (e) { /* ignore */ } }
const ok = (id) => !!ITEMS[id] && !ITEMS[id].untradeable && !ITEMS[id].quest;

export function openStash() {
  Audio.click();
  openModal('Shared Stash (all your characters)', (body) => {
    const stash = loadStash();
    const coinsInStash = (stash.find((s) => s.id === 'coins') || { qty: 0 }).qty;
    body.innerHTML = `<div class="muted small" style="margin-bottom:6px">Anything you put here can be taken out by any of your characters on this device. ${stash.length} / ${SIZE} slots.</div>
      <div class="bank-wrap">
        <div class="bank-grid">${stash.map((s, i) => `<div class="slot filled" data-si="${i}"${tipAttr(s)}>${slotHtml(s.id, s.qty)}</div>`).join('') || '<span class="muted small" style="padding:8px">Empty. Click backpack items to store them.</span>'}</div>
        <div class="bank-side"><div class="side-title">Backpack</div>
          <div class="inv-grid mini">${G.inventory.map((s, i) => `<div class="slot ${s ? 'filled' : ''}" data-ii="${i}"${tipAttr(s)}>${s ? slotHtml(s.id, s.qty) : ''}</div>`).join('')}</div></div>
      </div>
      <div class="bank-bottom"><span class="lbl">Quantity:</span>${[1, 5, 10, 'All'].map((q) => `<button class="btn qty-btn ${String(qty) === String(q) || (q === 'All' && qty === Infinity) ? 'on' : ''}" data-q="${q}">${q}</button>`).join('')}
        <button class="btn btn-small" id="st-dep-coins">🪙 Store coins (${formatNum(G.coins || 0)})</button><button class="btn btn-small" id="st-wd-coins">🪙 Take coins (${formatNum(coinsInStash)})</button></div>`;
    body.querySelectorAll('.qty-btn').forEach((b) => b.addEventListener('click', () => { qty = b.dataset.q === 'All' ? Infinity : Number(b.dataset.q); refreshModal(); }));
    const put = (id, n) => {
      const list = loadStash(), ex = list.find((s) => s.id === id);
      if (ex) ex.qty += n; else if (list.length < SIZE) list.push({ id, qty: n }); else { log('Your shared stash is full.', { color: '#ff9f6a' }); return false; }
      saveStash(list); return true;
    };
    body.querySelectorAll('[data-ii]').forEach((el) => el.addEventListener('click', () => {
      const s = G.inventory[Number(el.dataset.ii)];
      if (!s) return;
      if (!ok(s.id)) { log("That can't go in the stash.", { color: '#ff9f6a' }); return; }
      const n = ITEMS[s.id].stack ? Math.min(s.qty, qty) : Math.min(countItem(s.id), qty);
      if (n > 0 && put(s.id, n)) { removeItem(s.id, n); Audio.click(); refreshModal(); }
    }));
    body.querySelectorAll('[data-si]').forEach((el) => el.addEventListener('click', () => {
      const list = loadStash(), i = Number(el.dataset.si), s = list[i];
      if (!s) return;
      if (BELT.has(s.id) && G.toolbelt?.[s.id]) { log(`You already have a ${ITEMS[s.id].name.toLowerCase()} on your toolbelt, so it stays in the stash.`, { color: '#ffd24a' }); return; }
      const want = BELT.has(s.id) ? 1 : Math.min(s.qty, qty);
      const got = addItem(s.id, want);
      if (got <= 0) { log('Your backpack is full.', { color: '#ff9f6a' }); return; }
      s.qty -= got; if (s.qty <= 0) list.splice(i, 1);
      saveStash(list); Audio.click(); refreshModal();
    }));
    body.querySelector('#st-dep-coins').addEventListener('click', () => promptNumber('Store how many coins?', (v) => { const n = Math.min(v, G.coins || 0); if (n > 0 && put('coins', n)) removeItem('coins', n); openStash(); }));
    body.querySelector('#st-wd-coins').addEventListener('click', () => promptNumber('Take how many coins?', (v) => { const list = loadStash(), ex = list.find((s) => s.id === 'coins'); if (ex) { const n = Math.min(v, ex.qty); addItem('coins', n); ex.qty -= n; saveStash(list.filter((s) => s.qty > 0)); } openStash(); }));
    enableStorageUi(body);
  }, { type: 'stash', cls: 'wide' });
}
