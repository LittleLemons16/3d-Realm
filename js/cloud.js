// ============================================================================
// PureScape — cloud.js
// Optional email + password accounts (Firebase Auth) with cloud saves (Firestore), so the same
// characters are available on every device. Local saves keep working with no account; signing in
// merges the two (the newest copy of each character wins) and every save is then mirrored online.
// ============================================================================
import { Bus, G } from './config.js';
import { FIREBASE_CONFIG } from './firebase-config.js';
import { readLocalSave, writeLocalSave, listCharacters } from './save.js';
import { stashSnapshot, applyStash } from './stash.js';

const STASH_ID = '__stash';

const V = '10.12.2';
const CDN = (m) => `https://www.gstatic.com/firebasejs/${V}/firebase-${m}.js`;

let fb = null;          // { auth, db, A, F } once the SDK is loaded
let loading = null;
let user = null;
const pushTimers = new Map();
let lastPush = new Map();

export const cloudConfigured = () => !!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);
export const cloudEmail = () => (user ? user.email : '');
export const cloudSignedIn = () => !!user;

async function load() {
  if (!cloudConfigured()) throw new Error('Cloud accounts are not set up yet.');
  if (fb) return fb;
  if (!loading) {
    loading = (async () => {
      const [app, A, F] = await Promise.all([import(CDN('app')), import(CDN('auth')), import(CDN('firestore'))]);
      const a = app.initializeApp(FIREBASE_CONFIG);
      fb = { auth: A.getAuth(a), db: F.getFirestore(a), A, F };
      await new Promise((res) => {
        const off = A.onAuthStateChanged(fb.auth, (u) => { user = u; res(); off(); });
      });
      A.onAuthStateChanged(fb.auth, (u) => { user = u; Bus.emit('cloudAuth', u); });
      if (user && !G.started) {      // already signed in on this device: quietly fetch anything newer from the cloud
        cloudSync().then((r) => {
          if (r.ok && r.pulled && !G.started) { try { sessionStorage.setItem('3dr_acct_msg', `Synced: ${r.pulled} character${r.pulled > 1 ? 's' : ''} updated from your account.`); } catch (e) { /* ignore */ } location.reload(); }
        }).catch(() => {});
      }
      return fb;
    })().catch((e) => { loading = null; throw e; });
  }
  return loading;
}

/** Call once at start-up: restores a previous sign-in quietly. */
export function initCloud() {
  if (!cloudConfigured()) return;
  load().catch(() => {});
}

function niceError(e) {
  const c = String(e && e.code || '');
  if (c.includes('invalid-email')) return 'That email address is not valid.';
  if (c.includes('email-already-in-use')) return 'That email already has an account. Use Sign in.';
  if (c.includes('weak-password')) return 'Password must be at least 6 characters.';
  if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found')) return 'Wrong email or password.';
  if (c.includes('too-many-requests')) return 'Too many tries. Please wait a minute.';
  if (c.includes('network')) return 'No connection. Check your internet and try again.';
  if (c.includes('permission-denied')) return 'Cloud saves are not allowed yet (Firestore rules need setting up).';
  return (e && e.message) || 'Something went wrong.';
}

export async function cloudSignUp(email, password) {
  try { const f = await load(); await f.A.createUserWithEmailAndPassword(f.auth, email, password); user = f.auth.currentUser || user; return { ok: true }; }
  catch (e) { return { ok: false, error: niceError(e) }; }
}
export async function cloudSignIn(email, password) {
  try { const f = await load(); await f.A.signInWithEmailAndPassword(f.auth, email, password); user = f.auth.currentUser || user; return { ok: true }; }
  catch (e) { return { ok: false, error: niceError(e) }; }
}
export async function cloudSignOut() {
  try { const f = await load(); await f.A.signOut(f.auth); lastPush = new Map(); return { ok: true }; }
  catch (e) { return { ok: false, error: niceError(e) }; }
}
export async function cloudReset(email) {
  try { const f = await load(); await f.A.sendPasswordResetEmail(f.auth, email); return { ok: true }; }
  catch (e) { return { ok: false, error: niceError(e) }; }
}

