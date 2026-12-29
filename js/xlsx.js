// Kleiner ZIP- und Excel-Schreiber ohne fremde Bibliothek.
const enc = new TextEncoder();
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };

// files: [{ name, data: Uint8Array | string }], unkomprimiert (Bilder und PDFs sind es schon)
export function zip(files, now = new Date()) {
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
  const date = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
  const parts = [], dir = [];
  let pos = 0, dirLen = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const common = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x800], [4, 0], [6, time], [8, date]].forEach(([o, v]) => common.setUint16(o, v, true));
    [[10, crc32(data)], [14, data.length], [18, data.length]].forEach(([o, v]) => common.setUint32(o, v, true));
    common.setUint16(22, name.length, true);
    const local = new Uint8Array(30), central = new Uint8Array(46);
    local.set([0x50, 0x4B, 3, 4]); local.set(new Uint8Array(common.buffer), 4);
    central.set([0x50, 0x4B, 1, 2, 20, 0]); central.set(new Uint8Array(common.buffer), 6);
    new DataView(central.buffer).setUint32(42, pos, true);
    parts.push(local, name, data); dir.push(central, name);
    pos += 30 + name.length + data.length; dirLen += 46 + name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054B50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, dirLen, true); end.setUint32(16, pos, true);
  return new Blob([...parts, ...dir, end.buffer]);
}

const xml = s => String(s ?? '').replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
  .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const col = i => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + i % 26);
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/';

export const TONES = { head: 'DDD3C8', in: 'DDE9DD', out: 'F5DDCF', vou: 'E4DBEA', cash: 'EAE5DF', brand: '4B3D35' };
const FILLS = Object.keys(TONES), FMT = { euro: 164, date: 165 };

// Zellwerte: Text, Zahl, { cents, tone? }, { date: 'JJJJ-MM-TT' }, { tag: Text, tone }; null bleibt leer
// brand: Firmenname, steht als Titelzeile mittig über jedem Blatt
// sheets: [{ name, widths, head, rows, total? }] oder mit mehreren Tabellen untereinander: { name, widths, tables: [{ title, head, rows, total? }] }
export function workbook(sheets, brand = '') {
  const top = brand ? 1 : 0;
  // Formate werden beim ersten Gebrauch angelegt
  const styles = ['0|0||0|'], style = (font, fmt, tone, wrap, side = '') => { const k = [font, fmt, tone ?? '', wrap, side].join('|'), i = styles.indexOf(k); return i < 0 ? styles.push(k) - 1 : i; };
  // font: 0 normal, 1 fett, 2 Überschrift, 3 Firmenname; wrap: 1 umbrechen, 2 umbrechen und Linie oben (Summe)
  const cell = (v, ref, { font = 0, wrap = 0, tone, right } = {}) => {
    const blank = v == null || v === '' || (v.cents === null);
    if (blank) return tone || wrap === 2 ? `<c r="${ref}" s="${style(font, 0, tone, wrap)}"/>` : '';
    if (typeof v === 'number') return `<c r="${ref}" s="${style(font, 0, tone, wrap, 'left')}"><v>${v}</v></c>`;
    if (v.cents !== undefined) return `<c r="${ref}" s="${style(font, FMT.euro, v.tone ?? tone, wrap)}"><v>${v.cents / 100}</v></c>`;
    if (v.date) return `<c r="${ref}" s="${style(font, FMT.date, tone, wrap, 'left')}"><v>${Date.parse(v.date + 'T00:00:00Z') / 864e5 + 25569}</v></c>`;
    return `<c r="${ref}" s="${style(font, 0, v.tone ?? tone, wrap, font === 3 ? 'center' : right ? 'right' : '')}" t="inlineStr"><is><t xml:space="preserve">${xml(v.tag ?? v)}</t></is></c>`;
  };
  const sheet = s => {
    const rows = [], tables = s.tables ?? [s];
    const add = (r, o) => rows.push(`<row r="${rows.length + 1}"${o.font === 3 ? ' ht="34" customHeight="1"' : ''}>${r.map((v, x) => cell(v, col(x) + (rows.length + 1), { ...o, right: o.money?.[x] })).join('')}</row>`);
    const last = col(s.widths.length - 1);
    if (top) add([brand, ...s.widths.slice(1).map(() => '')], { font: 3, tone: 'brand' });
    tables.forEach((x, i) => {
      if (i) add([], {});
      if (x.title) add([x.title], { font: 2 });
      add(x.head, { font: 1, tone: 'head', wrap: 1, money: x.head.map((_, n) => x.rows.some(r => r[n]?.cents !== undefined)) });
      x.rows.forEach(r => add(r, { wrap: s.tables ? 0 : 1 }));
      if (x.total) add(x.head.map((_, n) => x.total[n]), { font: 1, wrap: 2 });
    });
    const filter = s.tables ? '' : `<autoFilter ref="A${1 + top}:${col(s.head.length - 1)}${s.rows.length + 1 + top}"/>`;
    return `${HEAD}<worksheet xmlns="${NS}spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="${s.tables ? 0 : 1}" workbookViewId="0">${s.tables ? '' : '<pane ySplit="${1 + top}" topLeftCell="A${2 + top}" activePane="bottomLeft" state="frozen"/>'}</sheetView></sheetViews><cols>${
      s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData>${filter}${top ? `<mergeCells count="1"><mergeCell ref="A1:${last}1"/></mergeCells>` : ''}<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  };
  const pages = sheets.map(sheet);   // zuerst, damit alle Formate bekannt sind
  const xfs = styles.map(k => { const [font, fmt, tone, wrap, side] = k.split('|'); return `<xf numFmtId="${fmt}" fontId="${font}" fillId="${tone ? FILLS.indexOf(tone) + 2 : 0}" borderId="${wrap === '2' ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="${font === '3' ? 'center' : 'top'}"${side ? ` horizontal="${side}"` : ''}${wrap !== '0' ? ' wrapText="1"' : ''}/></xf>`; });
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const files = [
    { name: '[Content_Types].xml', data: `${HEAD}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `${HEAD}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `${HEAD}<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${HEAD}<Relationships xmlns="${NS}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: `${HEAD}<styleSheet xmlns="${NS}spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="dd\\.mm\\.yyyy"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><sz val="18"/><color rgb="FFF3EDE7"/><name val="Calibri"/></font></fonts><fills count="${FILLS.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${FILLS.map(k => `<fill><patternFill patternType="solid"><fgColor rgb="FF${TONES[k]}"/></patternFill></fill>`).join('')}</fills><borders count="2"><border/><border><left/><right/><top style="thin"><color rgb="FF99826D"/></top><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: pages[i] })),
  ];
  return new Blob([zip(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
