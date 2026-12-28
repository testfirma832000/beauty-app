// Gutscheinliste, immer aus den Einnahmen berechnet: Verkauf (items mit voucher) minus Einlösungen (vgid).
// So bleibt sie auch beim Abgleich zwischen Geräten stimmig. Ältere Gutscheine ohne Kennung bekommen eine aus dem Eintrag.
export const voucherId = (entry, i, n) => i.gid ?? `${entry.id}:${n}`;
const norm = no => String(no ?? '').trim().toLowerCase();

// except: Eintrag, der gerade bearbeitet wird und nicht mitzählen soll (nur bei Einlösungen)
export function vouchers(state, except) {
  const all = new Map();
  state.income.forEach(e => e.items.forEach((i, n) => {
    if (i.voucher) all.set(voucherId(e, i, n), { gid: voucherId(e, i, n), no: String(i.no ?? ''), de: i.de, en: i.en, date: e.date, kid: e.kid ?? null, entry: e.id, cents: i.cents, used: 0, uses: [] });
  }));
  state.income.forEach(e => {
    const v = e.vou && e.id !== except && all.get(e.vgid);
    if (v) { v.used += e.vou; v.uses.push({ id: e.id, date: e.date, cents: e.vou, items: e.items }); }
  });
  return [...all.values()].map(v => ({ ...v, left: v.cents - v.used, uses: v.uses.sort((a, b) => a.date.localeCompare(b.date)) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no, 'de', { numeric: true }));
}
export const nextNo = (state, taken = []) => String(Math.max(0, ...[...vouchers(state).map(v => v.no), ...taken].map(norm).filter(n => /^\d{1,9}$/.test(n)).map(Number)) + 1);
export const noTaken = (state, no, gid) => vouchers(state).some(v => v.gid !== gid && norm(v.no) === norm(no) && norm(no));

// Gibt Gutscheinen, die ohne Nummer verkauft wurden, die nächste freie, älteste zuerst. Liefert, wie viele es waren.
export function numberMissing(state) {
  const open = vouchers(state).filter(v => !norm(v.no));
  for (const v of open) {
    const e = state.income.find(x => x.id === v.entry), i = e.items.find((x, n) => x.voucher && voucherId(e, x, n) === v.gid);
    i.no = nextNo(state);
  }
  return open.length;
}
