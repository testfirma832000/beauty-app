// Speicher auf dem Gerät: Einträge in localStorage, Belege (Bilder/PDF) in IndexedDB.
import { SEED_CATEGORIES, seedTreatments, seedShops } from './data.js';
import { isDate } from './util.js';
import { stamp } from './merge.js';

export const KEY = 'beautybook-state';
export const PREFS = 'beautybook-prefs';

const fresh = () => ({
  v: 1,
  profile: { name: '', company: '', street: '', city: '', photo: '', m: 0 },
  deleted: {},
  cats: structuredClone(SEED_CATEGORIES),
  treatments: seedTreatments(),
  income: [],
  expenses: [],
  closings: [],
  moves: [],
  online: [],
  checks: [],
  shops: seedShops(),
});

const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const okEntry = x => isObj(x) && typeof x.id === 'string' && isDate(String(x.date)) && Number.isSafeInteger(x.cents);

// Früher standen Einlage und Entnahme im Abschluss, jetzt sind es eigene Einträge. Feste Kennungen und übernommene
// Zeitstempel sorgen dafür, dass alle Geräte und alte Sicherungen zum selben Ergebnis kommen.
export function movesFromClosings(s) {
  for (const c of s.closings) {
    if (!c.withdrawn && !c.deposited) continue;
    for (const [dir, cents] of [['in', c.deposited], ['out', c.withdrawn]]) {
      const id = `mv-${dir}-${c.date}`;
      if (cents > 0 && !s.moves.some(x => x.id === id)) s.moves.push({ id, date: c.date, dir, pay: 'cash', cents, note: c.note ?? '', ...(c.m && { m: c.m }) });
    }
    // Der Bestand wird jetzt nach der Entnahme gezählt
    Object.assign(c, { put: c.deposited || 0, take: c.withdrawn, counted: c.counted - c.withdrawn, withdrawn: 0 });
    delete c.deposited;
  }
  return s;
}

// Es gibt nur noch zwei Zahlungsarten: Bar/Kasse ('cash') und PayPal/Online-Banking ('paypal'). Frühere Einträge mit
// 'bank' gehören jetzt zu 'paypal', und der PayPal-Teil alter Abschlüsse wird ein eigener Abschluss mit gleicher Differenz.
export function twoWays(s) {
  const bank = (list, date) => list.filter(x => x.pay === 'bank' && x.date === date).reduce((n, x) => n + x.cents, 0);
  for (const c of s.closings) {
    if (c.ppIn == null) continue;
    const { ppIn, ppCounted = null, date } = c, id = `o-${date}`;
    const ppOut = (c.ppOut || 0) + bank(s.expenses, date), ppPut = bank(s.moves.filter(x => x.dir === 'in'), date), ppTake = bank(s.moves.filter(x => x.dir === 'out'), date);
    if ((ppIn || ppOut || ppPut || ppTake || ppCounted != null) && !s.online.some(x => x.id === id)) {
      s.online.push({ id, date, at: c.at, ppIn, ppOut, ppPut, ppTake, counted: ppCounted == null ? null : ppCounted + (c.ppOut || 0) + ppPut, note: '', ...(c.m && { m: c.m }) });
    }
    delete c.ppIn; delete c.ppOut; delete c.ppCounted;
  }
  for (const x of [...s.expenses, ...s.moves, ...s.shops]) if (x.pay === 'bank') x.pay = 'paypal';
  return s;
}

