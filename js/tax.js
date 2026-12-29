// Auswertungen fürs Finanzamt und Steuerbüro: Jahresübersicht (EÜR) und DATEV-Buchungsstapel. Beträge in Cent.
import { flows, takings, deposits, closingSums, onlineSums } from './cash.js';
import { inRange, sum } from './util.js';

export const yearRange = y => ({ start: `${y}-01-01`, end: `${y}-12-31` });
const byDate = (a, b) => a.date.localeCompare(b.date);
const GWG = 95200;   // 800 € netto zuzüglich 19 % USt

export function euer(state, year) {
  const r = yearRange(year), inc = inRange(state.income, r), exp = inRange(state.expenses, r), all = flows(inc);
  const tips = sum(all.filter(e => e.isTip));
  // Gutscheine zählen beim Verkauf, weil dann das Geld kommt; das Einlösen ist keine weitere Einnahme
  const sold = inc.reduce((n, e) => n + Math.min(e.cents, sum(e.items.filter(i => i.voucher))), 0), income = sum(all);
  const cats = new Map();
  exp.forEach(e => { const x = cats.get(e.cat) ?? { cents: 0, n: 0 }; x.cents += e.cents; x.n++; cats.set(e.cat, x); });
  return {
    income, services: income - tips - sold, vouchers: sold, tips, cats, expenses: sum(exp), profit: income - sum(exp),
    months: Array.from({ length: 12 }, (_, i) => { const m = `${year}-${String(i + 1).padStart(2, '0')}`, of = l => sum(l.filter(e => e.date.startsWith(m))); return { month: m + '-01', income: of(all), expenses: of(exp) }; }),
    big: exp.filter(e => e.cat === 'equipment' && e.cents > GWG).sort(byDate),
    puts: sum(deposits(state, r)), takes: sum(takings(state, r)), redeemed: inc.reduce((n, e) => n + (e.vou || 0), 0),
    tipsOut: inc.reduce((n, e) => n + (e.tip && !['cash', 'paypal'].includes(e.tipTo) ? e.tip : 0), 0),
    diff: inRange(state.closings, r).reduce((n, c) => n + closingSums(c).diff, 0) + inRange(state.online, r).reduce((n, c) => n + (onlineSums(c).diff ?? 0), 0),
    noReceipt: exp.filter(e => !e.receipt).length, noPay: noPay(state, r),
  };
}
const noPay = (state, r) => inRange(state.income, r).filter(e => e.cents && !e.pay).length + inRange(state.expenses, r).filter(e => !e.pay).length;

// Übliche Konten je Kontenrahmen als Vorschlag; das Steuerbüro kann andere vorgeben.
// Für Erlöse als Kleinunternehmer gilt ab 2026 ein neues Konto.
export const ACCOUNTS = {
  '03': { cash: '1000', paypal: '1200', income: y => y < 2026 ? '8195' : '8192', put: '1890', take: '1800',
    material: '3200', rent: '4210', equipment: '4985', marketing: '4600', training: '4945', travel: '4673', office: '4930', insurance: '4360', other: '4900' },
  '04': { cash: '1600', paypal: '1800', income: y => y < 2026 ? '4185' : '4184', put: '2180', take: '2100',
    material: '5200', rent: '6310', equipment: '6845', marketing: '6600', training: '6821', travel: '6673', office: '6815', insurance: '6400', other: '6300' },
};
export const defaultAccount = (skr, key, year) => { const a = ACCOUNTS[skr][key] ?? ACCOUNTS[skr].other; return typeof a === 'function' ? a(year) : a; };
export const taxReady = tax => !!tax && ['03', '04'].includes(tax.skr) && /^\d{4,7}$/.test(tax.berater) && +tax.berater > 1000 && /^\d{1,5}$/.test(tax.mandant) && +tax.mandant > 0;

// DATEV-Format, Buchungsstapel (Kategorie 21), Formatversion 13: Spalten in fester Reihenfolge
const pairs = (name, n) => Array.from({ length: n }, (_, i) => [`${name} - Art ${i + 1}`, `${name} - Inhalt ${i + 1}`]).flat();
export const COLUMNS = ['Umsatz (ohne Soll/Haben-Kz)', 'Soll/Haben-Kennzeichen', 'WKZ Umsatz', 'Kurs', 'Basis-Umsatz', 'WKZ Basis-Umsatz', 'Konto', 'Gegenkonto (ohne BU-Schlüssel)', 'BU-Schlüssel', 'Belegdatum',
  'Belegfeld 1', 'Belegfeld 2', 'Skonto', 'Buchungstext', 'Postensperre', 'Diverse Adressnummer', 'Geschäftspartnerbank', 'Sachverhalt', 'Zinssperre', 'Beleglink', ...pairs('Beleginfo', 8),
  'KOST1 - Kostenstelle', 'KOST2 - Kostenstelle', 'Kost-Menge', 'EU-Land u. UStID (Bestimmung)', 'EU-Steuersatz (Bestimmung)', 'Abw. Versteuerungsart', 'Sachverhalt L+L', 'Funktionsergänzung L+L',
  'BU 49 Hauptfunktionstyp', 'BU 49 Hauptfunktionsnummer', 'BU 49 Funktionsergänzung', ...pairs('Zusatzinformation', 20), 'Stück', 'Gewicht', 'Zahlweise', 'Forderungsart', 'Veranlagungsjahr', 'Zugeordnete Fälligkeit',
  'Skontotyp', 'Auftragsnummer', 'Buchungstyp', 'USt-Schlüssel (Anzahlungen)', 'EU-Land (Anzahlungen)', 'Sachverhalt L+L (Anzahlungen)', 'EU-Steuersatz (Anzahlungen)', 'Erlöskonto (Anzahlungen)', 'Herkunft-Kz',
  'Buchungs GUID', 'KOST-Datum', 'SEPA-Mandatsreferenz', 'Skontosperre', 'Gesellschaftername', 'Beteiligtennummer', 'Identifikationsnummer', 'Zeichnernummer', 'Postensperre bis', 'Bezeichnung SoBil-Sachverhalt',
  'Kennzeichen SoBil-Buchung', 'Festschreibung', 'Leistungsdatum', 'Datum Zuord. Steuerperiode', 'Fälligkeit', 'Generalumkehr (GU)', 'Steuersatz', 'Land', 'Abrechnungsreferent', 'BVV-Position',
  'EU-Land u. UStID (Ursprung)', 'EU-Steuersatz (Ursprung)', 'Abw. Skontokonto'];

