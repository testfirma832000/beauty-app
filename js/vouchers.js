// Gutscheinliste, immer aus den Einnahmen berechnet: Verkauf (items mit voucher) minus Einlösungen (vgid).
// So bleibt sie auch beim Abgleich zwischen Geräten stimmig. Ältere Gutscheine ohne Kennung bekommen eine aus dem Eintrag.
export const voucherId = (entry, i, n) => i.gid ?? `${entry.id}:${n}`;

// except: Eintrag, der gerade bearbeitet wird und nicht mitzählen soll (nur bei Einlösungen)
export function vouchers(state, except) {
  const all = new Map();
  state.income.forEach(e => e.items.forEach((i, n) => {
    if (i.voucher) all.set(voucherId(e, i, n), { gid: voucherId(e, i, n), de: i.de, en: i.en, date: e.date, kid: e.kid ?? null, entry: e.id, cents: i.cents, used: 0, uses: [] });
  }));
  state.income.forEach(e => {
    const v = e.vou && e.id !== except && all.get(e.vgid);
    if (v) { v.used += e.vou; v.uses.push({ id: e.id, date: e.date, cents: e.vou, items: e.items }); }
  });
  return [...all.values()].map(v => ({ ...v, left: v.cents - v.used, uses: v.uses.sort((a, b) => a.date.localeCompare(b.date)) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.gid.localeCompare(b.gid));
}

// Findet beim Einlösen den passenden offenen Gutschein. Er muss den Betrag noch hergeben. Reihenfolge: gleicher Kunde,
// genau dieser Wert, nicht auf einen anderen Kunden eingetragen, ältester zuerst.
export function matchVoucher(open, { kid, face }) {
  const rank = v => [kid && v.kid === kid ? 0 : 1, v.left === face ? 0 : 1, kid && v.kid ? 1 : 0];
  return face ? open.filter(v => v.left >= face).map(v => [rank(v), v])
    .sort(([a], [b]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2])[0]?.[1] ?? null : null;
}
