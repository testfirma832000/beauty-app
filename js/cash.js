// Tagesabschluss: Bewegungen eines Tages nach Zahlungsart. Beträge in Cent.
// Trinkgeld, das in die Kasse oder auf PayPal geht, zählt als eigene Einnahme mit seiner eigenen Zahlungsart.
// Trinkgeld mit tipTo 'none' wird nur notiert und nirgends mitgerechnet.
export const flows = income => income.flatMap(e => e.tip && (e.tipTo === 'cash' || e.tipTo === 'paypal')
  ? [e, { id: e.id, date: e.date, kid: e.kid, note: '', pay: e.tipTo, cents: e.tip, isTip: true, items: [{ tid: null, isTip: true, cents: e.tip, de: `Trinkgeld (${e.items.map(i => i.de).join(', ')})`, en: `Tip (${e.items.map(i => i.en || i.de).join(', ')})` }] }] : [e]);

const total = (list, date, pay) => list.filter(e => e.date === date && e.pay === pay).reduce((a, e) => a + e.cents, 0);

export function dayTotals(state, date) {
  const income = flows(state.income), open = l => l.filter(e => e.date === date && !e.pay).length;
  return {
    cashIn: total(income, date, 'cash'), cashOut: total(state.expenses, date, 'cash'),
    ppIn: total(income, date, 'paypal'), ppOut: total(state.expenses, date, 'paypal'),
    put: total(deposits(state), date, 'cash'), take: total(takings(state), date, 'cash'),
    noPay: open(state.income) + open(state.expenses),
  };
}
export const FIELDS = ['cashIn', 'cashOut', 'ppIn', 'ppOut', 'put', 'take'];

// Endbestand des letzten Abschlusses vor diesem Tag, sonst null
export function lastEnd(state, date) {
  const prev = state.closings.filter(c => c.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
  return prev ? closingSums(prev).end : null;
}
const should = c => c.start + (c.put || 0) + c.cashIn - c.cashOut - (c.take || 0);
export const closingSums = c => ({
  expected: should(c),
  diff: c.counted - should(c),
  end: c.counted,
  ppNet: c.ppIn - c.ppOut,
  ppDiff: c.ppCounted == null ? null : c.ppCounted - (c.ppIn - c.ppOut),
});
// Wurden nach dem Abschluss noch Einträge dieses Tages geändert?
export const isStale = (state, c) => { const n = dayTotals(state, c.date); return FIELDS.some(k => n[k] !== (c[k] || 0)); };

// Tage mit Bewegungen oder Abschluss im Zeitraum, neueste zuerst
export function cashDays(state, r) {
  const days = new Set([...flows(state.income).filter(e => e.pay !== 'voucher'), ...state.expenses.filter(e => e.pay !== 'bank'), ...state.moves.filter(x => x.pay === 'cash'), ...state.closings]
    .map(x => x.date).filter(d => d >= r.start && d <= r.end));
  return [...days].sort().reverse().map(date => ({ date, closing: state.closings.find(c => c.date === date) }));
}

// Privatentnahmen und Privateinlagen sind eigene Einträge (Bar/Kasse oder Bank). Sie ändern den Bestand,
// sind aber weder Ausgabe noch Einnahme und ändern den Gewinn nicht.
const moved = dir => (state, r) => state.moves.filter(x => x.dir === dir && (!r || (x.date >= r.start && x.date <= r.end))).sort((a, b) => a.date.localeCompare(b.date));
export const takings = moved('out'), deposits = moved('in');

// Kassenbuch: jede Bar-Bewegung einzeln mit laufendem Bestand. Der Bestand wird ab dem ersten Eintrag mitgerechnet,
// damit ein einzelner Tag oder Monat mit dem richtigen Anfangsbestand beginnt.
export function cashBook(state, r) {
  const day = new Map(), get = d => day.get(d) ?? day.set(d, { in: [], out: [], put: [], take: [], closing: null }).get(d);
  flows(state.income).forEach(e => { if (e.pay === 'cash' && e.cents) get(e.date).in.push(e); });
  state.expenses.forEach(e => { if (e.pay === 'cash' && e.cents) get(e.date).out.push(e); });
  state.moves.forEach(x => { if (x.pay === 'cash') get(x.date)[x.dir === 'in' ? 'put' : 'take'].push(x); });
  state.closings.forEach(c => { get(c.date).closing = c; });
  let balance = 0, open = 0;
  const rows = [];
  for (const date of [...day.keys()].sort()) {
    if (date > r.end) break;
    const { in: ins, out, put, take, closing: c } = day.get(date);
    const add = (kind, cents, entry = null) => { if (!cents) return; balance += cents; if (date >= r.start) rows.push({ date, kind, cents, entry, balance }); };
    if (c) add('start', c.start - balance);
    put.forEach(e => add('put', e.cents, e));
    ins.forEach(e => add('income', e.cents, e));
    out.forEach(e => add('expense', -e.cents, e));
    take.forEach(e => add('take', -e.cents, e));
    if (c) add('diff', c.counted - balance, c);
    if (date < r.start) open = balance;
  }
  return { open, rows, end: balance };
}
