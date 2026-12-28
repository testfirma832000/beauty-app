import test from 'node:test';
import assert from 'node:assert/strict';
import { vouchers, nextNo, noTaken, numberMissing } from '../js/vouchers.js';

const s = { income: [
  { id: 'a', date: '2026-12-01', items: [{ voucher: true, de: 'W', cents: 5000 }] },   // ohne Nummer und Kennung
  { id: 'b', date: '2026-12-02', kid: 7, items: [{ voucher: true, gid: 'g', no: '12', de: 'W', cents: 7800 }] },
  { id: 'c', date: '2026-12-03', items: [], cents: 0, vou: 3000, vgid: 'g' },
  { id: 'd', date: '2026-12-04', items: [], cents: 0, vou: 5000, vgid: 'a:0' },
  { id: 'e', date: '2026-12-05', items: [], cents: 0, vou: 100 },
] };
test('Gutscheinliste', () => {
  assert.deepEqual(vouchers(s).map(v => [v.gid, v.left]), [['a:0', 0], ['g', 4800]]);
  assert.equal(vouchers(s, 'c')[1].left, 7800);
  assert.equal(nextNo(s), '13'); assert.equal(nextNo(s, ['20', 'X1']), '21'); assert.equal(nextNo({ income: [] }), '1');
  assert.equal(noTaken(s, ' 12 ', 'x'), true); assert.equal(noTaken(s, '12', 'g'), false); assert.equal(noTaken(s, '', 'x'), false);
});

test('Fehlende Nummern ergänzen', () => {
  const t = structuredClone(s); t.income.push({ id: 'f', date: '2026-11-01', items: [{ de: 'X', cents: 1 }, { voucher: true, de: 'W', cents: 100 }, { voucher: true, de: 'W', cents: 200, no: '' }] });
  assert.equal(numberMissing(t), 3);
  assert.deepEqual(vouchers(t).map(v => [v.gid, v.no, v.left]), [['f:1', '13', 100], ['f:2', '14', 200], ['a:0', '15', 0], ['g', '12', 4800]]);
  assert.equal(t.income.at(-1).items[0].no, undefined); assert.equal(numberMissing(t), 0);
});
