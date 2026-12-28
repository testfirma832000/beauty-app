import test from 'node:test';
import assert from 'node:assert/strict';
import { vouchers, matchVoucher } from '../js/vouchers.js';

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

test('Passenden Gutschein finden', () => {
  const v = (gid, left, kid = null) => ({ gid, left, kid }), open = [v('alt', 10000), v('genau', 5000), v('k9', 5000, 9), v('k7', 8000, 7), v('klein', 100, 5)];
  const find = (face, kid) => matchVoucher(open, { face, kid })?.gid;
  assert.equal(find(5000), 'genau'); assert.equal(find(4000), 'alt'); assert.equal(find(5000, 7), 'k7');
  assert.equal(find(9000, 7), 'alt'); assert.equal(find(20000), undefined); assert.equal(find(0), undefined); assert.equal(find(null), undefined);
  assert.equal(matchVoucher([v('a', 5000, 9), v('b', 5000)], { face: 5000, kid: 7 }).gid, 'b');
});
