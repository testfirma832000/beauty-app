import test from 'node:test';
import assert from 'node:assert/strict';
import { dayTotals, lastEnd, closingSums, isStale, cashDays } from '../js/cash.js';

const s = { income: [{ date: '2026-12-01', cents: 7800, pay: 'cash' }, { date: '2026-12-01', cents: 5000, pay: 'paypal' }, { date: '2026-12-01', cents: 100 }],
  expenses: [{ date: '2026-12-01', cents: 1250, pay: 'cash' }, { date: '2026-12-02', cents: 900, pay: 'bank' }], closings: [] };
test('Tagesabschluss', () => {
  const n = dayTotals(s, '2026-12-01');
  assert.deepEqual(n, { cashIn: 7800, cashOut: 1250, ppIn: 5000, ppOut: 0, noPay: 1 });
  const c = { date: '2026-12-01', ...n, start: 10000, counted: 16500, withdrawn: 6500, ppCounted: 4850 };
  assert.deepEqual(closingSums(c), { expected: 16550, diff: -50, end: 10000, ppNet: 5000, ppDiff: -150 });
  const st = { ...s, closings: [c] };
  assert.equal(isStale(st, c), false);
  assert.equal(isStale({ ...st, income: st.income.slice(1) }, c), true);
  assert.equal(lastEnd(st, '2026-12-05'), 10000); assert.equal(lastEnd(st, '2026-12-01'), null);
  assert.deepEqual(cashDays(st, { start: '2026-12-01', end: '2026-12-31' }).map(d => d.date), ['2026-12-01']);
});
