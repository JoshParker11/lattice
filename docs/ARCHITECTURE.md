# Architecture

How Lattice's design maps to the code, and the decisions behind it.

## Three loops

```
 tutor corpus ──► npm run content ──► approved curriculum (content/curriculum/te)
                                             │
        ┌────────────── daily loop (src/io/orchestrator.ts) ───────────────┐
        │ sync hub → pin packet → reports → write hub                      │
        │                  (launch, focus, 60 s timer, date rollover,      │
        │                   after local work)                              │
        └──────┬───────────────────────────────────────────▲───────────────┘
               │ packet                                    │ evidence
        activities (Learn, Review, Practise, Listen, Speak) ┘
```

- **Immediate loop (activities):** each screen works from the pinned packet and records
  evidence as you go.
- **Daily loop (Lattice):** deterministic. Owns mastery, scheduling, unlocks, rewards and what may
  be taught. No LLM call is needed.
- **Curriculum loop:** today a build script over the tutor's corpus. A content worker that
  drafts future units can plug in later at the same JSON files; see CURRICULUM.md.

## Modules

| Module | Responsibility |
|---|---|
| `core/types.ts` | Data model: items/cards (unchanged), curriculum, evidence, packets (Muse types kept only to read old data) |
| `core/content.ts`, `contentCheck.ts` | Load the curriculum; validate graph, references and scope leaks |
| `core/evidence.ts` | Evidence rules, union-by-id with conflict detection |
| `core/mastery.ts` | Pure reducer: target states, construction ladder, word counts, gates, capabilities, band |
| `core/curriculum.ts` | Current unit, eligibility (`freshEligible`), probe selection |
| `core/packet.ts` | Pinned daily packet, budgets, extensions, work objectives, recommendation, minimum day |
| `core/drills.ts` | Grammar-lab prompt sets, typed-answer checking with error diagnosis, which alternative an answer chose |
| `core/interleave.ts` | Mixed practice: eligibility, readiness, confusion profile, ranking, rounds, the day's mixing plan |
| `core/speaking.ts` | Speaking sessions: warm-up, say it, role-play, your turn; self-marked evidence |
| `core/tutorBrief.ts` | The copyable brief for practising with an outside AI tutor |
| `core/reports.ts` | Weekly report and tutor handoff |
| `core/exitTest.ts` | The baseline exit test: drawing a test from the pool with a seed (avoiding earlier items), timing and scoring answers, the summary |
| `io/drive.ts` | `DriveAdapter`, and the local folder and in-memory implementations |
| `io/googleDrive.ts`, `io/google.ts` | The Google Drive implementation; Google sign-in (`drive.file`) |
| `io/pickDrive.ts` | Local folder when its server answers, Google Drive otherwise |
| `io/legacy.ts` | One-time carry-over of the earlier version's cards and review log |
| `io/hub.ts` | Language Hub CSV tabs and merge rules |
| `io/orchestrator.ts` | The single-flight daily loop: sync, plan, reports |
| `state/store.ts` | IndexedDB store; every learning mutation is one atomic state change |

Everything in `core/` is pure: state, content and a clock in, results out. Random choices are
seeded by packet/session ID, so a reload never changes the day's material.

## Definitions the engine uses

**Evidence** (`Evidence`): one observation of one target (headword or grammar cell) with skill
(recognition, production, transfer, interaction), modality (text, audio, speech), outcome,
assistance (none → repeat → rephrase → choice → cue → model), novelty, confidence, source and
trust (`planned` probe, `dynamic` prompt, or `self`-graded). Only the first attempt
per (session, prompt, target, skill) is scored; later attempts are practice. IDs are stable
(`session:observation:target`), so re-imports are no-ops.

**Levels** per target and skill: unseen → introduced → developing (one independent success) →
usable (2+ independent successes on different prompts, latest clear attempt right, ≥75% of the
last five) → stable (usable, plus independent successes ≥24 h and ≥7 d after introduction on two
days, one a new sentence). **Fragile**: was usable, latest clear independent attempt failed.
Unclear audio (`unknown` / low confidence) never moves anything.

**Words**: met (introduced) → recognized (unaided recognition in 2 sessions, latest not wrong) →
can use (plus unaided production in 2 sessions) → retained (plus an unaided success ≥7 days after
introduction, not fragile). Morphemes and loanwords never count; chunks count as phrases.

**Unit gate** (default): last 5 independent recognition trials ≥4 right; last 5 production ≥4
right across ≥2 prompt shapes; last 3 new-sentence trials ≥2 right, including a planned one;
every mandatory cell has its own success, no unresolved latest error, and a contrast or transfer
check. Passing is permanent (provisional unlock); a delayed check ≥20 h later confirms it. A failed
delayed check marks cells for repair but keeps the unlock. A cell failing in 3 sessions blocks only
its unit; the planner moves to an independent branch.

