'use strict';
/* Reads guest and room lists: pasted cells, .csv, .tsv and .xlsx. Everything happens on this device. */
function readTable(text) {
  text = text.replace(/^\ufeff/, ''); const top = text.split(/\r?\n/, 1)[0], n = c => top.split(c).length;
  const d = n('\t') > 1 ? '\t' : n(';') > n(',') ? ';' : ',', rows = [[]]; let cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') text[i + 1] === '"' ? (cell += '"', i++) : q = false; else cell += c; }
    else if (c === '"' && !cell.trim()) { q = true; cell = ''; }
    else if (c === d) { rows[rows.length - 1].push(cell); cell = ''; }
    else if (c === '\n') { rows[rows.length - 1].push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows[rows.length - 1].push(cell);
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
}
/* An .xlsx file is a zip of XML files. Only the first sheet is read. */
async function readXlsx(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder(), files = new Map();
  let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  for (let i = 0, p = v.getUint32(e + 16, true); i < v.getUint16(e + 10, true); i++) {
    const nl = v.getUint16(p + 28, true); files.set(dec.decode(u8.subarray(p + 46, p + 46 + nl)), {how: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), full: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true)});
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  const xml = async name => {
    const f = files.get(name); if (!f) return null; if (f.full > 4e7) throw new Error('too big');
    const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = u8.subarray(s, s + f.size);
    return new DOMParser().parseFromString(f.how ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : dec.decode(raw), 'application/xml');
  };
  const all = (n, t) => [...n.getElementsByTagNameNS('*', t)], txt = n => all(n, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
  const book = await xml('xl/workbook.xml'), rels = await xml('xl/_rels/workbook.xml.rels'), shared = await xml('xl/sharedStrings.xml');
  const first = all(book, 'sheet')[0], id = [...first.attributes].find(a => a.localName === 'id' && a.name !== 'id')?.value, to = all(rels, 'Relationship').find(r => r.getAttribute('Id') === id).getAttribute('Target');
  const sheet = await xml(to.startsWith('/') ? to.slice(1) : 'xl/' + to), strings = shared ? all(shared, 'si').map(txt) : [];
  const col = r => [...r.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  return all(sheet, 'row').map(r => { const o = []; all(r, 'c').forEach((c, i) => { const t = c.getAttribute('t'), val = all(c, 'v')[0]?.textContent ?? ''; o[c.getAttribute('r') ? col(c.getAttribute('r')) : i] = (t === 's' ? strings[+val] : t === 'inlineStr' ? txt(c) : val).trim(); }); return Array.from(o, x => x ?? ''); }).filter(r => r.some(Boolean));
}
async function readFile(f) { return /\.xlsx$/i.test(f.name) ? readXlsx(await f.arrayBuffer()) : readTable(await f.text()); }

/* Which column is which, going by its heading. */
const FIELDS = [['name', 'Name', /^(full |guest |family |party )?name|^famil(y|ies)$|^guests?$|^who$/i], ['side', 'Side', /side/i], ['category', 'Group', /group|categor|relation|circle/i], ['adults', 'Adults', /adult|people|pax|person|total|count|how many|^no\.? of|guests/i],
  ['children', 'Children', /child|kid/i], ['phone', 'Phone', /phone|mobile|whatsapp|contact|tel/i], ['coming_from', 'Coming from', /coming|from|city|location/i], ['notes', 'Notes', /note|comment|remark|diet/i]];
function guessColumns(head) { const map = {}, used = new Set(); for (const [k, , re] of FIELDS) { const i = head.findIndex((h, n) => !used.has(n) && re.test(h)); if (i >= 0) { map[k] = i; used.add(i); } } return map; }
/* rows -> {guests, skipped: [reason]}. Both sides' names, and the words groom and bride, are understood. */
function toGuests(rows, map, sides, have) {
  const at = (r, k) => map[k] >= 0 ? (r[map[k]] || '').trim() : '', key = s => s.toLowerCase().replace(/\s+/g, ' '), seen = new Set(have.map(key)), guests = [], skipped = [];
  const side = s => { s = s.toLowerCase(); if (!s) return ''; for (const k of ['a', 'b']) if (s.startsWith(sides[k].toLowerCase())) return k; return /^groom|^boy/.test(s) ? 'a' : /^bride|^girl/.test(s) ? 'b' : ''; };
  rows.forEach((r, i) => {
    const name = at(r, 'name'), num = k => { const s = at(r, k); return s === '' ? null : /^\d+(\.0+)?$/.test(s) ? Math.round(+s) : NaN; }, a = num('adults'), c = num('children');
    if (!name) return skipped.push(`Line ${i + 1} has no name`);
    if (Number.isNaN(a) || Number.isNaN(c) || a > 60 || c > 60) return skipped.push(`${name}: the number of people is not a number up to 60`);
    if (a === 0 && !c) return skipped.push(`${name} has 0 people`);
    if (seen.has(key(name))) return skipped.push(`${name} is already in the list`);
    seen.add(key(name)); guests.push({name: name.slice(0, 120), side: side(at(r, 'side')), category: at(r, 'category').slice(0, 60), adults: a ?? 1, children: c ?? 0, phone: at(r, 'phone').slice(0, 80), coming_from: at(r, 'coming_from').slice(0, 80), notes: at(r, 'notes').slice(0, 500)});
  });
  return {guests, skipped};
}
/* "101-104, 110, A1 to A4" -> room numbers */
function readRooms(s) {
  const out = [];
  for (const p of s.split(/[,;\n]+/).map(x => x.trim()).filter(Boolean)) {
    const m = p.match(/^([A-Za-z-]*?)(\d+)\s*(?:-|–|to)\s*([A-Za-z-]*?)(\d+)$/i);
    if (m && (!m[3] || m[3].toLowerCase() === m[1].toLowerCase()) && +m[4] >= +m[2] && +m[4] - +m[2] < 300) for (let i = +m[2]; i <= +m[4]; i++) out.push(m[1] + String(i).padStart(m[2].length, '0'));
    else out.push(p);
  }
  return out;
}
/* the other way: 101 102 103 -> "101-103" */
function writeRooms(l) {
  const out = []; let i = 0;
  while (i < l.length) { let j = i; const m = l[i].match(/^(.*?)(\d+)$/); if (m) while (j + 1 < l.length && l[j + 1] === m[1] + String(+m[2] + j + 1 - i).padStart(m[2].length, '0')) j++; out.push(j > i + 1 ? `${l[i]}-${m[1] ? l[j].slice(m[1].length) : l[j]}` : l.slice(i, j + 1).join(', ')); i = j + 1; }
  return out.join(', ');
}
