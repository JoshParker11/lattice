# Source goals: reading a private book in Lattice

Status: **architecture, agreed before implementation.** Nothing below exists in code yet.

A *source goal* is a long text the learner wants to read (initially one translated novel). It has two jobs:
a reading-readiness estimate shown next to the vocabulary counts on Today, and a small, bounded nudge on
what the existing engine teaches and practises. It is never a second course, a second deck, or a second
mastery model. Lattice works exactly as before when no source is imported.

This document is public. It names no book, translator, tutor or person, and the repository never contains
source text, translations, alignments, annotations that quote text, packages or learner data.

---

## 1. Three systems

| System | Owner | Lives in | Produces |
|---|---|---|---|
| **Translation** | the translator (a separate AI conversation, with the user approving) | outside this repo | one *chapter bundle* per chapter (§3) |
| **Corpus preparation** | `npm run corpus` (this repo's code, run locally) | code: `tools/corpus/`; data: `local-data/corpus/` (git-ignored) | a versioned *corpus package* (§6) + reports + review queues |
| **Lattice app** | this repo | `src/core/source/`, `src/io/sourceStore.ts`, UI views | imports the package, projects readiness from existing mastery, steers within existing rules |

Adding or correcting a chapter is: drop the bundle in → `corpus register` → `corpus analyze` → resolve the
review queue → `corpus build` → import the file in Settings. No app code changes, no deploy.

---

## 2. Private workspace layout

```text
local-data/corpus/                       # git-ignored (whole local-data/)
  sources/<goal>/
    english/<original>.txt               # pinned by SHA-256; never modified
    reference/<version>/                 # translator baseline, glossary, manifest (as supplied)
    chapters/chNN/                       # chapter bundles exactly as delivered (one folder per chapter)
    notes/                               # inventory, spec copies, snapshots
  work/<goal>/
    registry.json                        # chapter → bundle file hashes, translationRevision, status
    annotation/                          # the human/AI-reviewed decisions (small, diffable JSON)
      aliases.json                       # spelling variants inside the corpus → one corpus spelling
      bridge.json                        # corpus spelling → curriculum form/lexeme spelling
      lexicon.json                       # surface form → analysis (lexeme, sense, cells, constructions)
      contexts.json                      # per-token overrides for ambiguous occurrences
      entities.json                      # names / invented terms / loanwords and their status
      senses.json                        # extra senses of curriculum lexemes, candidates
      critical.json                      # constructions that block independent reading when unknown
    cache/chNN.<textHash>.json           # tokenization + resolved analyses (reused when unchanged)
    review/                              # generated queues, ranked by frequency × downstream gain
    reports/                             # QA, frequency, recurrence, per-chapter new items, backlog
  packages/<goal>/
    <goal>-<packageRevision>.lattice-source.json
```

`work/` and `packages/` are regenerated; `annotation/` is the only hand-maintained state and is what makes
chapter additions cheap: every decision made for chapter 1 applies automatically to chapter 30.

---

## 3. Chapter bundle contract (translation → corpus)

One folder per chapter, matching what the translator already produces:

| File | Required | Use |
|---|---|---|
| `*_Chapter_N[N]_Romanized_Telugu.md` | yes | canonical reading text (keeps emphasis); header = title, credit, `## Chapter …` |
| `*_Chapter_N[N]_Romanized_Telugu.txt` | yes | parity check only (bodies must match after stripping emphasis) |
| `*_Chapter_N[N]_Alignment.json` | yes | `paragraphs: [{paragraph, source_nonempty_line_indices[], kind?}]`; optional metadata (hash, physical lines, body start) |
| `Chapter_NN_Translation_Handoff.md` | yes | review status, transcription decisions, glossary proposals; parsed only for status keywords |

Both `Chapter_1` and `Chapter_01` filenames are accepted. Older alignments with less metadata (no hash, no
boundaries) are accepted; the compiler derives boundaries from the pinned English source.

**Structural gate (`corpus register`)**: English hash matches the pin; chapter boundary = heading through
the line before the next heading (headings vary: `- CHAPTER TWENTY-` has no trailing dash); every body
source index covered exactly once, in order; paragraph numbers 1..n contiguous; md/txt body parity; UTF-8;
curly-quote pairing; no empty or duplicated blocks; the glossary's `qa.forbidden_variant_patterns`
reported. These are the same checks as the translator's own QA script, so a bundle that passes there
passes here. Older bundles are accepted with warnings: headers laid out differently, alignments without
boundary metadata, and spellings from before the current glossary (absorbed by `aliases.json`). Failures reject the bundle and leave the previous revision of that chapter in place.

**Revisions.** `translationRevision` = SHA-256 of the normalized md body. A corrected chapter is a new
bundle; the old one is retained under `registry.json` history. The translator's review status
(`draft`, `ai-reviewed`, `native-reviewed`) is recorded per chapter and shown, never inferred.

---

## 4. Analysis model: mapping onto the existing knowledge model

The curriculum stays the authority for IDs. Mastery today is tracked per **target**: lexeme IDs
(`te.lex.*`, words and chunks) and cell IDs (one testable piece of a construction: *past, I*; *to a
place*; *isn't happening now*). Every corpus dependency is either one of those IDs or an explicit
**candidate**.

### 4.1 Token analysis

```ts
type TokenKind = 'language' | 'entity' | 'loan' | 'disfluency' | 'number'
type Resolution = 'approved' | 'validated-rule' | 'candidate' | 'unresolved'

interface TokenAnalysis {           // stored once per (surface key, context override) in the package
  kind: TokenKind
  lexemes: string[]                 // curriculum lexeme IDs, or cand.lex.* candidates
  sense?: string                    // `${lexemeId}#${n}`; absent = the curriculum's taught sense
  form?: string                     // exact curriculum form key, when the surface is a known form
  cells: string[]                   // required cells (inflection and grammar), or cand.cell.* candidates
  resolution: Resolution
  provenance: string                // 'curriculum' | 'rule:<id>' | 'review:<file>@<date>' | 'ai:<batch>'
  alternatives?: TokenAnalysis[]    // unresolved ambiguity: kept, never guessed
}
```

- **Lexical (L)** depends on `lexemes` (+ `sense`). **Form/grammar (F·G)** depends on `cells`. The current
  engine has no separate "form" and "construction" mastery; cells are both, so the spec's F and G are
  computed over the one `cells` list. Constructions that exist only as candidates block contextual credit.
- **Senses.** The curriculum has no sense registry. A lexeme ID alone means *the sense the curriculum
  teaches*. A different sense in context is annotated `sense: te.lex.x#2`; it is satisfied only by an
  explicit future mapping, never by knowing the lexeme. No new curriculum types are needed for this.
- **Candidates** (`cand.lex.*`, `cand.cell.*`, `cand.sense.*`) carry gloss, examples, frequency and
  provenance in the package's candidate table. They never become curriculum; they feed the authoring
  backlog (§8.3). When a future lesson adds the real ID, one line in `annotation/` remaps the candidate.
- **Entities** (names, places, invented terms) are reference-only and excluded from the language
  denominator. The translation baseline writes case particles separately after English names
  (`Ravi ki`), so the particle is its own language token with its own cell; the name stays excluded.
  A name with an attached Telugu suffix is a language token whose lexical dependency is the entity
  (auto-satisfied) plus the case cell.
- **Loanwords** (`jeans`, `television`) count in the denominator and are not known by default. The user
  can confirm familiar loans in one list; confirmed loans give lexical credit, reported separately as
  "familiar English" in the breakdown.
- **Disfluency fragments** (stutters such as `che-` before a full word) are excluded from the language
  denominator and listed in the raw count. Numbers are entities.

### 4.2 Resolution order (deterministic, no LLM at run time)

1. Normalize: Unicode NFC, lowercase key, curly/straight apostrophe unify; raw spans kept for display.
2. `aliases.json`: corpus-internal variants (`tondara`/`thondara`, `gudlagubalu`/`gudlaguubalu`) → one
   corpus spelling. Vowel length and consonant distinctions are never collapsed by rule, only by an
   explicit reviewed alias (`velladu` "won't go" ≠ `vellaadu` "went").
3. `bridge.json`: corpus spelling → curriculum spelling where the two conventions differ (the tutor's
   material writes `chu-`, `athanu`, `kadha`, `kaadhu`; the translation writes `choo-`, `atanu`, `kadaa`,
   `kaadu`). Reviewed entries only; no fuzzy matching.
4. Exact curriculum form (`cur.forms`, lexeme forms): `approved`, `provenance: curriculum`.
5. `lexicon.json` entries and `contexts.json` overrides: `approved`.
6. Morphology rules (`rule:<id>`): stem table × ending table generate analyses only for stems/endings that
   are themselves approved; output is `validated-rule`. Rules are versioned and every rule has tests.
7. Anything else: `unresolved`, queued for review with its frequency, chapter spread and contexts.

AI-assisted annotation happens **outside** the compiler: `corpus review` writes a batch file of the
highest-value unresolved forms with short contexts; an external AI conversation (or the user) returns
decisions in the same JSON shape; `corpus apply` merges them with provenance `ai:<batch>`. AI output is
never marked native-approved. Only `approved` and `validated-rule` analyses count toward coverage.

### 4.3 Spans and critical constructions

Multi-token constructions (reported speech with `ani`, compound predicates, conditional pairs) are
`DependencySpan { tokens, cells, critical }`. Their cells are projected onto every covered token once.
`critical.json` lists constructions whose ignorance blocks independent reading (negation, question,
conditional, reported-speech scope); a passage with an unknown critical span is never "independent-ready",
however high its token coverage.

---

## 5. Metrics

Let `T` = eligible running language tokens in the scope (book-so-far, chapter or passage): `language`
and `loan` tokens, including unresolved ones. Entities, disfluencies, numbers and punctuation are excluded.

For each token *i*:

- `L_i` = every lexeme (and sense) is **established for recognition**, or a confirmed familiar loan.
- `FG_i` = every cell is established for recognition, **or** the exact form is established (an exact
  form the learner recognizes counts for that form only, never for its family).
- `R_i` = the analysis is `approved` / `validated-rule` and has no candidate dependency.
- `C_i = L_i · FG_i · R_i`.

```text
lexical coverage    = Σ L_i / T          (unresolved lexemes give no credit)
contextual coverage = Σ C_i / T          ← the headline number
unresolved share    = count(R_i = 0) / T (shown separately: unknown analysis ≠ unknown word)
analysis ceiling    = contextual coverage if every unresolved token were known (an optimistic bound)
```

**Established for recognition** uses existing selectors only:

| Target | Established when |
|---|---|
| lexeme / chunk | in `mastery.words.recognized` / `mastery.phrases.recognized` |
| exact form | in `mastery.forms.recognized` |
| cell | `targets[id].rec.level` is `usable` or `stable`, and not `fragile` |

So exposure, teaching, assisted answers and importing a package never count. If recognition becomes
fragile, coverage goes down. Evidence does not yet separate reading from listening, so the card is
labelled *estimated (modality not verified)* until it does. `T = 0` shows "unavailable", never 100%.

**Four separate measures** (never merged):

1. *Lexical coverage* and 2. *Contextual coverage*, as above, for the book-so-far and each chapter.
3. *Verified reading*: passages read independently and passing their comprehension checks (§9.3).
4. *Corpus completion*: chapters translated / analysed / imported out of the book's total, with each
   chapter's review status.

**Partial corpus.** The denominator is the imported chapters only, always labelled "Chapters 1–5 of N".
It never grows because the learner opened a chapter, only because a new package was imported.

**History without stored percentages.** Mastery is a pure function of evidence as of a time, so the
progress line is recomputed for the *current* package at weekly points. When a new package arrives, the
app computes the coverage of the old and new package with today's mastery and records the difference as
"corpus changed" (new chapters, better analysis), separate from learning gains.

---

## 6. Corpus package

```ts
interface SourcePackage {
  format: 'lattice-source/1'
  goal: { id: string; title: string; lang: 'te'; totalChapters: number; chapterTitles: string[] }
  revisions: {
    package: string           // hash of everything below
    compiler: string          // tools/corpus version
    tokenizer: 'tok-1'
    scoring: 'cov-1'
    annotation: string        // hash of annotation/*.json
    curriculum: string        // curriculum revision the mappings were checked against
    source: string            // English source SHA-256 (provenance only)
  }
  chapters: {
    id: string                // 'ch01'
    status: 'imported'        // chapters not present are listed in goal.chapterTitles only
    translationRevision: string
    review: 'draft' | 'ai-reviewed' | 'native-reviewed'
    paragraphs: { n: number; src: number[]; mode: 'dialogue' | 'narration' | 'mixed'; text: string; emphasis?: [number, number][] }[]
  }[]
  analyses: TokenAnalysis[]   // deduplicated, referenced by index
  tokens: Record<string, { p: number; s: number; e: number; a: number }[]>  // per chapter: paragraph, span, analysis index
  spans: DependencySpan[]
  groups: { cells: string[]; lexemes: string[]; resolved: boolean; kind: TokenKind; byChapter: Record<string, number> }[]
  passages: { id: string; chapter: string; paragraphs: [number, number]; tokens: number; questions?: PassageCheck[] }[]
  candidates: Record<string, { gloss: string; kind: string; count: number; chapters: number; examples: string[] }>
  practice?: PracticeAsset[]  // original micro-input; never counted in coverage
}
```

- **Passage IDs** are anchored to the immutable English source (`ch04.s057` = first source line), so they
  survive translation corrections; if a correction regroups paragraphs, the package lists lineage.
- **Groups** (identical dependency sets with per-chapter counts) are what Today evaluates: one pass over
  a few thousand groups, no tokens touched. The reader uses `tokens`/`spans` for one passage at a time.
- The package carries the private text (the reader needs it), so it is only ever stored on the user's
  devices and in their own Drive folder, never in the build.

---

## 7. Import, storage and sync

- **Import**: Settings → *Reading goal* → choose file. Parse → check `format`, `revisions.package` hash
  matches content, every chapter/paragraph/passage ID unique and non-empty, every dependency ID is a
  current curriculum target or a listed candidate (unknown IDs become unresolved with a warning, not an
  error), and the curriculum revision (older is fine; IDs are stable). Errors are listed; nothing changes.
- **Atomic activation**: write `source:<goal>:pkg:<rev>` to IndexedDB, then a single write of the
  `source:<goal>:active` pointer. The previous package stays until the next successful import.
- **No evidence** is created by importing. Coverage is a read-only projection.
- **Sync**: reading progress (passages read, assistance, verification) is ordinary `LearningEvent`s, so
  it syncs through the existing hub. The package itself syncs as an app-created file in the user's
  Lattice folder (the existing `drive.file` scope covers files the app creates; files the translator
  creates elsewhere are not assumed reachable). Text is never written to Sheets, logs or reports.
- **Settings**: book goal on/off, which goal is active, familiar loans list, steering on/off.

---

## 8. Curriculum steering: bounded, subordinate

The engine's new material comes from tutor-authored units, in order, with prerequisites, gates, review
load, repair and interleaving readiness deciding the day. The source never adds targets, never opens a
unit, never bypasses a gate, and never adds a daily activity. It acts only where the engine already has
a free choice among eligible things:

### 8.1 Marginal gain (computed in the app, per learner)

For each group with a fully resolved analysis, `missing` = its dependencies not yet established. For a
candidate target `t`:

- *immediate gain* = Σ counts of groups where `missing = {t}`;
- *potential gain* = Σ counts × `1/|missing|` for groups containing `t`;
- split by book-so-far, next unread chapter, dialogue. Bundles recompute jointly (no double counting).

### 8.2 Where it applies

| Engine choice | Book influence | Bound |
|---|---|---|
| Which of the current units' unstarted cards fill today's new-card cap | rank ties by immediate gain | ≤1 card chosen chiefly for the book while Lesson units are early; later ≤25% of the cap. Never adds to the cap. |
| Interleaving `usefulness` (weight .05) | normalized gain | already bounded by the interleaving weights |
| Today's listening/input slot | a suitable book activity *instead of* the ordinary input when one fits (§9) | replaces, never adds; skipped when reviews are heavy |
| Example sentences for reading practice | prefer passages where the target occurs | display only |

Due reviews, repair, required units, gate checks and interleaving readiness are untouched.

### 8.3 Authoring backlog (offline)

The largest effect is on *future lessons*, which only the tutor and curriculum author decide:
`corpus report --backlog` ranks candidates (e.g. a quotation marker, a conjunction, a common verb) by
potential gain across the book, dispersion and dialogue use, flags everyday utility for the author to
judge, and lists prerequisite paths for locked grammar. It is a report for the human, not an input to
the planner. When a lesson later teaches one, the annotation remaps the candidate and coverage rises.

The spec's weighted priority formula (everyday utility, tutor relevance, book leverage, upcoming relevance,
dispersion) is used in this offline report only, because utility and tutor relevance are not data the
app has; in the app the tutor's unit order is already the relevance signal.

