// Auswertungen fürs Finanzamt und Steuerbüro: Jahresübersicht (EÜR) und DATEV-Buchungsstapel. Beträge in Cent.
import { flows, takings, deposits, closingSums, onlineSums } from './cash.js';
import { inRange, sum } from './util.js';
import { EXPENSE_CATS } from './data.js';

export const yearRange = y => ({ start: `${y}-01-01`, end: `${y}-12-31` });
const byDate = (a, b) => a.date.localeCompare(b.date);

// Umsatzsteuer: tax.vatFrom ist der erste Tag mit Steuer ('' = Kleinunternehmer), tax.vouchers sagt, wann Gutscheine
// versteuert werden: 'sale' beim Verkauf, 'redeem' beim Einlösen. Alle Beträge sind brutto erfasst.
// tax.rates: Steuersätze in Prozent, jeweils gültig ab einem Tag ('' = von Anfang an), nach Datum sortiert
export const RATES = [{ from: '', full: 19, low: 7 }];
export const ratesAt = (tax, date) => { const l = tax?.rates?.length ? tax.rates : RATES; return l.findLast(x => x.from <= date) ?? l[0]; };
export const vatOn = (tax, date) => !!tax?.vatFrom && date >= tax.vatFrom;
export const taxPart = (gross, rate) => Math.round(gross * rate / (100 + rate));
export const defaultRate = (tax, date, cat) => ['insurance', 'rent', 'vat'].includes(cat) ? 0 : ratesAt(tax, date).full;
export const rateOk = (tax, date, v) => { const r = ratesAt(tax, date); return v === 0 || v === r.full || v === r.low; };
const soldIn = e => e.isTip ? 0 : Math.min(e.cents, sum(e.items.filter(i => i.voucher)));
export const rateMissing = (tax, e) => vatOn(tax, e.date) && e.cat !== 'vat' && !rateOk(tax, e.date, e.vat);

// Jede Bewegung mit Bemessungsgrundlage und Steuer
export function taxLines(state, year, tax) {
  const r = yearRange(year), redeem = tax?.vouchers === 'redeem';
  const income = flows(inRange(state.income, r)).map(e => {
    const on = vatOn(tax, e.date), full = ratesAt(tax, e.date).full, sold = soldIn(e), base = redeem ? e.cents - sold + (e.vou || 0) : e.cents, vat = on ? taxPart(base, full) : 0;
    return { kind: 'income', entry: e, date: e.date, gross: e.cents, sold, base: on ? base : 0, rate: on && base ? full : null, vat, soldVat: on && !redeem ? taxPart(sold, full) : 0 };
  });
  const expenses = inRange(state.expenses, r).map(e => {
    const rate = vatOn(tax, e.date) && !rateMissing(tax, e) && e.cat !== 'vat' ? e.vat : null;
    return { kind: 'expense', entry: e, date: e.date, gross: e.cents, rate, vat: rate ? taxPart(e.cents, rate) : 0 };
  });
  return { income: income.sort(byDate), expenses: expenses.sort(byDate) };
}

export function euer(state, year, tax) {
  const r = yearRange(year), inc = inRange(state.income, r), exp = inRange(state.expenses, r), l = taxLines(state, year, tax);
  const add = (list, f) => list.reduce((n, x) => n + f(x), 0), tipL = l.income.filter(x => x.entry.isTip), rest = l.income.filter(x => !x.entry.isTip);
  // Gutscheine zählen beim Verkauf, weil dann das Geld kommt; das Einlösen ist keine weitere Einnahme
  const income = add(l.income, x => x.gross), expenses = sum(exp), vatIn = add(l.income, x => x.vat), vatOut = add(l.expenses, x => x.vat);
  const cats = new Map();
  l.expenses.forEach(x => cats.set(x.entry.cat, (cats.get(x.entry.cat) ?? 0) + x.gross - x.vat));
  const period = list => { const i = l.income.filter(x => list(x.date)), e = l.expenses.filter(x => list(x.date)), vat = add(i, x => x.vat), input = add(e, x => x.vat);
    return { income: add(i, x => x.gross), expenses: add(e, x => x.gross), net: add(i, x => x.base ? x.base - x.vat : 0), vat, input, due: vat - input }; };
  const month = d => +d.slice(5, 7) - 1;
  return {
    income, vatIn, vatOut, expenses, profit: income - expenses, cats,
    services: add(rest, x => x.gross - x.sold - (x.vat - x.soldVat)), vouchers: add(rest, x => x.sold - x.soldVat), tips: add(tipL, x => x.gross - x.vat),
    months: Array.from({ length: 12 }, (_, i) => ({ month: `${year}-${String(i + 1).padStart(2, '0')}-01`, ...period(d => month(d) === i) })),
    quarters: Array.from({ length: 4 }, (_, i) => period(d => Math.floor(month(d) / 3) === i)), all: period(() => true),
    // Ab 800 € netto wird in der Regel abgeschrieben
    big: l.expenses.filter(x => x.entry.cat === 'equipment' && (x.rate == null ? x.gross - taxPart(x.gross, 19) : x.gross - x.vat) > 80000).map(x => x.entry),
    puts: sum(deposits(state, r)), takes: sum(takings(state, r)), redeemed: inc.reduce((n, e) => n + (e.vou || 0), 0),
    tipsOut: inc.reduce((n, e) => n + (e.tip && !['cash', 'paypal'].includes(e.tipTo) ? e.tip : 0), 0),
    diff: inRange(state.closings, r).reduce((n, c) => n + closingSums(c).diff, 0) + inRange(state.online, r).reduce((n, c) => n + (onlineSums(c).diff ?? 0), 0),
    noReceipt: exp.filter(e => !e.receipt).length, noPay: noPay(state, r), noRate: exp.filter(e => rateMissing(tax, e)),
  };
}
const noPay = (state, r) => inRange(state.income, r).filter(e => e.cents && !e.pay).length + inRange(state.expenses, r).filter(e => !e.pay).length;

