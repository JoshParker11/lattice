# Vertical slice: Telugu Isle on Lattice

Plan for the first playable merge. Written 2026-12-04. Companion to
[DESIGN.md](DESIGN.md), which holds the wider direction and open questions.

## What this slice is

**Telugu Isle becomes the app.** Every review, every import and all syncing
happens inside the game. The current Lattice app was the proof of concept: its
data model, SRS, importer and Google Drive/Sheets sync are kept almost
unchanged as the engine underneath. The prototype supplies:
- the WebGL world;
- the parchment UI;
- the art direction.

The slice is two islands (home and Lesson 1) and the study loop that runs
between them. If it's fun to open on the phone every day, everything after it
is mostly more islands and content.

### In the slice
- **Home island**: port, a boat, and the **totem** showing the Known word total.
- **Lesson 1 island**: built from the real Lesson 1 study set:
  - 24 sentence trees, one per cluster;
  - villagers for the lesson's words;
  - the lesson book;
  - a quest board.
- **Sailing** between the two islands. Only one island is loaded at a time.
- **Market**:
  - new-word sorting (Known / Learn);
  - production (English or picture → Telugu);
  - free drill.
- **Monster raid**: word recognition reviews, as in the prototype.
- **Watering**: sentence reviews on the real SRS. Due trees show a marker.
- **Shadowing**: the lumber camp, giving timber with a daily cap per sentence.
- **Lesson book**: the parchment walkthrough, with the real Lesson 1 content
  (pronouns, go and do).
- **Quests**: the Lesson 1 quest line and the quest log.
- **Ship's ledger**:
  - sign-in and sync;
  - importing sets (each set becomes an island);
  - settings;
  - a plain "quick review" list for short phone sessions.
- **Audio**: stub buttons wired to one function. Web Speech `te-IN` is used
  where the browser has it, and Azure comes later.

### Not in the slice
Dungeons and the ingest pipeline (the code is brought over but not wired up);
the AI voice agent integration (speaking quests are self-reported);
pronunciation scoring; noun-swap variations on sentence cards; story and NPC
scenes; cosmetics; more than one lesson island; island authoring tools.

## Principles carried in

- **Lattice owns learning data.** That covers items, cards, review log,
  history and sets. The game derives what it shows from them: tree stages,
  villager ranks and the totem. It stores only what it can't derive.
- **Grading never changes rewards.** Again / Hard / Good / Easy are the
  parchment rubber stamps. Every stamp pays the same.
- **Nothing is taken away.** Trees show their best stage reached. Neglect
  makes them wilt and villagers nap, which you can see and undo.
- **Romanization comes from the data, never computed.** Lattice spelling
  (th = త, t = ట, dh where it matters). Telugu script is a toggle, on every
  card. The prototype's romanizer is not used for study content.
- **The phone is the main device.** Study screens must work with the 3D
  scene paused.

## Architecture

### One app, one origin
- The merged app keeps the Lattice repo and URL
  (`joshparker11.github.io/lattice/`), the same Google OAuth client and the
  same sheet. This keeps `drive.file` access to the existing sheet and Drive
  folder with no re-setup.
- **Stack:** Vite + TypeScript + React for the app shell and every parchment
  screen. The prototype's `engine/` and `world/` modules come over as plain
  ES-module JavaScript (`allowJs`) and are driven imperatively from one React
  component that owns the canvas. They can be converted to TypeScript later.
- **The prototype's `panel.js` (plain DOM) is rewritten as React
  components.** Its CSS (`game.css`, `ui/ui.css`) and SVG defs come over
  as-is, so the look stays identical.
- Lattice's current clean styles (`styles.css`) are retired. Every screen
  moves to the parchment kit.

### Folder layout

