// ============================================================================
// 3D Realm MMO — ge.js
// The Grand Exchange: 8 offer slots. Place buy / sell offers on any tradeable
// item; the (simulated) market fills them over time at the day's guide price.
// Offers keep filling while you are away.
// ============================================================================
import { G, Bus, log, escapeHtml, formatNum, $ } from './config.js';
import { Audio } from './audio.js';
import { ITEMS, openModal, closeModal, refreshModal, addItem, removeItem, countItem, slotHtml, freeSlots } from './inventory.js';

export const GE_SLOTS = 8;
const TAX = 0.02;

const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export const tradeable = (id) => { const d = ITEMS[id]; return !!d && !d.untradeable && !d.quest && d.type !== 'currency' && id !== 'coins' && (d.value || 0) > 0; };
/** The day's guide price (shifts a few % each day, like the real market). */
export function guide(id) {
  const base = Math.max(1, ITEMS[id].value || 1);
  const day = Math.floor(Date.now() / 86400000);
  return Math.max(1, Math.round(base * (0.94 + (hash(id + day) % 13) / 100)));
}
const offers = () => (G.geOffers = G.geOffers && G.geOffers.length === GE_SLOTS ? G.geOffers : Array.from({ length: GE_SLOTS }, () => null));
const isStack = (id) => !!ITEMS[id].stack;

// ---- simulation --------------------------------------------------------------
/** How many of an offer have filled so far. */
function filledOf(o, now = Date.now()) {
  if (o.cancelled) return o.filled;
  const g = guide(o.id);
  const f = o.type === 'buy' ? (o.price >= g ? 1 : o.price >= g * 0.95 ? 0.25 : 0) : (o.price <= g ? 1 : o.price <= g * 1.05 ? 0.25 : 0);
  const T = Math.min(150, 12 + o.qty * 0.6);                    // seconds for the full amount at full speed
  return Math.min(o.qty, Math.max(o.filled || 0, Math.floor(o.qty * ((now - o.t0) / 1000) * f / T)));
}
const unitBuy = (o) => Math.min(o.price, guide(o.id));
function pending(o) {
  const filled = filledOf(o);
  if (o.type === 'buy') {
    const refund = filled * (o.price - unitBuy(o)) + (o.extraRefund || 0) - (o.refunded || 0);
    return { items: filled - (o.taken || 0), coins: Math.max(0, Math.floor(refund)), filled };
  }
  const earned = Math.floor(filled * guide(o.id) * (1 - TAX)) - (o.paid || 0);
  return { items: o.returnItems ? o.returnItems - (o.taken || 0) : 0, coins: Math.max(0, earned), filled };
}
const complete = (o) => filledOf(o) >= o.qty || o.cancelled;
function done(o) { const p = pending(o); return complete(o) && p.items <= 0 && p.coins <= 0; }

function collect(i) {
  const o = offers()[i];
  if (!o) return;
  const p = pending(o);
  let got = false;
  if (p.items > 0) {
    const n = isStack(o.id) ? p.items : Math.min(p.items, freeSlots());
    const a = n > 0 ? addItem(o.id, n) : 0;
    if (a > 0) { o.taken = (o.taken || 0) + a; got = true; } else log('Your backpack is full.', { color: '#ff9f6a' });
  }
  if (p.coins > 0) {
    if (addItem('coins', p.coins) > 0) { if (o.type === 'buy') o.refunded = (o.refunded || 0) + p.coins; else o.paid = (o.paid || 0) + p.coins; got = true; }
    else log('Your backpack is full.', { color: '#ff9f6a' });
  }
  if (got) { Audio.click(); G.dirty = true; }
  if (done(o)) offers()[i] = null;
}
function abort(i) {
  const o = offers()[i];
  if (!o || complete(o)) return;
  const f = filledOf(o), left = o.qty - f;
  o.filled = f;
  if (o.type === 'buy') o.extraRefund = (o.extraRefund || 0) + left * o.price;
  else o.returnItems = left + (o.taken || 0) * 0 + 0 + (o.returnedBase || 0);
  if (o.type === 'sell') o.returnItems = left;
  o.cancelled = true; o.qty = f;
  G.dirty = true;
  log('Grand Exchange: offer cancelled. Collect your items and coins.', { color: '#ffd24a' });
}

// ---- notifications ---------------------------------------------------------------
let timer = 0;
function check() {
  if (!G.player || !G.geOffers) return;
  let any = false;
  offers().forEach((o) => {
    if (!o || o.notified || o.cancelled) return;
    if (filledOf(o) >= o.qty) {
      o.notified = true; any = true;
      log(`Grand Exchange: your offer to ${o.type} ${o.qty} x ${ITEMS[o.id].name} has completed. Collect it at the Grand Exchange.`, { color: '#6fe08a' });
    }
  });
  if (any) { Audio.questComplete?.(); G.dirty = true; if (modalOpen) refreshModal(); }
}

