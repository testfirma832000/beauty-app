import test from 'node:test';
import assert from 'node:assert/strict';
import { encode, wrap, fit, pdf } from '../js/pdf.js';

test('PDF: Zeichen und Umbruch', () => {
  assert.deepEqual(encode('Aä€ß'), [65, 228, 128, 223]);
  assert.deepEqual(encode('ş💅\u00a0x'), [115, 63, 32, 120]);
  assert.equal(wrap('', 50, 8).length, 1);
  assert.ok(wrap('Sehrlangeswortohneleerzeichen', 30, 8).length > 3);
});
test('PDF: Spaltenbreiten', () => {
  assert.deepEqual(fit([1, 1, 2], [10, 60, 10], 120), [20, 60, 40]);
  assert.deepEqual(fit([1, 1], [100, 100], 100), [50, 50]);
  assert.deepEqual(wrap('PayPal-Einnahmen', 45, 7.5, true).map(l => String.fromCharCode(...l)), ['PayPal-', 'Einnahmen']);
});
test('PDF: Aufbau', async () => {
  const s = { name: 'T', widths: [10, 10], head: ['a', 'b'], rows: Array.from({ length: 200 }, (_, i) => [String(i), { cents: i }]), total: ['Summe', { cents: 1 }] };
  const out = await pdf({ title: 'Tä', sheets: [s], format: v => String(v.cents ?? v), page: (n, m) => `${n}/${m}` }).text();
  const xref = +out.match(/startxref\n(\d+)/)[1];
  assert.ok(out.slice(xref).startsWith('xref'));
  out.slice(xref).match(/^\d{10} 00000 n/gm).forEach((l, i) => assert.ok(out.slice(+l.slice(0, 10)).startsWith(`${i + 1} 0 obj`)));
  assert.ok(out.match(/\/Type\/Page\//g).length > 3);
});
