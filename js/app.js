import { $, $$, h, render, icon, toast, sheet, confirmSheet, menu, download, pickFiles, applyTheme, segmented, isTyping, registerServiceWorker } from './ui.js';
import { createStore } from './store.js';
import { chart } from './charts.js';
import { uid, todayKey, addDays, startOfWeek, streak, prettyDate, fromKey, toKey } from './dates.js';
import { openDb } from './idb.js';
import { readApkg } from './anki.js';
import { schedule, fmtGap } from './fsrs.js';
import { emptyState, migrate, makeDeck, makeNote, syncCards, faces, queue, nextCard, grade, matches, diff, parseTable, rowsToNotes, toCsv, stats } from './cards.js';
import { SAMPLES } from './samples.js';
import { setupTour, tourRow } from './tour.js';
import { TOUR } from './steps.js';

const first = !localStorage.getItem('cardinal.v1');
const store = createStore({ key: 'cardinal.v1', empty: emptyState, migrate, maxUndo: 60 });
if (first) store.update((s) => SAMPLES.forEach((x) => { const d = makeDeck(x.name, x.about); s.decks.push(d); s.notes.push(...rowsToNotes(x.rows, d.id, x.type)); }));

const S = () => store.get();
const db = openDb('cardinal', ['images']);

/* ---------- Pictures: kept in IndexedDB, with only their names on the cards ---------- */
const urls = new Map();
const pic = (key) => (key ? h`<img data-pic="${key}" alt="Picture on the card">` : '');
async function showPics(root = document) { for (const el of $$('img[data-pic]:not([src])', root)) { const k = el.dataset.pic; if (!urls.has(k)) { const b = await db.get('images', k).catch(() => null); if (b) urls.set(k, URL.createObjectURL(b)); } if (urls.has(k)) el.src = urls.get(k); else el.replaceWith('Picture missing'); } }
/** Store a picture, made smaller if it's bigger than a card needs. */
async function keepPic(blob) {
  let out = blob; if (blob.type !== 'image/svg+xml') { const b = await createImageBitmap(blob); const k = Math.min(1, 1000 / Math.max(b.width, b.height)); if (k < 1 || blob.size > 300000) { const c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); out = await (await fetch(c.toDataURL(blob.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.86))).blob(); } }
  const key = uid(); await db.put('images', key, out); return key;
}
const picsUsed = () => new Set(S().notes.flatMap((n) => [n.images.front, n.images.back]).filter(Boolean));
const asDataUrl = (blob) => new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
async function picsForBackup() { const out = {}; for (const k of picsUsed()) { const b = await db.get('images', k); if (b) out[k] = await asDataUrl(b); } return out; }
// Pictures left behind by deleted cards go at the next start, once undo can no longer bring the cards back.
db.keys('images').then((keys) => { const used = picsUsed(); keys.filter((k) => !used.has(k)).forEach((k) => db.del('images', k)); }).catch(() => {});
const app = $('#app');
const go = (path) => { if (location.hash !== `#/${path}`) history.pushState(null, '', `#/${path}`); route(); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const undoToast = (msg) => toast(msg, { action: 'Undo', onAction: () => { store.undo(); route(); } });

const chrome = (at, body) => h`<div class="shell"><header class="top"><a class="brand" href="#/">Cardinal</a>
  ${[['', 'Decks'], ['stats', 'Progress']].map(([p, t]) => h`<a class="link" href="#/${p}" ${p === at ? h`aria-current="page"` : ''}>${t}</a>`)}
  <button class="icon-btn" data-do="settings" aria-label="Settings" title="Settings">${icon('gear')}</button></header><main>${body}</main></div>`;

/* ---------- Decks ---------- */
function home() {
  const now = Date.now();
  const q = queue(S(), null, now);
  const days = [...stats(S()).byDay.keys()];
  const run = streak(days);
  const done = stats(S()).byDay.get(todayKey()) || 0;
  render(app, chrome('', h`
    <section class="today"><div><h1>${q.total ? `${plural(q.total, 'card')} for today` : 'Nothing due today'}</h1>
      <p>${q.total ? `${q.review.length + q.learning.length} to review, ${q.fresh.length} new. About ${Math.max(1, Math.round(q.total * 0.2))} minutes.` : done ? 'You finished. The next cards come back when you’re about to forget them.' : 'Add some cards to get started.'}${run > 1 ? ` ${run} days in a row.` : ''}</p></div>
      ${q.total ? h`<a class="btn primary" href="#/study/all">Study now</a>` : ''}</section>
    <div class="decks">${S().decks.map((d) => {
    const n = queue(S(), d.id, now).total;
    const size = S().notes.filter((x) => x.deck === d.id).length;
    return h`<article class="card deck"><h2><a href="#/deck/${d.id}" style="text-decoration:none">${d.name}</a></h2><button class="icon-btn" data-deck-menu="${d.id}" aria-label="More for ${d.name}">${icon('more')}</button>
        <p class="desc">${d.about || plural(size, 'note')}</p>
        <div class="state"><b class="${n ? 'due' : 'muted'}">${n ? `${n} due` : size ? 'Done for today' : 'Empty'}</b>${n ? h`<a class="btn small" href="#/study/${d.id}">Study</a>` : h`<button class="btn small" data-add="${d.id}">Add cards</button>`}</div></article>`;
  })}<button class="new-deck" data-do="new-deck">New deck</button></div><p class="muted bring">Coming from Anki? <button class="btn small" data-do="anki">Open an .apkg deck</button></p>`));
}

function deckSheet(deck) {
  const sh = sheet({ title: deck ? 'Edit deck' : 'New deck', body: h`<form id="df"><label class="field"><span>Name</span><input name="name" required maxlength="80" value="${deck?.name}" autocomplete="off"></label><label class="field"><span>What it's for (optional)</span><input name="about" maxlength="90" value="${deck?.about}" autocomplete="off"></label></form>`, foot: h`<button class="btn" data-close type="button">Cancel</button><button class="btn primary" form="df">${deck ? 'Save' : 'Create deck'}</button>` });
  $('[name=name]', sh.el).focus();
  $('form', sh.el).addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.target.elements;
    if (!f.name.value.trim()) return;
    const id = store.update((s) => {
      const d = deck ? s.decks.find((x) => x.id === deck.id) : makeDeck('');
      d.name = f.name.value.trim(); d.about = f.about.value.trim();
      if (!deck) s.decks.push(d);
      return d.id;
    });
    sh.close();
    if (deck) route(); else go(`deck/${id}`);
  });
}