---

## 9. Reading and practice

### 9.1 Tracks (chosen from the learner's state, not a setting)

| Track | Material | Counts toward coverage? |
|---|---|---|
| Familiar-world micro-input | short original lines in the book's setting, built only from established and current-unit targets | no |
| Supported snapshot | short original description with glosses | no |
| Assisted passage | a real passage with ≤3 previewed items, tap glosses, English on demand | no (activity only) |
| Independent candidate | real passage: contextual coverage ≥95%, no unresolved token, no unknown critical span | no; verification is a separate measure |
| Extended reading | longer runs after repeated verified passages | no |

Original practice assets are written offline (by the translator or a separate AI conversation, given only
approved targets), validated by the compiler against the learner-independent rule "every token resolves to
a curriculum target", and stored in the package's `practice` section. They are labelled *original
practice*, never presented as book events.

### 9.2 Reader

Romanized only (this phase). Tap a word: meaning in context, headword, how the form is built (cells),
which parts are established and which are missing, chapter/book counts. Unresolved words say "analysis
pending" and may show the plain English gloss. Tapping creates no card and no evidence; help taken is
logged as assistance on the activity. Bookmarks and position are events.

### 9.3 Checks and evidence

- Each passage chosen for verification carries predeclared checks written offline: literal meaning,
  who-did-what, and at least one *language-dependent* item (polarity, tense, person, destination) that
  plot memory cannot answer, or a changed-detail holdout labelled original.
