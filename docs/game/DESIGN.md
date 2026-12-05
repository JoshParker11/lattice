# Telugu Isle × Lattice — game design log

Living record of the game direction. Started 2026-12-04 after reviewing the
`telugu_isle_2` prototype. Nothing here is implemented yet.

The first build is planned in [VERTICAL_SLICE.md](VERTICAL_SLICE.md).

## Principles (decided)

0. **The game is the app.** All reviews, imports and syncing happen in
   Telugu Isle. The Lattice app was the proof of concept for the study
   mechanics and the Drive sharing. Its engine stays underneath, and the
   prototype's WebGL world and parchment look become the whole UI.

1. **Lattice is the single learning engine.** Words, sentences, SRS, the
   review log and history live in Lattice. The game is a view and reward layer
   on top. It never runs its own scheduler.
2. **The study stays hard.** Production (English or picture → Telugu) is
   tested, sentences have their own SRS, and failure resets intervals as normal.
3. **Never punish knowing something.** You can mark a word Known at any time.
   Seeing the Known total climb is the central motivator.
4. **Progress you can see, every session.** Each session should finish at
   least one visible thing: a quest step, a tree stage, a map reveal.
5. **The journey can be rebuilt from logs.** Lattice's review log plus a short
   quest log are enough to replay the path. Game state that can be derived
   from Lattice is not stored.

## Decisions from the user (2026-12-04)

### Marking words Known
- Allowed any time, from anywhere (mainly the Market).
- It does **not** skip the SRS. The word's cards jump to a long interval
  (about one month, i.e. past Lattice's 21-day "mature" line) and come back for
  review then.
- Marked words count toward the Known total and **do** produce/count in the
  game like any other Known word. No probation, no reduced reward.
- The first review a month later is the natural honesty check. A failure
  lapses normally (interval resets) and the word drops out of Known until it
  matures again.

### Word practice
- **Monster raid stays as is**: recognition (Telugu → English), on the SRS
  cadence.
- **Production is added in the Market**: English → Telugu, ideally
  **picture → Telugu**, so the concept links straight to the Telugu word.
- **The Market is where new words arrive** and get sorted (Known / Learn).
- **Free drill in the Market**: practise any words outside the SRS cadence.
  Free drills are logged but do not move SRS due dates.

### Shadowing
- Stays. It's supplemental pronunciation practice and its rewards are modest.
- It becomes the **source of resources** (see below) instead of an idle
  clicker currency.

### Idle / cookie-clicker economy
- **Leaning towards removing it.** It felt forced and didn't create the pull
  wanted. Progression comes from quests, islands and map reveals instead.

## The world: an archipelago of lessons

### Home island
- Port, and the **big totem** that tracks macro progress (Known word total,
  milestones). Possibly other hub features later (Market? tutor hall?).

### Lesson islands (one per lesson)
- Each lesson is its own island, themed on the lesson's topic ("language
  island"): inhabitants, buildings and decorations reflect the vocabulary.
- Sentence **trees** (one cluster: statement / negative / question / open
  question) are spread across the island, which is larger than the old one.
- Each island has its own **quest set**, for example:
  - Read the stored lesson (from the tutor or another source).
  - Study specific words (sorted in the Market, reviewed, produced).
  - Gather resources (always from shadowing practice).
  - Grow verb trees to some stage. **Not** fully grown: a threshold is enough
    to sail on.
  - Short grammar quests for the lesson's patterns, kept light and fun (one or
    two minutes, not drills).
  - Quests for the **AI voice agent** (speaking tasks).
- Finishing the required quests unlocks sailing to the next island.

### Dungeon islands
- Each dungeon (real-world source with a coverage grade) gets its own island.
- **Preparation quests** come first (words, grammar excerpts, shadowing,
  speaking). Once they're done you can sail there.
- Prep should be the fun centrepiece: a clear quest line towards real content
  you can now understand.

### Sailing and sentence reviews
- Sentences get dedicated SRS reviews (both directions).
- Due sentences show as **markers over their tree** on each island. A review
  session is a voyage around the islands with due markers.
- The map reveals as you go: new islands and new quests are the main
  progression.

### Performance
- Load only the region the player is in. Two regions are loaded only while
  sailing between islands. This keeps the phone budget small.

## Claude's input (2026-12-04)

Agreed with the direction. Notes and suggested defaults:

