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

// Zellwerte: Text, Zahl, { cents }, { date: 'JJJJ-MM-TT' }; null bleibt leer
function cell(v, ref, bold) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') return `<c r="${ref}" s="${bold ? 1 : 0}"><v>${v}</v></c>`;
  if (v.cents !== undefined) return v.cents == null ? '' : `<c r="${ref}" s="${bold ? 4 : 2}"><v>${v.cents / 100}</v></c>`;
  if (v.date) return `<c r="${ref}" s="3"><v>${Date.parse(v.date + 'T00:00:00Z') / 864e5 + 25569}</v></c>`;
  return `<c r="${ref}" s="${bold ? 1 : 0}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
}

// sheets: [{ name, widths, head: [], rows: [[]], total?: [] }]
export function workbook(sheets) {
  const sheet = s => {
    const all = [{ r: s.head, b: 1 }, ...s.rows.map(r => ({ r })), ...(s.total ? [{ r: s.total, b: 1 }] : [])];
    return `${HEAD}<worksheet xmlns="${NS}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${
      s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${
      all.map(({ r, b }, y) => `<row r="${y + 1}">${r.map((v, x) => cell(v, col(x) + (y + 1), b)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  };
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const files = [
    { name: '[Content_Types].xml', data: `${HEAD}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `${HEAD}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `${HEAD}<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${HEAD}<Relationships xmlns="${NS}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    // Stile: 0 normal, 1 fett, 2 Betrag, 3 Datum, 4 Betrag fett
    { name: 'xl/styles.xml', data: `${HEAD}<styleSheet xmlns="${NS}spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/><xf xfId="0" numFmtId="14" applyNumberFormat="1"/><xf xfId="0" fontId="1" numFmtId="164" applyFont="1" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheet(s) })),
  ];
  return new Blob([zip(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
