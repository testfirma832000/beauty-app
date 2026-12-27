// Belegerkennung. Läuft vollständig auf dem Gerät; der Beleg wird nirgendwohin geschickt.
import { parseMoney, iso, isDate, today } from './util.js';

const TOTAL = [
  [/(zu\s*zahlen|zahlbetrag|end\s*(betrag|summe)|gesamt\s*(betrag|summe|preis)?|rechnungs\s*(betrag|summe)|grand\s*total|amount\s*due|total\s*due)/i, 100],
  [/(^|[^a-zäöü])(summe|total|brutto|sum)(?![a-zäöü])/i, 80],
  [/(betrag|kartenzahlung|girocard|visa|mastercard|ec-?\s?karte|amount)/i, 50],
];
const NOT_TOTAL = /(zwischen\s*summe|sub\s*-?total|netto|mwst|m\.w\.st|(?<![a-zäöü])ust|steuer|\bvat\b|\btax\b|r(ü|u|ue)ckgeld|wechselgeld|\bchange\b|gegeben|\bbar\b|\bcash\b|rabatt|gespart|skonto)/i;
const INCL = /(inkl|incl|einschl)\S*\s.*?(mwst|m\.w\.st\.?|ust|steuer|vat|tax)/i;
const MONEY = /(?<![\d.,])(\d{1,3}(?:[. ]\d{3})+|\d{1,6})\s?([.,])\s?(\d{2})(?![\d]|[.,]\d)/g;

function amounts(line) {
  // Datum und Prozentsätze sind keine Beträge
  const s = line.replace(/\d{1,2}\.\d{1,2}\.\d{2,4}/g, ' ').replace(/\d+([.,]\d+)?\s?%/g, ' ');
  return [...s.matchAll(MONEY)]
    .map(m => parseMoney(m[1].replace(/[. ]/g, '') + ',' + m[3]))
    .filter(c => c > 0);
}

const MONTHS = ['jan', 'feb', 'm(?:ä|a|ae)r', 'apr', 'ma[iy]', 'jun', 'jul', 'aug', 'sep', 'o[kc]t', 'nov', 'de[zc]'];

function findDate(text, now) {
  const found = [];
  const add = (y, m, d) => {
    y = +y < 100 ? 2000 + +y : +y;
    const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (isDate(s) && s <= now && y >= +now.slice(0, 4) - 10) found.push(s);
  };
  for (const line of text.split('\n')) {
    const before = found.length;
    for (const m of line.matchAll(/(?<!\d)(\d{1,2})\s?[./]\s?(\d{1,2})\s?[./]\s?(\d{4}|\d{2})(?!\d)/g)) add(m[3], m[2], m[1]);
    for (const m of line.matchAll(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/g)) add(m[1], m[2], m[3]);
    MONTHS.forEach((re, i) => {
      const m = line.match(new RegExp(`(\\d{1,2})\\.?\\s*${re}[a-zä]*\\.?\\s*(\\d{4})`, 'i'));
      if (m) add(m[2], i + 1, m[1]);
    });
    // Das ausdrücklich benannte Belegdatum hat Vorrang vor Liefer- oder Bestelldatum
    if (found.length > before && /(rechnungs|beleg)\s*-?\s*datum|invoice\s*date|^\s*datum/i.test(line)) return found[before];
  }
  return found[0] ?? null;
}

function findVendor(lines) {
  return lines.slice(0, 8).map(l => l.replace(/[^\p{L}\p{N}&.,'+\- ]/gu, ' ').replace(/\s+/g, ' ').trim())
    .find(l => (l.match(/\p{L}/gu) || []).length >= 4
      && (l.match(/\p{L}/gu).length / l.replace(/ /g, '').length) > 0.7
      && !/(rechnung|quittung|kassenbon|beleg|invoice|receipt|kunde|datum|str\.|stra(ß|ss)e|tel\b|www|willkommen)/i.test(l))
    ?.slice(0, 60) ?? null;
}

export function parseReceipt(text, now = today()) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  let best = null;
  const all = [];
  lines.forEach((line, i) => {
    const found = amounts(line);
    const excluded = NOT_TOTAL.test(line.replace(INCL, ' '));   // "Gesamt inkl. MwSt" ist ein Endbetrag
    found.forEach(c => all.push({ c, excluded }));
    let score = excluded ? 0 : (TOTAL.find(([re]) => re.test(line))?.[1] ?? 0);
    if (!score) return;
    // Steht der Betrag in der nächsten Zeile?
    const cand = found.length ? found
      : (lines[i + 1] && /^[^a-zäöü]*(eur|€)?[^a-zäöü]*$/i.test(lines[i + 1]) ? amounts(lines[i + 1]) : []);
    if (!cand.length) return;
    // In Steuerzeilen wie "Gesamt 100,00 19,00 119,00" ist der größte Wert der Endbetrag
    const c = Math.max(...cand);
    if (!best || score > best.score || (score === best.score && c > best.c)) best = { c, score };
  });
  const plain = all.filter(a => !a.excluded).map(a => a.c);
  const cents = best?.c ?? (plain.length ? Math.max(...plain) : null);
  const others = [...new Set(all.map(a => a.c))].filter(c => c !== cents).sort((a, b) => b - a).slice(0, 4);
  return { cents, sure: !!best, others, date: findDate(text, now), vendor: findVendor(lines) };
}

// ---------- Datei -> Text ----------
const asset = p => new URL('../vendor/' + p, import.meta.url).href;

let pdfLib;
async function openPdf(buf) {
  pdfLib ??= await import('../vendor/pdfjs/pdf.min.mjs');
  pdfLib.GlobalWorkerOptions.workerSrc = asset('pdfjs/pdf.worker.min.mjs');
  return pdfLib.getDocument({ data: buf.slice(0), isEvalSupported: false }).promise;
}

async function pdfPage(pdf, n, width) {
  const page = await pdf.getPage(n);
  const vp = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(vp.width), height: Math.round(vp.height) });
  await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
  return canvas;
}

