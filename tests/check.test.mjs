import test from 'node:test';
import assert from 'node:assert/strict';
import { dayCheck, openDays, checkId } from '../js/check.js';
const d = '2027-01-05', mk = () => ({ income: [{ id: 'a', date: d, m: 100, pay: 'cash', cents: 500, items: [] }], expenses: [], moves: [], closings: [], online: [], checks: [] });
const cash = { id: 'c', date: d, m: 110, start: 0, cashIn: 500, cashOut: 0, counted: 500, withdrawn: 0 }, online = { id: 'o', date: d, m: 111, ppIn: 0, ppOut: 0, ppPut: 0, ppTake: 0, counted: null };
const mark = (s, what, at) => s.checks.push({ id: checkId(d, what), date: d, what, at });
test('Schritte haken sich ab und werden bei Änderungen wieder offen', () => {
  const s = mk(); assert.deepEqual(dayCheck(s, d).steps, { cash: 'open', online: 'open', book: 'open', pdf: 'open' });
  s.closings.push(cash); s.online.push(online); mark(s, 'book', 105); mark(s, 'pdf', 120);
  assert.deepEqual(dayCheck(s, d).steps, { cash: 'ok', online: 'ok', book: 'stale', pdf: 'ok' }); s.checks[0].at = 120; assert.equal(dayCheck(s, d).done, true);
  s.income.push({ id: 'b', date: d, m: 130, pay: 'cash', cents: 1, items: [] }); assert.deepEqual(dayCheck(s, d).steps, { cash: 'stale', online: 'ok', book: 'stale', pdf: 'stale' });
  mark(s, 'done', 140); assert.equal(dayCheck(s, d).done, true);
});
test('Erinnerung erst ab dem nächsten Tag und nur an Tage mit Einträgen', () => {
  const s = mk(); assert.equal(openDays(s, d).length, 0); assert.deepEqual(openDays(s, '2027-01-06').map(x => x.date), [d]);
  assert.equal(openDays(s, '2027-02-01').length, 0); s.income[0].date = '2026-12-29'; assert.equal(openDays(s, '2026-12-31').length, 0);
});
