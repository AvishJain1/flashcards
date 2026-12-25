<div align="center">

<img src="icons/icon.svg" width="88" alt="Cardinal icon">

# Cardinal

**Flashcards that come back just before you'd forget them.**

Free, works offline, installs to your home screen, and needs no account.

[**Open Cardinal →**](https://avishjain1.github.io/flashcards/)

<img src="docs/screenshots/study.png" width="760" alt="Studying a ruled index card on a cardinal red background">

</div>

## Why

The good flashcard apps are either paid or look like tax software. Cardinal schedules reviews with a modern memory model, looks like a drawer of real index cards, and is free.

## Features

**Study**
- Reviews are scheduled with FSRS, which estimates how long you'll remember each card. Prefer the classic SM-2? Switch in Settings and your progress carries over
- Four answers (Again, Hard, Good, Easy), each showing when the card will come back
- Undo an answer, or fix a typo mid-session without losing your place
- Optional typing mode that marks what you got wrong and forgives accents and capitals
- New cards are mixed into reviews, with a daily limit you choose

**Make cards**
- One way, both ways, or fill-the-gap: `Water boils at {{100}} °C`
- Pictures on either side: choose a file or paste one in
- Open Anki decks (`.apkg`) with their pictures
- Paste from a spreadsheet, or import CSV and tab-separated files with a live preview
- Search a deck, pause cards, export any deck as CSV
- Three starter decks so you can try it straight away

**See progress**
- How much you remember on review, and your streak
- What's due over the next two weeks
- Six months of study at a glance
- Light and dark themes


New here? A guided tour starts the first time you open it, and lives in Settings after that.

## Screenshots

<img src="docs/screenshots/home.png" width="420" alt="Decks">
<img src="docs/screenshots/picture.png" width="420" alt="A card brought in from Anki, with a picture">
<img src="docs/screenshots/progress.png" width="420" alt="Progress and upcoming reviews">
<img src="docs/screenshots/study-dark.png" width="420" alt="Studying in dark theme">
<img src="docs/screenshots/phone-home.png" width="200" alt="Decks on a phone">
<img src="docs/screenshots/phone-study.png" width="200" alt="Studying on a phone">

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` or `Enter` | Show the answer, then mark it Good (Again if you typed it wrong) |
| `1` `2` `3` `4` | Again, Hard, Good, Easy |
| `Z` | Undo the last answer |
| `E` | Edit the card |
| `Esc` | Stop studying |

## How it's built

Plain HTML, CSS and JavaScript modules, with no framework, build step or dependencies.

```
js/fsrs.js     both schedulers, FSRS and SM-2 (pure logic, tested)
js/anki.js     reads .apkg files: zip, SQLite and Anki's fields (tested)
js/cards.js    decks, card types, the study queue, import, stats (tested)
js/charts.js   bar and line charts in SVG
js/app.js      screens and events
js/idb.js      pictures, in IndexedDB
js/store.js    saving to localStorage, undo and redo
js/ui.js       dialogs, menus, toasts, safe HTML templates
sw.js          offline cache
```

- **Scheduling** follows [FSRS 4.5](https://github.com/open-spaced-repetition/fsrs4anki/wiki/The-Algorithm) with its published default weights. It isn't tuned to your own history.
- **Notes make cards.** A both-ways note holds two cards with separate progress, and only one of them is introduced per day so it can't give the other away.

## Limits

- No audio on cards. Anki imports bring words and pictures, one per side, and cards start as new.
- Anki's newest export format isn't supported. Tick “Support older Anki versions” when exporting.
- Cards and progress live in this browser. Use **Settings → Back up** to keep a copy or move to another device.

## Run it locally

```bash
git clone https://github.com/AvishJain1/flashcards.git
cd flashcards
npm start   # serves http://localhost:8080 (needs Python 3)
npm test    # runs the logic tests (Node 20+)
```

There is nothing to install or build. If you change a file, bump `VERSION` in `sw.js` so installed copies update.

Fonts are bundled under the SIL Open Font License; the licence texts are in `fonts/`.
