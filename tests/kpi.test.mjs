import test from 'node:test';
import assert from 'node:assert/strict';
import { sales, vendors, customers, byMonth } from '../js/kpi.js';

const inc = [
  { date: '2026-01-05', kid: 7, cents: 5000, items: [{ tid: 'a', de: 'A', cents: 3000 }, { tid: 'b', de: 'B', cents: 2000 }], tip: 300, tipTo: 'cash' },
  { date: '2026-01-05', kid: 7, cents: 3000, items: [{ tid: 'a', de: 'A', cents: 3000 }], tip: 200, tipTo: 'none' },
  { date: '2026-03-01', kid: 7, cents: 0, vou: 3000, pay: 'voucher', items: [{ tid: 'a', de: 'A', cents: 3000 }] },
  { date: '2026-02-01', kid: 9, cents: 10000, items: [{ voucher: true, cents: 10000 }] },
  { date: '2026-02-02', cents: 100, items: [{ tid: null, de: 'Frei', cents: 100 }] }];
test('Verkauf', () => {
  const s = sales(inc);
  assert.deepEqual(s.treatments.map(x => [x.key, x.n, x.cents]), [['a', 3, 9000], ['b', 1, 2000], ['Frei', 1, 100]]);
  assert.deepEqual([s.vouchers.n, s.vouchers.cents], [1, 10000]);
  assert.deepEqual(byMonth(s.treatments[0].list).map(x => [x.key, x.n]), [['2026-03', 1], ['2026-01', 2]]);
  assert.equal(sales([]).vouchers, null);
});
test('Einkauf', () => {
  const v = vendors([{ vendor: 'DM', cents: 100 }, { vendor: 'dm ', cents: 200 }, { vendor: '', cents: 50 }, { cents: 25 }, { vendor: 'Lidl', cents: 900 }]);
  assert.deepEqual(v.map(x => [x.name, x.n, x.cents]), [['Lidl', 1, 900], ['DM', 2, 300], ['', 2, 75]]);
});
test('Kunden', () => {
  assert.deepEqual(customers(inc), [{ kid: 7, visits: 2, cents: 8300, first: '2026-01-05', last: '2026-03-01' }, { kid: 9, visits: 1, cents: 10000, first: '2026-02-01', last: '2026-02-01' }]);
});
