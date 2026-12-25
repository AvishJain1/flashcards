// Decks, notes and the study queue. A note makes one or more cards. Pure logic, no DOM.
import { uid, toKey, addDays, todayKey, diffDays } from './dates.js';
import { newCard, schedule, DAY } from './fsrs.js';

export const emptyState = () => ({ v: 1, decks: [], notes: [], log: [], settings: { theme: 'auto', target: 0.9, newPerDay: 15, type: false, method: 'fsrs' } });

export function migrate(s) {
  s.settings = { ...emptyState().settings, ...s.settings };
  s.decks = s.decks.filter((d) => d.id && d.name);
  const known = new Set(s.decks.map((d) => d.id));
  s.notes = s.notes.filter((n) => known.has(n.deck));
  for (const n of s.notes) { n.images = { front: n.images?.front || null, back: n.images?.back || null }; syncCards(n); }
  return s;
}

export const makeDeck = (name, about = '') => ({ id: uid(), name, about });
export function makeNote(deck, type, front, back = '', tags = [], images = {}) {
  const n = { id: uid(), deck, type, front, back, tags, images: { front: images.front || null, back: images.back || null }, off: false, created: Date.now(), cards: [] };
  syncCards(n);
  return n;
}

/** Cloze text marks the hidden words with {{double braces}}. */
export const CLOZE = /\{\{(.+?)\}\}/g;
const countCards = (n) => (n.type === 'both' ? 2 : n.type === 'cloze' ? Math.max(1, (n.front.match(CLOZE) || []).length) : 1);

/** Give the note the right number of cards, keeping progress on those it already has. */
export function syncCards(n) {
  const want = countCards(n);
  n.cards = Array.from({ length: want }, (_, i) => n.cards?.[i] || newCard());
}

/** What to show for card `i`. For cloze, `front` and `back` are lists of {text, blank}. */
export function faces(n, i) {
  if (n.type === 'both' && i === 1) return { front: n.back, back: n.front, answer: n.front, images: { front: n.images.back, back: n.images.front } };
  if (n.type !== 'cloze') return { front: n.front, back: n.back, answer: n.back, images: n.images };
  const parts = [];
  let at = 0; let k = 0; let answer = '';
  for (const m of n.front.matchAll(CLOZE)) {
    parts.push({ text: n.front.slice(at, m.index) }, { text: m[1], blank: k === i });
    if (k === i) answer = m[1];
    at = m.index + m[0].length;
    k += 1;
  }
  parts.push({ text: n.front.slice(at) });
  return { parts: parts.filter((p) => p.text), extra: n.back, answer, images: n.images };
}

/* ---------- Queue ---------- */
const eachCard = (s, deck) => s.notes.filter((n) => !n.off && (!deck || n.deck === deck)).flatMap((n) => n.cards.map((c, i) => ({ note: n, i, card: c })));
const endOfDay = (now) => { const d = new Date(now); d.setHours(24, 0, 0, 0); return d.getTime(); };

export function newLeft(s, now) {
  const today = toKey(new Date(now));
  return Math.max(0, s.settings.newPerDay - s.log.filter((l) => l.was === 'new' && toKey(new Date(l.t)) === today).length);
}

/** Cards to study today. Reviews count for the whole day; learning cards when their minutes are up. */
export function queue(s, deck, now) {
  const all = eachCard(s, deck);
  const learning = all.filter((x) => x.card.state === 'learn' || x.card.state === 'relearn').sort((a, b) => a.card.due - b.card.due);
  const review = all.filter((x) => x.card.state === 'review' && x.card.due < endOfDay(now)).sort((a, b) => a.card.due - b.card.due);
  const fresh = [];
  const used = new Set();
  // Only one new card per note a day, so a card doesn't give away its other side.
  const today = toKey(new Date(now));
  s.log.forEach((l) => { if (l.was === 'new' && toKey(new Date(l.t)) === today) used.add(l.note); });
  for (const x of all) {
    if (fresh.length >= newLeft(s, now)) break;
    if (x.card.state === 'new' && !used.has(x.note.id)) { fresh.push(x); used.add(x.note.id); }
  }
  return { learning, review, fresh, total: learning.length + review.length + fresh.length };
}

