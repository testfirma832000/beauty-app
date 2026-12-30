import test from 'node:test';
import assert from 'node:assert/strict';
import { stamp, merge, digest } from '../js/merge.js';

const base = () => ({ v: 1, profile: { name: '' }, deleted: {}, closings: [], moves: [], online: [], checks: [], shops: [], cats: [], treatments: [{ id: 's1', de: 'A', cents: 100 }, { id: 's2', de: 'B', cents: 200 }], income: [], expenses: [] });
const edit = (s, now, fn) => { const n = structuredClone(s); fn(n); return stamp(s, n, now); };
const same = (a, b) => { const x = merge(a, b), y = merge(b, a); assert.equal(digest(x), digest(y)); assert.equal(digest(merge(x, b)), digest(x)); return x; };

test('Änderungen beider Geräte bleiben erhalten', () => {
  const a = edit(base(), 10, s => { s.income.push({ id: 'i1', cents: 1 }); s.treatments[0].cents = 150; });
  const b = edit(base(), 20, s => { s.income.push({ id: 'i2', cents: 2 }); s.profile.name = 'X'; });
  const m = same(a, b);
  assert.equal(m.income.length, 2); assert.equal(m.treatments[0].cents, 150); assert.equal(m.profile.name, 'X');
});
test('Neuere Änderung gewinnt, Löschen bleibt gelöscht, Rückgängig holt zurück', () => {
  const a = edit(base(), 10, s => { s.treatments[0].cents = 1; }), b = edit(base(), 20, s => { s.treatments[0].cents = 2; });
  assert.equal(same(a, b).treatments[0].cents, 2);
  const d = edit(b, 30, s => { s.treatments.shift(); });
  assert.equal(same(d, a).treatments.length, 1);
  const u = edit(d, 30, s => { s.treatments.unshift({ id: 's1', de: 'A', cents: 2 }); });
  assert.equal(same(u, d).treatments.length, 2);
  const later = edit(b, 40, s => { s.treatments[0].cents = 9; });
  assert.equal(same(d, later).treatments.find(x => x.id === 's1').cents, 9);
});
test('Unveränderte Einträge behalten ihren Zeitstempel', () => {
  const a = edit(base(), 10, s => { s.treatments[0].cents = 1; }), b = edit(a, 20, s => { s.treatments[0] = { id: 's1', de: 'A', cents: 1 }; });
  assert.equal(b.treatments[0].m, 10); assert.equal(digest(a), digest(b));
});
