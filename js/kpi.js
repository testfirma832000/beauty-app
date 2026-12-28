// Auswertungen: Verkauf, Einkauf und Kunden. Reine Berechnung ohne Oberfläche, Beträge in Cent.
const most = (a, b) => b.cents - a.cents || b.n - a.n;
function groupBy(list, key, start) {
  const m = new Map();
  for (const x of list) { const k = key(x), g = m.get(k) ?? m.set(k, { key: k, n: 0, cents: 0, list: [], ...start?.(x) }).get(k); g.n++; g.cents += x.cents; g.list.push(x); }
  return [...m.values()];
}

// Was wurde verkauft? Zählt den Wert jeder Behandlung, auch wenn sie mit Gutschein bezahlt wurde.
export function sales(income) {
  const items = income.flatMap(e => e.items.map(i => ({ ...i, date: e.date })));
  return {
    treatments: groupBy(items.filter(i => !i.voucher), i => i.tid || i.de, i => ({ item: i })).sort(most),
    vouchers: groupBy(items.filter(i => i.voucher), () => 'voucher')[0] ?? null,
  };
}

// Bei wem wurde eingekauft? "DM" und "dm " sind dasselbe Geschäft.
export const vendorKey = e => (e.vendor ?? '').trim().toLowerCase();
export const vendors = expenses => groupBy(expenses, vendorKey, e => ({ name: (e.vendor ?? '').trim() })).sort(most);

// Kunden nach Kunden-ID. Mehrere Einnahmen am selben Tag sind ein Besuch.
// Bezahlt ist das erhaltene Geld samt mitgezähltem Trinkgeld, ohne eingelöste Gutscheine.
export function customers(income) {
  const paid = e => e.cents + (e.tip && ['cash', 'paypal'].includes(e.tipTo) ? e.tip : 0);
  return groupBy(income.filter(e => e.kid).map(e => ({ ...e, cents: paid(e) })), e => e.kid).map(g => {
    const days = [...new Set(g.list.map(e => e.date))].sort();
    return { kid: g.key, visits: days.length, cents: g.cents, first: days[0], last: days.at(-1) };
  }).sort((a, b) => b.visits - a.visits || b.cents - a.cents || a.kid - b.kid);
}

export const byMonth = list => groupBy(list, x => x.date.slice(0, 7)).sort((a, b) => b.key.localeCompare(a.key));
