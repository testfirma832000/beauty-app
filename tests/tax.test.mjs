import test from 'node:test';
import assert from 'node:assert/strict';
import { euer, datev, bookings, COLUMNS, defaultAccount, taxReady, taxPart, ratesAt } from '../js/tax.js';

const tr = { de: 'Übung "A"; – Glow', cents: 10000 };
const s = { closings: [], online: [],
  income: [
    { id: 'a', date: '2026-01-05', pay: 'cash', cents: 10000, tip: 500, tipTo: 'cash', items: [tr] },
    { id: 'b', date: '2026-01-06', pay: 'paypal', cents: 5000, tip: 300, tipTo: 'none', items: [{ voucher: true, no: '7', de: 'Wertgutschein', cents: 5000 }] },
    { id: 'c', date: '2026-02-01', pay: 'voucher', cents: 0, vou: 3000, items: [{ de: 'X', cents: 3000 }] },
    { id: 'd', date: '2026-02-02', pay: 'cash', cents: 1005, vou: 2000, items: [{ de: 'Y', cents: 3005 }] },
    { id: 'e', date: '2025-12-31', pay: 'cash', cents: 999, items: [{ de: 'alt', cents: 999 }] }],
  expenses: [{ id: 'x', date: '2026-03-31', pay: 'cash', cents: 2450, cat: 'material', vendor: 'dm', note: '' }, { id: 'y', date: '2026-04-01', pay: 'paypal', cents: 120000, cat: 'equipment', vendor: 'Liege', note: '', receipt: { id: 'r' } }],
  moves: [{ id: 'm', date: '2026-05-01', dir: 'in', pay: 'cash', cents: 2000 }, { id: 'n', date: '2026-05-02', dir: 'out', pay: 'paypal', cents: 700 }] };
const tax = { skr: '03', berater: '1001', mandant: '1', accounts: {} };

