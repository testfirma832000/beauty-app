// Kleiner PDF-Schreiber für Tabellen (A4 quer) ohne fremde Bibliothek, mit den eingebauten Helvetica-Schriften.
// Zeichenbreiten in Tausendstel, Zeichen 32 bis 255 (WinAnsi): normal und fett
const W = [
  '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 350 556 350 222 556 333 1000 556 556 333 1000 667 333 1000 350 611 350 350 222 222 333 333 350 556 1000 333 1000 500 333 944 350 500 667 278 333 556 556 556 556 260 556 333 737 370 556 584 333 737 333 400 584 333 333 333 556 537 278 333 333 365 556 834 834 834 611 667 667 667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 584 611 556 556 556 556 500 556 500',
  '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 350 556 350 278 556 500 1000 556 556 333 1000 667 333 1000 350 611 350 350 278 278 500 500 350 556 1000 333 1000 556 333 944 350 500 667 278 333 556 556 556 556 280 556 333 737 370 556 584 333 737 333 400 584 333 333 333 611 556 278 333 333 365 556 834 834 834 611 722 722 722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 584 611 611 611 611 611 556 611 556',
].map(s => s.split(' ').map(Number));
const EXTRA = { '€': 128, '‚': 130, 'ƒ': 131, '„': 132, '…': 133, '†': 134, '‡': 135, '‰': 137, 'Š': 138, '‹': 139, 'Œ': 140, 'Ž': 142, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '–': 150, '—': 151, '™': 153, 'š': 154, '›': 155, 'œ': 156, 'ž': 158, 'Ÿ': 159, '\u2212': 45, '\u202f': 32, '\u2009': 32, 'ı': 105, 'ł': 108, 'Ł': 76, 'đ': 100, 'Đ': 68 };

// Text in WinAnsi-Codes; Zeichen, die die Schrift nicht kennt, ohne Akzent oder als ?
export function encode(text) {
  const out = [];
  for (const ch of String(text ?? '').normalize('NFC').replace(/[\s\u00a0]+/g, ' ')) {
    const one = c => { const n = c.codePointAt(0); return EXTRA[c] ?? (n >= 32 && n < 127 || n >= 161 && n < 256 ? n : null); };
    const code = one(ch) ?? one(ch.normalize('NFKD')[0]);
    if (code != null) out.push(code); else if (!/\p{M}|\p{Cf}|\p{Cc}/u.test(ch)) out.push(63);
  }
  return out;
}
const width = (codes, size, bold) => codes.reduce((n, c) => n + W[bold ? 1 : 0][c - 32], 0) * size / 1000;

// Trennbare Teile: an Leerzeichen und nach Bindestrichen zwischen Buchstaben (PayPal-|Einnahmen)
const parts = text => String.fromCharCode(...encode(text)).trim().split(' ').flatMap(w => w.split(/(?<=[^\W\d_]-)(?=[^\W\d_])/).map((x, i) => ({ glue: i > 0, codes: [...x].map(c => c.charCodeAt(0)) })));

// Mindestbreiten einhalten und den Rest nach den Wunschbreiten verteilen
export function fit(want, min, total) {
  const need = min.reduce((a, b) => a + b, 0);
  if (need >= total) return min.map(m => m * total / need);
  const fixed = want.map(() => false);
  for (;;) {
    const free = total - min.reduce((n, m, i) => n + (fixed[i] ? m : 0), 0), sum = want.reduce((n, w, i) => n + (fixed[i] ? 0 : w), 0);
    const ws = want.map((w, i) => fixed[i] ? min[i] : w / sum * free), low = ws.map((w, i) => !fixed[i] && w < min[i]);
    if (!low.includes(true)) return ws;
    low.forEach((l, i) => { if (l) fixed[i] = true; });
  }
}

// Umbruch an diesen Stellen, zu lange Wörter werden getrennt
export function wrap(text, max, size, bold) {
  const lines = [];
  let line = [];
  for (const { glue, codes: word } of parts(text)) {
    const next = line.length ? [...line, ...(glue ? [] : [32]), ...word] : word;
    if (width(next, size, bold) <= max) { line = next; continue; }
    if (line.length) lines.push(line);
    line = [];
    for (const c of word) { if (line.length && width([...line, c], size, bold) > max) { lines.push(line); line = []; } line.push(c); }
  }
  lines.push(line);
  return lines;
}

import { TONES } from './xlsx.js';
const rgb = k => TONES[k].match(/../g).map(h => (parseInt(h, 16) / 255).toFixed(3)).join(' ');
const PW = 841.89, PH = 595.28, M = 34, SIZE = 7.5, LEAD = 9.5, PAD = 4;
const empty = v => v == null || v === '' || (typeof v === 'object' && 'cents' in v && v.cents == null);
const hex = codes => '<' + codes.map(c => c.toString(16).padStart(2, '0')).join('') + '>';