// ---- UI ----------------------------------------------------------------------------
let modalOpen = false;
let ui = { view: 'main', slot: 0, id: null, qty: 1, price: 1, search: '' };

export function openGE() {
  ui = { view: 'main', slot: 0, id: null, qty: 1, price: 1, search: '' };
  modalOpen = true;
  Audio.click();
  openModal('Grand Exchange', render, { type: 'ge', cls: 'wide', onClose: () => { modalOpen = false; } });
}
const nm = (id) => escapeHtml(ITEMS[id].name);
const kbd = (el) => el.addEventListener('keydown', (e) => e.stopPropagation());

function render(body) {
  if (ui.view === 'main') return renderMain(body);
  if (ui.view === 'pick-buy') return renderPickBuy(body);
  if (ui.view === 'pick-sell') return renderPickSell(body);
  return renderOffer(body);
}
function renderMain(body) {
  const list = offers();
  body.innerHTML = `<div class="ge-top"><span>Guide prices change daily. Offers fill over time, even while you're away.</span> <button class="btn btn-small" id="ge-all">Collect all</button></div>
  <div class="ge-grid">${list.map((o, i) => {
    if (!o) return `<div class="ge-slot"><div class="ge-empty">Empty</div><div class="ge-btns"><button class="btn btn-small" data-buy="${i}">Buy</button><button class="btn btn-small" data-sell="${i}">Sell</button></div></div>`;
    const p = pending(o), fin = complete(o), pct = o.qty ? Math.round(p.filled / o.qty * 100) : 100;
    return `<div class="ge-slot ${fin ? 'ge-done' : ''}"><div class="ge-item"><div class="slot filled">${slotHtml(o.id, Math.max(1, o.qty))}</div><div><b>${o.cancelled ? 'Cancelled' : o.type === 'buy' ? 'Buying' : 'Selling'}</b> ${nm(o.id)}<br><span class="muted small">${formatNum(o.qty)} @ ${formatNum(o.price)} gp</span></div></div>
      <div class="ge-bar"><span style="width:${pct}%"></span></div><div class="muted small">${formatNum(p.filled)} / ${formatNum(o.qty)}${p.items > 0 || p.coins > 0 ? ` · ready: ${p.items > 0 ? formatNum(p.items) + ' item' + (p.items > 1 ? 's' : '') : ''}${p.items > 0 && p.coins > 0 ? ' + ' : ''}${p.coins > 0 ? formatNum(p.coins) + ' gp' : ''}` : ''}</div>
      <div class="ge-btns"><button class="btn btn-small" data-col="${i}" ${p.items > 0 || p.coins > 0 ? '' : 'disabled'}>Collect</button>${fin ? '' : `<button class="btn btn-small" data-abort="${i}">Abort</button>`}</div></div>`;
  }).join('')}</div>`;
  body.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => { ui = { ...ui, view: 'pick-buy', slot: +b.dataset.buy, search: '' }; refreshModal(); }));
  body.querySelectorAll('[data-sell]').forEach((b) => b.addEventListener('click', () => { ui = { ...ui, view: 'pick-sell', slot: +b.dataset.sell }; refreshModal(); }));
  body.querySelectorAll('[data-col]').forEach((b) => b.addEventListener('click', () => { collect(+b.dataset.col); refreshModal(); }));
  body.querySelectorAll('[data-abort]').forEach((b) => b.addEventListener('click', () => { abort(+b.dataset.abort); refreshModal(); }));
  body.querySelector('#ge-all').onclick = () => { for (let i = 0; i < GE_SLOTS; i++) collect(i); refreshModal(); };
}
function renderPickBuy(body) {
  const q = ui.search.toLowerCase();
  const ids = Object.keys(ITEMS).filter((id) => tradeable(id) && (!q || ITEMS[id].name.toLowerCase().includes(q))).sort((a, b) => ITEMS[a].name.localeCompare(ITEMS[b].name)).slice(0, 60);
  body.innerHTML = `<div class="ge-top"><button class="btn btn-small" id="ge-back">← Back</button><input class="bank-search" id="ge-search" placeholder="Search an item to buy..." value="${escapeHtml(ui.search)}"></div>
    <div class="ge-list">${ids.map((id) => `<button class="ge-row" data-id="${id}"><div class="slot filled">${slotHtml(id, 1)}</div><span>${nm(id)}</span><span class="muted">${formatNum(guide(id))} gp</span></button>`).join('') || '<div class="muted" style="padding:10px">No items match.</div>'}</div>`;
  const s = body.querySelector('#ge-search');
  kbd(s);
  s.addEventListener('input', () => { ui.search = s.value; const pos = s.selectionStart; refreshModal(); const s2 = document.getElementById('ge-search'); if (s2) { s2.focus(); s2.setSelectionRange(pos, pos); } });
  body.querySelector('#ge-back').onclick = () => { ui.view = 'main'; refreshModal(); };
  body.querySelectorAll('.ge-row').forEach((b) => b.addEventListener('click', () => { const id = b.dataset.id; ui = { ...ui, view: 'offer', type: 'buy', id, qty: 1, price: guide(id) }; refreshModal(); }));
  setTimeout(() => s.focus(), 30);
}
function renderPickSell(body) {
  const seen = new Map();
  for (const s of G.inventory) if (s && tradeable(s.id)) seen.set(s.id, (seen.get(s.id) || 0) + s.qty);
  body.innerHTML = `<div class="ge-top"><button class="btn btn-small" id="ge-back">← Back</button><span>Choose an item from your backpack to sell</span></div>
    <div class="ge-list">${[...seen].map(([id, n]) => `<button class="ge-row" data-id="${id}"><div class="slot filled">${slotHtml(id, n)}</div><span>${nm(id)}</span><span class="muted">${formatNum(guide(id))} gp</span></button>`).join('') || '<div class="muted" style="padding:10px">You have nothing the Exchange will take.</div>'}</div>`;
  body.querySelector('#ge-back').onclick = () => { ui.view = 'main'; refreshModal(); };
  body.querySelectorAll('.ge-row').forEach((b) => b.addEventListener('click', () => { const id = b.dataset.id; ui = { ...ui, view: 'offer', type: 'sell', id, qty: seen.get(id), price: guide(id) }; refreshModal(); }));
}
function renderOffer(body) {
  const id = ui.id, g = guide(id), buy = ui.type === 'buy', have = buy ? countItem('coins') : countItem(id);
  body.innerHTML = `<div class="ge-top"><button class="btn btn-small" id="ge-back">← Back</button><b>${buy ? 'Buy' : 'Sell'} ${nm(id)}</b></div>
    <div class="ge-offer"><div class="slot filled">${slotHtml(id, 1)}</div>
    <div class="ge-form">
      <label>Quantity <input type="number" id="ge-qty" min="1" value="${ui.qty}"></label>
      <div class="ge-presets">${(buy ? [1, 10, 100, 1000] : [1, 10, 100]).map((n) => `<button class="btn btn-small" data-q="${n}">${n}</button>`).join('')}${buy ? '' : `<button class="btn btn-small" data-q="${have}">All</button>`}</div>
      <label>Price each (gp) <input type="number" id="ge-price" min="1" value="${ui.price}"></label>
      <div class="ge-presets"><button class="btn btn-small" data-p="-5">-5%</button><button class="btn btn-small" data-p="0">Guide (${formatNum(g)})</button><button class="btn btn-small" data-p="5">+5%</button></div>
      <div class="muted small" id="ge-sum"></div>
      <button class="btn btn-primary" id="ge-ok">Confirm offer</button>
    </div></div>`;
  const qty = body.querySelector('#ge-qty'), price = body.querySelector('#ge-price'), sum = body.querySelector('#ge-sum');
  kbd(qty); kbd(price);
  const upd = () => { ui.qty = Math.max(1, Math.floor(+qty.value || 1)); ui.price = Math.max(1, Math.floor(+price.value || 1)); const tot = ui.qty * ui.price; sum.innerHTML = buy ? `Total: <b>${formatNum(tot)} gp</b> (you have ${formatNum(have)})${ui.price < g * 0.95 ? ' · <span style="color:#ff9f6a">below the guide price — may never fill</span>' : ''}` : `Expected: <b>${formatNum(Math.floor(tot * (1 - TAX)))} gp</b> after the ${TAX * 100}% Exchange tax (you have ${formatNum(have)} items)${ui.price > g * 1.05 ? ' · <span style="color:#ff9f6a">above the guide price — may never fill</span>' : ''}`; };
  qty.addEventListener('input', upd); price.addEventListener('input', upd); upd();
  body.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { qty.value = b.dataset.q; upd(); }));
  body.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { price.value = Math.max(1, Math.round(g * (1 + +b.dataset.p / 100))); upd(); }));
  body.querySelector('#ge-back').onclick = () => { ui.view = buy ? 'pick-buy' : 'pick-sell'; refreshModal(); };
  body.querySelector('#ge-ok').onclick = () => {
    upd();
    const total = ui.qty * ui.price;
    if (buy) { if (countItem('coins') < total) { Audio.error(); log('You do not have enough coins for that offer.', { color: '#ff6060' }); return; } removeItem('coins', total); }
    else { if (countItem(id) < ui.qty) { Audio.error(); log("You don't have that many to sell.", { color: '#ff6060' }); return; } removeItem(id, ui.qty); }
    offers()[ui.slot] = { type: ui.type, id, qty: ui.qty, price: ui.price, t0: Date.now(), filled: 0 };
    G.dirty = true; Audio.click();
    log(`Grand Exchange: offer placed to ${ui.type} ${ui.qty} x ${ITEMS[id].name}.`, { color: '#9fe0ff' });
    ui.view = 'main'; refreshModal();
  };
}

export function initGE() {
  Bus.on('openGE', openGE);
  clearInterval(timer);
  timer = setInterval(check, 4000);
  setTimeout(check, 1500);
}