```
src/
  lib/            Lattice engine (kept): types, srs, store, sheets, drive, google, importer, queue…
  game/           new, TypeScript: the rules on top of Lattice
    islands.ts      set → island model (trees, villagers, theme)
    trees.ts        tree stage / wilt / due-marker derivation
    ranks.ts        villager rank from card intervals
    quests.ts       quest definitions + evaluator
    save.ts         the small game save (IndexedDB + Drive Game/ backup)
    audio.ts        say(): stub → Web Speech → Azure later
  world/          from prototype (JS): flora, tiles, town, statue, props, life, sky, ambient, hex, island, worldmap
  engine/         from prototype (JS): gl, renderer, shaders, meshBuilder, waterFx, particles, math, noise
  scene/          new: WorldView (canvas host), regions (load one island), voyage transition, pins/markers
  ui/             new React screens in the parchment kit
    kit/            Parchment, Seal, Stamp, Chip, Ribbon, Book (ports of ui.css components)
    Hud.tsx, Market.tsx, Raid.tsx, Tree.tsx, Water.tsx, Shadow.tsx, LessonBook.tsx,
    QuestBoard.tsx, Ledger.tsx (sync, import, settings), QuickReview.tsx, Totem.tsx
  styles/         parchment.css (from ui/ui.css), game.css, fonts
dungeon/          prototype dungeon code, sources and tools/ingest, kept but not imported yet
```

- **Git history:** the prototype's 7 commits come in through a
  `--allow-unrelated-histories` merge after moving its files into the paths
  above. This preserves its history inside the Lattice repo.
- **Personal content stays out of the repo,** as now. The prototype's
  `sources/` transcript is public-video data and can go either way, but the
  default is to move it to Drive.

### Storage

| What | Where | Notes |
| --- | --- | --- |
| Items, cards, sets, history, review log | Lattice store → Google Sheet (as now) | Unchanged tabs, plus the additions below |
| Quest log | New sheet tab `quests`, append-only | `ts, islandId, questId, event (started/done), detail` |
| Game save | IndexedDB, backed up to Drive `Game/save.json` | Resources, unlocks, quest progress, tree peak stages, cosmetics, current island. Small (KBs) |
| Island manifests | Drive `Sets/<set>/island.json` + local cache | Theme, lesson-book pages, quest list (see Content pipeline) |

- **Move the Lattice store from localStorage to IndexedDB in this slice.**
  The review log grows forever, and the ~5 MB localStorage quota is shared
  with every `joshparker11.github.io` project.
- On first run, migrate the existing `lattice:v1` data, then keep the old key
  for one version as a fallback.

### Additions to the Lattice data model

- **`markKnown(itemId)`**:
  - sets both of the word's cards to `state: review`, a 30-day interval
    (±5% fuzz) and the default ease;
  - due date is now + interval;
  - writes a history event `status`, detail `new → mature (marked known)`.

  Then the word is mature, so it counts as Known at once. A failed first
  review lapses it normally.
- **Drill mode:** `ReviewLog` gains `mode: 'srs' | 'drill'`, with a new sheet
  column. Drills are logged but never call `schedule()`.
- **Optional `pic` column on items**: an emoji in the slice, later a Drive
  image id. It drives picture → Telugu cards.
- **Sentence introduction:** new sentence cards enter only by **planting a
  tree** (8 cards: 4 sentences × 2 directions). The `newPerDay` setting
  becomes "trees you can plant per day" (default 6, so Lesson 1's 24 trees
  take 4 days; each tree is 8 new cards, so 6 trees = 48; change it in the
  Ledger). New words enter only by
  **sorting in the Market**.

## Game rules (derived from Lattice)

### Islands
- **An island is a study set.** Importing a set (or a custom one you write)
  makes a new island. Its manifest (`island.json`) adds theme, lesson pages
  and quests. Without a manifest the island gets a default theme and the
  default quest line.
- **Trees** are the set's sentences grouped by `group`: Lesson 1 →
  24 clusters → 24 trees. The species comes from the verb, e.g. *go* =
  mango, *do* = neem (set in the manifest).
- **Villagers** are the set's words.

### Tree stage (prototype ladder, now driven by card intervals)

`live` is the **smallest interval** among the tree's 8 cards (cards not yet
seen count as 0).

| Stage | Name | Reached when |
| --- | --- | --- |
| 0 | Mound | not planted |
| 1 | Seed | planted |
| 2 | Sprout | every card answered once |
| 3 | Seedling | every card graduated (live ≥ 1 d) |
| 4 | Sapling | live ≥ 3 d |
| 5 | Young tree | live ≥ 7 d |
| 6 | Tree | live ≥ 14 d |
| 7 | Shade tree | live ≥ 21 d (mature) |
| 8 | Flowering | live ≥ 35 d |
| 9 | Fruiting | live ≥ 60 d |
| 10 | Nesting | live ≥ 90 d |
| 11 | Old tree | live ≥ 150 d |
| 12 | Grand tree | Old tree + a speaking quest for this tree passed |
| 13 | Elder tree | Grand + live ≥ 300 d |