test('EÜR: nur Geldeingang zählt, Privates nicht', () => {
  const e = euer(s, 2026);
  assert.deepEqual([e.income, e.services, e.vouchers, e.tips, e.expenses, e.profit], [16505, 11005, 5000, 500, 122450, -105945]);
  assert.deepEqual([e.puts, e.takes, e.redeemed, e.tipsOut, e.noReceipt, e.noPay, e.big.length], [2000, 700, 5000, 300, 1, 0, 1]);
  assert.equal(e.months.reduce((n, m) => n + m.income - m.expenses, 0), e.profit);
});
const vt = { ...tax, vatFrom: '2026-02-01', vouchers: 'sale' }, v = structuredClone(s); v.expenses[0].vat = 19; v.expenses[1].vat = 7;
test('Umsatzsteuer: Beträge, Zeitraum und Abgleich', () => {
  assert.equal(taxPart(7800, 19), 1245); assert.equal(taxPart(10700, 7), 700);
  const e = euer(v, 2026, vt);   // nur 10,05 € (2. Februar) sind steuerpflichtig, Januar war noch Kleinunternehmer
  assert.deepEqual([e.vatIn, e.vatOut, e.all.net, e.all.due, e.noRate.length], [160, 391 + 7850, 845, 160 - 8241, 0]);
  assert.equal(e.services + e.vouchers + e.tips + e.vatIn, e.income); assert.equal([...e.cats.values()].reduce((a, b) => a + b, 0) + e.vatOut, e.expenses);
  assert.equal(e.profit, euer(s, 2026).profit); assert.deepEqual([e.months[1].vat, e.quarters[0].vat, e.quarters[1].input], [160, 160, 7850]);
  assert.equal(euer(s, 2026, vt).noRate.length, 2); assert.throws(() => datev(s, 2026, vt), /noRate/);
});
test('Umsatzsteuer: Gutscheine beim Verkauf oder Einlösen', () => {
  const all = { ...vt, vatFrom: '2026-01-01' }, a = euer(v, 2026, all), b = euer(v, 2026, { ...all, vouchers: 'redeem' });
  assert.equal(a.vatIn, taxPart(10000, 19) + taxPart(500, 19) + taxPart(5000, 19) + taxPart(1005, 19));
  assert.equal(b.vatIn, taxPart(10000, 19) + taxPart(500, 19) + taxPart(3000, 19) + taxPart(3005, 19)); assert.equal(b.vouchers, 5000);
  assert.equal(b.services + b.vouchers + b.tips + b.vatIn, b.income);
  const k = bookings(v, 2026, { ...all, vouchers: 'redeem' }), sumOf = (f, x) => k.filter(y => y[f] === x).reduce((n, y) => n + y.cents, 0);
  assert.deepEqual([sumOf('credit', '1700'), sumOf('debit', '1700'), sumOf('credit', '8400'), sumOf('credit', '8192')], [5000, 5000, 16505, 0]);
  assert.deepEqual(bookings(v, 2026, all).filter(y => y.bu).map(y => [y.cents, y.bu]), [[2450, '9'], [120000, '8']]);
  assert.equal(new TextDecoder('windows-1252').decode(datev(v, 2026, all).bytes).split('\r\n').find(l => l.startsWith('24,50')).split(';')[8], '"9"');
});
test('Steuersätze: neuer Satz gilt erst ab seinem Datum', () => {
  const t2 = { ...vt, vatFrom: '2026-01-01', rates: [{ from: '', full: 19, low: 7 }, { from: '2026-02-01', full: 16, low: 5.5 }] }, w = structuredClone(v); w.expenses[0].vat = 16; w.expenses[1].vat = 5.5;
  assert.equal(ratesAt(t2, '2026-01-31').full, 19); assert.equal(ratesAt(t2, '2026-02-01').low, 5.5);
  const e = euer(w, 2026, t2); assert.equal(e.vatIn, taxPart(10000, 19) + taxPart(500, 19) + taxPart(5000, 19) + taxPart(1005, 16)); assert.equal(e.vatOut, taxPart(2450, 16) + taxPart(120000, 5.5));
  assert.deepEqual(bookings(w, 2026, t2).filter(y => y.bu).map(y => y.bu), ['9', '8']); assert.equal(euer(v, 2026, t2).noRate.length, 2);
});
test('DATEV: Buchungen passen zur EÜR', () => {
  const b = bookings(s, 2026, tax), to = (k, a) => b.filter(x => x[k] === a).reduce((n, x) => n + x.cents, 0);
  assert.equal(to('credit', '8192'), 16505); assert.equal(to('debit', '3200') + to('debit', '4985'), 122450);
  assert.equal(to('debit', '1000') - to('credit', '1000'), 10000 + 500 + 1005 - 2450 + 2000);
  assert.equal(to('credit', '1890'), 2000); assert.equal(to('debit', '1800'), 700);
});
test('DATEV: Aufbau der Datei', () => {
  const { bytes, n } = datev(s, 2026, tax, { now: new Date(2026, 11, 31, 9, 5, 7, 8) }), lines = new TextDecoder('windows-1252').decode(bytes).split('\r\n');
  assert.equal(n, 8); assert.equal(lines.length, 11); assert.equal(COLUMNS.length, 125); assert.equal(new Set(COLUMNS).size, 125);
  assert.equal(lines[0], '"EXTF";700;21;"Buchungsstapel";13;20261231090507008;;"";"";"";1001;1;20260101;4;20260101;20261231;"Buchungen 2026";"";1;0;0;"EUR";;"";;;"03";;;"";""');
  assert.equal(lines[1].split(';').length, 125);
  assert.ok(lines[2].startsWith('100,00;"S";"EUR";;;;1000;8192;;0501;"2026-1";;;"Übung ""A""; – Glow";'), lines[2]);
  assert.equal(lines[4].split(';').length, 125); assert.equal(lines[4].split(';')[113], '0'); assert.equal(lines[5].split(';')[0], '10,05');
});
test('DATEV: Konten und Pflichtangaben', () => {
  assert.equal(defaultAccount('04', 'income', 2025), '4185'); assert.equal(defaultAccount('04', 'income', 2026), '4184');
  assert.equal(bookings(s, 2026, { ...tax, accounts: { income: '8100' } })[0].credit, '8100');
  assert.equal(taxReady({ ...tax, berater: '1' }), false); assert.throws(() => datev(s, 2026, undefined), /settings/);
  assert.throws(() => datev({ ...s, expenses: [{ ...s.expenses[0], pay: '' }] }, 2026, tax), /noPay/);
});