// Übliche Konten je Kontenrahmen als Vorschlag; das Steuerbüro kann andere vorgeben.
// Für Erlöse als Kleinunternehmer gilt ab 2026 ein neues Konto.
export const ACCOUNTS = {
  '03': { cash: '1000', paypal: '1200', income: y => y < 2026 ? '8195' : '8192', income19: '8400', voucher: '1700', vat: '1780', put: '1890', take: '1800',
    material: '3200', rent: '4210', equipment: '4985', marketing: '4600', training: '4945', travel: '4673', office: '4930', insurance: '4360', other: '4900' },
  '04': { cash: '1600', paypal: '1800', income: y => y < 2026 ? '4185' : '4184', income19: '4400', voucher: '3500', vat: '3820', put: '2180', take: '2100',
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

// Alle Buchungen eines Jahres als Soll/Haben, brutto. Das Erlöskonto mit Umsatzsteuer rechnet die Steuer selbst heraus, Ausgaben bekommen
// einen BU-Schlüssel (9 = normaler, 8 = ermäßigter Satz; den Prozentsatz bestimmt DATEV aus dem Datum). Eingelöste Gutscheine werden nur gebucht, wenn sie erst dann versteuert werden.
export function bookings(state, year, tax) {
  const r = yearRange(year), acc = key => tax.accounts?.[key] || defaultAccount(tax.skr, key, year);
  const redeem = tax.vatFrom && tax.vouchers === 'redeem', name = i => i.voucher ? `Gutschein verkauft${i.no ? ` Nr. ${i.no}` : ''}` : i.de;
  const list = [
    ...flows(inRange(state.income, r)).flatMap(e => {
      const credit = acc(vatOn(tax, e.date) ? 'income19' : 'income'), sold = redeem ? soldIn(e) : 0, text = l => l.map(name).join(', '), b = { date: e.date };
      return [
        { ...b, cents: e.cents - sold, debit: acc(e.pay), credit, text: text(sold ? e.items.filter(i => !i.voucher) : e.items) + (e.vou ? ' (Rest nach Gutschein)' : '') },
        { ...b, cents: sold, debit: acc(e.pay), credit: acc('voucher'), text: text(e.items.filter(i => i.voucher)) },
        { ...b, cents: redeem ? e.vou || 0 : 0, debit: acc('voucher'), credit, text: `Gutschein eingelöst: ${text(e.items)}` },
      ];
    }),
    ...inRange(state.expenses, r).map(e => ({ date: e.date, cents: e.cents, debit: acc(e.cat), credit: acc(e.pay), bu: vatOn(tax, e.date) && e.cat !== 'vat' && e.vat ? (e.vat === ratesAt(tax, e.date).full ? '9' : '8') : undefined, text: [e.vendor, e.note].filter(Boolean).join(', ') || (EXPENSE_CATS[e.cat] ?? EXPENSE_CATS.other)[0] })),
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
  if (inRange(state.expenses, yearRange(year)).some(e => rateMissing(tax, e))) throw new Error('noRate');
  const day = d => d.replaceAll('-', ''), p = (n, l = 2) => String(n).padStart(l, '0');
  const at = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}${p(now.getMilliseconds(), 3)}`;
  const head = ['"EXTF"', 700, 21, '"Buchungsstapel"', 13, at, '', '""', '""', '""', +tax.berater, +tax.mandant, `${year}0101`, 4, `${year}0101`, day(until), q(`Buchungen ${year}`), '""', 1, 0, 0, '"EUR"', '', '""', '', '', q(tax.skr), '', '', '""', '""'];
  const rows = bookings(state, year, tax).map(b => {
    const row = COLUMNS.map(() => ''), set = (name, v) => { row[COLUMNS.indexOf(name)] = v; };
    set('Umsatz (ohne Soll/Haben-Kz)', `${Math.floor(b.cents / 100)},${p(b.cents % 100)}`); set('Soll/Haben-Kennzeichen', '"S"'); set('WKZ Umsatz', '"EUR"');
    set('Konto', b.debit); set('Gegenkonto (ohne BU-Schlüssel)', b.credit); if (b.bu) set('BU-Schlüssel', `"${b.bu}"`); set('Belegdatum', b.date.slice(8) + b.date.slice(5, 7));
    set('Belegfeld 1', q(b.no)); set('Buchungstext', q(cut(b.text, 60))); set('Festschreibung', 0);
    return row.join(';');
  });
  return { n: rows.length, bytes: ansi([head.join(';'), COLUMNS.join(';'), ...rows].join('\r\n') + '\r\n') };
}