- **The shown stage is the peak ever reached**, kept in the game save and
  rebuildable from the log.
- **Wilting:** any of the tree's cards overdue by more than 2 days, or in
  relearning. Wilting shows on the tree and clears when you water it.
- **Due marker:** a pin over the tree whenever any of its cards is due. The
  map shows a count per island.

### Villager rank
Rank comes from the shorter interval of the word's two cards:
- Newcomer: learning;
- Settled: ≥ 1 d;
- Worker: ≥ 7 d;
- Known: both cards ≥ 21 d, which is Lattice's "mature".

A word you mark Known is Known at once. A villager **naps** when one of its
cards is overdue by more than 2 days.

### Totem (home island)
- Shows the total Known words across all islands.
- Rewards come early: tiers at 25, 50, 100, 250, 500, 1,000, 2,000, 4,000,
  7,000 and 10,000.
- The mosaic keeps one tile per Known word.
- Reuses `world/statue.js` with new tier thresholds.

### Resources
- **Timber is the only resource in the slice.** More types come later (see
  DESIGN.md, "Resources beyond timber").
- **Timber** comes from shadowing, 1 per rep. Only the first 10 reps per
  sentence per day pay, but you can keep practising.
- Timber is **spent on building things that open the map**. In the slice:
  - repairing the Lesson 1 dock (needed to sail onward);
  - one boat upgrade.
- There is no idle income: no villager log production, no storehouse cap.
- Raids give no resources. Their reward is clearing the monsters off the
  shore, waking the villagers and progress on quests.

## Screens

All screens use the parchment kit. On a phone a study screen covers the
whole viewport and the render loop pauses. On desktop it sits beside the
world as a side panel, using the prototype's lens-shift framing.

| Screen | What it does | Lattice source |
| --- | --- | --- |
| **HUD** | Island name, Known total, timber, due counts (raid / water / market), one "next step" seal | Home.tsx stats |
| **Market** | **Sort**: new words one at a time, *Known* (→ markKnown) or *Learn* (introduces cards). **Produce**: due produce cards, English or picture front, say it, flip, stamp. **Drill**: choose lesson / weak / recent words, both directions, drill mode | queue.ts, Review.tsx |
| **Raid** | Due recognize cards for words, with the prototype's monster flow and stamps | queue.ts |
| **Tree card** | Stage ring, the 4 sentences (S/N/Q/O) with due badges, words in the tree with ranks, Water / Plant / Shadow actions | new |
| **Water** | That tree's due sentence cards, both directions, flip, gloss, stamp | Review.tsx |
| **Voyage review** | "Water everything due": sails the due route island by island, or opens Quick review | new |
| **Shadow** | Sentence, audio stub, say it, chop. Shows the daily cap | new |
| **Lesson book** | Manifest pages: real Lesson 1 content (pronouns, the three-piece verb, tense markers, the "she" form, chey → ches, -ku/-ki, word order, questions) | from the study page built earlier |
| **Quest board** | The island's quests, progress, rewards | new |
| **Ledger** | Sign-in, sync status, sheet/Drive links, import sets, settings (script toggle, trees per day, quality), Notebook pages | Settings, Library, Notebook |
| **Quick review** | Plain list of everything due, no world. For 2-minute sessions | Review.tsx |

## Lesson 1 quest line (slice content)

1. **Read the lesson book**: open and finish it.
2. **Open the market**: sort every Lesson 1 word.
3. **Say each word**: produce each Learn word correctly once in the Market.
4. **Repel the first raid**: clear one full raid.
5. **Plant the grove**: plant all 24 trees (6 per day by default).
6. **Signpost puzzle**: a 1–2 minute grammar quest on the "she" form, fixing
   endings on signposts (vellaadu / vellindhi…). Its answers come from the
   lesson's grid, so nothing new needs authoring.
