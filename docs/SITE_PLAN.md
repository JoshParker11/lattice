# Lattice, the website: plan

> **Superseded (2026-12-07):** we went with a more spartan version instead: plain Lattice with a Today page (known words, due words, due sentences, a set amount of shadowing), a daily log and streak in the sheet's `days` tab, and a short graded quest line per lesson (`content/sets/<id>/quests.json`). This plan stays here for ideas.

Status: **plan for review, nothing built yet** (2026-12-07).

This replaces the 3D game (Telugu Isle) with a plain website. The study engine underneath stays as it
is: the spaced-repetition scheduler, the Google Sheets and Drive sync, lessons in the repo, and the
speaking-agent protocol. What changes is everything the learner sees and does.

The one thing the game work proved is that **watching progress climb** is what keeps you coming
back. The site is built around that: every page shows you what you know, what moved today, and how
close the next thing is.

---

## 1. Principles

1. **Study time beats building time.** The site is only worth what it adds to daily study. Build the
   smallest thing that works, use it for two weeks, and build again only where real study rubbed.
2. **Progress is the reward.** No timber, coins or 3D world. The rewards are the numbers that matter:
   words known, share of a real video or song you understand, chapters finished. Every session
   should move at least one visible number.
3. **One path, step by step.** Each resource (a lesson, a video, a song) is a path of stages. Each
   stage is a short series of steps (read, then sort, then learn, then practise, then shadow, then
   speak, then a checkpoint test) until you have the whole picture.
4. **Today is decided for you.** The hub lays out today's quests in order. You don't have to choose
   what to study; you just do the next card.
5. **The study stays honest.** Production (English → Telugu) is tested, sentences have their own
   reviews, and failing a review resets it as normal. Marking a word Known is still allowed at any
   time (it jumps to a 30-day interval) and the first long review is the honesty check.
6. **Never punish.** No streak loss, no taking things away. Missed days are just gaps on the
   calendar; the next day picks up where you are.
7. **Everything comes from the logs.** Ranks, coverage, charts and stages are all derived from cards
   and the review log. Only quest steps, test scores and shadowing reps are stored, as events.

---

## 2. What carries over and what doesn't

| From the game | On the site | Notes |
|---|---|---|
| Lattice SRS, store, sync, review log | **Unchanged** | `src/lib/*` |
| Lessons in `content/sets/*` | **Unchanged** | `set.json` keeps its items |
| `island.json` book pages | **The Read step** | Book pages (tables, morphemes, branches, try-it puzzles) render as they do now |
| Island quests | **Path stages and steps** | Rewritten as `path.json` (section 6) |
| Villager ranks (Unmet → Known) | **Word ranks** | Unmet, Learning, Settled, Anchored, Known |
| Sentence trees (24 clusters, 14 stages) | **Sentence families** | A small drawn tree icon per family, same stages; the one piece of game flavour worth keeping |
| Market: sort, produce, free drill | **Sort and Practice steps**, plus a Drill page | Same logic, a page instead of a stall |
| Monster raid | **Review session** | The existing review page |
| Totem tiers (25, 50, 100…) | **Milestones on the hub** | The big number at the top of the hub |
| Passport stamps (Island 1 page) | **Stamps** | One per stage, checkpoint and milestone |
| Dungeon grade and coverage | **Resource grade** | Same table (S+ to D) |
| Torches and lamps | **Stage marks on the path** | |
| Lantern oil (reader help) | **Reader help levels** | |
| Poet's notebook (song page) | **Notebook step** | |
| Speaking agent quests | **Speak step** | Protocol unchanged (`docs/AGENT_PROTOCOL.md`) |
| Tide (pace) and grip (difficulty) | **Kept, under the hood** | Tide caps new words; grip sizes exercises |
| Timber, building, sailing, the world map | **Dropped** | |
| Bespoke puzzles (siege, stone rubbing, map pins…) | **About six reusable exercise types** | Section 7 |
| WebGL engine, scene, world, `src/isle`, `src/proto` | **Removed from the build** | Kept in git history; see section 11 |

---

## 3. The site map

