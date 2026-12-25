import test from 'node:test';
import assert from 'node:assert/strict';
import { newCard, schedule, recall, interval, fmtGap, DAY } from '../js/fsrs.js';
import { emptyState, migrate, makeDeck, makeNote, syncCards, faces, queue, nextCard, grade, matches, diff, parseTable, rowsToNotes, toCsv, stats } from '../js/cards.js';

const T = new Date(2026, 4, 11, 9).getTime();
const setup = (n = 3, type = 'basic') => { const s = emptyState(); const d = makeDeck('D'); s.decks.push(d); for (let i = 0; i < n; i++) s.notes.push(makeNote(d.id, type, `f${i}`, `b${i}`)); return s; };

test('stability is the gap at which recall is 90%', () => {
  assert.ok(Math.abs(recall(10, 10) - 0.9) < 1e-9);
  assert.equal(interval(10, 0.9), 10);
  assert.ok(interval(10, 0.8) > 10 && interval(10, 0.95) < 10);
});

test('a new card takes two Good answers to leave learning; Easy skips ahead', () => {
  const a = schedule(newCard(), 3, T);
  assert.equal(a.state, 'learn');
  assert.equal(a.due - T, 10 * 60000);
  const b = schedule(a, 3, a.due);
  assert.equal(b.state, 'review');
  assert.ok(b.due - a.due >= 3 * DAY);
  assert.equal(schedule(newCard(), 4, T).state, 'review');
});

test('gaps grow with Good answers and always run Hard < Good < Easy', () => {
  let c = schedule(newCard(), 4, T);
  let last = 0;
  for (let i = 0; i < 6; i++) {
    const [hard, good, easy] = [2, 3, 4].map((g) => schedule(c, g, c.due).due - c.due);
    assert.ok(hard < good && good < easy);
    assert.ok(good > last);
    last = good;
    c = schedule(c, 3, c.due);
  }
});

test('forgetting a card shrinks stability, raises difficulty and brings it back today', () => {
  const c = schedule(newCard(), 4, T);
  const x = schedule(c, 1, c.due);
  assert.ok(x.s < c.s && x.d > c.d);
  assert.equal(x.lapses, 1);
  assert.ok(x.due - c.due < DAY);
  assert.equal(c.lapses, 0, 'the old card is untouched');
});

test('a both-ways note and a cloze note make the right cards', () => {
  const b = makeNote('d', 'both', 'chat', 'cat');
  assert.deepEqual([faces(b, 0).front, faces(b, 1).front], ['chat', 'cat']);
  const c = makeNote('d', 'cloze', 'In {{1885}}, {{Ebbinghaus}} did it', 'x');
  assert.equal(c.cards.length, 2);
  assert.equal(faces(c, 1).answer, 'Ebbinghaus');
  assert.deepEqual(faces(c, 0).parts.filter((p) => p.blank).map((p) => p.text), ['1885']);
});

test('changing a note keeps progress on its first card', () => {
  const n = makeNote('d', 'both', 'a', 'b');
  n.cards[0].reps = 5;
  n.type = 'basic'; syncCards(n);
  assert.equal(n.cards.length, 1);
  assert.equal(n.cards[0].reps, 5);
});

test('new cards respect the daily limit and show one side a day', () => {
  const s = setup(5, 'both');
  s.settings.newPerDay = 3;
  assert.equal(queue(s, null, T).fresh.length, 3);
  const x = nextCard(s, null, T);
  grade(s, x.note.id, x.i, 4, T);
  assert.equal(queue(s, null, T).fresh.length, 2);
  assert.ok(!queue(s, null, T).fresh.some((q) => q.note.id === x.note.id));
  assert.equal(queue(s, null, T + DAY).fresh.length, 3);
});

test('a session always ends', () => {
  const s = setup(6);
  let now = T; let n = 0;
  for (let x = nextCard(s, null, now); x; x = nextCard(s, null, now)) { grade(s, x.note.id, x.i, n % 5 === 0 ? 1 : 3, now); now += 8000; assert.ok(++n < 100); }
  assert.equal(queue(s, null, now).total, 0);
});