async function pdfText(pdf) {
  let out = '';
  for (let n = 1; n <= Math.min(pdf.numPages, 5); n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent();
    // Textstücke auf gleicher Höhe zu einer Zeile zusammensetzen
    const rows = [];
    for (const it of items.filter(i => i.str?.trim())) {
      const y = it.transform[5];
      const row = rows.find(r => Math.abs(r.y - y) < 3) ?? rows[rows.push({ y, parts: [] }) - 1];
      row.parts.push({ x: it.transform[4], s: it.str });
    }
    out += rows.sort((a, b) => b.y - a.y)
      .map(r => r.parts.sort((a, b) => a.x - b.x).map(p => p.s).join(' ')).join('\n') + '\n';
  }
  return out;
}

// Zeigt ein PDF als Bilder an (für Vorschau und Ansicht)
export async function pdfImages(buf, width = 1000, max = 10) {
  const pdf = await openPdf(buf), out = [];
  for (let n = 1; n <= Math.min(pdf.numPages, max); n++) out.push((await pdfPage(pdf, n, width)).toDataURL('image/jpeg', 0.85));
  pdf.destroy();
  return out;
}

async function loadImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
}

function draw(img, max, filter) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const k = Math.min(1, max / Math.max(w, h));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(w * k), height: Math.round(h * k) });
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  if (filter) x.filter = filter;
  x.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

export async function shrinkImage(blob, max = 2000, square = false) {
  let img = await loadImage(blob);
  if (square) {
    const w = img.naturalWidth, h = img.naturalHeight, s = Math.min(w, h);
    const c = Object.assign(document.createElement('canvas'), { width: max, height: max });
    c.getContext('2d').drawImage(img, (w - s) / 2, (h - s) / 2, s, s, 0, 0, max, max);
    return c.toDataURL('image/jpeg', 0.85);
  }
  return new Promise((ok, no) => draw(img, max).toBlob(b => b ? ok(b) : no(new Error('image')), 'image/jpeg', 0.82));
}

// Bild -> erkannte Werte
async function ocr(canvas, onProgress) {
  const { default: T } = await import('../vendor/tesseract/tesseract.esm.min.js');
  const worker = await T.createWorker('deu', 1, {
    workerPath: asset('tesseract/worker.min.js'),
    corePath: asset('tesseract').replace(/\/$/, ''),
    langPath: asset('tesseract').replace(/\/$/, ''),
    workerBlobURL: false,
    logger: m => m.status === 'recognizing text' && onProgress?.(m.progress),
  });
  try {
    // 6 = ein Textblock: hält Bezeichnung und Betrag in einer Zeile. 11 = verstreuter Text als zweiter Versuch.
    let first;
    for (const mode of ['6', '11']) {
      await worker.setParameters({ tessedit_pageseg_mode: mode, preserve_interword_spaces: '1' });
      const res = parseReceipt((await worker.recognize(canvas)).data.text);
      if (res.sure) return { ...res, date: res.date ?? first?.date ?? null, vendor: first?.vendor ?? res.vendor };
      first ??= res;
      if (mode === '11') return first.cents != null ? first : res;
    }
  } finally { worker.terminate(); }
}

// file: { type, buf } -> erkannte Werte
export async function readReceipt(file, onProgress) {
  if (file.type === 'application/pdf') {
    const pdf = await openPdf(file.buf);
    try {
      const text = await pdfText(pdf);
      const res = parseReceipt(text);
      if (res.cents != null) return res;
      return await ocr(await pdfPage(pdf, 1, 1700), onProgress);   // eingescanntes PDF
    } finally { pdf.destroy(); }
  }
  const img = await loadImage(new Blob([file.buf], { type: file.type }));
  return ocr(draw(img, 2000, 'grayscale(1) contrast(1.25)'), onProgress);
}
