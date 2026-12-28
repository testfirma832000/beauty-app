import test from 'node:test';
import assert from 'node:assert/strict';
import { vouchers } from '../js/vouchers.js';

const s = { income: [
  { id: 'a', date: '2026-12-01', items: [{ voucher: true, de: 'W', cents: 5000 }] },   // ohne Kennung
  { id: 'b', date: '2026-12-02', kid: 7, items: [{ voucher: true, gid: 'g', no: '12', de: 'W', cents: 7800 }] },
  { id: 'c', date: '2026-12-03', items: [], cents: 0, vou: 3000, vgid: 'g' },
  { id: 'd', date: '2026-12-04', items: [], cents: 0, vou: 5000, vgid: 'a:0' },
  { id: 'e', date: '2026-12-05', items: [], cents: 0, vou: 100 },
] };
test('Gutscheinliste', () => {
  assert.deepEqual(vouchers(s).map(v => [v.gid, v.left]), [['a:0', 0], ['g', 4800]]);
  assert.equal(vouchers(s, 'c')[1].left, 7800);
});