test('paused notes stay out of the queue', () => {
  const s = setup(2);
  s.notes[0].off = true;
  assert.equal(queue(s, null, T).total, 1);
});

test('typed answers forgive case, accents and punctuation', () => {
  assert.ok(matches('brasilia', 'Brasília'));
  assert.ok(matches("dont", "Don't!"));
  assert.ok(matches('colour', 'color / colour'));
  assert.ok(!matches('', '!'));
  assert.ok(!matches('bern', 'Berne'));
  assert.deepEqual(diff('xbern', 'bern'), [{ ok: false, text: 'x' }, { ok: true, text: 'bern' }]);
});

test('imports CSV, TSV, quotes and headers, and round-trips', () => {
  assert.deepEqual(parseTable('front,back\n"a, b","say ""hi"""\nc,d'), [['a, b', 'say "hi"'], ['c', 'd']]);
  assert.deepEqual(parseTable('#separator:tab\nx\ty\n\nz\tw'), [['x', 'y'], ['z', 'w']]);
  assert.equal(parseTable('one {{gap}} here').length, 1);
  assert.equal(parseTable('no pair here').length, 0);
  const notes = rowsToNotes(parseTable('a;b;t1 t2\n"q ""x""";line'), 'd');
  assert.deepEqual(parseTable(toCsv(notes)).map((r) => r.slice(0, 2)), [['a', 'b'], ['q "x"', 'line']]);
});

test('stats: recall rate counts reviews only; overdue cards land on today', () => {
  const s = setup(2);
  grade(s, s.notes[0].id, 0, 4, T);
  const due = s.notes[0].cards[0].due;
  grade(s, s.notes[0].id, 0, 1, due);
  const st = stats(s, due + 5 * DAY);
  assert.equal(st.recalled, 0);
  assert.equal(st.forecast[0].n, 1);
  assert.equal(st.counts.fresh, 1);
});

test('notes without a deck are dropped on load', () => {
  const s = setup(1);
  s.notes.push(makeNote('gone', 'basic', 'x', 'y'));
  assert.equal(migrate(s).notes.length, 1);
  assert.equal(fmtGap(45 * DAY), '1.5 mo');
});

test('SM-2: 1 day, 6 days, then the ease', () => {
  const D = 86400000; const go = (c, g) => schedule(c, g, c.due || T, 0.9, 'sm2'); let c = go(go(newCard(), 3), 3); assert.equal(c.state, 'review'); assert.equal(c.due - c.last, D); c = go(c, 3); assert.equal(c.due - c.last, 6 * D); c = go(c, 3); assert.equal(c.due - c.last, 15 * D); assert.equal(c.ef, 2.5);
  const hard = go(c, 2); const easy = go(c, 4); assert.ok(Math.abs(hard.ef - 2.36) < 1e-9 && Math.abs(easy.ef - 2.6) < 1e-9); assert.ok(hard.due < easy.due); let bad = c; for (let i = 0; i < 9; i++) { bad = go(bad, 1); assert.equal(bad.state, 'relearn'); bad = go(bad, 3); } assert.equal(bad.ef, 1.3); assert.equal(bad.lapses, 9);
});
test('switching scheduler keeps going from the same gap', () => {
  let c = { ...newCard(), state: 'review', s: 40, d: 5, last: T, due: T + 40 * 86400000, reps: 6 }; const a = schedule(c, 3, c.due, 0.9, 'sm2'); assert.equal((a.due - a.last) / 86400000, 100); const b = schedule(a, 3, a.due, 0.9, 'fsrs'); assert.ok((b.due - b.last) / 86400000 > 100); for (const g of [1, 2, 3, 4]) assert.ok(Number.isFinite(schedule(schedule(newCard(), 1, T, 0.9, 'sm2'), g, T, 0.9, 'fsrs').due));
});
test('pictures swap sides with the card', () => { const n = makeNote('d', 'both', '', 'cat', [], { front: 'p1' }); assert.equal(faces(n, 0).images.front, 'p1'); assert.equal(faces(n, 1).images.back, 'p1'); assert.equal(migrate({ ...emptyState(), decks: [{ id: 'd', name: 'x' }], notes: [{ ...n, images: undefined }] }).notes[0].images.front, null); });