```
#/              Hub          today's quests, the progress hero, resources, calendar
#/review        Review       the SRS session (words, sentences or both)
#/path/<id>     Path         one resource's stages and steps, live
#/step/<id>/<s> Step         doing one step: read, sort, practise, shadow, speak, test
#/words         Words        every word by rank, with filters; mark Known, suspend
#/progress      Progress     the long view: charts, history, forecasts, stamps
#/library       Library      all resources; add a private one (video or song)
#/settings      Settings     sync, daily minutes, display (script / romanisation)
```

Phone first: the hub fits one phone screen down to the first two quests, and every step works with
a thumb. The look is the parchment style of the quest pages (IM Fell English SC headings, Alegreya
text, Tiro Telugu), on a light background so it reads well by day.

---

## 4. The hub

The page you open every day. Top to bottom:

```
┌──────────────────────────────────────────────┐
│  KNOWN WORDS            34   +6 this week    │  ← the hero number (Known + Anchored)
│  ████████▓▓▓▓▓▒▒▒▒░░░░░░░░░░░░               │  ← every word you've met, by rank
│  Known 12 · Anchored 22 · Settled 19 ·       │
│  Learning 14 · Unmet 26                      │
│  16 more to the 50 milestone                 │
├──────────────────────────────────────────────┤
│  TODAY                        ◔ 2 of 4 done  │  ← the day ring
│  ✓ Reviews · 38 cards                        │
│  ✓ Lesson 1 · III · Time bells               │
│  ▸ Lesson 1 · III · Shadow the ferry trees   │  ← the next one, one tap to start
│  ○ Lesson 1 · III · Checkpoint               │
│  + Extra: the song's refrain (4 min)         │
├──────────────────────────────────────────────┤
│  NEXT UNLOCK                                 │
│  Chapter IV · The cookhouse                  │
│  needs: checkpoint III passed, 5 more        │
│  anchored words                              │
├──────────────────────────────────────────────┤
│  RESOURCES                                   │
│  Lesson 1      ██████████░░  71%  Seaworthy  │
│  Song          ████░░░░░░░░  34%  S+  →S in 22│
│  Chronicle     █░░░░░░░░░░░   9%  S+         │
├──────────────────────────────────────────────┤
│  ▦▦▦▦▦▢▦▦▦▦▦▦▦▢▦▦   streak 6 · 23 days studied │
└──────────────────────────────────────────────┘
```

### The progress hero
- **One big number: words you've anchored or know.** Anchored = both cards at an interval of 7+
  days (the old Worker rank); Known = 21+ days (Lattice's "mature"). Anchored moves within days
  of learning a word, so the number climbs often; Known follows a few weeks behind and confirms it.
- **The rank bar**: every word you've met, stacked by rank. It's the visual that motivates most:
  the dark end grows every week.
- **This week's change** (+6) and the **next milestone** (25, 50, 100, 250, 500, 1000…), with the
  exact distance.
- Tap it for the Progress page.

### Today
- Built fresh each morning (section 5). Four or five cards in order, each with a time estimate.
- The **day ring** closes when the required ones are done. Extras are offered after.
- Each card is one tap to start and comes back to the hub when done, with what moved
  ("+3 anchored, Time bells stamp").

### Next unlock
- Always shows the nearest locked thing and exactly what it needs, in numbers. Nothing is vague.

### Resources
- Every active resource with its bar, grade and "next grade in N words".

### Calendar
- A heatmap of days studied, darker for more. A streak count is shown but never lost: a missed day
  just breaks the count, and there's no penalty or shame screen.

---

## 5. How today is planned

The hub builds the day from a **minutes budget** (a setting: 15, 30, 45 or 60; default 30). In
order:

1. **Reviews due.** Always first, always required. Estimated at ~8 seconds a card. If reviews alone
   fill the budget, the day is just reviews plus one short step.
2. **The main quest:** the next one or two steps on your main path (the current lesson).
3. **Shadowing:** today's shadow set, from the sentences of your current stage.
4. **A due recall check**, if one has come round (section 8).
5. **Extras** (not required): a speaking quest if one's open, the next step of a side path (a song
   or video), a free drill.

