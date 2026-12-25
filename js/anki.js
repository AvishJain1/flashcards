// Opens Anki decks (.apkg). An .apkg is a zip holding a SQLite database and numbered media files,
// so this has a small reader for each: just enough to get the notes out, with nothing uploaded.

const u16 = (v, o) => v.getUint16(o, true); const u32 = (v, o) => v.getUint32(o, true);
async function inflate(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }

/** The files in a zip: { name: () => Promise<bytes> } */
export function unzip(buf) {
  const b = new Uint8Array(buf); const v = new DataView(b.buffer, b.byteOffset, b.length); const files = {}; let end = b.length - 22;
  while (end >= 0 && u32(v, end) !== 0x06054b50) end -= 1; if (end < 0) throw new Error('not a zip');
  let at = u32(v, end + 16);
  for (let n = u16(v, end + 10); n > 0; n--) {
    if (u32(v, at) !== 0x02014b50) throw new Error('broken zip');
    const how = u16(v, at + 10); const size = u32(v, at + 20); const len = u16(v, at + 28); const local = u32(v, at + 42); const name = new TextDecoder().decode(b.subarray(at + 46, at + 46 + len));
    files[name] = async () => { const from = local + 30 + u16(v, local + 26) + u16(v, local + 28); const raw = b.subarray(from, from + size); if (how === 0) return raw; if (how === 8) return inflate(raw); throw new Error('unknown zip method'); };
    at += 46 + len + u16(v, at + 30) + u16(v, at + 32);
  }
  return files;
}

/** Reads whole tables from a SQLite file. Format: https://www.sqlite.org/fileformat.html */
export function sqlite(bytes) {
  if (new TextDecoder().decode(bytes.subarray(0, 15)) !== 'SQLite format 3') throw new Error('not a database');
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length); const size = v.getUint16(16) === 1 ? 65536 : v.getUint16(16); const room = size - bytes[20]; const text = new TextDecoder();
  const varint = (o) => { let n = 0; for (let i = 0; i < 8; i++) { const x = bytes[o + i]; n = n * 128 + (x & 127); if (x < 128) return [n, o + i + 1]; } return [n * 256 + bytes[o + 8], o + 9]; };
  const int = (b, o, len) => { let n = b[o] > 127 ? b[o] - 256 : b[o]; for (let i = 1; i < len; i++) n = n * 256 + b[o + i]; return n; };
  function payload(len, at) {
    const max = room - 35; if (len <= max) return bytes.subarray(at, at + len);
    const min = Math.floor(((room - 12) * 32) / 255) - 23; const k = min + ((len - min) % (room - 4)); const here = k <= max ? k : min; const out = new Uint8Array(len); out.set(bytes.subarray(at, at + here)); let next = v.getUint32(at + here); let got = here;
    while (next && got < len) { const p = (next - 1) * size; const part = bytes.subarray(p + 4, p + 4 + Math.min(room - 4, len - got)); out.set(part, got); got += part.length; next = v.getUint32(p); }
    return out;
  }
  function row(b, id) {
    const local = (o) => { let n = 0; for (let i = 0; i < 9; i++) { const x = b[o + i]; n = n * 128 + (x & 127); if (x < 128) return [n, o + i + 1]; } return [n, o + 9]; };
    let [head, at] = local(0); let data = head; const out = [];
    while (at < head) {
      let t; [t, at] = local(at); let len = 0; let val = null;
      if (t >= 12) { len = Math.floor((t - 12) / 2); const raw = b.subarray(data, data + len); val = t % 2 ? text.decode(raw) : raw; } else if (t === 7) { len = 8; val = new DataView(b.buffer, b.byteOffset + data, 8).getFloat64(0); } else if (t > 0 && t < 7) { len = [0, 1, 2, 3, 4, 6, 8][t]; val = int(b, data, len); } else if (t === 8) val = 0; else if (t === 9) val = 1;
      data += len; out.push(val);
    }
    out.id = id; return out;
  }
  function* walk(page, deep = 0) {
    const p = (page - 1) * size; const h = p + (page === 1 ? 100 : 0); const kind = bytes[h]; const n = v.getUint16(h + 3); if (deep > 30 || (kind !== 5 && kind !== 13)) throw new Error('unexpected page');
    for (let i = 0; i < n; i++) { const c = p + v.getUint16(h + (kind === 5 ? 12 : 8) + i * 2); if (kind === 5) yield* walk(v.getUint32(c), deep + 1); else { const [len, a] = varint(c); const [id, at] = varint(a); yield row(payload(len, at), id); } }
    if (kind === 5) yield* walk(v.getUint32(h + 8), deep + 1);
  }
  const roots = {}; for (const r of walk(1)) if (r[0] === 'table') roots[r[1]] = r[3];
  return { tables: Object.keys(roots), rows: (t) => (roots[t] ? [...walk(roots[t])] : []) };
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', deg: '°', times: '×', rarr: '→', larr: '←', middot: '·' };
/** Anki fields are HTML. Keep the words, line breaks and the name of the first picture. */
export function fieldText(html) {
  const pic = /<img[^>]*?src\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i.exec(html); const plain = (t) => t.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => { if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? all; const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; });
  const text = plain(html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/\[sound:[^\]]*\]/g, '').replace(/<br\s*\/?>|<\/(div|p|li|tr|h\d)>|<div[^>]*>/gi, '\n').replace(/<li[^>]*>/gi, '\n• ').replace(/<\/?[a-z][^>]*>|<!--[\s\S]*?-->/gi, '')).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
  let image = pic ? plain(pic[1] || pic[2] || pic[3]) : null; try { image = image && decodeURIComponent(image); } catch { /* a stray % in a file name */ } return { text, image };
}
/** {{c1::Paris::city}} -> {{Paris}} */
export const fromCloze = (t) => t.replace(/\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g, '{{$1}}');