- *Verified* = read without help and ≥4 of 5 checks right with no critical meaning error. Plot questions
  produce no target evidence. Language-dependent checks tied to curriculum targets record ordinary
  `Evidence` (`source: 'input'`, `trust: 'planned'`, novel), so they move mastery through the normal rules.
- Reading time, scrolling or finishing a passage never counts as comprehension.

### 9.4 Speaking and the tutor

The earlier voice-agent integration is retired; nothing is written to `Speaking/`. A book activity can add
one transfer turn to the existing in-app speaking session (the everyday parallel of a pattern just read),
and the tutor brief can mention the pattern. No book text goes into either.

### 9.5 Audio

Telugu TTS cannot read the romanized study text reliably, and this phase is romanized only, so book audio
is out of scope. The listening track uses text until a script layer exists.

---

## 10. Commands

```bash
npm run corpus -- register <bundle-folder> [--goal <id>]   # structural gate, record revision
npm run corpus -- analyze [--chapter chNN]                 # tokenize, resolve, cache, queue
npm run corpus -- review [--top 200]                       # write the next annotation batch
npm run corpus -- apply <decisions.json>                   # merge reviewed decisions
npm run corpus -- validate                                 # quality gate + report
npm run corpus -- build                                    # write the package
npm run corpus -- report [--backlog]                       # frequency, recurrence, new-per-chapter, backlog
```

