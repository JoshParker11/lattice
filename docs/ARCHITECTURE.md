# Architecture

How Lattice's design maps to the code, and the decisions behind it.

## Three loops

```
 tutor corpus ──► npm run content ──► approved curriculum (content/curriculum/te)
                                             │
        ┌────────────── daily loop (src/io/orchestrator.ts) ───────────────┐
        │ sync hub → import Muse results → pin packet → publish slots →    │
        │ reports → write hub          (launch, focus, 20–60 s timer,      │
        │                               date rollover, after local work)   │
        └──────┬───────────────────────────────────────────▲───────────────┘
               │ packet + prompts                          │ evidence
        desk activities (Learn, Review, Practise, Listen)  │
               │                                           │
        Speaking/CURRENT.json ──► Muse (immediate loop) ──► response.json
```

- **Immediate loop (Muse):** runs the conversation from a frozen, self-contained prompt; adapts
  turn by turn; writes observations only.
- **Daily loop (Lattice):** deterministic. Owns mastery, scheduling, unlocks, rewards and what may
  be taught. No LLM call is needed.
- **Curriculum loop:** today a build script over the tutor's corpus. A content worker that
  drafts future units can plug in later at the same JSON files; see CURRICULUM.md.

## Modules

| Module | Responsibility |
|---|---|
| `core/types.ts` | Data model: items/cards (unchanged), curriculum, evidence, packets, Muse contracts |
| `core/content.ts`, `contentCheck.ts` | Load the curriculum; validate graph, references and scope leaks |
| `core/evidence.ts` | Evidence rules, union-by-id with conflict detection |
| `core/mastery.ts` | Pure reducer: target states, construction ladder, word counts, gates, capabilities, band |
| `core/curriculum.ts` | Current unit, eligibility (`freshEligible`), probe selection |
| `core/packet.ts` | Pinned daily packet, budgets, extensions, work objectives, recommendation, minimum day |
| `core/drills.ts` | Grammar-lab prompt sets, typed-answer checking with error diagnosis |
| `core/speakingV3.ts` | Session request (contract), hash, prompt compiler, response stub |
| `core/museImport.ts` | Strict response validation, evidence mapping, spoken review credit |
| `core/voiceSlots.ts` | Slot provisioning and the `CURRENT.json` discovery manifest |
| `core/reports.ts` | Weekly report and tutor handoff |
| `io/drive.ts` | `DriveAdapter`, and the local folder and in-memory implementations |
| `io/googleDrive.ts`, `io/google.ts` | The Google Drive implementation; Google sign-in (`drive.file`) |
| `io/pickDrive.ts` | Local folder when its server answers, Google Drive otherwise |
| `io/legacy.ts` | One-time carry-over of the earlier version's cards and review log |
| `io/hub.ts` | Language Hub CSV tabs and merge rules |
| `io/orchestrator.ts` | The single-flight daily loop; import, publish, poll |
| `state/store.ts` | IndexedDB store; every learning mutation is one atomic state change |

Everything in `core/` is pure: state, content and a clock in, results out. Random choices are
seeded by packet/session ID, so a reload never changes the day's material.

## Definitions the engine uses

**Evidence** (`Evidence`): one observation of one target (headword or grammar cell) with skill
(recognition, production, transfer, interaction), modality (text, audio, speech), outcome,
assistance (none → repeat → rephrase → choice → cue → model), novelty, confidence, source and
trust (`planned` probe, Muse's own `dynamic` prompt, or `self`-graded). Only the first attempt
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
clips and shadowing set. A gate passed early with light review adds the next unit as revision 2
(at most two gated units a day) as an optional **bonus**: `packet.bonus` lists its teaching,
cards and clips, the day's own objectives stay as they were, and bonus objectives are never
required. Skipped, the unit is simply the next day's. A replan (time budget) keeps the day's own
units and re-derives the bonus. Missed days are never caught up.

## Muse protocol

1. The loop provisions slots: 3 for today (1 daily-guided, 2 flexible; 1–6 configurable), one
   more each time all are used, plus a maintenance slot for tomorrow (familiar language only).
2. Each slot gets a frozen `speaking-request/3` contract with unique planned probes (held-out
   checks are never reused across slots or already-answered prompts), sampled due flashcards bound
   to their exact card revision, and its SHA-256 hash.
3. Files are written in order: `prompt.md` (pinned rules + everything Muse needs), then
   `response.json` **create-only**, then `CURRENT.json`. A missing file is republished only for
   unused slots.
4. Results are polled on launch, focus, a 20 s timer on Speak (60 s elsewhere), and on demand.
   Validation is strict (identity, hash, enums, bounds, quotes required for graded observations).
   Novelty comes from the frozen plan; Muse's own prompts are dynamic (lower trust). A receipt
   with the response digest makes re-imports no-ops; a result edited after import is flagged and
   ignored. Stale slots (earlier study date) still import evidence, but no teaching and no review
   credit.
5. Spoken review credit (Settings: off / ask me / automatic): a due card asked as a planned probe,
   answered first time, unaided, with clear audio, on the same card revision earns one Good review,
   once per due revision. Missed answers leave the card due; nothing ever applies Again.

## Sync (Language Hub)

Cards: latest review wins (unchanged). Evidence, events, logs, receipts, credits: union by ID;
same ID with a different payload is a conflict shown in Settings, never an overwrite. The earliest
introduction wins. Packets: one canonical packet per (date, revision), the earliest. Slot status
never moves backwards. A lock file prevents two windows publishing at once.

## Decisions and deviations

- **Single repo, fresh app.** The 3D game, islands, prototype and old quest line are gone; corpus
  item IDs and the SM-2 scheduler are unchanged, so the earlier version's cards and review log
  carry over by ID (`io/legacy.ts`). The earlier version is kept as the `v1-before-muse` tag.
- **Self-graded evidence** (flashcards, "I said it aloud") counts toward word metrics but never
  toward a unit gate. A card's very first answer is exposure, not evidence.
- **Meaning checks during teaching** are recorded with assistance `model`: practice, not recall.
- **Paths instead of folder renames.** Slot folders keep their names; status lives in the hub and
  the manifest (renaming folders would be cosmetic).
- **The browser is the only writer.** There is no always-on worker; the maintenance
  slot covers a day the app isn't opened. An always-on worker is described in
  GOOGLE_DRIVE.md as a later option.
- **Thresholds are heuristics** (gate sizes, 0.35/0.5 load ratios, ladder steps); they are constants in `core/` and should be tuned from real use.

## Tests (`npm test`)

| Case | Test |
|---|---|
| Zero state, fresh bypass, due isolation, missed days, backlog, same-day speed, blocked branch | `core/engine.test.ts` › planning |
| Assisted recall, corrected error, listening, ASR, partial mastery, out-of-order, milestone lapse, ladder, lexeme counts | `core/engine.test.ts` › mastery |
| Session contract, malformed/mismatched results, paste, novelty, dynamic trust, spoken credit, stale, digest | `core/muse.test.ts` |
| Answer checking and error tags | `core/muse.test.ts` › answer checking |
| Cold start, reopening, results imported once, changed results, offline, slot top-up, missing files | `io/loop.test.ts` › the daily loop |
| Two-device merge, duplicate import, credit precedence | `io/loop.test.ts` › hub merge |
| Path escape, create-only stubs, locks | `server/localDrive.test.ts` |
| Google Drive: tags, renames, adopted folders, create-only across devices, locks, the loop end to end | `io/googleDrive.test.ts` |
| Carrying over the earlier version's progress | `io/legacy.test.ts` |
