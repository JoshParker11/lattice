# Telugu Isle

A playable prototype of **Telugu Quest · The Island**. It is written in raw WebGL2 with a plain-DOM parchment UI: no libraries and no build step. The island grows with what you learn:
- each lesson raises orchard tiles from the sea;
- every word becomes a villager;
- every thousand Known words lights another tier of the statue.

All Telugu is shown **romanized in the tutor's spelling**. The script is kept only to drive the speech stand-in.

## Run

```powershell
./serve.ps1        # no-cache dev server on http://localhost:8125/
```

Progress saves to `localStorage`. The ⚙ drawer has these demo controls:
- the game clock (skip ahead hours or days);
- **Import a demo lesson** (placeholder content, so the island can grow);
- **Map view** (**M**);
- **Play 3 months / 1 year / 2½ years**: simulated honest practice up to 10,000 words;
- time of day, weather and quality.

**Keys**
- **Space** turns a card; **1** / **2** grade Again / Got it.
- **Space** chops at the camp.
- **Esc** closes the panel; **H** hides the UI.

## The learning loop

| Place | Practice | Changes what's known? | Pays |
| --- | --- | --- | --- |
| **Teacher's house** | The lesson summary; reading it plants the lesson's verb seeds | No | Seeds |
| **Market** | New words arrive here. **Sort** each into Known (a working villager now) or Learn (goes to the raid). **Drill** any scope: every word, still learning, Known, one lesson or one tree. **Mark known** or **send back to learning** any time. | **Yes, by hand** | 1 log per drill card |
| **Raid** (shore) | Word spaced repetition for words being learned: due words plus 10 new a day, in waves of 12. Got it / Again. | **Yes** | 5 per card either way; wave and clear bonuses |
| **Trees** (orchards) | One tree per verb seed. Watering is active recall of its 4 sentences, with **noun variations** swapped in (e.g. *bazaaruki → gudiki*). | No | 25 to 90 logs the first time a thirsty tree is watered |
| **Lumber camp** | Shadowing: hear it, say it along, chop. Each sentence has a milestone ladder: 10, 25, 50, 100, 250, 500, 1000. | No | Logs per rep, plus lumps at each milestone |
| **Quest board** (market) | Speaking sessions with the tutor happen outside the game. Passing one is what makes a tree **Grand**. | No | Tree growth |

**Trees.**
- **Thirst cadence:** each tree is thirsty every 1, 2, 3, 4… up to 14 days, depending on its stage.
- **Daily list:** a list of at most 20 trees per day keeps the load bounded however big the island gets.
- **Growth points** come from days watered, the tree's words being Known, shadow reps, drills and the quest.
- **No demotion:** stages are never taken away. Neglected words make a tree droop until they are reviewed.
- **On the map:** selecting a lesson (a tile, its summary or one of its trees) rims all of its tiles in pulsing gold, and each of its trees gets a badge: blue drop = water today, pale drop = thirsty but not on today's list, ✓ = watered. Tap a badge to water that tree. The tile card links to the lesson's other tiles.

**Known by hand.** Marking a word Known ranks it straight away. It keeps one safety check 45 days out; missing that check steps it down to Worker. Nothing else is ever taken away, and Again and Got it always pay the same.

## Dungeons: real-world content

Real sources (videos, podcasts, articles) are ingested into **dungeon islets** off the coast. The first is *The Chronicle of the Telugu People*: a 15-minute documentary of 1,679 running words and 822 different words, graded **S+** for a beginner.

- **Grade.** It comes live from the share of the source's running words you know, from S+ (under 60%) to D (98% and up). The dungeon panel shows the length, word counts, speech rate, coverage, how many more words reach the next grade, key phrases and the grammar the source leans on.
- **Quest line.** It prepares you for that source only:
  - its 100 most frequent words, brought to the market and met in the raid;
  - six grammar quests, each a teaching page plus recall of real excerpts;
  - one shadowing set of lines from the source.
- **The key.** Finishing every quest forges the key, which opens the gate.
- **Chambers.** The source itself, read section by section:
  - words are coloured known, learning, new or name;
  - tap a word for its gloss and to sort it there and then;
  - **EN** shows a sentence's translation.
- **Clearing.** You clear a chamber by saying how much you followed. Each clear lights a torch before the gate, and clearing the whole dungeon turns the banner gold.

The process for adding a source is in [docs/INGESTION.md](docs/INGESTION.md); the analysis of the first one is in [sources/vidya-telugu-history/report.md](sources/vidya-telugu-history/report.md). In the ⚙ drawer, **Dungeon: skip the quest line** opens the chambers right away.

## The world

**Planned map.** `src/world/worldmap.js` generates a fixed hex map once, from a seed:
- **Size:** about 530 land cells.
- **Shape:** a mountain spine at the back and lowlands toward the camera.
- **Rivers:** traced downhill to the sea, with waterfalls at each drop.
- **Nine biomes:** palm shore, lotus ponds, meadow, paddy terraces, red earth, teak forest, coffee hills, highlands and river delta.

**What raises tiles.** Topography and biomes are static; what gets raised depends on what you learn:
- **Lessons:** ⌈(seeds − 16) / 24⌉ + 1 orchard tiles, plus one wild tile.
- **Villages:** one per 250 Known words.

**Sizing.** About 125 lessons of 25 seeds plus 40 villages fills it at 10,000 words. A full 900-day simulation lands at ~530 tiles. A lesson with 100 seeds just takes 5 orchard tiles.

**Unraised land** sits as shallows under the water, so the shape of the future island is always visible.

