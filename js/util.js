// Reine Hilfsfunktionen: Geldbeträge, Datumsbereiche. Beträge sind immer ganze Cent.

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// "32,50" · "1.234,50" · "1,234.50" · "32.5" · "1.200" -> Cent; ungültig -> null
export function parseMoney(text) {
  let s = String(text ?? '').replace(/[€\s\u00a0]|EUR/gi, '');
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const dec = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
  let whole = s, frac = '';
  if (dec >= 0) {
    const sep = s[dec], tail = s.slice(dec + 1);
    const mixed = s.includes(',') && s.includes('.');
    const single = s.indexOf(sep) === dec;
    if (single && (mixed || tail.length !== 3)) { whole = s.slice(0, dec); frac = tail; }
  }
  if (frac.length > 2) return null;
  const n = Number(whole.replace(/[.,]/g, '') || 0) * 100 + Number(frac.padEnd(2, '0') || 0);
  return Number.isSafeInteger(n) ? n : null;
}

// Kunden-ID 1–9999. Leer -> null, ungültig -> undefined
export function parseCustomer(text) {
  const s = String(text ?? '').trim();
  if (!s) return null;
  const n = /^\d{1,4}$/.test(s) ? Number(s) : 0;
  return n >= 1 ? n : undefined;
}

export const centsToInput = (c, lang) => c == null ? '' :
  (c % 100 ? (c / 100).toFixed(2) : String(c / 100)).replace('.', lang === 'en' ? '.' : ',');

const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const today = () => iso(new Date());
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
export const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(toDate(s)) === s;

export function range(mode, anchor) {
  const d = toDate(anchor), y = d.getFullYear(), m = d.getMonth();
  if (mode === 'week') {
    const start = addDays(anchor, -((d.getDay() + 6) % 7));
    return { start, end: addDays(start, 6) };
  }
  if (mode === 'month') return { start: iso(new Date(y, m, 1)), end: iso(new Date(y, m + 1, 0)) };
  if (mode === 'year') return { start: `${y}-01-01`, end: `${y}-12-31` };
  return { start: anchor, end: anchor };
}

// Einen Zeitraum vor oder zurück. Beginnt immer am Anfang des Zeitraums.
export function shift(mode, anchor, dir) {
  const { start } = range(mode, anchor), d = toDate(start);
  if (mode === 'day') return addDays(start, dir);
  if (mode === 'week') return addDays(start, 7 * dir);
  return iso(new Date(d.getFullYear() + (mode === 'year' ? dir : 0), d.getMonth() + (mode === 'month' ? dir : 0), 1));
}

export function isoWeek(s) {
  const d = toDate(s);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const jan4 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - jan4) / 864e5 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
}

// Teilabschnitte für das Diagramm: Woche -> Tage, Monat -> Wochen, Jahr -> Monate
export function buckets(mode, anchor) {
  const { start, end } = range(mode, anchor), out = [];
  if (mode === 'day') return [{ start, end }];
  const step = { week: 'day', month: 'week', year: 'month' }[mode];
  for (let s = start; s <= end;) {
    const r = range(step, s), e = r.end < end ? r.end : end;
    out.push({ start: s, end: e });
    s = addDays(e, 1);
  }
  return out;
}

// Findet die Vorlage zum erkannten Geschäft, z. B. "dm-drogerie markt" -> dm. Nur ganze Wörter, längster Name zuerst.
export function matchShop(shops, text) {
  const norm = s => ' ' + String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
  const hay = norm(text);
  return [...shops].sort((a, b) => b.name.length - a.name.length).find(s => norm(s.name).trim() && hay.includes(norm(s.name))) ?? null;
}

export const inRange = (list, r) => list.filter(x => x.date >= r.start && x.date <= r.end);
// Wertgutschein mit Wert `face` auf eine Summe anrechnen: eingelöst, noch zu zahlen, Restguthaben
export const splitVoucher = (total, face) => { const used = Math.min(total, face); return { used, rest: total - used, left: face - used }; };

export const sum = list => list.reduce((a, x) => a + x.cents, 0);