### Pace (the tide)
Carried over from the Island 1 design. A word is **loose** when it should have settled and hasn't:
- started 2+ days ago and still in its first learning steps;
- started 10+ days ago and not yet at a 7-day interval;
- or lapsed twice recently.

Tide = loose ÷ words taught.

| Tide | Loose share | Effect on today |
|---|---|---|
| Calm | under 10% | normal |
| Breezy | 10–25% | new-word steps capped at 8 words |
| Rough | 25–40% | no new words; today's main quest becomes practice and shadowing on loose words |
| Storm | 40%+ | reviews and a drill of the loose words only |

The hub says so in plain words: "Lots of words haven't settled yet, so today consolidates instead
of adding new ones."

### Difficulty (grip)
Each step has a word pool. Grip = pool words anchored ÷ pool size. Low grip makes an exercise
shorter and adds hints; high grip makes it longer, mixes harder forms in, and pays a bonus stamp.
Grip never blocks.

### Main and side paths
- One **main path** at a time: the current lesson. Its steps are the required ones.
- Up to two **side paths**: a song or video you're preparing. Their steps appear as extras, or
  as required on days the tide is calm and the main path is waiting on reviews.

---

## 6. Paths, stages and steps

Every resource has the same shape:

```
Resource ── Stage I ── step, step, step, … , checkpoint ─┐
         ── Stage II ─ step, step, … , checkpoint ───────┤ unlock rules between stages
         ── …                                            │
         ── Final ──── final test, finale speaking ──────┘ → departure grade
```

### The step types

| Type | What you do | Done when | Reuses |
|---|---|---|---|
| **read** | A teaching page: book pages, grammar notes, a chamber summary | Read to the end | `Book.tsx` page renderers |
| **sort** | Swipe each new word: I know it / Learn it | All sorted | Market sort |
| **learn** | First pass on the words you chose to learn: see, hear, say, recall both ways | Each word answered once from English | Market production |
| **plant** | Start a set of sentence families (introduce their cards) | Planted | `trees.ts` |
| **grow** | Reach a stage on a set of families (for example 4 families at Sprout) | Stage reached | `trees.ts` |
| **practice** | One of the exercise types (section 7), with set content | Finished, any score | New |
| **shadow** | Listen and repeat a set of sentences N times, spread over days | Reps done | Shadowing UI |
| **speak** | A task for the speaking agent (or your tutor), sent through the sheet | Agent returns a pass, or you mark it done | `src/game/agent.ts` |
| **notebook** | A figure of speech in three layers: literal, picture, meaning | All three layers | New (songs) |
| **reader** | Read a section of a real source with words in known, learning or new ink, tap to gloss | Self-report: how much you followed | The prototype's chamber reader, ported |
| **checkpoint** | The stage test (section 8) | Pass mark reached | New |

A **stage** is a short run of steps, usually 4–8, that ends in a checkpoint. Its order follows one
learning cycle:

> **meet** (read) → **choose** (sort) → **learn** → **plant** the sentences → **practise** → **shadow**
> → **use** (speak) → **test** (checkpoint)

### Unlock rules
Written as small formulas in `path.json`, checked live, as sketched on the Island 1 page:

```jsonc
{ "id": "III", "title": "The ferry landing",
  "opens": { "after": "II.checkpoint", "anchored": { "pool": "crates:1-2", "min": 0.6 } },
  "steps": [
    { "id": "read",     "type": "read",     "pages": ["future", "now"] },
    { "id": "crate",    "type": "sort",     "words": "crate:3" },
    { "id": "learn",    "type": "learn",    "words": "crate:3" },
    { "id": "plant",    "type": "plant",    "families": "5-12", "perDay": 6 },
    { "id": "bells",    "type": "practice", "exercise": "choice", "content": "time-bells", "rounds": "6 + (grip > 0.6 ? 3 : 0)" },
    { "id": "her",      "type": "practice", "exercise": "choice", "content": "her-signs", "allCorrect": true },
    { "id": "shadow",   "type": "shadow",   "sentences": "families:5-12:statement", "reps": 5, "days": 3 },
    { "id": "ferry",    "type": "speak",    "task": "ferry-list", "optional": false },
    { "id": "test",     "type": "checkpoint", "pool": "crate:3 + families:5-12", "pass": 0.8 }
  ] }
```