**Variation per tile**
- **Biome dressing:** palms and banana, paddy plots with egrets, lotus ponds with ducks, coffee rows under silver oaks, teak and bamboo, tamarind and termite mounds, pines and boulders.
- **Orchards:** four layouts (rows, scatter, ring, terraces) and six tree species chosen by biome (mango, neem, banyan with aerial roots, tamarind, jackfruit, coconut palm). All 14 growth stages work for every species.
- **Landmarks:** each lesson's first tile has the teacher's house plus one landmark (gopuram temple, stepwell, shrine or banyan).
- **Villages:** whitewashed houses with terracotta roofs, verandas and rangoli, plus clotheslines, water pots, haystacks and bullock carts.

**Life**
- **Villagers:** instanced people, men and women in saris; the crowd grows with the population.
- **Napping:** villagers whose words are overdue lie down by the houses.
- **Animals** on every tile: cows, goats, chickens, ducks, egrets and dogs.
- **Raid:** crabs on the shore during a raid.

**The great square.** A seven-hex plaza with a ten-tier statue, one tier per 1,000 Known words, whose runes climb as you learn. Around it, a mosaic of 100 rosettes gains **one tile per Known word**.

**The lumber camp.**
- A woodcutter splits a log on the block for every shadow rep.
- Split logs fly onto cord stacks that show your logs.
- There is also a water wheel in the sea, the barn storehouse and a wheelbarrow run.

## Engine notes (scaling)

- **Chunks and detail levels.** Tiles are baked into chunks of 5×5 hexes, each with a detailed and a light mesh. Only changed chunks rebuild, a few per frame. Frustum culling covers both the main pass and the shadow pass.
- **Walls only where visible.** A tile wall is built only down to the sea or to a lower neighbour, so interior tiles are cheap.
- **Instancing.** Lesson trees, villagers and animals are instanced: one draw per mesh type per chunk. Instanced shaders are `meshInst` and `depthInst`.
- **Coastline.** The coastline field is computed from a 64×64 mask texture of raised hexes, testing only the 19 hexes near each texel, so its cost doesn't grow with the island.
- **Following the camera.** Shadows, fog and the 32-light budget follow the camera. The overview frames the home town; **M** shows the whole island.
- **Measured on the full 530-tile island** (10,000+ words, 360 villagers, 1,000+ animals, 1024×768, RTX-class GPU): about 2.5 ms GPU and 2 to 3 ms CPU per frame. The save is about 2.5 MB.

## Layout

```
src/main.js            bootstrap, tiles from the game plan, camera framing (lens shift, map view), wiring, pins, demo drawer
src/game/content.js    Lesson 1 (romanized + hidden script, noun variations), demo lessons, variant()
src/game/state.js      Game: market, word SRS, trees (thirst, growth), shadow ladder, quests, income, island plan, simulate()
src/game/dungeon.js    dungeons on Game: source words, live coverage/grade, quest progress, key, chambers
src/game/panel.js      UI: HUD, market (sort/drill/word list/quest board), raid, watering, tree card, lumber camp, lesson book, builds, letters
src/game/dungeonPanel.js  dungeon overview, quests (words, grammar recall, shadowing), the chamber reader
src/game/telugu.js     normalize, tokenize, tutor-style romanize, stem: shared by the game and the ingest tool
src/game/grading.js    coverage and grade bands; sources.js lists the ingested sources
src/game/sources/      generated source modules (do not edit; re-run the ingest tool)
tools/ingest/          ingest.mjs: transcript -> cleaned, analysed, annotated game module + report
sources/<id>/          transcript.txt, meta.json, annotations.json (agent-written), report.md
docs/INGESTION.md      how to ingest a new source
src/world/worldmap.js  the planned map: land, elevation, rivers, biomes, starter town, allocate()
src/world/island.js    raised tiles, chunked LOD meshes, instanced trees, seabed of the future island, coastline
src/world/tiles.js     per-tile geometry: walls, tops, rivers/waterfalls, biome dressing, kinds (square, market, harbour, camp, town, orchard, wild, dungeon)
src/world/flora.js     species trees, palms, paddies, lotus ponds, village houses, temple, stepwell, shrine, small props, animals
src/world/life.js      instanced villagers, nappers and animals
src/world/statue.js    the ten-tier statue and the word mosaic
src/world/town.js      the lumber camp: woodcutter, split-log stacks, storehouse, wheel, wheelbarrow, crabs, windmill
src/engine/            WebGL helpers (instancing), renderer (culling), shaders, water, particles
ui/                    the parchment UI kit reference pages
```

## Notes for agents

- **Content.**
  - Lessons live in `src/game/content.js`: words (`ro`, `te`, `en`) and trees of four sentences.
  - Each tree has `words` and `vars`: noun swaps `[ro, ro2, te, te2, en, en2, gloss]`.
  - `game.importLesson(id)` raises its tiles.
- **Tuning.** `ECON`, `STAGE_POINTS` and `BUILDS` live in `state.js`. The map size is `MAP_R` and the edge radius in `worldmap.js`.
- **Headless.** `new Game({ storage, world: buildWorld() })` runs in Node; `simulate(days)` checks pacing.
- **Sources.** `node tools/ingest/ingest.mjs sources/<id> [--review]`; see [docs/INGESTION.md](docs/INGESTION.md). `game.dungeonInfo(id)` gives coverage, grade and quest progress.
- **Debug handle.** `window.isle` exposes:
  - `game`, `ui` (`open('market' | 'sort' | 'raid' | 'water' | 'tree' | 'shadow' | 'quests' | …, arg)`), `world`, `island`, `life` and `square`;
  - `frame3D('overview' | 'map' | 'square' | …)` and `setTime(h)`.
