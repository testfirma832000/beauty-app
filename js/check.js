// Tagesliste: Ist der Tag abgeschlossen und exportiert? checks hält Exporte und „Erledigt“ fest, je Eintrag { id, date, what, at }.
import { isStale, ONLINE } from './cash.js';
import { addDays } from './util.js';

export const STEPS = ['cash', 'online', 'book', 'pdf'];
export const CHECK_FROM = '2026-12-30';   // Tage vor dieser Funktion werden nicht angemahnt
const BACK = 14;
export const checkId = (date, what) => `${date}-${what}`;
const DATA = { book: ['income', 'expenses', 'moves', 'closings'], pdf: ['income', 'expenses', 'moves', 'closings', 'online'] };

// Je Schritt 'ok', 'open' oder 'stale' (danach wurde noch etwas geändert)
export function dayCheck(state, date) {
  const get = what => state.checks.find(x => x.id === checkId(date, what));
  const closed = (list, fields) => { const c = list.find(x => x.date === date); return !c ? 'open' : isStale(state, c, fields) ? 'stale' : 'ok'; };
  const exported = what => { const c = get(what); return !c ? 'open' : DATA[what].some(k => state[k].some(x => x.date === date && (x.m || 0) > c.at)) ? 'stale' : 'ok'; };
  const steps = { cash: closed(state.closings), online: closed(state.online, ONLINE), book: exported('book'), pdf: exported('pdf') };
  const n = STEPS.filter(k => steps[k] === 'ok').length, manual = !!get('done');
  return { date, steps, n, manual, done: manual || n === STEPS.length };
}
// Vergangene Tage mit Einträgen, die noch nicht erledigt sind, älteste zuerst
export function openDays(state, today) {
  const from = [CHECK_FROM, addDays(today, -BACK)].sort().at(-1);
  const days = new Set([...state.income, ...state.expenses, ...state.moves].map(x => x.date).filter(d => d >= from && d < today));
  return [...days].sort().map(d => dayCheck(state, d)).filter(c => !c.done);
}
