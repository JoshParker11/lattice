# Lattice · adaptive Telugu with Muse

A personal Telugu learning manager. Open it, do the one thing it recommends, and talk to Muse
(your voice tutor) whenever you have a few minutes. Lattice plans each day, prepares Muse's
sessions, reads what Muse observed, and shows an honest record of what you can actually do.

It runs on one learning engine:

- **A curriculum, not a pile of cards.** Lesson 1 from the tutor (93 study entries, 96 sentences)
  is split into 19 small units (0–14, with 11, 12 and 13 split). Each unit teaches one contrast,
  starts at most 6 words and 4 sentences, and opens the next unit only when an unrehearsed check
  shows you can use it.
- **One shared memory between you, the app and Muse.** Flashcards, grammar drills, listening
  questions and Muse conversations all write the same kind of evidence. Muse reads earlier
  sessions; the app reads Muse's results. Whatever teaches or tests something counts once,
  wherever it happened.
- **Honest progress.** Words are unique headwords (a verb and its 26 forms count once):
  met → recognized → can use → retained. The grammar atlas shows recognition, production and
  new-sentence transfer for every person × time cell. A model you repeated is practice, not
  knowledge.
- **Mostly autonomous.** Each launch syncs, imports Muse's results, pins today's plan and
  prepares three voice sessions (plus a maintenance one for tomorrow). You can talk to Muse
  three times without reopening the app.

## Daily use

Open the site (it's also fine saved to your phone's home screen) and connect Google Drive once:
your progress and Muse's sessions live in a **Lattice** folder there, so every device and Muse see
the same thing. Then:

1. **Today** shows one recommended action and why, the day's checklist (about 90 minutes by
   default; 60/120 or a 10-minute minimum day are one tap away), and Muse's status.
2. Do the desk work you want: **Learn** (rule card, examples), **Review** (flashcards),
   **Practise** (typed transformations with a hint ladder, and the independent check),
   **Listen** (micro-dialogues, shadowing).
3. Open Muse anywhere and say **"Let's continue my Telugu."** It picks the next prepared
   session, adapts to "quick review", "just talk", "teach me the next thing", etc., and saves
   its observations. See [docs/MUSE_SETUP.md](docs/MUSE_SETUP.md).
4. Next time you open Lattice, results are imported exactly once and the plan adjusts.

Missed days don't pile up: Lattice only ever plans today and never introduces the missed days'
material. A heavy review load automatically lightens new material; conversation is never
locked.

Telugu audio uses the browser's built-in Telugu voice and defaults to the male voice. In
Microsoft Edge this is Azure's neural *Microsoft Mohan Online (Natural)*. **Settings › Display ›
Telugu voice** switches to another Telugu voice, such as Shruti (female), on that device.

## Where your data lives

On the hosted site, in a **Lattice** folder in your Google Drive (the app can see only files it
created). Run on your computer (`npm run dev`, `npm start`), the same files go to a local folder
instead. The layout is the same either way:

```
Lattice/                             Google Drive, or drive/Lattice/ locally (LATTICE_DIR moves it)
  Language Hub/*.csv                 your progress: one CSV per tab
  Speaking/CURRENT.json              which Muse sessions are ready (Muse reads this)
  Speaking/RULES-v3.md               Muse's rules
  Speaking/TODAY.md                  the same list, for humans
  Speaking/packets/<plan>/slots/<n>/prompt.md       a session's complete instructions
  Speaking/packets/<plan>/slots/<n>/response.json   the only file Muse writes
  Reports/this-week.md, tutor-handoff.md, week-YYYY-MM-DD.md
```

It holds private learning data (the local folder is git-ignored). The browser keeps its own copy
too (IndexedDB), so study works offline; the loop syncs whenever Drive (or the folder) is reachable.
Google Drive, sign-in and Muse's access: [docs/GOOGLE_DRIVE.md](docs/GOOGLE_DRIVE.md). File formats:
[docs/LOCAL_DRIVE.md](docs/LOCAL_DRIVE.md). Flashcard progress from the earlier version of Lattice
carries over on its own, on each device that ran it.

## Commands

```
npm start                    build and serve on this computer, with the local data folder
npm run dev                  development server with hot reload (http://localhost:5173, local folder)
npm test                     engine, Muse protocol, loop and server tests
npm run typecheck
npm run content              rebuild the curriculum from the tutor's corpus (scripts/content/*)
npm run curriculum -- check  validate the curriculum graph and scope (no leaks, no cycles)
```

`PORT` and `LATTICE_DIR` change the port and data folder; `LATTICE_BASE` sets the URL base for
static hosting; `VITE_DRIVE=google` makes the dev server use Google Drive instead of the local
folder. Pushing to `main` tests, checks the curriculum, builds and deploys to GitHub Pages.

## What's draft

The tutor's sentences are the only source of Telugu spellings. Every new line (model sentences,
dialogues, practice prompts, four survival phrases and a few yes/no forms made by rule) is composed
from those spellings and marked **draft** until the tutor checks it:
[content/curriculum/te/REVIEW.md](content/curriculum/te/REVIEW.md). Thinu/Thinaki is not taught until
confirmed. The weekly tutor handoff lists the drafts actually used and Muse's flagged forms.

## Layout

```
content/
  sets/telugu-lesson-1-week-1-study-set/   tutor corpus (IDs unchanged) + annotations sidecar
  sets/lattice-lesson-1-models/            authored model sentences (draft)
  curriculum/te/                           lexemes, constructions & cells, units, probes, input, lexicon
  speaking/RULES-v3.md                     Muse policy (v3 + voice-first amendment), pinned into prompts
scripts/                                   content build, curriculum check
server/                                    local drive API (dev server plugin and npm start)
src/core/                                  the engine: pure functions, no I/O
src/io/                                    drive adapters (local, Google), sign-in, Language Hub sync, daily loop, audio
src/state/                                 local store (IndexedDB)
src/ui/                                    pages
docs/                                      architecture, Google Drive, data formats, Muse setup, curriculum
```

How it fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Adding lessons:
[docs/CURRICULUM.md](docs/CURRICULUM.md).