/** Everything useful in an .apkg: { decks: [{ name, notes: [{ type, front, back, tags, images }] }], media: name -> () => Promise<bytes> } */
export async function readApkg(buf) {
  const files = unzip(buf); if (files['collection.anki21b']) throw new Error('new-format');
  const name = ['collection.anki21', 'collection.anki2'].find((n) => files[n]); if (!name) throw new Error('not an Anki deck');
  const db = sqlite(await files[name]()); const col = db.rows('col')[0]; const models = JSON.parse(col[9]); const names = JSON.parse(col[10]); const home = new Map(); for (const c of db.rows('cards')) if (!home.has(c[1])) home.set(c[1], c[2]);
  const decks = new Map();
  for (const r of db.rows('notes')) {
    const m = models[r[2]]; const parts = String(r[6]).split('\x1f').map(fieldText); const cloze = m?.type === 1; const rest = parts.slice(1); const front = cloze ? fromCloze(parts[0].text) : parts[0].text; const back = rest.map((p) => p.text).filter(Boolean).join('\n'); const images = { front: parts[0].image, back: rest.find((p) => p.image)?.image || null };
    if (!(front || images.front) || (!cloze && !(back || images.back))) continue; const deck = String(names[home.get(r.id)]?.name || 'Anki').replace(/::|\x1f/g, ': ');
    if (!decks.has(deck)) decks.set(deck, []); decks.get(deck).push({ type: cloze && /\{\{.+?\}\}/.test(front) ? 'cloze' : !cloze && m?.tmpls?.length === 2 ? 'both' : 'basic', front, back, tags: String(r[5]).trim().split(/\s+/).filter(Boolean), images });
  }
  let list = {}; if (files.media) try { list = JSON.parse(new TextDecoder().decode(await files.media())); } catch { /* no usable media list */ }
  return { decks: [...decks].map(([n, notes]) => ({ name: n, notes })), media: Object.fromEntries(Object.entries(list).filter(([k]) => files[k]).map(([k, n]) => [n, files[k]])) };
}
