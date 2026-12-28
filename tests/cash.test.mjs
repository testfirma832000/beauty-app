import test from 'node:test';
import assert from 'node:assert/strict';
import { dayTotals, lastEnd, closingSums, isStale, cashDays, cashBook, takings, flows } from '../js/cash.js';

const s = { income: [{ date: '2026-12-01', cents: 7800, pay: 'cash' }, { date: '2026-12-01', cents: 5000, pay: 'paypal' }, { date: '2026-12-01', cents: 100 }],
  expenses: [{ date: '2026-12-01', cents: 1250, pay: 'cash' }, { date: '2026-12-02', cents: 900, pay: 'bank' }], closings: [], moves: [] };
test('Tagesabschluss', () => {
  const n = dayTotals(s, '2026-12-01');
  assert.deepEqual(n, { cashIn: 7800, cashOut: 1250, ppIn: 5000, ppOut: 0, put: 0, take: 0, noPay: 1 });
  const c = { date: '2026-12-01', ...n, start: 10000, counted: 16500, withdrawn: 0, ppCounted: 4850 };
  assert.deepEqual(closingSums(c), { expected: 16550, diff: -50, end: 16500, ppNet: 5000, ppDiff: -150 });
  const st = { ...s, closings: [c] };
  assert.equal(isStale(st, c), false);
  assert.equal(isStale({ ...st, income: st.income.slice(1) }, c), true);
  assert.equal(lastEnd(st, '2026-12-05'), 16500); assert.equal(lastEnd(st, '2026-12-01'), null);
  assert.deepEqual(cashDays(st, { start: '2026-12-01', end: '2026-12-31' }).map(d => d.date), ['2026-12-01']);
});

test('Kassenbuch', () => {
  const st = { income: [{ date: '2026-12-01', cents: 7800, pay: 'cash' }, { date: '2026-12-02', cents: 1000, pay: 'cash' }, { date: '2026-12-02', cents: 5000, pay: 'paypal' }, { date: '2026-12-02', cents: 0, pay: 'voucher', vou: 100 }],
    expenses: [{ date: '2026-12-01', cents: 1250, pay: 'cash' }, { date: '2026-12-03', cents: 900, pay: 'bank' }],
    moves: [{ id: 'a', date: '2026-12-01', dir: 'out', pay: 'cash', cents: 6500 }, { id: 'b', date: '2026-12-01', dir: 'out', pay: 'bank', cents: 999 }],
    closings: [{ date: '2026-12-01', start: 10000, counted: 10000, withdrawn: 0, take: 6500 }] };
  const all = cashBook(st, { start: '0000-01-01', end: '9999-12-31' });
  assert.deepEqual(all.rows.map(x => [x.kind, x.cents, x.balance]), [['start', 10000, 10000], ['income', 7800, 17800], ['expense', -1250, 16550], ['take', -6500, 10050], ['diff', -50, 10000], ['income', 1000, 11000]]);
  assert.equal(takings(st, { start: '2026-12-01', end: '2026-12-31' }).length, 2);
  assert.equal(takings(st, { start: '2026-12-02', end: '2026-12-31' }).length, 0);
  assert.equal(dayTotals(st, '2026-12-01').take, 6500);
  const dep = { ...st, moves: [...st.moves, { id: 'c', date: '2026-12-01', dir: 'in', pay: 'cash', cents: 2000 }], closings: [{ ...st.closings[0], put: 2000, counted: 12050, cashIn: 7800, cashOut: 1250 }] };
  assert.deepEqual(cashBook(dep, { start: '2026-12-01', end: '2026-12-01' }).rows.map(x => x.kind), ['start', 'put', 'income', 'expense', 'take']);
  assert.equal(closingSums(dep.closings[0]).diff, 0);
  const d = cashBook(st, { start: '2026-12-02', end: '2026-12-02' });
  assert.deepEqual([d.open, d.rows.length, d.end], [10000, 1, 11000]);
  const empty = cashBook(st, { start: '2026-11-01', end: '2026-11-30' });
  assert.deepEqual([empty.open, empty.rows.length, empty.end], [0, 0, 0]);
});

test('Trinkgeld', () => {
  const it = [{ de: 'X', cents: 1000 }], d = '2026-12-01', e = (tip, tipTo, pay = 'cash') => ({ id: tip + tipTo, date: d, items: it, cents: pay === 'voucher' ? 0 : 1000, pay, tip, tipTo });
  const st = { income: [e(200, 'cash'), e(300, 'none'), e(400, 'paypal'), e(500, 'cash', 'voucher')], expenses: [], closings: [], moves: [] };
  assert.deepEqual(dayTotals(st, d), { cashIn: 3700, cashOut: 0, ppIn: 400, ppOut: 0, put: 0, take: 0, noPay: 0 });
  assert.equal(cashBook(st, { start: d, end: d }).end, 3700);
  assert.equal(flows(st.income).filter(x => x.isTip).length, 3);
  assert.equal(cashDays({ income: [e(500, 'cash', 'voucher')], expenses: [], closings: [], moves: [] }, { start: d, end: d }).length, 1);
});

test('Alte Abschlüsse: Einlage und Entnahme werden eigene Einträge', async () => {
  const { movesFromClosings } = await import('../js/store.js');
  const old = () => ({ moves: [], closings: [{ id: 'c', date: '2026-12-01', start: 10000, cashIn: 7800, cashOut: 0, ppIn: 0, ppOut: 0, deposited: 2000, counted: 19750, withdrawn: 9750, note: 'N', m: 5 }, { id: 'd', date: '2026-12-02', counted: 100, withdrawn: 0 }] });
  const s = movesFromClosings(old()), c = s.closings[0];
  assert.deepEqual(s.moves.map(x => [x.id, x.dir, x.pay, x.cents, x.m]), [['mv-in-2026-12-01', 'in', 'cash', 2000, 5], ['mv-out-2026-12-01', 'out', 'cash', 9750, 5]]);
  assert.deepEqual([c.counted, closingSums(c).diff, lastEnd(s, '2026-12-02')], [10000, -50, 10000]);
  assert.deepEqual(movesFromClosings(structuredClone(s)), s);
  assert.deepEqual(movesFromClosings(old()), s);
});
