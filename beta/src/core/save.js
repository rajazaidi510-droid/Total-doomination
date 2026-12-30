// Save slots: IndexedDB, localStorage when IndexedDB is missing, broken or hanging (Safari does all three).
// A save is checked and serialised first, then written in one atomic step, so a failed save leaves the old one.
// Browser only. new Date() here is slot metadata for the menu; it never reaches S.
import { P, IDS } from '../map/data.js';

const DB = 'doomination-beta', STORE = 'saves', KEY = 'doomination-beta-slot:', MARK = 'doomination-beta-marker';
const MAX_TEXT = 5e6, TIMEOUT = 3000;
const fail = msg => { throw new Error(msg); };
const ls = () => { try { return globalThis.localStorage || null; } catch { return null; } };

// ---- validation ----
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
function walk(v, strict, depth) {
  if (typeof v === 'number') return Number.isFinite(v) || fail('a number is broken');
  if (typeof v === 'string') return !strict || (v.length <= 4000 && !v.includes('<')) || fail('it contains text that does not belong in a save');
  if (v === null || typeof v === 'boolean') return true;
  if (typeof v !== 'object' || depth > 14) return fail('it contains something that cannot be saved');
  for (const k in v) {
    if (BAD_KEYS.has(k)) fail('it contains a forbidden key');
    walk(v[k], strict, depth + 1);
  }
  return true;
}
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const count = v => Number.isInteger(v) && v >= 0;

// throws a plain reason; strict adds the checks for text that came from outside
function check(S, strict = false) {
  if (!isObj(S) || S.v !== 1) fail('it is not a save from this game');
  walk(S, strict, 0);
  if (!count(S.seed) || !count(S.rng) || !count(S.t) || !count(S.nextId)) fail('the clock or dice are damaged');
  for (const k of ['prov', 'nat', 'armies', 'battles', 'holds', 'market', 'rel', 'blocs', 'puppets', 'spies']) if (!isObj(S[k])) fail(`"${k}" is missing`);
  for (const k of ['order', 'wars', 'pacts', 'truces', 'offers', 'deals', 'sanctions', 'demands', 'votes', 'news', 'disputes', 'links', 'chron']) if (!Array.isArray(S[k])) fail(`"${k}" is missing`);
  if (!Object.hasOwn(S.nat, S.player)) fail('your nation is missing');
  if (S.order.length !== Object.keys(S.nat).length || !S.order.every(id => Object.hasOwn(S.nat, id))) fail('the list of nations does not match');
  for (const nid of S.order) {
    const n = S.nat[nid];
    if (!isObj(n) || !isObj(n.res) || !Object.values(n.res).every(x => typeof x === 'number' && x >= 0) || !Array.isArray(n.techs)) fail('a nation is damaged');
    if (strict && !/^#[0-9a-f]{3,8}$/i.test(n.color)) fail('a nation has a damaged colour');
  }
  const known = IDS.length > 0;
  for (const pid in S.prov) {
    const p = S.prov[pid];
    if (known && !P[pid]) fail('it was made for a different map');
    if (!isObj(p) || !isObj(p.units) || !isObj(p.b) || !Array.isArray(p.q) || !Array.isArray(p.rq)) fail('a province is damaged');
    if (p.own !== null && !Object.hasOwn(S.nat, p.own)) fail('a province belongs to nobody we know');
    if (!Object.values(p.units).every(count)) fail('an army count is damaged');
  }
  if (known && Object.keys(S.prov).length !== IDS.length) fail('provinces are missing');
  return S;
}

export function migrate(S) {
  if (!isObj(S) || typeof S.v !== 'number') fail('This is not a save from this game.');
  if (S.v > 1) fail('This save comes from a newer version. Update the game first.');
  S.disputes ??= []; S.links ??= []; S.pass ??= {}; S.sites ??= []; S.bids ??= []; S.chron ??= []; S.climate ??= 0; S.chaos ??= 'normal';
  return S;
}

function parse(text, strict) {
  if (typeof text !== 'string' || text.length > MAX_TEXT) fail('That file is too big to be a save.');
  let data;
  try { data = JSON.parse(text.trim()); } catch { fail('That is not a save: the text is cut off or damaged.'); }
  const S = data?.game === DB ? data.S : data;
  try { return check(migrate(S), strict); } catch (e) {
    throw new Error(/^[A-Z]/.test(e.message) ? e.message : `This save cannot be used: ${e.message}.`);
  }
}

export const exportText = S => JSON.stringify({ game: DB, S });
export const importText = str => parse(str, true);

// ---- IndexedDB ----
let handle = null;
function openDB() {
  return handle ||= new Promise((resolve, reject) => {
    const drop = e => { handle = null; reject(e); };
    const timer = setTimeout(() => drop(new Error('Storage did not answer.')), TIMEOUT);
    let req;
    try { req = globalThis.indexedDB.open(DB, 1); } catch (e) { clearTimeout(timer); return drop(e); }
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'slot' });
    req.onerror = () => { clearTimeout(timer); drop(req.error); };
    req.onsuccess = () => {
      clearTimeout(timer);
      const db = req.result;
      db.onversionchange = db.onclose = () => { db.close(); handle = null; };
      resolve(db);
    };
  });
}