- **Mark-Known interval:** set the cards to a 30-day interval with a normal
  ease. A later review gives the 30–60-day check almost for free.
- **Known counter:** count "Known" = cards at or past the mature line, so
  marked words count immediately and failed ones drop out visibly. Optionally
  show "confirmed" (passed at least one long review) as a second, quieter
  number.
- **Resources need a real sink tied to progress.** Example: shadowing yields
  timber, rope, sailcloth and so on, which build the dock or ship upgrades
  needed to reach the next island, or repair a building on a lesson island.
  Then shadowing feeds the map instead of a number that loops back into itself.
  Keep a per-sentence daily cap so old sentences don't become a grind.
- **Voyages must not slow reviews.** Fast travel, or an auto-sailed "review
  route", plus a plain list fallback for quick phone sessions. Travel should
  add flavour, not minutes.
- **Daily pull without idle income:** due-review markers on the map, one or
  two small daily quests (for example "produce 5 market words", "chop
  10 reps"), and a quest step finished most sessions. Avoid streak punishment.
- **Unlock thresholds** (starting point, tune later): lesson read; ~80% of
  the lesson's words sorted and seen in production once; every tree at least
  stage 2–3 (a few successful reviews), not mature; one speaking quest done.
- **Picture → Telugu:** procedural art can't draw arbitrary concepts. Options:
  emoji/icon set for concrete nouns, in-game 3D props, or images generated
  once and stored in Drive. English → Telugu is the fallback for abstract
  words and verbs.
- **AI voice agent quests:** role-play with an island inhabitant using the
  lesson's words (buy something at the market, ask for directions), retell
  what you did yesterday (past tense), describe a picture. Pass/fail by
  self-report at first; an agent-returned verdict later.
- **Grammar quests, short and playful:** fix a broken signpost (choose the
  right ending), a villager who speaks in the wrong person and needs
  correcting, the "she" form puzzle, -ku vs -ki doors.
- **Storage:** the game save should only hold quests done, resources,
  unlocks and cosmetic choices. Tree stages and island state are derived from
  Lattice cards. Store in IndexedDB, back up to the Drive `Game/` folder.
- **Romanization:** the game must use Lattice's spelling (th = త, t = ట,
  dh for ద where it matters) and offer Telugu script as an optional layer.
- **Build order:** vertical slice first: home island + Lesson 1 island
  (24 trees from the real workbook) + Market (sort, production, free drill) +
  due markers on trees + 2–3 quests. Then sailing, the second island, dungeons.

## Resources beyond timber (user idea, 2026-12-04, after the slice)

- Make quests more varied than "gather timber" again and again.
- **Tree fruit as resources.** Each tree species gives its own harvest:
  mangoes, bananas, tamarind, jackfruit, coconuts and so on. A quest like
  "gather 50 bananas" means sailing to an island with banana trees and doing
  extra practice (drills or shadowing) on those trees' sentences.
- **Island-specific resources** (for example fish at a harbour island, stone
  at a quarry) so each island's quests feel different.
- All resources still come from practice. Shadowing stays the main source;
  extra drilling on a tree's sentences is a second source.
- Quests that need a mix of resources send you around the map to practise
  older islands' material, which spreads review effort naturally.

## Open questions

- ~~Idle income~~ Decided 2026-12-04: removed in the slice. Timber from shadowing
  builds the docks and boats that open the map.
- Do raids give any reward beyond clearing monsters and quest progress?
- Resource types and what each one builds.
- Exact unlock thresholds per island.
- Where pictures come from for picture → Telugu.
- How the AI voice agent receives a quest and reports back.
- ~~Visual style~~ Decided 2026-12-04: parchment everywhere.
- Does the Market live on the home island or on every lesson island?
  (Slice: on the lesson island.)
- Audio: Azure still to set up; stub buttons until then.

## Prototype review summary (for reference)

Kept from `telugu_isle_2`: rank from longest recall gap; Again and Got it pay
the same; nothing is ever taken away; tutor quest gates top tree stages;
dungeon coverage grading and the ingest pipeline (code counts, agent judges);
noun swaps on sentence cards; procedural, culturally grounded art.

Changed: game-owned SRS and content (move onto Lattice); ungraded sentence
watering (now real sentence SRS); idle log economy (replaced by quests and
islands); romanized-only display with a romanizer that merges retroflex and
dental sounds; placeholder Lesson 1 content; first dungeon source (pick
everyday conversational content, not a history documentary).