function deckMenu(btn, id) {
  const d = S().decks.find((x) => x.id === id);
  menu(btn, [
    { label: 'Add cards', icon: 'plus', run: () => noteSheet(id) },
    { label: 'Import a list', icon: 'upload', run: () => importSheet(id) },
    { label: 'Export as CSV', icon: 'download', run: () => download(`${d.name}.csv`, toCsv(S().notes.filter((n) => n.deck === id)), 'text/csv') },
    { label: 'Edit deck', icon: 'edit', run: () => deckSheet(d) },
    { label: 'Delete deck', icon: 'trash', danger: true, run: async () => {
      const n = S().notes.filter((x) => x.deck === id).length;
      if (n && !await confirmSheet({ title: `Delete “${d.name}”?`, text: `This removes its ${plural(n, 'note')} and their progress.`, action: 'Delete deck', danger: true })) return;
      store.update((s) => { s.decks = s.decks.filter((x) => x.id !== id); s.notes = s.notes.filter((x) => x.deck !== id); }, 'Delete deck');
      go(''); undoToast('Deck deleted');
    } },
  ]);
}

/* ---------- One deck ---------- */
let filter = '';
const dueText = (n) => {
  if (n.off) return 'Paused';
  const seen = n.cards.filter((c) => c.state !== 'new');
  if (!seen.length) return 'New';
  const due = Math.min(...seen.map((c) => c.due));
  return due <= Date.now() ? 'Due now' : prettyDate(toKey(new Date(due)));
};
function deckPage(id) {
  const d = S().decks.find((x) => x.id === id);
  if (!d) { go(''); return; }
  const n = queue(S(), id, Date.now()).total;
  render(app, chrome('deck', h`<div class="head"><div><h1>${d.name}</h1><p class="muted">${d.about}</p></div>
      ${n ? h`<a class="btn primary" href="#/study/${id}">Study ${n}</a>` : ''}<button class="btn" data-add="${id}">${icon('plus')}Add cards</button><button class="icon-btn" data-deck-menu="${id}" aria-label="More">${icon('more')}</button></div>
    <div class="filters"><input type="search" id="filter" value="${filter}" placeholder="Search this deck" aria-label="Search this deck"></div><div id="items"></div>`));
  const draw = () => {
    const q = filter.toLowerCase();
    const list = S().notes.filter((x) => x.deck === id && [x.front, x.back, ...x.tags].join(' ').toLowerCase().includes(q)).reverse(); // newest first
    render($('#items'), list.length ? h`<div class="card list">${list.map((x) => h`<button class="item ${x.off ? 'off' : ''}" data-note="${x.id}"><span>${x.images.front ? icon('image') : ''}${x.front.replace(/\{\{|\}\}/g, '') || 'Picture'}</span><span>${x.images.back ? icon('image') : ''}${x.back}</span><small>${dueText(x)}</small></button>`)}</div>` : h`<p class="muted">${q ? 'No cards match.' : 'This deck is empty. Add cards one by one, or import a list from a spreadsheet.'}</p>`);
  };
  draw();
  $('#filter').addEventListener('input', (e) => { filter = e.target.value; draw(); });
}

