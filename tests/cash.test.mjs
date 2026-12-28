import test from 'node:test';
import assert from 'node:assert/strict';
import { dayTotals, lastEnd, closingSums, onlineSums, voucherDay, isStale, cashDays, cashBook, takings, flows, ONLINE } from '../js/cash.js';

const s = { income: [{ date: '2026-12-01', cents: 7800, pay: 'cash' }, { date: '2026-12-01', cents: 5000, pay: 'paypal' }, { date: '2026-12-01', cents: 100 }],
  expenses: [{ date: '2026-12-01', cents: 1250, pay: 'cash' }, { date: '2026-12-02', cents: 900, pay: 'paypal' }], closings: [], moves: [], online: [] };
test('Tagesabschluss', () => {
  const n = dayTotals(s, '2026-12-01');
  assert.deepEqual(n, { cashIn: 7800, cashOut: 1250, ppIn: 5000, ppOut: 0, put: 0, take: 0, ppPut: 0, ppTake: 0, noPay: 1 });
  const c = { date: '2026-12-01', ...n, start: 10000, counted: 16500, withdrawn: 0 };
  assert.deepEqual(closingSums(c), { expected: 16550, diff: -50, end: 16500 });
  const o = { ...n, date: c.date, ppPut: 200, ppOut: 300, counted: 5100 };
  assert.deepEqual(onlineSums(o), { expected: 5200, net: 4900, diff: -100 }); assert.equal(onlineSums({ ...o, counted: null }).diff, null);
  const st = { ...s, closings: [c] };
  assert.equal(isStale(st, c), false);
  assert.equal(isStale({ ...st, income: st.income.slice(1) }, c), true); assert.equal(isStale({ ...st, income: st.income.slice(1) }, n && { ...n, date: c.date }, ONLINE), false);
  assert.equal(lastEnd(st, '2026-12-05'), 16500); assert.equal(lastEnd(st, '2026-12-01'), null);
  assert.deepEqual(cashDays(st, { start: '2026-12-01', end: '2026-12-31' }), [{ date: '2026-12-02', online: true }, { date: '2026-12-01', cash: true, online: true }]);
});

test('Kassenbuch', () => {
  const st = { income: [{ date: '2026-12-01', cents: 7800, pay: 'cash' }, { date: '2026-12-02', cents: 1000, pay: 'cash' }, { date: '2026-12-02', cents: 5000, pay: 'paypal' }, { date: '2026-12-02', cents: 0, pay: 'voucher', vou: 100 }],
    expenses: [{ date: '2026-12-01', cents: 1250, pay: 'cash' }, { date: '2026-12-03', cents: 900, pay: 'paypal' }],
    moves: [{ id: 'a', date: '2026-12-01', dir: 'out', pay: 'cash', cents: 6500 }, { id: 'b', date: '2026-12-01', dir: 'out', pay: 'paypal', cents: 999 }],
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
  const st = { income: [e(200, 'cash'), e(300, 'none'), e(400, 'paypal'), e(500, 'cash', 'voucher')], expenses: [], closings: [], moves: [], online: [] };
  assert.deepEqual(dayTotals(st, d), { cashIn: 3700, cashOut: 0, ppIn: 400, ppOut: 0, put: 0, take: 0, ppPut: 0, ppTake: 0, noPay: 0 });
  assert.equal(cashBook(st, { start: d, end: d }).end, 3700);
  assert.equal(flows(st.income).filter(x => x.isTip).length, 3);
  assert.equal(cashDays({ income: [e(500, 'cash', 'voucher')], expenses: [], closings: [], moves: [], online: [] }, { start: d, end: d }).length, 1);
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

test('Karte/Bank wird PayPal/Online-Banking, alter Abschluss wird geteilt', async () => {
  const { twoWays } = await import('../js/store.js'), d = '2026-12-01';
  const old = () => ({ income: [{ date: d, cents: 5000, pay: 'paypal' }], online: [], shops: [{ id: 's', pay: 'bank' }], expenses: [{ date: d, cents: 700, pay: 'bank' }, { date: d, cents: 100, pay: 'paypal' }], moves: [{ date: d, dir: 'in', pay: 'bank', cents: 50 }],
    closings: [{ id: 'c-' + d, date: d, at: 9, start: 0, cashIn: 0, cashOut: 0, counted: 0, withdrawn: 0, ppIn: 5000, ppOut: 100, ppCounted: 4800, m: 5 }, { id: 'x', date: '2026-12-02', ppIn: 0, ppOut: 0, ppCounted: null }] });
  const s = twoWays(old());
  assert.deepEqual(s.online, [{ id: 'o-' + d, date: d, at: 9, ppIn: 5000, ppOut: 800, ppPut: 50, ppTake: 0, counted: 4950, note: '', m: 5 }]);
  assert.equal(onlineSums(s.online[0]).diff, -100);           // wie vorher: 4800 - (5000 - 100)
  assert.equal(isStale(s, s.online[0], ONLINE), false);
  assert.ok(![...s.expenses, ...s.moves, ...s.shops].some(x => x.pay === 'bank') && !('ppIn' in s.closings[0]));
  assert.deepEqual(twoWays(structuredClone(s)), s);
});

test('Gutscheine am Tag des Abschlusses', () => {
  const d = '2026-12-01', v = c => ({ voucher: true, cents: c }), st = { income: [
    { date: d, pay: 'cash', cents: 8000, items: [v(5000), { cents: 3000 }] }, { date: d, pay: 'paypal', cents: 2000, items: [v(2000)] },
    { date: d, pay: 'voucher', cents: 0, vou: 4000, items: [{ cents: 4000 }] }, { date: d, pay: 'paypal', cents: 500, vou: 1000, items: [{ cents: 1500 }] }, { date: '2026-12-02', pay: 'cash', cents: 100, items: [v(100)] }] };
  assert.deepEqual(voucherDay(st, d, 'cash'), { sold: { n: 1, cents: 5000 }, used: { n: 2, cents: 5000 } });
  assert.deepEqual(voucherDay(st, d, 'paypal').sold, { n: 1, cents: 2000 });
});
