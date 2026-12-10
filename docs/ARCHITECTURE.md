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
| `core/drills.ts` | Grammar-lab prompt sets, typed-answer checking with error diagnosis |
| `core/speaking.ts` | Speaking sessions: warm-up, say it, role-play, your turn; self-marked evidence |
| `core/tutorBrief.ts` | The copyable brief for practising with an outside AI tutor |
| `core/reports.ts` | Weekly report and tutor handoff |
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
contains the units, new cards (≤6 lexical, ≤4 sentences; halved when review >35% of the budget or
>20% recent misses; none above 50%), teaching scope, due constructions, repair targets, input
clips and shadowing set. A gate passed early adds the next unit as a new revision, an optional
**bonus**, with no daily limit: pass the bonus unit and the one after it opens too.
`packet.bonus` lists every unit opened that way and its teaching, cards and clips; Today shows
the newest one. The day's own objectives stay as they were, and bonus objectives are never
required. Skipped, the unit is simply the next day's. A replan (time budget) keeps the day's own
units and re-derives the bonus chain. Missed days are never caught up.

## Speaking sessions

`core/speaking.ts` builds a session from the packet's units (a bonus unit included) and a little
review from earlier units, weak spots first: two warm-up lines to repeat (not marked), about six
practice-tier sentences to say (held-out checks are never used), the unit's dialogue as a
role-play (the part you play alternates between sessions), and two questions to answer. Prompts
already said in earlier sessions are chosen last. Each marked turn records `self`-trust speech
evidence (source `speak`) for its targets; the session's end records a `spoke` event, which ticks
the day's speaking task (and the bonus one when the session covered the bonus unit). Earlier Muse
data stays readable in the hub; nothing new is written to `Speaking/`.

## Sync (Language Hub)

Cards: latest review wins (unchanged). Evidence, events, logs (and old Muse receipts and credits): union by ID;
same ID with a different payload is a conflict shown in Settings, never an overwrite. The earliest
introduction wins. Packets: one canonical packet per (date, revision), the earliest. A lock file
prevents two windows writing at once.

## Decisions and deviations

- **Single repo, fresh app.** The 3D game, islands, prototype and old quest line are gone; corpus
  item IDs and the SM-2 scheduler are unchanged, so the earlier version's cards and review log
  carry over by ID (`io/legacy.ts`). The earlier version is kept as the `v1-before-muse` tag.
- **Self-graded evidence** (flashcards, "I said it aloud") counts toward word metrics but never
  toward a unit gate. A card's very first answer is exposure, not evidence.
- **Meaning checks during teaching** are recorded with assistance `model`: practice, not recall.
- **Speaking is in the app, not an outside voice agent.** Keeping an external tutor on a lesson
  plan through shared files proved unreliable; cue → say → reveal → self-mark is dependable and
  fast. Free conversation with any AI tutor stays available through a copyable brief.
- **The browser is the only writer.** There is no always-on worker. An always-on worker is described in
  GOOGLE_DRIVE.md as a later option.
- **Thresholds are heuristics** (gate sizes, 0.35/0.5 load ratios, ladder steps); they are constants in `core/` and should be tuned from real use.

## Tests (`npm test`)

| Case | Test |
|---|---|
| Zero state, fresh bypass, due isolation, missed days, backlog, same-day speed, blocked branch | `core/engine.test.ts` › planning |
| Assisted recall, corrected error, listening, ASR, partial mastery, out-of-order, milestone lapse, ladder, lexeme counts | `core/engine.test.ts` › mastery |
| Speaking sessions: parts, role alternation, fresh prompts, self-marked evidence, daily and bonus tasks | `core/speaking.test.ts` |
| Answer checking and error tags | `core/drills.test.ts` |
| Cold start, reopening, offline, planning from synced data, lock retry | `io/loop.test.ts` › the daily loop |
| Two-device merge | `io/loop.test.ts` › hub merge |
| Path escape, create-only stubs, locks | `server/localDrive.test.ts` |
| Google Drive: tags, renames, adopted folders, create-only across devices, locks, the loop end to end | `io/googleDrive.test.ts` |
| Carrying over the earlier version's progress | `io/legacy.test.ts` |