let lastType = 'basic';
function noteSheet(deckId, note, after) {
  let type = note?.type || lastType;
  const hint = () => ({ basic: 'Front is the question, back is the answer.', both: 'Makes two cards: front to back, and back to front.', cloze: 'Put {{double braces}} around the words to hide. Each pair makes a card.' }[type]);
  const sh = sheet({
    title: note ? 'Edit card' : 'Add cards',
    body: h`<form id="nf"><div>${segmented('type', type, [['basic', 'One way'], ['both', 'Both ways'], ['cloze', 'Fill the gap']])}<p class="hint" id="hint" style="margin-top:8px">${hint()}</p></div>
      <label class="field"><span id="fl">Front</span><textarea name="front" rows="2">${note?.front}</textarea></label><div class="pics" data-side="front"></div>
      <label class="field"><span id="bl">Back</span><textarea name="back" rows="2">${note?.back}</textarea></label><div class="pics" data-side="back"></div>
      <div class="two"><label class="field"><span>Tags (optional)</span><input name="tags" value="${note?.tags.join(' ')}" autocomplete="off"></label>
      <label class="field"><span>Deck</span><select name="deck">${S().decks.map((d) => h`<option value="${d.id}" ${d.id === deckId ? 'selected' : ''}>${d.name}</option>`)}</select></label></div></form>`,
    foot: note ? h`<button class="btn quiet push" type="button" data-x="off">${note.off ? 'Resume' : 'Pause'}</button><button class="btn quiet" type="button" data-x="del">Delete</button><button class="btn primary" form="nf">Save</button>` : h`<button class="btn" type="button" data-close>Done</button><button class="btn primary" form="nf">Add card</button>`,
    onClose: () => (after ? after() : route()),
  });
  const f = $('form', sh.el);
  const label = () => { $('#hint', sh.el).textContent = hint(); $('#fl', sh.el).textContent = type === 'cloze' ? 'Text' : 'Front'; $('#bl', sh.el).textContent = type === 'cloze' ? 'Extra note (optional)' : 'Back'; };
  label();
  const images = { ...(note?.images || { front: null, back: null }) };
  const drawPics = () => { for (const el of $$('.pics', sh.el)) { const k = images[el.dataset.side]; render(el, k ? h`${pic(k)}<button class="btn small quiet" type="button" data-pic-off="${el.dataset.side}">Remove picture</button>` : h`<button class="btn small quiet" type="button" data-pic-on="${el.dataset.side}">${icon('image')}Add a picture</button>`); } showPics(sh.el); };
  const setPic = async (side, blob) => { try { images[side] = await keepPic(blob); drawPics(); } catch { toast("That picture couldn't be opened"); } };
  drawPics();
  f.addEventListener('paste', (e) => { const file = [...e.clipboardData.files].find((x) => x.type.startsWith('image/')); if (file) { e.preventDefault(); setPic(e.target.name === 'back' ? 'back' : 'front', file); } });
  f.front.focus();
  sh.el.addEventListener('click', async (e) => {
    const on = e.target.closest('[data-pic-on]')?.dataset.picOn; if (on) { const [file] = await pickFiles('image/*'); if (file) setPic(on, file); return; }
    const gone = e.target.closest('[data-pic-off]')?.dataset.picOff; if (gone) { images[gone] = null; drawPics(); return; }
    const b = e.target.closest('[data-seg]');
    if (b) { type = b.dataset.value; if (!note) lastType = type; $$('[data-seg]', sh.el).forEach((x) => x.setAttribute('aria-pressed', x === b)); label(); }
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (x === 'off') { store.update((s) => { const n = s.notes.find((k) => k.id === note.id); n.off = !n.off; }); sh.close(); }
    if (x === 'del') { store.update((s) => { s.notes = s.notes.filter((k) => k.id !== note.id); }, 'Delete card'); sh.close(); undoToast('Card deleted'); }
  });
  f.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) f.requestSubmit(); });
  f.addEventListener('submit', (e) => {
    e.preventDefault();
    const front = f.front.value.trim(); const back = f.back.value.trim(); const tags = f.tags.value.split(/[\s,]+/).filter(Boolean);
    if (type === 'cloze' && !/\{\{.+?\}\}/.test(front)) { toast('Put {{double braces}} around the words to hide'); f.front.focus(); return; }
    if (!front && !images.front) { toast('Write something on the front, or add a picture'); f.front.focus(); return; }
    if (type !== 'cloze' && !back && !images.back) { toast('Add the answer on the back'); f.back.focus(); return; }
    if (note) {
      store.update((s) => { const n = s.notes.find((k) => k.id === note.id); Object.assign(n, { type, front, back, tags, images: { ...images }, deck: f.deck.value }); syncCards(n); });
      sh.close();
    } else {
      store.update((s) => s.notes.push(makeNote(f.deck.value, type, front, back, tags, images)));
      images.front = images.back = null; drawPics(); f.front.value = ''; f.back.value = ''; f.front.focus();
      toast('Card added', { timeout: 1500 });
    }
  });
}

