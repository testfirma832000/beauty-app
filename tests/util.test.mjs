// Ausführen mit: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMoney, parseCustomer, range, shift, buckets, isoWeek, matchShop, splitVoucher } from '../js/util.js';
import { parseReceipt } from '../js/receipt.js';
import { seedTreatments, SEED_CATEGORIES } from '../js/data.js';

test('Geldbeträge', () => {
  for (const [s, c] of [['32,50', 3250], ['32.5', 3250], ['1.234,50', 123450], ['1,234.50', 123450], ['1.200', 120000],
    ['78 €', 7800], ['0,99', 99], ['', null], ['abc', null], ['-5', null], ['1,2345', null]]) assert.equal(parseMoney(s), c, s);
});

test('Kunden-ID', () => {
  for (const [s, n] of [['', null], ['1', 1], ['0042', 42], ['9999', 9999], ['0', undefined], ['10000', undefined], ['12a', undefined], ['-1', undefined]]) assert.equal(parseCustomer(s), n, s);
});

test('Vorlage zum Geschäft', () => {
  const s = ['dm', 'Lidl', 'Lidl Plus'].map(name => ({ name })), m = x => matchShop(s, x)?.name ?? null;
  assert.equal(m('dm-drogerie markt'), 'dm'); assert.equal(m('LIDL Vertriebs GmbH'), 'Lidl'); assert.equal(m('Lidl Plus'), 'Lidl Plus');
  assert.equal(m('Admiral'), null); assert.equal(m(null), null);
});

test('Wertgutschein anrechnen', () => {
  assert.deepEqual(splitVoucher(7800, 7800), { used: 7800, rest: 0, left: 0 });
  assert.deepEqual(splitVoucher(7800, 5000), { used: 5000, rest: 2800, left: 0 });
  assert.deepEqual(splitVoucher(7800, 10000), { used: 7800, rest: 0, left: 2200 });
});

test('Zeiträume', () => {
  assert.deepEqual(range('week', '2026-12-27'), { start: '2026-12-21', end: '2026-12-27' });
  assert.deepEqual(range('month', '2028-02-10'), { start: '2028-02-01', end: '2028-02-29' });
  assert.equal(shift('month', '2026-01-31', 1), '2026-02-01');
  assert.equal(shift('month', '2026-01-31', -1), '2025-12-01');
  assert.equal(shift('year', '2026-06-05', -1), '2025-01-01');
  assert.equal(isoWeek('2027-01-01'), 53);
  assert.equal(isoWeek('2026-01-01'), 1);
  for (const m of ['week', 'month', 'year']) {
    const b = buckets(m, '2026-10-25'), r = range(m, '2026-10-25');
    assert.equal(b[0].start, r.start); assert.equal(b.at(-1).end, r.end);
  }
  assert.equal(buckets('week', '2026-10-25').length, 7);
  assert.equal(buckets('year', '2026-10-25').length, 12);
});

test('Preisliste', () => {
  const t = seedTreatments();
  assert.equal(t.length, 50);
  assert.ok(t.every(x => SEED_CATEGORIES.some(c => c.id === x.cat)));
});

const now = '2026-12-27';
test('Kassenbon', () => {
  const r = parseReceipt(`dm-drogerie markt
Musterweg 1
12.12.2026 14:33
Wattepads 1,95 1
Creme 12,95 1
Zwischensumme 14,90
SUMME EUR 14,90
BAR EUR 20,00
Rückgeld EUR 5,10
MwSt 19% 12,52 2,38 14,90`, now);
  assert.equal(r.cents, 1490); assert.equal(r.date, '2026-12-12'); assert.equal(r.vendor, 'dm-drogerie markt');
});
test('Rechnung', () => {
  const r = parseReceipt(`Kosmetik Großhandel GmbH
Lieferdatum: 01.12.2026
Rechnungsdatum: 3. Dezember 2026
Nettobetrag 1.000,00 €
zzgl. 19 % USt. 190,00 €
Gesamtbetrag 1.190,00 €
Zahlbar bis 17.12.2026`, now);
  assert.equal(r.cents, 119000); assert.equal(r.date, '2026-12-03');
});
test('Betrag in der Folgezeile und ohne Stichwort', () => {
  assert.equal(parseReceipt('Shop\nZu zahlen\n45,00 EUR', now).cents, 4500);
  const r = parseReceipt('Shop\nA 3,00\nB 9,50', now);
  assert.equal(r.cents, 950); assert.equal(r.sure, false);
  assert.equal(parseReceipt('nichts lesbar', now).cents, null);
});
test('Endbetrag inklusive Steuer', () => {
  assert.equal(parseReceipt('Museum Shop\nNetto 100,00\nGesamtbetrag inkl. 19 % MwSt. 119,00 €\nenthaltene MwSt. 19,00', now).cents, 11900);
});