// Prüft Daten aus Speicher oder Sicherung. Wirft, statt still etwas wegzulassen.
export function validate(s) {
  if (isObj(s)) { s.closings ??= []; s.shops ??= seedShops(); s.moves ??= []; s.online ??= []; s.checks ??= []; }   // Daten aus älteren Versionen
  const ok = isObj(s) && s.v === 1 && isObj(s.profile)
    && ['cats', 'treatments', 'income', 'expenses', 'closings', 'shops', 'moves', 'online', 'checks'].every(k => Array.isArray(s[k]))
    && s.cats.every(c => isObj(c) && typeof c.id === 'string' && typeof c.de === 'string')
    && s.treatments.every(t => isObj(t) && typeof t.id === 'string' && typeof t.de === 'string' && Number.isSafeInteger(t.cents))
    && s.income.every(e => okEntry(e) && Array.isArray(e.items) && e.items.every(i => isObj(i) && Number.isSafeInteger(i.cents))
      && [e.vou, e.vface, e.tip].every(v => v == null || (Number.isSafeInteger(v) && v >= 0)))
    && s.expenses.every(e => okEntry(e) && (e.receipt == null || (isObj(e.receipt) && typeof e.receipt.id === 'string')))
    && s.closings.every(c => isObj(c) && typeof c.id === 'string' && isDate(String(c.date))
      && ['start', 'cashIn', 'cashOut', 'counted', 'withdrawn'].every(k => Number.isSafeInteger(c[k])) && [c.ppIn, c.ppOut, c.ppCounted, c.deposited].every(v => v == null || Number.isSafeInteger(v)))
    && s.moves.every(x => okEntry(x) && ['in', 'out'].includes(x.dir) && ['cash', 'paypal', 'bank'].includes(x.pay))
    && s.online.every(c => isObj(c) && typeof c.id === 'string' && isDate(String(c.date)) && ['ppIn', 'ppOut', 'ppPut', 'ppTake'].every(k => Number.isSafeInteger(c[k])) && (c.counted == null || Number.isSafeInteger(c.counted)))
    && s.checks.every(x => isObj(x) && typeof x.id === 'string' && isDate(String(x.date)) && typeof x.what === 'string' && Number.isFinite(x.at))
    && s.shops.every(x => isObj(x) && typeof x.id === 'string' && typeof x.name === 'string')
    && ['name', 'company', 'street', 'city', 'photo'].every(k => typeof s.profile[k] === 'string')
    && (s.profile.tax === undefined || (isObj(s.profile.tax) && ['skr', 'berater', 'mandant'].every(k => typeof s.profile.tax[k] === 'string') && isObj(s.profile.tax.accounts) && [s.profile.tax.vatFrom, s.profile.tax.vouchers].every(v => v === undefined || typeof v === 'string')))
    && s.expenses.every(e => e.vat == null || (Number.isFinite(e.vat) && e.vat >= 0 && e.vat < 100))
    && (s.profile.tax?.rates === undefined || (Array.isArray(s.profile.tax.rates) && s.profile.tax.rates.every(r => isObj(r) && typeof r.from === 'string' && Number.isFinite(r.full) && Number.isFinite(r.low))))
    && (s.deleted === undefined || (isObj(s.deleted) && Object.values(s.deleted).every(Number.isFinite)));
  if (!ok) throw new Error('invalid');
  return twoWays(movesFromClosings(s));
}

export function load() {
  const raw = localStorage.getItem(KEY);
  if (!raw) return { state: fresh(), healthy: true };
  try {
    const state = validate(JSON.parse(raw));
    // Daten aus der Zeit vor dem Abgleich: Abweichungen von der Start-Preisliste als Änderung vermerken
    if (!state.deleted) stamp(fresh(), state, 1);
    return { state, healthy: true };
  }
  catch {
    // Beschädigte Daten nicht überschreiben, sondern beiseitelegen
    localStorage.setItem(KEY + '-defekt-' + Date.now(), raw);
    return { state: fresh(), healthy: false };
  }
}

export const save = state => localStorage.setItem(KEY, JSON.stringify(state));

let dbp;
const db = () => dbp ??= new Promise((ok, no) => {
  const r = indexedDB.open('beautybook', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('receipts', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { dbp = null; no(r.error); };
});

async function tx(mode, fn) {
  const d = await db();
  return new Promise((ok, no) => {
    const t = d.transaction('receipts', mode), req = fn(t.objectStore('receipts'));
    t.oncomplete = () => ok(req?.result);
    t.onerror = t.onabort = () => no(t.error);
  });
}

// Beleg: { id, type, name, buf }
export const putReceipts = list => tx('readwrite', s => { list.forEach(r => s.put(r)); });
export const getReceipt = id => tx('readonly', s => s.get(id));
export const receiptIds = () => tx('readonly', s => s.getAllKeys());
export const dropReceipts = ids => tx('readwrite', s => { ids.forEach(id => s.delete(id)); });