function importSheet(deckId) {
  const sh = sheet({ title: 'Import a list', className: 'wide', body: h`<p class="muted">Paste rows from a spreadsheet, or a CSV or tab-separated file from another flashcard app. One card per row: front, back, tags.</p><textarea id="src" rows="7" placeholder="bonjour, hello&#10;merci, thank you" aria-label="Rows to import"></textarea><div class="row wrap"><button class="btn small" data-x="file">Choose a file</button><label class="row"><input type="checkbox" id="rev"> Make cards both ways</label></div><div id="pv"></div>`, foot: h`<button class="btn" data-close>Cancel</button><button class="btn primary" data-x="go" disabled>Import</button>`, onClose: () => route() });
  const src = $('#src', sh.el);
  let rows = [];
  const draw = () => {
    rows = parseTable(src.value);
    render($('#pv', sh.el), rows.length ? h`<div class="preview">${rows.slice(0, 30).map((r) => h`<div><span>${r[0]}</span><span class="muted">${r[1]}</span></div>`)}</div>` : src.value.trim() ? h`<p class="muted">No pairs found yet. Put a comma or a tab between front and back.</p>` : '');
    const b = $('[data-x=go]', sh.el); b.disabled = !rows.length; b.textContent = rows.length ? `Import ${rows.length}` : 'Import';
  };
  src.addEventListener('input', draw);
  sh.el.addEventListener('click', async (e) => {
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (x === 'file') { const [f] = await pickFiles('.csv,.tsv,.txt,text/plain,text/csv'); if (f) { src.value = await f.text(); draw(); } }
    if (x === 'go') { store.update((s) => s.notes.push(...rowsToNotes(rows, deckId, $('#rev', sh.el).checked ? 'both' : 'basic')), 'Import'); sh.close(); undoToast(`Imported ${plural(rows.length, 'card')}`); }
  });
}

