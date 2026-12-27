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
export const closingSums = c => ({
  expected: c.start + c.cashIn - c.cashOut,
  diff: c.counted - (c.start + c.cashIn - c.cashOut),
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