**Quality gate** (before steering is enabled; the reading card works earlier, labelled provisional):
≥90% of `T` resolved to `approved`/`validated-rule`; a stratified human-reviewed sample of 200 analyses
at ≥95% agreement (the sample file is produced by `validate`, the verdicts by a person); no known
critical translation error in passages offered for verification.

---

## 11. Tests (synthetic fixtures only)

Fixtures are invented Telugu sentences in `src/core/source/__fixtures__/`, never book text. Each spec
acceptance case becomes a test, among them: missing chapter in a "full" inventory; duplicate passage ID
rejected with the previous package kept; known name + unknown case particle gives no contextual credit;
unconfirmed loan not known; spelling variant aliases to one identity without merging long/short vowels;
homograph senses; compound needing both lexemes; known root + unknown tense raises lexical not contextual;
exact form without family transfer; critical unknown negation blocks independent readiness; unresolved
stays in `T`; `T = 0` is unavailable; overlapping gains counted once; locked grammar never forced; new-card
cap and maintenance mode respected; import creates no evidence; fragile recognition lowers coverage;
original practice never marks a passage read; plot answers give no target evidence; package swap reports
"corpus changed" separately; same package on two devices resolves to the same goal; interrupted import
keeps the old package; a repository scan finds no private corpus files.