async function ankiImport() {
  const [f] = await pickFiles('.apkg,.colpkg'); if (!f) return; let d;
  try { d = await readApkg(await f.arrayBuffer()); if (!d.decks.length) throw new Error('empty'); } catch (err) {
    if (err.message === 'new-format') sheet({ title: 'Export this deck again', body: h`<p>This file uses Anki's newest format. In Anki, choose Export, tick “Support older Anki versions”, and open that file here.</p>`, foot: h`<button class="btn primary" data-close>OK</button>` }); else toast(err.message === 'empty' ? 'That deck has no cards Cardinal can use' : "That isn't an Anki deck"); return;
  }
  const all = d.decks.flatMap((x) => x.notes); const names = [...new Set(all.flatMap((n) => [n.images.front, n.images.back]).filter((n) => n && d.media[n]))];
  const sh = sheet({ title: 'Bring in from Anki', body: h`<p>${plural(all.length, 'note')} in ${plural(d.decks.length, 'deck')}${names.length ? `, with ${plural(names.length, 'picture')}` : ''}.</p><div class="preview">${all.slice(0, 20).map((n) => h`<div><span>${n.front.replace(/\{\{|\}\}/g, '') || 'Picture'}</span><span class="muted">${n.back}</span></div>`)}</div><p class="muted">Cards start as new. Audio and styling are left out.</p>`, foot: h`<button class="btn" data-close>Cancel</button><button class="btn primary" data-go>Bring in ${all.length}</button>` });
  $('[data-go]', sh.el).addEventListener('click', async (e) => {
    e.target.disabled = true; const keys = {}; const types = { png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif' }; let missed = 0;
    for (const n of names) try { keys[n] = await keepPic(new Blob([await d.media[n]()], { type: types[n.split('.').at(-1).toLowerCase()] || 'image/jpeg' })); } catch { missed += 1; }
    store.update((s) => { for (const x of d.decks) { const k = makeDeck(x.name, 'From Anki'); s.decks.push(k); for (const n of x.notes) { const im = { front: keys[n.images.front], back: keys[n.images.back] }; if ((n.front || im.front) && (n.type === 'cloze' || n.back || im.back)) s.notes.push(makeNote(k.id, n.type, n.front, n.back, n.tags, im)); } } }, 'Anki import');
    sh.close(); route(); undoToast(`Brought in ${plural(all.length, 'note')}${missed ? `. ${plural(missed, 'picture')} couldn’t be read` : ''}`);
  });
}

/* ---------- Study ---------- */
const session = { deck: null, done: 0, again: 0, shown: false, typed: null, cur: null, history: 0 };
function study(deck) {
  if (session.deck !== deck) Object.assign(session, { deck, done: 0, again: 0, history: 0, shown: false, cur: null });
  const id = deck === 'all' ? null : deck;
  const left = queue(S(), id, Date.now()).total;
  if (!session.cur || !S().notes.some((n) => n.id === session.cur.note.id)) { session.cur = nextCard(S(), id, Date.now()); session.shown = false; session.typed = null; }
  const cur = session.cur;
  const top = h`<div class="study-top"><a class="icon-btn" href="#/${id ? `deck/${id}` : ''}" aria-label="Stop studying">${icon('close')}</a><div class="track" role="progressbar" aria-label="Cards done" aria-valuenow="${session.done}" aria-valuemax="${session.done + left}"><i style="width:${(session.done / Math.max(1, session.done + left)) * 100}%"></i></div><span class="num">${left} left</span>
    <button class="icon-btn" data-st="undo" aria-label="Undo the last answer" ${session.history ? '' : 'disabled'}>${icon('undo')}</button>${cur ? h`<button class="icon-btn" data-st="edit" aria-label="Edit this card">${icon('edit')}</button>` : ''}</div>`;
  if (!cur) {
    const good = session.done ? Math.round((1 - session.again / session.done) * 100) : 0;
    render(app, h`<div class="study">${top}<div class="stage"><div class="done"><h1>${session.done ? 'Done for today' : 'Nothing due here'}</h1><p>${session.done ? `${plural(session.done, 'answer')}, ${good}% remembered. ` : ''}Cards come back just before you’d forget them.</p><a class="btn" href="#/">Back to decks</a></div></div></div>`);
    return;
  }
  // Always read the live note, in case it was edited.
  const note = S().notes.find((n) => n.id === cur.note.id);
  const card = note.cards[cur.i];
  const f = faces(note, cur.i);
  const typing = S().settings.type && f.answer && f.answer.length <= 60;
  const front = f.parts ? h`<div>${f.parts.map((p) => (p.blank ? h`<span class="blank">${session.shown ? p.text : '[…]'}</span>` : p.text))}</div>${pic(f.images.front)}` : h`${pic(f.images.front)}${f.front ? h`<div>${f.front}</div>` : ''}`;
  const right = session.typed != null && matches(session.typed, f.answer);
  const typedLine = session.typed ? h`<div class="small diff">${right ? h`<span class="ok">${session.typed}</span>` : diff(session.typed, f.answer).map((x) => h`<span class="${x.ok ? 'ok' : 'bad'}">${x.text}</span>`)}</div>` : '';
  const back = session.shown ? h`${typedLine}${f.parts ? (f.extra ? h`<div class="answer small">${f.extra}</div>` : '') : f.back ? h`<div class="answer"><b>${f.back}</b></div>` : ''}${pic(f.images.back)}` : typing ? h`<form id="tf"><input name="t" aria-label="Type the answer" placeholder="Type the answer" autocomplete="off" autocapitalize="off" spellcheck="false"></form>` : '';
  const suggested = session.typed != null ? (right ? 3 : 1) : 3;
  render(app, h`<div class="study">${top}<div class="stage"><article class="card big"><div class="deckname"><span>${S().decks.find((d) => d.id === note.deck).name}</span><span>${{ new: 'New', learn: 'Learning', relearn: 'Learning again', review: 'Review' }[card.state]}</span></div><div class="face" aria-live="polite">${front}${back}</div></article></div>
    <div class="answers">${session.shown ? ['Again', 'Hard', 'Good', 'Easy'].map((t, i) => h`<button data-grade="${i + 1}" class="${suggested === i + 1 ? 'main' : ''}">${t}<small class="num">${fmtGap(schedule(card, i + 1, Date.now(), S().settings.target, S().settings.method).due - Date.now())}</small></button>`) : h`<button class="main" data-st="show">Show answer</button>`}</div></div>`);
  showPics(app);
  if (typing && !session.shown) $('#tf input').focus();
}
const redraw = () => study(session.deck);
const studyDo = {
  show: () => { const t = $('#tf input'); session.typed = t ? t.value.trim() : null; session.shown = true; redraw(); },
  undo: () => { if (!session.history) return; store.undo(); const l = session.last.pop(); session.history -= 1; session.done -= 1; if (l.g === 1) session.again -= 1; session.cur = { note: S().notes.find((n) => n.id === l.note), i: l.i }; session.shown = true; session.typed = null; redraw(); },
  edit: () => { const n = S().notes.find((x) => x.id === session.cur.note.id); session.history = 0; session.last = []; noteSheet(n.deck, n, () => { const now = S().notes.find((x) => x.id === n.id); if (!now || now.off || !now.cards[session.cur.i]) session.cur = null; redraw(); }); },
};
function answer(g) {
  if (!session.shown || !session.cur) return;
  store.update((s) => grade(s, session.cur.note.id, session.cur.i, g, Date.now()), 'Answer');
  session.last = [...(session.last || []), { note: session.cur.note.id, i: session.cur.i, g }].slice(-50);
  session.history = session.last.length;
  session.done += 1;
  if (g === 1) session.again += 1;
  session.cur = null;
  redraw();
}

/* ---------- Progress ---------- */
function progress() {
  const st = stats(S());
  const today = todayKey();
  const start = addDays(startOfWeek(today), -7 * 25);
  const cells = [];
  for (let d = start; d <= today; d = addDays(d, 1)) { const n = st.byDay.get(d) || 0; cells.push(h`<i class="l${n === 0 ? 0 : n < 10 ? 1 : n < 30 ? 2 : n < 60 ? 3 : 4}" title="${prettyDate(d)}: ${plural(n, 'answer')}"></i>`); }
  render(app, chrome('stats', h`<h1 style="margin:18px 0">Progress</h1>
    <section class="card panel facts"><div><b>${st.recalled == null ? '–' : `${Math.round(st.recalled * 100)}%`}</b><span>remembered on review, last 30 days</span></div><div><b>${streak([...st.byDay.keys()])}</b><span>days in a row</span></div><div><b>${st.counts.known}</b><span>cards you know well</span></div><div><b>${st.counts.learning}</b><span>still settling in</span></div><div><b>${st.counts.fresh}</b><span>not started</span></div></section>
    <section class="card panel"><h2>Coming up</h2>${st.forecast.some((x) => x.n) ? h`<div id="fc"></div>` : h`<p class="muted">Study a few cards and the next two weeks will show here.</p>`}</section>
    <section class="card panel"><h2>Last six months</h2><div class="heat" role="img" aria-label="${S().log.length} answers in total">${cells}</div><p class="hint" style="margin-top:8px">${plural(S().log.length, 'answer')} in total. Darker means more cards that day.</p></section>`));
  if ($('#fc')) chart($('#fc'), { rows: st.forecast.map((x, i) => ({ label: i ? fromKey(x.day).toLocaleDateString(undefined, { weekday: 'short' }) : 'Now', tip: i ? prettyDate(x.day) : 'due by today', value: x.n })), label: 'Cards due over the next 14 days', whole: true });
  $('.heat').scrollLeft = 9999;
}

function settingsSheet() {
  const s = S().settings;
  const sh = sheet({ title: 'Settings', body: h`<div class="settings">${tourRow}
    <div class="setting"><b>Theme</b>${segmented('theme', s.theme, [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']])}</div>
    <div class="setting"><div><b>New cards a day</b><p>Each new card means about seven reviews in its first month.</p></div><input type="number" name="newPerDay" min="0" max="500" value="${s.newPerDay}" style="width:90px"></div>
    <div class="setting"><div><b>Scheduling</b><p>FSRS is newer and needs fewer reviews. SM-2 is the classic method. Your progress carries over.</p></div>${segmented('method', s.method, [['fsrs', 'FSRS'], ['sm2', 'SM-2']])}</div>
    <div class="setting" id="target" ${s.method === 'sm2' ? 'hidden' : ''}><div><b>How much to remember</b><p>Higher means more reviews. 90% suits most people.</p></div><select name="target">${[0.8, 0.85, 0.9, 0.93, 0.95].map((v) => h`<option value="${v}" ${v === s.target ? 'selected' : ''}>${Math.round(v * 100)}%</option>`)}</select></div>
    <label class="setting"><div><b>Type your answers</b><p>For short answers. Accents and capitals don't count against you.</p></div><input type="checkbox" name="type" ${s.type ? 'checked' : ''}></label>
    <div class="setting"><div><b>Backup</b><p>Cards and progress live only in this browser.</p></div><div class="row"><button class="btn small" data-x="backup">Back up</button><button class="btn small" data-x="restore">Restore</button></div></div></div>`, onClose: () => route() });
  sh.el.addEventListener('change', (e) => { const t = e.target; store.update((st) => { st.settings[t.name] = t.type === 'checkbox' ? t.checked : t.name === 'newPerDay' ? Math.max(0, Math.min(500, Math.round(+t.value) || 0)) : +t.value; }); });
  sh.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-seg]');
    if (b) { const k = b.dataset.seg; store.update((st) => { st.settings[k] = b.dataset.value; }); $$(`[data-seg=${k}]`, sh.el).forEach((x) => x.setAttribute('aria-pressed', x === b)); applyTheme(S().settings.theme); $('#target', sh.el).hidden = S().settings.method === 'sm2'; }
    const x = e.target.closest('[data-x]')?.dataset.x;
    if (x === 'backup') download(`cardinal-backup-${todayKey()}.json`, JSON.stringify({ ...S(), images: await picsForBackup() }));
    if (x === 'restore') {
      const [f] = await pickFiles('.json,application/json');
      if (!f) return;
      try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.decks) || !Array.isArray(d.notes)) throw new Error(); for (const [k, u] of Object.entries(d.images || {})) if (/^data:image\//.test(u)) await db.put('images', k, await (await fetch(u)).blob()); delete d.images; store.replace(d); sh.close(); go(''); undoToast('Backup restored'); } catch { toast("That file isn't a Cardinal backup"); }
    }
  });
}