**Construction ladder**: same session → 1 → 3 → 7 → 14 → 30 days; one step per (target, session)
from its first valid attempt; unaided success advances, unaided failure resets to tomorrow,
assisted or unclear attempts keep the interval.

**Packet**: created once per study date (learner's time zone) and reused on every reload. It
contains the units, new cards (≤6 words or chunks; halved when review >35% of the budget or
>20% recent misses; none above 50%), teaching scope, due constructions, repair targets, input
clips and shadowing set. Sentences are never cards (`SENTENCE_FLASHCARDS = false` in
`core/packet.ts`): each unit's sentences show on its Learn page as models and come back as
practice prompts, dialogues, shadowing and speaking turns. Old sentence cards keep their history
but are no longer scheduled. A gate passed early adds the next unit as a new revision, an optional
**bonus**, with no daily limit: pass the bonus unit and the one after it opens too.
`packet.bonus` lists every unit opened that way and its teaching, cards and clips; Today shows
the newest one. The day's own objectives stay as they were. A bonus unit adds only what is new
about it (learn, its words, listening, its check): its drills join the day's mixed practice
rounds and the speaking session includes it, so there is one practice and one speaking task a
day. From the third new unit in a day (`MANY_UNITS_A_DAY`) the bonus note suggests stopping; it
is never a limit. Bonus objectives are never required. Skipped, the unit is simply the next
day's. A replan (time budget) keeps the day's own units and re-derives the bonus chain. Missed
days are never caught up.

**Flashcards** (`core/srs.ts`): SM-2 with learning steps of 1 and 10 minutes (two correct recalls
on a card's first day; relearning 10 minutes). A session's queue is shuffled with a seed (the
date, direction and mode, so a reload keeps it) and the two sides of a word are kept at least
`SIBLING_GAP` (8) cards apart, or as far apart as a short queue allows (`orderQueue`,
`spaceSiblings`). A missed card returns after 5 others, one still in its learning steps after
max(8, half the rest), never next to its other side (`insertSpaced`). A sync that hands back the
same plan doesn't restart the queue; a different `packetId` (replan, bonus) does.

**Answer checking** (`core/drills.ts`): spelling of romanized Telugu doesn't count. Before
judging, each typed word that is not a real word in the curriculum is read as the nearest real
word within a small edit distance (0 for 1–3 letters, 1 for 4–6, 2 for longer), preferring the
words the prompt expects; the feedback says how it was read. A typed word that is itself a real
word is never changed, so vellaanu (I went) vs vellanu (I won't go), thinnaanu vs thinanu and
person endings stay real errors.

## Mixed practice (interleaving)

Practice mixes related forms so that answering means choosing the form, not only producing one the
prompt already named. `content/curriculum/te/contrasts.json` lists the choices (time, person, you
vs you-respectful, ledu / kaadhu / vaddhu, -lo vs -ki, …), each alternative with the targets it
needs. `practice.json` describes every prompt: everything it needs taught (prompt, given line and
Telugu options, not only the scored targets), its features, which alternative it shows for each
choice, what each option would be, whether the prompt names the change (`cued`), and its
normalized sentence (`signature`). Both are generated; a new lesson adds alternatives through
content alone.

Per alternative and skill (recognition and production separately), the stage is a scheduling
policy, never a gate:

| Stage | When | What practice does |
|---|---|---|
| targeted | taught, not yet acquired | drills it on its own with familiar words |
| contrast | acquired: 4 of the last 5 different sentences right, unaided | mixes it with one acquired rival, a matched pair first |
| mixed | choosing is reliable: 80% of the last 10 different uncued answers in mixed rounds, with 3+ tries and 2+ right for each alternative | mixes it widely with older material |

A round of 10 after acquisition: 2 targeted, 4 two-way contrast, 2 earlier material, 2 words;
before it, the new forms take the round. Contrasts are ranked by
`.35 weakness + .25 due + .20 today's focus + .15 neglect + .05 usefulness`, at most two per
round. After the matched pair the order is unpredictable, with no more than two in a row on one
alternative. A miss brings back a different eligible sentence (at most two per round). Rounds
resume after leaving the page (this tab). Maintenance days mix only familiar forms. Settings can
turn mixing off; practice then works as before.

Only taught material is eligible, from units you have reached, and never a held-out sentence.
Before answering, the prompt doesn't show which form is tested; afterwards, a mix-up shows what
was chosen and how to tell the two apart.

Each answer records an `attemptId`, the round's context (`ctx`), and, on its first row only,
`diag`: for each choice the prompt belongs to, the alternative expected and the one the answer
showed. An answer that doesn't show it (a dropped subject with -aaru: you-respectful or they)
is `unknown`, never a guessed mix-up. The **confusion profile** is a projection of these, never
stored, with error rates smoothed as (wrong + 1) / (tries + 2). Hinted and self-marked answers
never count.

The whole message and each target are scored separately: a missing word that carries meaning
makes the message partial while the grammar row stays right, and a wrong place with the right
tense keeps the tense right. For rows with an `attemptId`, gate windows count answers, not rows
(one answer scoring two cells is one try), and a sentence stops counting as new once answered,
studied on a card, or seen before. Older rows keep their recorded meaning, so no unit re-locks.

The packet pins the day's plan (`interleave`: policy revision, contrasts, focus targets, seed,
minutes, reason); older packets without it still work. Speaking adds a mixed pair once two
alternatives come without help; the tutor brief asks for mixing by meaning, not grammar names,
and lists frequent mix-ups; the weekly report and tutor handoff list them too; Progress shows each
choice's stage.

## Speaking sessions

`core/speaking.ts` builds a session from the packet's units (a bonus unit included) and a little
review from earlier units, weak spots first: two warm-up lines to repeat (not marked), about six
practice-tier sentences to say (held-out checks are never used), the unit's dialogue as a
role-play (the part you play alternates between sessions), and two questions to answer. Prompts
already said in earlier sessions are chosen last. Each marked turn records `self`-trust speech
evidence (source `speak`) for its targets; the session's end records a `spoke` event, which ticks
the day's speaking task (there is no separate bonus speaking task). Earlier Muse
data stays readable in the hub; nothing new is written to `Speaking/`.

## Sync (Language Hub)

Cards: latest review wins (unchanged). Evidence, events, logs (and old Muse receipts and credits): union by ID;
same ID with a different payload is a conflict shown in Settings, never an overwrite. The earliest
introduction wins. Packets: one canonical packet per (date, revision), the earliest. A lock file
prevents two windows writing at once.

## Decisions and deviations

- **Single repo, fresh app.** The 3D game, islands, prototype and old quest line are gone; corpus
  item IDs and the SM-2 scheduler are unchanged (except the shorter learning steps), so the
  earlier version's cards and review log carry over by ID (`io/legacy.ts`). The earlier version
  is kept as the `v1-before-muse` tag.
- **Words on cards, sentences in use.** Cards are for words and chunks; sentences are met new in
  practice, listening and speaking. The reasoning, sources and every tunable are in
  [METHODOLOGY.md](METHODOLOGY.md).
- **Self-graded evidence** (flashcards, "I said it aloud") counts toward word metrics but never
  toward a unit gate. A card's very first answer is exposure, not evidence.
- **Meaning checks during teaching** are recorded with assistance `model`: practice, not recall.
- **Speaking is in the app, not an outside voice agent.** Keeping an external tutor on a lesson
  plan through shared files proved unreliable; cue → say → reveal → self-mark is dependable and
  fast. Free conversation with any AI tutor stays available through a copyable brief.
- **The browser is the only writer.** There is no always-on worker. An always-on worker is described in
  GOOGLE_DRIVE.md as a later option.
- **Thresholds are heuristics** (gate sizes, 0.35/0.5 load ratios, ladder steps, mixing readiness and weights in `core/interleave.ts`); they are constants in `core/` and should be tuned from real use.

## Tests (`npm test`)

| Case | Test |
|---|---|
| Zero state, fresh bypass, due isolation, missed days, backlog, same-day speed, blocked branch | `core/engine.test.ts` › planning |
| Assisted recall, corrected error, listening, ASR, partial mastery, out-of-order, milestone lapse, ladder, lexeme counts | `core/engine.test.ts` › mastery |
| Speaking sessions: parts, role alternation, fresh prompts, self-marked evidence, daily and bonus tasks | `core/speaking.test.ts` |
| Answer checking and error tags, forgiving romanization | `core/drills.test.ts` |
| Flashcard learning steps, shuffled review order, sibling spacing, requeue | `core/srs.test.ts` |
| Mixed practice: eligibility, readiness, diagnostics, ambiguity, answer counting, novelty, rounds, retests, maintenance, sync, speaking | `core/interleave.test.ts` |
| Cold start, reopening, offline, planning from synced data, lock retry | `io/loop.test.ts` › the daily loop |
| Two-device merge | `io/loop.test.ts` › hub merge |
| Path escape, create-only stubs, locks | `server/localDrive.test.ts` |
| Google Drive: tags, renames, adopted folders, create-only across devices, locks, the loop end to end | `io/googleDrive.test.ts` |
| Carrying over the earlier version's progress | `io/legacy.test.ts` |