---

## 12. Deviations from the design addendum

| Addendum | Here | Why |
|---|---|---|
| Muse `source/1` request/result extension | dropped; one transfer turn in the in-app speaking session | Muse is retired in this app |
| Separate form IDs and construction IDs | both are curriculum **cells** | that is how mastery is tracked here |
| `LexicalSense` added to the curriculum | senses live in corpus annotation (`lexemeId#n`) | no curriculum type change; same safety |
| Weighted priority formula drives the planner | formula drives the offline authoring backlog; the app only breaks ties inside the existing cap | the app has no utility/tutor-relevance data; tutor order already decides |
| Python `analyze_chapter.py` extension | TypeScript `tools/corpus/` | shares curriculum loading, IDs and tests with the app; the old script was not supplied |
| Name + case: retain host token in `T` | separated particle is the language token; bare name excluded | the translation baseline already separates particles after names |
| Stored daily coverage history | recomputed from evidence for the current package | mastery is already a pure function of time; no drift |
| Audio for passages | out of scope | romanized only for now; TTS needs script |
| 90-minute default and Muse slots | the app's own budget and objectives | as implemented |

---

## 13. Build order

1. **Schemas and fixtures**: `src/core/source/types.ts`, package validator, synthetic fixtures, tests.
2. **Vertical slice on chapter 1**: register → analyze (curriculum forms + bridge only) → build → import →
   Today card shows lexical/contextual/unresolved for "Chapter 1 of N"; one reviewed target changes only
   its own occurrences.
3. **Chapter 2**: annotation reuse, cumulative stats, "corpus changed" delta, learner data untouched.
4. **Chapters 3–5**: batch run, cache reuse, review-queue throughput, package size and import time on a phone.
5. **Today card, chapter detail, steering** (§8.2) behind its setting.
6. **Reader, checks, practice assets** (§9).
7. **Translator and annotator handoff** (private copies with the real names live in `local-data/corpus/`).

## 14. Still needs a native speaker

Spelling bridge between the tutor's and the translation's romanization; senses of high-frequency
lexemes; every morphology rule; critical-construction list; regional naturalness of passages offered for
verification; comprehension checks. Until reviewed, these stay `ai` provenance and the goal is labelled
provisional where they matter.