/* ---------- Events ---------- */
app.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  if (d.do === 'settings') settingsSheet();
  if (d.do === 'new-deck') deckSheet();
  if (d.do === 'anki') ankiImport();
  if (d.deckMenu) deckMenu(t, d.deckMenu);
  if (d.add) noteSheet(d.add);
  if (d.note) { const n = S().notes.find((x) => x.id === d.note); noteSheet(n.deck, n); }
  if (d.st) studyDo[d.st]();
  if (d.grade) answer(+d.grade);
});
app.addEventListener('submit', (e) => { if (e.target.id === 'tf') { e.preventDefault(); studyDo.show(); } });
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e) || !location.hash.startsWith('#/study')) return;
  if (e.key === 'Escape') { go(''); return; }
  if (e.key === 'z') studyDo.undo();
  if (!session.cur) return;
  if (e.key === 'e') { e.preventDefault(); studyDo.edit(); return; }
  if (e.key === ' ' || e.key === 'Enter') {
    if (e.target.closest?.('button, a') && e.target !== document.body && !e.target.matches('[data-st=show]')) return;
    e.preventDefault();
    if (session.shown) answer(session.typed != null && !$('.diff .ok:only-child') ? 1 : 3); else studyDo.show();
  }
  if ('1234'.includes(e.key)) answer(+e.key);
});
function route() {
  const [, view = '', id] = location.hash.split('/');
  applyTheme(S().settings.theme);
  if (view !== 'study') session.deck = null;
  if (view !== 'deck') filter = '';
  if (view === 'study') study(S().decks.some((d) => d.id === id) ? id : 'all');
  else if (view === 'deck') deckPage(id);
  else if (view === 'stats') progress();
  else home();
}
addEventListener('popstate', () => { scrollTo(0, 0); route(); });
addEventListener('store:save-error', () => toast("This browser is out of space, so your last change wasn't saved. Back up and remove some decks."));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(S().settings.theme));
route();
setupTour(TOUR);
registerServiceWorker();