The same engine runs lessons, videos and songs. Only the content differs.

---

## 7. Exercise types: few, reusable

Every themed puzzle from the game pages becomes one of these, with its theme kept as the title and a
line of flavour text. New resources get new exercises by writing content, not code.

| Exercise | How it works | Becomes these game puzzles |
|---|---|---|
| **choice** | A prompt, 3–4 options, explain after | Fix the signposts, Time bells, Her signs, Postman's round, Mirror pond, Hard d soft d, Cries of wonder, the envoy's tally |
| **build** | Assemble a word from stem + tense + person (+ negative) | The book's try-it puzzles, the stem forge |
| **order** | Put tiles (words or chunks) in Telugu order | Yesterday's footprints, Dig the layers, Rebel broadsheets, the timeline rope |
| **match** | Pair left with right | Who's who at the dock, near lantern far lantern, Chain of lakes, Sky marriage, Threads of past lives |
| **bins** | Sort cards into 2–4 bins | The ending sieve, Name stones, Fork in the river, Question ripples |
| **listen** | Hear audio, pick or type what you heard | Echo bells, Two nadis, the hinge hunt (once audio exists) |
| **cloze** | A real source sentence with a word missing | Stone rubbing, the reader's recall checks |

That's 7 components, each a few hundred lines. The `BuildPuzzle` and `ChoicePuzzle` types already
exist in `types.ts`.

---

## 8. Testing and repetition

Three layers, so things get tested more than once, spaced out:

1. **Daily reviews** (SRS). Unchanged. The backbone.
2. **Checkpoints** at the end of each stage:
   - 12–20 questions mixed from the stage's pool: recognition, production (English → Telugu),
     sentence building, and listening when audio is in.
   - **Pass at 80%.** Fail, and the missed items go into an extra drill; you can retake the next day.
   - A pass gives the stage's stamp and opens the next stage (with the anchored-words rule).
   - Checkpoint answers are logged like free drills: they **don't move due dates**, but a miss on a
     card that thinks it's solid flags it for review sooner.
3. **Recall checks**: the same checkpoint, short (8 questions), comes back as a quest **7 days** and
   **30 days** after you pass it. This spaces the testing itself, the way reviews space cards.
   Passing a 30-day check turns the stage's stamp gold.

And a **final test** per resource (for Lesson 1, the departure test): 30 questions from the whole
lesson, plus the farewell speaking quest.

### Shadowing
- Each sentence keeps a rep count, as now.
- A shadow step asks for **N reps spread across at least D days** (for example 5 reps on each of
  3 days), not 20 in one go. A per-sentence daily cap (10) keeps old sentences from becoming a grind.
- An **echo chain** variant: a family's four sentences in order (statement, negative, question,
  open question), three times through.
- Audio: the browser's Telugu voice now, Azure later; for videos and songs, the **YouTube embed
  playing just that line's time range** (start/end seconds from the captions). This needs no audio
  files at all.

---

## 9. Progress: what's measured and shown

### Word ranks
Per word, from the shorter interval of its two cards (recognise and produce):

| Rank | Meaning |
|---|---|
| Unmet | Not started |
| Learning | Still in learning steps |
| Settled | 1+ day interval |
| **Anchored** | 7+ days |
| **Known** | 21+ days (or marked Known) |

### Numbers on the Progress page
- **The climb chart:** a stacked area of words by rank, day by day, for the last 90 days.
  Rebuilt from the review log and history, so it works from your existing data on day one.
- **Per resource:** mastery % over time, grade changes marked.
- **Forecasts:** "at your last 14 days' pace, Lesson 1 departure around 24 Dec; the song's refrain
  gate in 3 days." Shown as dates, recomputed daily. Forecasts are motivating when they're close,
  so the hub only shows the nearest one.