// Alle Geldbewegungen eines Jahres als Soll/Haben. Eingelöste Gutscheine bewegen kein Geld und fehlen deshalb.
export function bookings(state, year, tax) {
  const r = yearRange(year), acc = key => tax.accounts?.[key] || defaultAccount(tax.skr, key, year);
  const list = [
    ...flows(inRange(state.income, r)).filter(e => e.cents && e.pay !== 'voucher').map(e => ({ date: e.date, cents: e.cents, debit: acc(e.pay), credit: acc('income'),
      text: e.items.map(i => i.voucher ? `Gutschein verkauft${i.no ? ` Nr. ${i.no}` : ''}` : i.de).join(', ') + (e.vou ? ' (Rest nach Gutschein)' : '') })),
    ...inRange(state.expenses, r).filter(e => e.cents).map(e => ({ date: e.date, cents: e.cents, debit: acc(e.cat), credit: acc(e.pay), text: [e.vendor, e.note].filter(Boolean).join(', ') || 'Ausgabe' })),
    ...deposits(state, r).map(e => ({ date: e.date, cents: e.cents, debit: acc(e.pay), credit: acc('put'), text: 'Privateinlage' })),
    ...takings(state, r).map(e => ({ date: e.date, cents: e.cents, debit: acc('take'), credit: acc(e.pay), text: 'Privatentnahme' })),
  ].filter(b => b.cents).sort(byDate);
  return list.map((b, i) => ({ ...b, no: `${b.date.slice(0, 4)}-${i + 1}` }));
}

const CP = { '€': 128, '‚': 130, '„': 132, '…': 133, 'Š': 138, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, 'š': 154, 'ž': 158, 'Ÿ': 159 };
const ansi = text => Uint8Array.from([...text.normalize('NFC')].map(c => { const n = c.codePointAt(0), base = c.normalize('NFKD').codePointAt(0); return CP[c] ?? (n < 128 || (n > 159 && n < 256) ? n : base < 128 ? base : 63); }));
const q = s => `"${String(s).replace(/[\s\u0000-\u001f]+/g, ' ').trim().replace(/"/g, '""')}"`;
const cut = (s, n) => [...s.normalize('NFC')].slice(0, n).join('');

export function datev(state, year, tax, { now = new Date(), until = `${year}-12-31` } = {}) {
  if (!taxReady(tax)) throw new Error('settings');
  if (noPay(state, yearRange(year))) throw new Error('noPay');
  const day = d => d.replaceAll('-', ''), p = (n, l = 2) => String(n).padStart(l, '0');
  const at = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}${p(now.getMilliseconds(), 3)}`;
  const head = ['"EXTF"', 700, 21, '"Buchungsstapel"', 13, at, '', '""', '""', '""', +tax.berater, +tax.mandant, `${year}0101`, 4, `${year}0101`, day(until), q(`Buchungen ${year}`), '""', 1, 0, 0, '"EUR"', '', '""', '', '', q(tax.skr), '', '', '""', '""'];
  const rows = bookings(state, year, tax).map(b => {
    const row = COLUMNS.map(() => ''), set = (name, v) => { row[COLUMNS.indexOf(name)] = v; };
    set('Umsatz (ohne Soll/Haben-Kz)', `${Math.floor(b.cents / 100)},${p(b.cents % 100)}`); set('Soll/Haben-Kennzeichen', '"S"'); set('WKZ Umsatz', '"EUR"');
    set('Konto', b.debit); set('Gegenkonto (ohne BU-Schlüssel)', b.credit); set('Belegdatum', b.date.slice(8) + b.date.slice(5, 7));
    set('Belegfeld 1', q(b.no)); set('Buchungstext', q(cut(b.text, 60))); set('Festschreibung', 0);
    return row.join(';');
  });
  return { n: rows.length, bytes: ansi([head.join(';'), COLUMNS.join(';'), ...rows].join('\r\n') + '\r\n') };
}
