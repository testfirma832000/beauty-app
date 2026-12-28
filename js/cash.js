// Tagesabschluss: Bewegungen eines Tages, getrennt nach 'cash' (Bar/Kasse) und 'paypal' (PayPal/Online-Banking). Beträge in Cent.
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
    ppPut: total(deposits(state), date, 'paypal'), ppTake: total(takings(state), date, 'paypal'),
    noPay: open(state.income) + open(state.expenses),
  };
}
// Gutscheine eines Tages: verkauft mit dieser Zahlungsart (steckt in den Einnahmen) und eingelöst (kein Geldeingang)
export function voucherDay(state, date, way) {
  const day = state.income.filter(e => e.date === date), count = list => ({ n: list.length, cents: list.reduce((a, c) => a + c, 0) });
  return {
    sold: count(day.filter(e => e.pay === way).flatMap(e => e.items.filter(i => i.voucher).map(i => i.cents))),
    used: count(day.filter(e => e.vou).map(e => e.vou)),
  };
}
export const FIELDS = ['cashIn', 'cashOut', 'put', 'take'], ONLINE = ['ppIn', 'ppOut', 'ppPut', 'ppTake'];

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
});
// PayPal/Online-Banking: verglichen wird, was an diesem Tag eingegangen ist
export const onlineSums = c => ({
  expected: c.ppIn + c.ppPut,
  net: c.ppIn + c.ppPut - c.ppOut - c.ppTake,
  diff: c.counted == null ? null : c.counted - c.ppIn - c.ppPut,
});
// Wurden nach dem Abschluss noch Einträge dieses Tages geändert?
export const isStale = (state, c, fields = FIELDS) => { const n = dayTotals(state, c.date); return fields.some(k => n[k] !== (c[k] || 0)); };

// Tage mit Bewegungen oder Abschluss im Zeitraum, neueste zuerst. cash und online sagen, ob es dort etwas gibt.
export function cashDays(state, r) {
  const days = new Map(), mark = (date, way) => { if (date >= r.start && date <= r.end) days.set(date, { ...days.get(date), [way]: true }); };
  [...flows(state.income), ...state.expenses, ...state.moves].forEach(e => { if (e.pay !== 'voucher') mark(e.date, e.pay === 'paypal' ? 'online' : 'cash'); });
  state.closings.forEach(c => mark(c.date, 'cash'));
  state.online.forEach(c => mark(c.date, 'online'));
  return [...days].sort((a, b) => b[0].localeCompare(a[0])).map(([date, has]) => ({ date, ...has }));
}

// Privatentnahmen und Privateinlagen sind eigene Einträge (Bar/Kasse oder PayPal/Online-Banking). Sie ändern den Bestand,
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