// doc: { title, sub: [], sheets: [{ name, widths, head, rows, total }], format(value) -> Text, page(n, gesamt) -> Text }
export function pdf({ title, sub = [], sheets, format, page }) {
  const pages = [];
  let ops, y;
  const f = n => +n.toFixed(2);
  const put = (codes, x, yy, size, bold, color = '0.18 0.14 0.15') => { if (codes.length) ops.push(`BT /F${bold ? 2 : 1} ${size} Tf ${color} rg ${f(x)} ${f(yy)} Td ${hex(codes)} Tj ET`); };
  const rect = (x, yy, w, h, color) => ops.push(`${color} rg ${f(x)} ${f(yy)} ${f(w)} ${f(h)} re f`);
  const newPage = () => { ops = []; pages.push(ops); y = PH - M; };
  newPage();
  put(encode(title), M, y - 16, 18, true); y -= 24;
  for (const s of sub) for (const l of wrap(s, PW - 2 * M, 9)) { put(l, M, y - 9, 9, false, '0.42 0.36 0.38'); y -= 12.5; }
  y -= 6;

  for (const s of sheets) {
    // Spalten ohne Inhalt weglassen, damit die übrigen mehr Platz haben
    const all = s.total ? [...s.rows, s.total] : s.rows, cols = s.head.map((_, i) => i).filter(i => i === 0 || s.rows.some(r => !empty(r[i])) || (s.total && !empty(s.total[i]) && s.total[i].cents !== 0));
    const right = cols.map(i => all.some(r => r[i]?.cents !== undefined));
    // Beträge und Daten nie umbrechen, sonst reicht Platz für das längste Wort
    const word = (v, bold) => empty(v) ? 0 : typeof v === 'object' ? width(encode(format(v)), SIZE, bold) : Math.min(90, Math.max(...parts(format(v)).map(x => width(x.codes, SIZE, bold))));
    const min = cols.map(i => 0.5 + 2 * PAD + Math.max(word(s.head[i], true), word(s.total?.[i], true), s.rows.reduce((n, r) => Math.max(n, word(r[i])), 0)));
    const ws = fit(cols.map(i => s.widths[i]), min, PW - 2 * M);
    const cells = (r, bold) => cols.map((i, n) => wrap(empty(r[i]) ? '' : format(r[i]), ws[n] - 2 * PAD, SIZE, bold));
    const high = c => Math.max(...c.map(x => x.length)) * LEAD + 2 * PAD;
    const draw = (c, { bold, fill, line, src }) => {
      const h = high(c); let x = M;
      if (fill) rect(M, y - h, PW - 2 * M, h, fill);
      if (line) rect(M, y, PW - 2 * M, 0.8, '0.42 0.29 0.34');
      c.forEach((lines, n) => { const tone = src?.[cols[n]]?.tone; if (tone) rect(x + 1, y - h + 1, ws[n] - 2, h - 2, rgb(tone)); lines.forEach((l, k) => put(l, right[n] ? x + ws[n] - PAD - width(l, SIZE, bold) : x + PAD, y - PAD - SIZE + 0.8 - k * LEAD, SIZE, bold)); x += ws[n]; });
      y -= h;
    };
    const head = cells(s.head, true), first = s.rows.length ? high(cells(s.rows[0])) : 0;
    const header = more => { put(encode(s.name + (more ? ' …' : '')), M, y - 11, 12, true); y -= 18; draw(head, { bold: true, fill: '0.94 0.88 0.88' }); };
    // Passt die Tabelle auf eine Seite, aber nicht mehr auf diese, dann auf einer neuen beginnen
    const whole = 18 + high(head) + all.reduce((n, r) => n < PH ? n + high(cells(r)) : n, 0), room = y - M - 14;
    if (room < 18 + high(head) + first + 20 || (whole > room && whole < PH - 2 * M - 14)) newPage();
    header(false);
    s.rows.forEach((r, k) => {
      const c = cells(r);
      if (y - high(c) < M + 14) { newPage(); header(true); }
      draw(c, { src: r, fill: k % 2 ? '0.975 0.96 0.955' : '' });
    });
    if (s.total) { const c = cells(s.total, true); if (y - high(c) < M + 14) { newPage(); header(true); } draw(c, { bold: true, line: true }); }
    y -= 20;
  }
  pages.forEach((p, n) => { ops = p; const l = encode(page(n + 1, pages.length)); put(l, PW - M - width(l, 8, false), M - 8, 8, false, '0.42 0.36 0.38'); });

  // Objekte: 1 Katalog, 2 Seitenbaum, 3/4 Schriften, 5 Info, danach je Seite Seite + Inhalt
  const font = name => `<</Type/Font/Subtype/Type1/BaseFont/${name}/Encoding/WinAnsiEncoding>>`;
  const utf16 = s => '<FEFF' + [...Array(s.length).keys()].map(i => s.charCodeAt(i).toString(16).padStart(4, '0')).join('') + '>';
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${6 + 2 * i} 0 R`).join(' ')}]>>`, font('Helvetica'), font('Helvetica-Bold'), `<</Title ${utf16(title)}>>`];
  pages.forEach((p, i) => {
    const body = p.join('\n');
    objs.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PW} ${PH}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${7 + 2 * i} 0 R>>`, `<</Length ${body.length}>>\nstream\n${body}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const at = objs.map((o, i) => { const pos = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return pos; }), xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${objs.length + 1}/Root 1 0 R/Info 5 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([out], { type: 'application/pdf' });   // reines ASCII, daher stimmen Zeichen- und Bytepositionen
}