- **Review stats:** accuracy, cards a day, time spent.
- **Stamps:** the collection, by resource; gold ones for passed 30-day checks.
- **Sentence families:** the 24 Lesson 1 trees as small drawings at their current stage, in a grid.

### Resource mastery and grades
- **Lessons:** mastery = the lesson's words anchored ÷ its words. The departure rule from the
  Island 1 design stays: 70 of 93 to finish, 88+ for Fair winds. Words still unanchored when you
  move on travel as **stowaways**, and the next lesson's steps that use them are marked harder.
- **Videos and songs:** coverage = the share of the source's running words (names and numbers left
  out) whose words you know, and the letter grade from it (S+ below 60%, S, A at 80%, B at 90%,
  C at 95%, D at 98%).

### Milestones
- Known-word tiers: 25, 50, 100, 250, 500, 1000, 2000…
- Each crossing gets a full-screen moment on the hub the first time you open it after.

---

## 10. The resources, restructured

### Lesson 1 · Going and doing (main path)
From `docs/game/island-1-quests.html`, kept almost whole. Six stages, five word crates (93 words),
24 sentence families, about three weeks.

| Stage | Steps (in order) | Checkpoint pool |
|---|---|---|
| **I Landfall** | read (who, pronoun table, what-when-who) → sort crate 1 (14) → learn → practice *Who's who* (match) → practice *Near and far* (match) | crate 1 |
| **II The yesterday road** | read (past) → sort crate 2 (13) → learn → plant families 1–4 → practice *Footprints* (order) → practice *Signposts* (choice) → grow 1–4 to Sprout → shadow 1–4 → speak *The harbour log* | crate 2, families 1–4 |
| **III The ferry landing** | read (future, now) → sort crate 3 (22) → learn → plant 5–12 (6 a day) → practice *Time bells* (choice) → practice *Her signs* (choice) → shadow 5–12 → speak *The ferry list* | crate 3, families 5–12 |
| **IV The cookhouse** | read (do, -ku/-ki) → sort crate 4 (25) → learn → plant 13–16 → practice *Stem forge* (build) → practice *Postman's round* (choice) → produce every learn word once → tutor session | crate 4, families 13–16 |
| **V The well of no** | read (negatives, questions) → practice *Mirror pond* (choice) → practice *Hard d, soft d* (choice) → practice *Question ripples* (bins) → speak *Turn the tables* | every negative and question form so far |
| **VI Village day** | sort crate 5 (19) → learn → plant 17–24 → speak *Kitchen gossip* → grow 18 of 24 to Sapling → echo chain → **final test** → speak *The farewell feast* | crate 5, families 17–24, then the whole lesson |

Stage V adds no new words on purpose: a consolidation week while the earlier words settle.

### The song (side path, started early as a treat)
From `docs/game/dungeon-2-song.html`. Small and quick, so it's the right first side path.
- **Gate · the refrain:** sort and learn its 10 words (a third of the song), the echo-bells match,
  notebook pages for the echo words and *sari kotta*, then sing the refrain along until you can
  keep up. Checkpoint: the refrain words.
- **Five verse stages**, each: sort and learn its words to 60% (7–21 words) → notebook pages for
  its figures of speech → one exercise → reader (and sing along) → checkpoint. Speaking quests
  after verses II, III and V.
- **Finale:** sing the whole song, then the poet's corner with the agent.
- Cleared at every verse 60% (about 70 words); conquered at every verse 80% with all 20 notebook
  pages.

### The chronicle (side path, later)
From `docs/game/dungeon-1-chronicle.html`. It grades S+ for a beginner: 822 words, three quarters of
them used once. Worth keeping as a long-term goal, not as the next thing.
- Start it once Lesson 1 is done, or earlier as a slow side path.
- **Gate:** the 75 core words in three crates, then names (bins), endings (bins), timeline (order),
  hinge hunt (listen), and the gatekeeper speaking quest.
- **Ten chamber stages**, each: words to 60% → one exercise → reader → checkpoint. Deepening to
  80% is optional.
- **Finale:** the riddle keeper.

