// Tagesabschluss: Bewegungen eines Tages nach Zahlungsart. Beträge in Cent.
const total = (list, date, pay) => list.filter(e => e.date === date && e.pay === pay).reduce((a, e) => a + e.cents, 0);

export function dayTotals(state, date) {
  const open = l => l.filter(e => e.date === date && !e.pay).length;
  return {
    cashIn: total(state.income, date, 'cash'), cashOut: total(state.expenses, date, 'cash'),
    ppIn: total(state.income, date, 'paypal'), ppOut: total(state.expenses, date, 'paypal'),
    noPay: open(state.income) + open(state.expenses),
  };
}
export const FIELDS = ['cashIn', 'cashOut', 'ppIn', 'ppOut'];

// Endbestand des letzten Abschlusses vor diesem Tag, sonst null
export function lastEnd(state, date) {
  const prev = state.closings.filter(c => c.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
  return prev ? closingSums(prev).end : null;
}
const should = c => c.start + (c.deposited || 0) + c.cashIn - c.cashOut;
export const closingSums = c => ({
  expected: should(c),
  diff: c.counted - should(c),
  end: c.counted - c.withdrawn,
  ppNet: c.ppIn - c.ppOut,
  ppDiff: c.ppCounted == null ? null : c.ppCounted - (c.ppIn - c.ppOut),
});
// Wurden nach dem Abschluss noch Einträge dieses Tages geändert?
export const isStale = (state, c) => { const n = dayTotals(state, c.date); return FIELDS.some(k => n[k] !== c[k]); };

// Tage mit Bewegungen oder Abschluss im Zeitraum, neueste zuerst
export function cashDays(state, r) {
  const days = new Set([...state.income.filter(e => e.pay !== 'voucher'), ...state.expenses.filter(e => e.pay !== 'bank'), ...state.closings]
    .map(x => x.date).filter(d => d >= r.start && d <= r.end));
  return [...days].sort().reverse().map(date => ({ date, closing: state.closings.find(c => c.date === date) }));
}

// Barentnahmen aus den Abschlüssen. Sie mindern die Kasse, sind aber keine Ausgabe und ändern den Gewinn nicht.
const moved = key => (state, r) => state.closings.filter(c => c[key] > 0 && c.date >= r.start && c.date <= r.end)
  .map(c => ({ date: c.date, cents: c[key], note: c.note ?? '' })).sort((a, b) => a.date.localeCompare(b.date));
export const takings = moved('withdrawn'), deposits = moved('deposited');   // Einlagen sind ebenso keine Einnahme

// Kassenbuch: jede Bar-Bewegung einzeln mit laufendem Bestand. Der Bestand wird ab dem ersten Eintrag mitgerechnet,
// damit ein einzelner Tag oder Monat mit dem richtigen Anfangsbestand beginnt.
export function cashBook(state, r) {
  const day = new Map(), get = d => day.get(d) ?? day.set(d, { in: [], out: [], closing: null }).get(d);
  state.income.forEach(e => { if (e.pay === 'cash' && e.cents) get(e.date).in.push(e); });
  state.expenses.forEach(e => { if (e.pay === 'cash' && e.cents) get(e.date).out.push(e); });
  state.closings.forEach(c => { get(c.date).closing = c; });
  let balance = 0, open = 0;
  const rows = [];
  for (const date of [...day.keys()].sort()) {
    if (date > r.end) break;
    const { in: ins, out, closing: c } = day.get(date);
    const add = (kind, cents, entry = null) => { if (!cents) return; balance += cents; if (date >= r.start) rows.push({ date, kind, cents, entry, balance }); };
    if (c) { add('start', c.start - balance); add('put', c.deposited || 0, c); }
    ins.forEach(e => add('income', e.cents, e));
    out.forEach(e => add('expense', -e.cents, e));
    if (c) { add('diff', c.counted - balance, c); add('take', -c.withdrawn, c); }
    if (date < r.start) open = balance;
  }
  return { open, rows, end: balance };
}