const readTombs = () => { try { return JSON.parse(localStorage.getItem('purescape_deleted_v1') || '{}') || {}; } catch (e) { return {}; } };
const writeTombs = (t) => { try { localStorage.setItem('purescape_deleted_v1', JSON.stringify(t)); } catch (e) { /* ignore */ } };
const docId = (name) => encodeURIComponent(String(name).toLowerCase());
const charsCol = (f) => f.F.collection(f.db, 'users', user.uid, 'chars');

/** Merges this device with the cloud. Returns how many characters changed on this device. */
export async function cloudSync() {
  if (!user && fb) user = fb.auth.currentUser || null;
  if (!user) return { ok: false, error: 'Not signed in.' };
  try {
    const f = await load();
    const snap = await f.F.getDocs(charsCol(f));
    const remote = new Map();
    snap.forEach((d) => { const v = d.data(); if (v && v.json) remote.set(d.id, v); });
    let pulled = 0, pushed = 0;
    // the shared stash travels with the account too
    { const rs = remote.get(STASH_ID), ls = stashSnapshot(); remote.delete(STASH_ID);
      let list = null; try { list = rs ? JSON.parse(rs.json) : null; } catch (e) { list = null; }
      if (list && (rs.savedAt || 0) > ls.ts) { applyStash(list, rs.savedAt); pulled++; }
      else if (ls.list.length && ls.ts > ((rs && rs.savedAt) || 0)) { await pushStash(); pushed++; } }
    const seen = new Set();
    for (const [id, v] of remote) {
      let data; try { data = JSON.parse(v.json); } catch (e) { continue; }
      const local = readLocalSave(data.username);
      seen.add(id);
      const tombs = readTombs(), tb = tombs[String(data.username).toLowerCase()];
      if (tb && !local && (v.savedAt || data.savedAt || 0) <= tb) {          // deleted on this device: remove the cloud copy instead of restoring it
        try { await f.F.deleteDoc(f.F.doc(f.db, 'users', user.uid, 'chars', id)); delete tombs[String(data.username).toLowerCase()]; writeTombs(tombs); } catch (e) { /* retry next sync */ }
        continue;
      }
      const rt = v.savedAt || data.savedAt || 0;
      const lt = local ? (local.savedAt || 0) : -1;
      if (rt > lt) { if (writeLocalSave(data)) pulled++; }
      else if (lt > rt) { await pushNow(local); pushed++; }
    }
    for (const name of listCharacters()) {
      if (seen.has(docId(name))) continue;
      const local = readLocalSave(name);
      if (local) { await pushNow(local); pushed++; }
    }
    return { ok: true, pulled, pushed };
  } catch (e) { return { ok: false, error: niceError(e) }; }
}

async function pushStash() {
  if (!user || !fb) return;
  const { list, ts } = stashSnapshot();
  await fb.F.setDoc(fb.F.doc(fb.db, 'users', user.uid, 'chars', STASH_ID), { name: 'Shared stash', savedAt: ts || Date.now(), json: JSON.stringify(list) });
}
async function pushNow(data) {
  if (!user || !fb || !data || !data.username) return;
  const f = fb;
  await f.F.setDoc(f.F.doc(f.db, 'users', user.uid, 'chars', docId(data.username)), {
    name: data.username, savedAt: data.savedAt || Date.now(), json: JSON.stringify(data),
  });
}

// Mirror every local save to the cloud (at most once every 20 s per character; the last change always goes up).
Bus.on('saved', (data) => {
  if (!user || !fb || !data) return;
  const key = String(data.username).toLowerCase();
  clearTimeout(pushTimers.get(key));
  const since = Date.now() - (lastPush.get(key) || 0);
  const wait = since > 8000 ? 500 : 8000 - since;
  pushTimers.set(key, setTimeout(() => { lastPush.set(key, Date.now()); pushNow(data).catch(() => {}); }, wait));
});
Bus.on('stashSaved', () => { if (user && fb) pushStash().catch(() => {}); });
// leaving the page: send anything still waiting right now
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden' || !user || !fb) return;
  for (const [key, t] of pushTimers) { clearTimeout(t); const d = readLocalSave(key); if (d) pushNow(d).catch(() => {}); }
  pushTimers.clear();
});
Bus.on('charDeleted', (name) => {
  if (!user || !fb) return;
  fb.F.deleteDoc(fb.F.doc(fb.db, 'users', user.uid, 'chars', docId(name))).catch(() => {});
});