// run(store) must issue its requests synchronously: Safari closes a transaction across an await
async function once(mode, run) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode), out = run(tx.objectStore(STORE));
    const timer = setTimeout(() => reject(new Error('Storage did not answer.')), TIMEOUT * 2);
    tx.oncomplete = () => { clearTimeout(timer); resolve(out?.result); };
    tx.onerror = tx.onabort = () => { clearTimeout(timer); reject(tx.error || new Error('Storage refused.')); };
  });
}
const idb = (mode, run) => once(mode, run).catch(() => { handle = null; return once(mode, run); }); // iOS drops the connection after sleep

const lsRead = slot => { try { return JSON.parse(ls().getItem(KEY + slot)); } catch { return null; } };

async function records() {
  const out = new Map();
  let db = [];
  try { db = await idb('readonly', s => s.getAll()) || []; } catch { /* fall back to localStorage */ }
  for (const r of db) out.set(r.slot, r);
  const store = ls();
  if (store) for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (!k?.startsWith(KEY)) continue;
    const r = lsRead(k.slice(KEY.length));
    if (r && !(out.get(r.slot)?.at >= r.at)) out.set(r.slot, r);
  }
  return out;
}

export async function listSaves() {
  return [...(await records()).values()].map(({ data, prev, by, ...meta }) => meta).sort((a, b) => b.at - a.at);
}

let queue = Promise.resolve(); // saves finish in the order they were asked for
// slot -> the text this tab last read or wrote. If another tab has saved since and ours has not changed,
// ours is stale: hiding or closing an old second tab must not put it over the newer game.
const known = new Map(), TAB = Math.random().toString(36).slice(2);

export function save(slot, S) {
  let text, meta;
  try {
    check(S);
    text = JSON.stringify(S);
    meta = { slot: String(slot), name: S.nat[S.player].name, player: S.player, t: S.t, at: +new Date(), size: text.length };
  } catch (e) {
    return Promise.reject(new Error(`The game could not be saved (${e.message}). Your last save is untouched.`));
  }
  const write = async () => {
    const stale = cur => known.get(meta.slot) === text && !!cur?.by && cur.by !== TAB && cur.data !== text;
    const rec = { ...meta, by: TAB, data: text };
    globalThis.navigator?.storage?.persist?.().catch(() => {}); // asks the browser not to evict the saves
    let old = false;
    try {
      await idb('readwrite', s => {
        const get = s.get(meta.slot);
        get.onsuccess = () => { if (!stale(get.result)) s.put({ ...rec, prev: get.result?.data ?? null }); else old = true; };
      });
      if (!old) ls()?.removeItem(KEY + meta.slot);
    } catch {
      if (stale(lsRead(meta.slot))) return meta;
      const put = () => ls().setItem(KEY + meta.slot, JSON.stringify(rec));
      try { put(); } catch {
        try { ls().removeItem('doomination-beta-rescue'); put(); } // the reload copy is as big as a save: give up its room
        catch { fail('There is no room to save. Your last save is untouched.'); }
      }
    }
    if (old) return meta;
    known.set(meta.slot, text);
    try { ls()?.setItem(MARK, JSON.stringify({ slot: meta.slot, at: meta.at, t: meta.t })); } catch { /* the marker is a convenience */ }
    return meta;
  };
  const done = queue.then(write);
  queue = done.catch(() => {});
  return done;
}

// synchronous, for reopening after an accidental reload
export function lastSave() { try { return JSON.parse(ls().getItem(MARK)); } catch { return null; } }

// null when there is no such slot; falls back to the previous good copy
export async function load(slot) {
  const r = (await records()).get(String(slot));
  if (!r) return null;
  try {
    const S = parse(r.data);
    known.set(String(slot), r.data);
    return S;
  } catch (e) {
    if (r.prev) return parse(r.prev);
    throw e;
  }
}

export async function remove(slot) {
  await queue;
  known.delete(String(slot));
  try { await idb('readwrite', s => s.delete(String(slot))); } catch { /* no IndexedDB here */ }
  ls()?.removeItem(KEY + slot);
  if (lastSave()?.slot === slot) ls()?.removeItem(MARK);
}