7. **Gather timber**: 60 timber from shadowing.
8. **Repair the dock**: costs 60 timber.
9. **Grow the grove**: every tree at Sapling (stage 4) or higher.
10. **Speak with the tutor**: self-reported in the slice. The quest text gives
    a concrete task: "Tell your tutor where you went and what you did
    yesterday, using 5 past-tense sentences."

Completing 1–10 opens the "sail onward" route. In the slice it leads to fog
("next lesson coming"), which shows how progression will work.

Home island quest: **"Raise the totem"** (first tier at 25 Known words). It's
reachable on day 1 by sorting, on purpose.

## Content pipeline

- **Study set**: the corrected Lesson 1 workbook, imported as now (xlsx →
  items, cards, set). The words, the 96 sentences and the cluster `group`
  values already exist.
- **Island manifest (`island.json`)**:
  ```json
  {
    "setId": "…", "title": "Lesson 1 · Going and doing", "theme": "market-town",
    "species": { "Go": "mango", "Do": "neem" },
    "pics": { "<itemKey>": "🛕" },
    "book": [ { "kind": "title|morpheme|ledger|wordorder|negatives|try|reward|text", "...": "..." } ],
    "quests": [ { "id": "read-book", "kind": "book", "title": "…", "need": {} } ]
  }
  ```
  - The book page kinds are the prototype UI kit's page types.
  - An agent (or Claude, in chat) writes the manifest from the lesson notes,
    the same way the study page was made.
  - It's imported with the xlsx (pick both files, or a zip) and stored in
    Drive `Sets/`.
  - The format will be documented in `docs/ISLAND_FORMAT.md`, next to
    `IMPORT_FORMAT.md`.
- **Custom islands**: any set plus an optional manifest. With no manifest:
  - the default theme;
  - an auto quest line (sort, produce, plant, timber, dock, grow);
  - no lesson book.

## Performance targets

- Only one island's chunks are in memory. A voyage is a short open-sea scene
  with the boat. The destination loads behind it and the old island is
  disposed.
- Islands are smaller than the prototype's 10k-word map. Each is sized for
  ~30 trees and its villagers, built with the prototype's `worldmap` and
  `island` code taking a radius, a seed and a theme.
- The `mobile` quality preset is chosen automatically on touch devices and
  can be changed in the Ledger.
- Targets on the phone:
  - first useful screen (HUD + due counts) under 3 s;
  - 30 fps on the island;
  - study screens responsive with the scene paused.
- Parchment deckle filters get a cheap fallback (a pre-rendered edge image)
  on low-end devices.

## Build order (first pass)

**Status, 2026-12-04:** step 1 done on branch `isle/merge`.
- The prototype history is merged. The ingested transcript is kept out of
  the repo (a local copy is in `local-data/isle-sources/`), and the commit
  email is rewritten.
- `#/isle` runs the prototype's bootstrap unchanged inside the app
  (`src/isle/IsleView.tsx`), with a placeholder HUD showing Lattice's
  numbers.
- Fonts are self-hosted. The production CSP passes.
- Leaving the island reloads the page, because the prototype's loop can't be
  stopped. Step 3 replaces this.

**Status, 2026-12-04:** step 2 done (uncommitted on `isle/merge`).
- `src/lib/idb.ts` adds IndexedDB storage. The store loads it before the
  first render and migrates `lattice:v1` from localStorage once.
- New store functions: `markKnown`, `introduce` (sorting and planting),
  `logDrill` (log `mode`) and `logQuest`.
- The sheet gets a `picture` column, a log `mode` column and a new `quests`
  tab.
- `src/game/trees.ts` covers stages, wilting, due markers, planting with
  `treesPerDay`, and peaks.
- `src/game/ranks.ts` covers villagers and totem tiers.
- `src/game/save.ts` holds the timber ledger, peaks and flags. It merges
  between devices and is backed up to Drive `Game/save.json` after each sync.
- `npm test` runs 19 Vitest tests.
- `newPerDay` still drives the classic Review page until step 4 retires it.

**Status, 2026-12-04:** step 3 done (uncommitted on `isle/merge`).
- `src/game/islands.ts` builds the island models: home plus one island per
  study set, with trees, villagers and due counts.
