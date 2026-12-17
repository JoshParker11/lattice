# Lattice · adaptive Telugu

A personal Telugu learning manager. Open it, do the one thing it recommends, and say things out
loud every day. Lattice plans each day, runs short speaking sessions, and shows an honest record
of what you can actually do.

It runs on one learning engine:

- **A curriculum, not a pile of cards.** Lesson 1 from the tutor (93 study entries, 96 sentences)
  is split into 19 small units (0–14, with 11, 12 and 13 split), and Lesson 2 into 12 more (2.1–2.12). Each unit teaches one contrast,
  starts at most 6 new words as flashcards (its sentences are met in practice, listening and
  speaking, never memorized as cards), and opens the next unit only when an unrehearsed check
  shows you can use it. See [docs/METHODOLOGY_SUMMARY.md](docs/METHODOLOGY_SUMMARY.md) for how
  study is paced and why.
- **A baseline to aim for.** Lessons 3–4 (authored, draft until the tutor checks them) add the
  structures everyday conversation needs (22 units, built around the tutor's third lesson) and about 400 core words (61 units of six),
  interleaved so each new word is practised in the structures you've just learned. A long, timed
  **exit test** (Progress › Baseline exit test) checks you have all of it, quickly; every test is
  new. See [docs/BASELINE.md](docs/BASELINE.md).
- **One shared memory.** Flashcards, grammar drills, listening questions and speaking sessions
  all write the same kind of evidence. Whatever teaches or tests something counts once, wherever
  it happened.
- **Honest progress.** Words are unique headwords (a verb and its 26 forms count once):
  met → recognized → can use → retained. The grammar atlas shows recognition, production and
  new-sentence transfer for every person × time cell. A model you repeated is practice, not
  knowledge.
- **Mostly autonomous.** Each launch syncs and pins today's plan; every device sees the same
  day.

## Daily use

Open the site (it's also fine saved to your phone's home screen) and connect Google Drive once:
your progress lives in a **Lattice** folder there, so every device sees the same thing. Then:

1. **Today** shows one recommended action and why, the day's checklist (about 90 minutes by
   default; 60/120 or a 10-minute minimum day are one tap away).
2. Do the desk work you want: **Learn** (rule card, examples), **Review** (word flashcards,
   shuffled, with a word's two sides kept apart), **Practise** (typed transformations with a
   hint ladder, and the independent check; romanized spelling slips are forgiven, wrong endings
   are not),
   **Listen** (micro-dialogues, shadowing).
3. **Speak**: a 10–15 minute session built from the day's units (an opened bonus unit
   included). A warm-up line to repeat, English cues to say in Telugu, a role-play of the unit's
   dialogue (you take the other part next time), and questions to answer about yourself. Say it
   aloud, reveal the answer, mark yourself Got it / Close / Missed. Self-marked, so it counts
   toward words and forms you can use but never toward a unit's check.
4. For free conversation, **Speak › Practise with another AI tutor** copies a brief (your known
   words, endings and today's focus) to paste into any AI chat. Nothing comes back from it.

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
  Reports/this-week.md, tutor-handoff.md, week-YYYY-MM-DD.md
```

It holds private learning data (the local folder is git-ignored). The browser keeps its own copy
too (IndexedDB), so study works offline; the loop syncs whenever Drive (or the folder) is reachable.
Google Drive and sign-in: [docs/GOOGLE_DRIVE.md](docs/GOOGLE_DRIVE.md). File formats:
[docs/LOCAL_DRIVE.md](docs/LOCAL_DRIVE.md). Flashcard progress from the earlier version of Lattice
carries over on its own, on each device that ran it.

## Commands

```
npm start                    build and serve on this computer, with the local data folder
npm run dev                  development server with hot reload (http://localhost:5173, local folder)
npm test                     engine, speaking, loop and server tests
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
confirmed. The weekly tutor handoff lists the drafts actually used.

## Layout

```
content/
  sets/telugu-lesson-1-week-1-study-set/   tutor corpus (IDs unchanged) + annotations sidecar
  sets/lattice-lesson-1-models/            authored model sentences (draft)
  curriculum/te/                           lexemes, constructions & cells, units, probes, input, lexicon
scripts/                                   content build, curriculum check
server/                                    local drive API (dev server plugin and npm start)
src/core/                                  the engine: pure functions, no I/O
src/io/                                    drive adapters (local, Google), sign-in, Language Hub sync, daily loop, audio
src/state/                                 local store (IndexedDB)
src/ui/                                    pages
docs/                                      architecture, study method, Google Drive, data formats, curriculum
```

How it fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Why study works the way it
does, with sources: [docs/METHODOLOGY.md](docs/METHODOLOGY.md) (short version:
[docs/METHODOLOGY_SUMMARY.md](docs/METHODOLOGY_SUMMARY.md)). Adding lessons:
[docs/CURRICULUM.md](docs/CURRICULUM.md). The baseline (Lessons 3–4) and the exit test:
[docs/BASELINE.md](docs/BASELINE.md).