### What should come next
The grade tool's best use is choosing material at about 60–80% coverage for you. After Lesson 1,
the next resource should be **everyday, slow, conversational** Telugu (the tutor's Lesson 2, or
simple conversational videos), not literature. The Library will show the grade of anything you add
before you commit to it.

---

## 11. Data and code

### Keep as is
- `src/lib/*`: store, SRS, sheets, drive, sync, content loading, agent tasks.
- `content/sets/*/set.json`; `island.json` book pages (renamed `lesson.json`, with `quests` replaced
  by the path).
- The sheet tabs: items, cards, log, history, quests, agent. Quest events cover step completions,
  checkpoint scores, shadow reps and stamps, so **no new tabs**.

### New
- `content/sets/<id>/path.json`: stages, steps, unlock formulas, exercise content.
- `src/site/`: the hub, path, step, words and progress pages, and the 7 exercise components.
- `src/site/plan.ts`: builds today's list (section 5). Pure function of the state, tested.
- `src/site/progress.ts`: ranks over time from the log, mastery, forecasts. Pure, tested.

### Remove from the build
- `src/engine`, `src/scene`, `src/world`, `src/isle/IsleView.tsx`, `src/proto`, the WebGL code.
  They stay in git history (tag the last game commit, for example `game-final`, before removing),
  so nothing is lost. Reused pieces (`Book.tsx`, Market sort and production, `trees.ts`,
  `ranks.ts`, `agent.ts`) move into `src/site/`.

### Private resources (videos and songs): a decision for you
The site is deployed publicly from a public repo, so third-party material can't live in the repo.
This covers the chronicle's sentences and translations, and the song's lyrics and word list. Options:

1. **Import through the site (recommended).** Run the ingest tool locally, then upload the
   resulting file once through the Library page. The app stores it in IndexedDB and in its own
   Drive folder, where it can read it back on other devices. This brings back a small, private
   import: for sources only, not lessons.
2. **Keep the repo private.** GitHub Pages from a private repo needs a paid plan, and the site would
   still be public at its URL.
3. **Device only.** Simplest, but your phone and laptop won't share sources.

---

## 12. Build order

Each phase ends usable. **After phase 3, stop building and study with it for two weeks** before
going on.

| Phase | What | Size | You can then… |
|---|---|---|---|
| **0 · Clear the ground** | Tag the game, remove it from the build, parchment theme, new routes, hub shell | S | open a fast, plain site |
| **1 · Progress first** | Ranks, the hero number and bar, the climb chart from your logs, calendar, milestones, Words page | M | see your real progress from day one, before any quests exist |
| **2 · The path engine** | `path.json`, stages and unlocks, the step types except reader and notebook, choice/build/order/match/bins exercises, checkpoints, stamps; Lesson 1's path written | L | work through Lesson 1 step by step |
| **3 · Today** | The day planner, tide and grip, the minutes budget, day ring, next unlock, forecasts | M | open the hub and just follow it |
| ⏸ **Study for two weeks** | Note what rubs; build nothing | | |
| **4 · Sources** | Private import, the reader with coverage ink, YouTube line playback, notebook steps, listen and cloze exercises; the song's path | L | start the song |
| **5 · Polish** | Recall checks at 7 and 30 days, Azure audio, install to the home screen with offline support, the chronicle's path | M | |

Rough sizes: S is an evening or two, M is a few, L is a week or more of evenings.

---

## 13. Decisions needed from you

1. **Private resources:** import through the site (recommended), private repo, or device only?
2. **The hero number:** Anchored + Known together (moves within days), or Known alone (slower,
   stricter)? Recommended: together, with Known shown beside it.
3. **Daily minutes default:** 30?
4. **Checkpoint pass mark:** 80%, retake the next day?
5. **Lesson 1 finish line:** keep 70 of 93 anchored, with Fair winds at 88?
6. **Rank names:** Unmet, Learning, Settled, Anchored, Known; or keep the village names (Newcomer,
   Settled, Worker)?
7. **The game code:** tag and remove from the build (recommended), or keep it reachable at
   `#/isle` for now?