- `src/scene/layout.js` places the tiles.
  - Home: harbour, totem square, villages that grow with Known words.
  - Lesson island: harbour, lumber camp, market, orchards with 6 trees each,
    villages, and wild land on every other cell.
- `src/scene/region.js` draws one island per WebGL context. Disposing it
  drops the context, so leaving or sailing frees everything without a page
  reload.
- `worldmap.buildWorld` takes a radius: home is 6, a lesson island 6 +
  trees/12.
- Sailing shows a sea-chart overlay while the next island is built.
- Pins: tree badges (due count, or unplanted), orchard totals when zoomed
  out, market, raid, shadow and sail.
- The parchment CSS is injected only while the island is on screen.
- Touch devices get the `mobile` quality preset.
- The HUD and tap card are placeholders for step 4. Planting already works
  from the tree card.
- `src/proto/` is no longer run. Only its `shell.html` SVG defs are used,
  and the rest stays as a reference for the step 4 screens.

**Status, 2026-12-04:** step 4 done (uncommitted on `isle/merge`).
- The island is the app: `#/` and `#/isle/<id>`. The Ledger is `#/ledger`
  and the 3D-free Quick review is `#/quick`. The classic Lattice pages stay
  reachable at `#/today`, `#/review`, `#/notebook`, `#/library` and
  `#/settings` until the slice is done.
- `src/isle/kit.tsx` holds the parchment components: flip card, four grade
  stamps showing "comes back in", keys 1–4 and space. `useParchment()`
  injects the CSS only while a parchment page is up.
- `src/isle/review.tsx` holds the session hook (srs or drill, with learning
  steps coming back in the same session) and the card faces for words and
  sentences in both directions.
- Screens in `src/isle/screens/`:
  - Market: sort, say it in Telugu, drill, villagers list with mark known.
  - Raid: waves of 12 you can stop between.
  - Trees: the tree card, watering one tree or all, and shadowing with timber
    and its cap.
  - Ledger: sync, import, words, settings, this device.
  - Quick review.
- `src/game/audio.ts` is the audio stub: the browser's Telugu voice when it
  has one. New settings: show the Telugu script (off by default) and
  autoplay.
- On phones a study session fills the screen and pauses the island.
- **Moved to step 5:** the lesson book and the quest board, since both need
  the island manifest.

**Status, 2026-12-04:** step 5 done (uncommitted on `isle/merge`).
- **Island files** (`docs/ISLAND_FORMAT.md`) are stored in a new `islands`
  tab of the sheet, not in Drive `Sets/` as first planned: an agent can
  read and write them like the other tabs, and the existing sync handles
  them. They're imported in Ledger › Import (`*island*.json`).
  - Pictures are copied onto the set's words.
  - Species and title override the defaults.
- `src/game/quests.ts`:
  - 10 quest kinds, each measured from real data. Only one-off actions are
    stored, as save flags.
  - A default line for islands without a file.
  - Every start and completion goes to the quest log (sheet tab `quests`),
    each once.
  - The route onward opens when all quests are done.
- Screens (`src/isle/screens/Book.tsx`):
  - The lesson book, with page kinds title, text, morpheme, table,
    branches and try.
  - The quest board, with an action for each quest.
  - The signpost puzzle.
- Opening the book: the 📖 HUD chip or the teacher's house (first orchard).
- Building:
  - Repairing the dock spends 60 timber and shows the harbour's second
    pier.
  - The lighthouse at home (the boat upgrade, renamed) costs 40.
- "I did it" on a speaking quest also counts toward Grand for every tree on
  that island.
- The Lesson 1 island file is in `local-data/lesson1.island.json`
  (personal, git-ignored). It's generated from the workbook by a script, and
  holds 8 book pages, 10 quests, 15 pictures, and mango for go / neem for do.

**Status, 2026-12-04:** step 6 done apart from the real-phone check
(committed on `isle/merge`, not yet deployed).
- Pins and labels are placed by priority (raid, market, sail, orchards,
  shadow, trees, labels). One that would overlap is nudged a row up or
  down, and hidden only if there's still no room.
- Lens shift: with a panel open, the island is framed beside it (desktop)
  or above it (phone).