/** The next card: learning cards that are ready, then reviews with new cards mixed in. */
export function nextCard(s, deck, now) {
  const q = queue(s, deck, now);
  const ready = q.learning.find((x) => x.card.due <= now);
  if (ready) return ready;
  if (q.review.length && q.fresh.length) {
    const today = toKey(new Date(now));
    const seen = s.log.filter((l) => toKey(new Date(l.t)) === today && l.was !== 'learn' && l.was !== 'relearn').length;
    const every = Math.max(2, Math.round((q.review.length + q.fresh.length) / q.fresh.length));
    return seen % every === every - 1 ? q.fresh[0] : q.review[0];
  }
  // With nothing else left, show learning cards early rather than make people wait.
  return q.review[0] || q.fresh[0] || q.learning[0] || null;
}

export function grade(s, noteId, i, g, now) {
  const n = s.notes.find((x) => x.id === noteId);
  const before = n.cards[i];
  n.cards[i] = schedule(before, g, now, s.settings.target, s.settings.method);
  s.log.push({ t: now, note: n.id, deck: n.deck, i, g, was: before.state });
  return n.cards[i];
}

/* ---------- Typing answers ---------- */
const plain = (t) => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
export const matches = (typed, answer) => !!plain(typed) && answer.split(/[/;]/).concat(answer).some((a) => plain(a) === plain(typed));

/** Mark which letters of `typed` belong to `answer` (longest common subsequence). */
export function diff(typed, answer) {
  const [a, b] = [[...typed], [...answer]];
  const m = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) m[i][j] = a[i].toLowerCase() === b[j].toLowerCase() ? m[i + 1][j + 1] + 1 : Math.max(m[i + 1][j], m[i][j + 1]);
  const out = [];
  let i = 0; let j = 0;
  while (i < a.length) {
    const ok = j < b.length && a[i].toLowerCase() === b[j].toLowerCase();
    if (!ok && j < b.length && m[i][j + 1] >= m[i + 1][j]) { j += 1; continue; }
    if (out.at(-1)?.ok === ok) out.at(-1).text += a[i]; else out.push({ ok, text: a[i] });
    i += 1;
    if (ok) j += 1;
  }
  return out;
}

/* ---------- Import and export ---------- */
/** Reads comma, semicolon or tab separated text, with "quoted, fields". */
export function parseTable(text) {
  const src = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n').filter((l) => !l.startsWith('#')).join('\n');
  const first = src.split('\n').find((l) => l.trim()) || '';
  const sep = ['\t', ';', ','].map((c) => [c, first.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = []; let cell = ''; let quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (c === sep) endCell(); else if (c === '\n') endRow(); else cell += c;
  }
  endRow();
  const header = rows[0]?.map((c) => c.toLowerCase());
  if (header && ['front', 'question', 'term'].includes(header[0])) rows.shift();
  return rows.filter((r) => r[0] && (r[1] || CLOZE.test(r[0]) || (CLOZE.lastIndex = 0)));
}
export function rowsToNotes(rows, deck, type = 'basic') {
  return rows.map(([front, back = '', tags = '']) => makeNote(deck, /\{\{.+?\}\}/.test(front) ? 'cloze' : type, front, back, tags.split(/[\s,]+/).filter(Boolean)));
}
export function toCsv(notes) {
  const q = (t) => `"${String(t).replaceAll('"', '""')}"`;
  return ['front,back,tags', ...notes.map((n) => [n.front, n.back, n.tags.join(' ')].map(q).join(','))].join('\n');
}

/* ---------- Stats ---------- */
export function stats(s, now = Date.now()) {
  const today = todayKey(new Date(now));
  const byDay = new Map();
  for (const l of s.log) { const k = toKey(new Date(l.t)); byDay.set(k, (byDay.get(k) || 0) + 1); }
  const recent = s.log.filter((l) => l.was === 'review' && now - l.t < 30 * DAY);
  const cards = eachCard(s);
  const forecast = Array.from({ length: 14 }, (_, i) => ({ day: addDays(today, i), n: 0 }));
  for (const { card } of cards) {
    if (card.state === 'new') continue;
    const at = Math.max(0, diffDays(toKey(new Date(card.due)), today));
    if (forecast[at]) forecast[at].n += 1;
  }
  return {
    byDay, forecast,
    recalled: recent.length ? recent.filter((l) => l.g > 1).length / recent.length : null,
    counts: { fresh: cards.filter((c) => c.card.state === 'new').length, learning: cards.filter((c) => c.card.state !== 'new' && c.card.s < 21).length, known: cards.filter((c) => c.card.state !== 'new' && c.card.s >= 21).length },
  };
}
