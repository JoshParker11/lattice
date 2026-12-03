# Telugu Isle: phase 1 demo

A playable prototype of **Telugu Quest · The Island**, built to test whether the core loop is fun. It is written in raw WebGL2 with plain DOM for the UI: no libraries and no build step. The island engine is the visual prototype (shader-only ocean, weather, 14 tree stages). On top of it sit the phase 1 game loop and the parchment UI kit from [ui/](ui/README.md). All Telugu is shown **romanized in the tutor's spelling** (long vowels doubled, no script). The script is kept only to drive the speech stand-in.

## Run

```powershell
./serve.ps1        # no-cache dev server on http://localhost:8125/
```

Progress saves to `localStorage`.

**Demo controls (⚙)**
- **Game clock:** skip hours or days to test idle income, due words and the welcome-back letter.
- **Play 2 weeks / 6 weeks / 4 months:** simulate honest practice (85% Got it) to see later tree stages, ranks and builds.
- **Reset save.**
- Time of day, weather and quality.

**Keys**
- **Space** turns a card; **1** / **2** grade Again / Got it.
- **Esc** closes the panel; **H** hides the UI.
- Drag to pan, scroll or pinch to zoom, right-drag or **Q**/**E** to rotate.

## The loop

The big wax seal at the top always shows the next step: **Collect → Raid → Order → Chop**. With one lesson, a full day is about 10 to 15 minutes, and anything after the order is optional.

| Place | What you do | Changes what's "known"? | Pays |
| --- | --- | --- | --- |
| **Lesson house** | Read the 7-page lesson book (verb anatomy, endings, word order, negatives, build-a-word). Reading it plants the trees. | No | Stage gifts |
| **Morning raid** (shore) | Word SRS. Due words wash up as crabs; new words (10 a day) arrive after reviews. Got it / Again. Comes in waves of 12, and stopping between waves is fine. | **Yes** (the only thing that does) | 5 per card, the same either way; more for stubborn words. 30 per wave, 80 for clearing the raid. |
| **Today's order** (mill) | 8 sentences picked for you (fewest practice days first, trees interleaved): English → say it → turn → check. | No (no sentence SRS) | 15 per card either way, 120 for the full order. Raid + order earns a 100 day bonus. |
| **Lumber mill** | Free chopping. **Recall** (English → say it) pays 10 per card, ×1.5 for a sentence's first recall of the day, falling for repeats. **Echo** (hear it, say it along) pays 3 per rep. Pick a tree or let the mill pick the sentence that needs it most. | No | Every recall is a log through the saw and a plank on the stacks |
| **Village** | Every word you've met is a villager earning wood every hour. Rank comes from the longest gap a word has survived in the raid: Newcomer, Settled (1 day), Worker (7 days), Known (20 days). | — | 1 / 2 / 4 / 6 wood per hour |
| **Storehouse** | Holds 12 hours of income (up to 24 with upgrades), so there is always something to collect when you return. | — | |
| **Build** | Sharpen the saw (25 levels), cottages, storehouse, lantern path, fishing pier, windmill, lighthouse. Each one visibly changes the island. | — | |

**Trees** grow from real memory: the first stages need the lesson read and sentences recalled. Later stages need sentences recalled on more and more different days, and the tree's words surviving 7, 20 and then 30-day gaps. **Grand** comes at about 2 to 3 months; see `treeInfo()` in `src/game/state.js`. Every stage-up pays a wood gift. **Milestones** (5, 10, 16 and 22 settled words) add bunting, wake the monolith and light festival fires.

**Rules the code enforces**
- **Again and Got it always pay the same**, everywhere.
- **Neglect costs a little; honesty costs nothing.**
  - A lapse never costs income or progress.
  - A word left due for 2 whole days puts its villager to sleep (no income) and droops its tree, until the word is reviewed.
  - Ranks, tree stages and planks are never taken away.
  - There is no looting and no streak to break; the week dots are just a record.
- **Coming back is gentle.**
  - A letter says what waited for you.
  - The raid comes in waves.
  - New words pause while more than 30 reviews are due.
- **No mic, no checking.** Recall is self-checked; the game trusts the player.

## What you see

**The lumber mill** spans three hexes:
- the mill house, with a pennant per saw level;
- a water wheel turning in the sea;
- an open saw bench where each chop sends a log through the spinning blade;
- the barn storehouse, whose crates fill as income accrues;
- a wheelbarrow running between the bench and the yard.

Planks fly from the saw (or from the barn when you collect) onto crib stacks. The stacks fill beside the saw first, then the yard, then around the mill house. At first each plank layer is 10 wood; at high totals the yard compresses so spending stays visible. When you build, planks fly off the stacks to the site.

**The island also shows:**
- Raid crabs on the shore; stubborn words are bigger and redder.
- New villagers walking in from the dock, and napping villagers lying in the village.
- Drooping trees, a windmill, the lighthouse beam at night, bunting, and the monolith lighting up.

**Framing.** The camera frames whatever you are doing in the part of the screen the panel leaves free, using a lens shift. The panel is a side sheet on wide screens and a bottom sheet on phones.

**Performance:** about 1.8 ms of GPU time with the island fully built (High, 1024×768).

## Layout

```
src/main.js            bootstrap, island layout, camera framing (lens shift), game -> world wiring, pins, demo drawer
src/game/content.js    Lesson 1: words, 3 trees x 4 sentences (romanized + hidden script), lesson-book data
src/game/state.js      Game: clock, word SRS, villagers and income, storehouse, order/mill, stages, builds, milestones, simulate()
src/game/panel.js      UI: HUD goals, the step seal, raid/order/mill decks, lesson book, tile cards, builds, letters, toasts
src/game/game.css      game layer on top of ui/ui.css (HUD, panel, pins, decks)
src/world/town.js      the 3-hex mill, plank yard + flights, storehouse crates, crabs, villagers, windmill, wheelbarrow
src/world/buildings.js water wheel, saw blade, barn, plank cribs, windmill, lighthouse, crab, bunting, pennants
src/world/tiles.js     tile geometry and per-kind content (plaza, lesson, village, forest, harbour, millground)
src/engine/, sky.js, ambient.js, island.js, props.js   the visual prototype engine (see git history)
ui/                    the parchment UI kit reference pages
```

## Notes for agents

- **Content.** Edit `src/game/content.js`.
  - Sentences use `ro` (shown), `te` (script, used for audio only), `en` and `gloss`.
  - Each tree lists the word ids it depends on.
- **Tuning.** Economy numbers live in `ECON`, `BUILDS` and `MILESTONES` in `state.js`; stage rules are in `treeInfo()`.
- **Headless checks.** `new Game({ storage })` runs in Node with an in-memory storage. `game.simulate(days)` is the quickest way to check pacing.
- **Debug handle.** `window.isle` exposes:
  - `game` (state), `ui` (`open('raid' | 'order' | 'mill' | 'lesson' | 'build' | 'tile', arg)`), `town` and `openTile(tile)`;
  - `frame3D(kind)`, `setTime(h)`, `setWeather(name)`, `island`, `renderer` and `cam`.
- **Lights and emitters.** Lights take `kind: 'lantern' | 'fire' | 'window' | 'elder' | 'monolith' | 'lighthouse'`. Town and tile emitters use `type: 'smoke' | 'ember'`. Particle kinds include `dust`, `poof`, `spark` and `sleep`.
- **Debugging the water.** `isle.renderer.settings.waterDebug = 1..5` shows foam, depth, refraction, coast SDF and transmittance.