- Touch devices get `body.lowfx`, which drops the SVG displacement filters
  (deckle, rough, wax, ink bleed) and keeps the shadows. They also get the
  `mobile` render quality.
- Narrow phones get a compact HUD where every button stays on screen.
  Portrait framing zooms out a little.
- The deploy workflow runs `npm test` before building.
- Measured in the desktop browser, not a phone:
  - building an island takes about 0.33 s (home, 60 tiles, production
    build) and about 0.5 s (Lesson 1, 115 tiles, dev build);
  - the app shell loads in under 0.1 s locally.

  Frame rate couldn't be measured here because the browser pane was
  hidden. **Still to do: test on the real phone after deploying**, against
  the 30 fps target.

1. **Merge the repos.** Bring the prototype in with its history, set up
   folders, Vite with `allowJs`, fonts and parchment CSS. The world renders
   inside the Lattice app behind a placeholder HUD.
2. **Data layer.**
   - IndexedDB store and migration.
   - `markKnown`, drill mode, the `quests` tab and log column, the `pic`
     column.
   - Tree planting instead of `newPerDay`.
   - The game save with Drive backup.
   - Unit tests (add Vitest) for: markKnown, tree stage and wilt, villager
     rank, the quest evaluator, migration.
3. **Island model and regions.**
   - Derive islands from sets.
   - Make `worldmap`/`island` take a radius, seed and theme.
   - Build the home island (totem, port) and the Lesson 1 island (trees,
     villagers, market, lumber camp, quest board).
   - Add the voyage transition and due pins.
4. **Parchment screens.** Kit components, then:
   - Market;
   - Raid;
   - Tree / Water;
   - Shadow;
   - Lesson book;
   - Quest board;
   - Ledger;
   - Quick review.

   Audio stubs throughout.
5. **Quests and the Lesson 1 manifest.** Evaluator, quest log, the signpost
   puzzle, dock and boat building, totem tiers. Write Lesson 1's
   `island.json` from the lesson.
6. **Phone pass and deploy.** Real-device test, quality auto-select, deckle
   fallback, then GitHub Pages.

## Done means

- [ ] Sign in on the phone and see existing Lattice data, reviews included,
      with nothing lost.
- [ ] Home island loads; sail to Lesson 1 and back; only one island is in
      memory at a time.
- [ ] Sort words in the Market. Marking Known moves both cards about 30 days
      out and raises the totem count immediately.
- [ ] Raid, Market production, Water and Quick review all write to the same
      cards and log, and sync to the sheet.
- [ ] Drills appear in the log as `drill` and change no due dates.
- [ ] Trees grow from card intervals, never shrink, wilt when neglected, and
      show due pins.
- [ ] Shadowing gives timber up to the daily cap. The dock can be repaired
      with it.
- [ ] Lesson 1 quests 1–10 can be completed. The quest log is in the sheet
      and the journey can be read back from `history` + `log` + `quests`.
- [ ] Telugu script can be toggled on. All romanization matches the workbook.
- [ ] Usable on a phone at the performance targets above.

## Decisions to confirm during the build (defaults chosen)

- App name in the browser tab: **Telugu Isle**. Repo and URL stay `lattice`.
- Grades: **four stamps** (Again / Hard / Good / Easy), as Lattice does now.
- Trees per day: **6** (raised from 2 at the user's request). Shadow cap: **10 paid reps per sentence per day**.
- Sail-onward gate for Lesson 1: **every tree at Sapling**.
- Dark mode: **none**. Parchment by day, and the world's own night sky.

## After the slice: lessons in the repo (2026-12-04)

- Lessons now live in the repository, in `content/sets/<id>/set.json` and
  `island.json`. They're bundled with the app and loaded by `applyContent` at
  every start (`docs/CONTENT.md`; `npm run content` converts workbooks).
- Google Drive keeps only progress:
  - cards, log, history, quests;
  - `items` as a read-only status view (only `suspended` is read back);
  - the game save;
  - the new `agent` tab.
- The old `pages`, `sets` and `islands` tabs are no longer used.
- The in-app import is gone.
- Speaking quests can be sent to the conversation agent through the `agent`
  tab (`docs/AGENT_PROTOCOL.md`), or self-reported after a tutor session.

