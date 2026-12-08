# Speaking tasks: plan and file structures

Status: **built** (December 2026): steps 1–5 of the build order below. The code is `src/lib/speaking.ts` (prompts and
scoring), `src/lib/speakingDrive.ts` (Drive) and `src/views/Speak.tsx` (the page). It replaces version 1 of
`docs/AGENT_PROTOCOL.md`, which the old island code still uses.

A speaking task is a conversation you hold with an AI voice agent (or a human tutor). It is
built from three layers, from most general to most specific:

| Layer | What it is | Where it lives | Who writes it |
|---|---|---|---|
| **Rules** | How the agent behaves in every task: tone, how much Telugu vs English, how to correct, hint ladder, session shape, how to score and report | `content/speaking/RULES.md` in the repo; the app copies it into Drive | You and me, by hand |
| **Task templates** | One per speaking task: the scenario, what to practise, the flow, the rubric and the pass bar. No learner data. | `content/sets/<set>/speaking.json` in the repo | You and me, by hand (or a generator, as with the quest lines) |
| **Task files** | One pair per attempt: `prompt.md`, the template filled in with *your* words, level and history, and `response.json`, which the agent fills in | Your Google Drive, `Lattice/Speaking/tasks/…` | The app writes the prompt; the agent writes the response |

The agent reads the rules first and then the prompt. When the two disagree, the prompt wins,
because it's more specific. For example, the rules set a default mix of Telugu and English,
and a task can override it.

## Principles

- **The agent judges; the code counts.** The agent scores each rubric criterion and quotes
  evidence for it. The app works out pass or fail from those scores and the template's pass
  bar, so every task applies the same rule. The agent's own verdict is kept and shown, but it
  doesn't decide.
- **The agent never touches the SRS.** A result can tick a quest step and suggest words to
  drill. Drills don't change the schedule, so a bad conversation can't wreck your reviews.
- **Personal data stays out of the repo.** The rules and templates are public and generic.
  Prompts, responses and conversation quotes live only in your Drive.
- **Templates hold no lyrics or transcript lines.** A task about the song or the video refers
  to a part by its title and describes it in our own words.

## Where the files go

```
repo (public)
  content/speaking/RULES.md                 the general rules
  content/sets/<set>/speaking.json          that set's task templates
  content/sets/<set>/quests.json            a step with "speak": "<task id>" opens one

Google Drive (yours)
  Lattice/
    Lattice — Language Hub                  the existing sheet; the "agent" tab is the task index
    Speaking/
      RULES.md                              copied from the repo whenever it changes
      tasks/
        2026-12-09 · Where did you go? · open/      renamed "· done" or "· cancelled" later
          prompt.md                         written by the app
          response.json                     created empty by the app, filled in by the agent
```

**Why the app creates `response.json` itself.** The app's Google permission (`drive.file`)
only lets it see files it created. If the agent made its own response file, the app could
never read it. So the app creates an empty `response.json` and the agent edits it. The sheet
works the same way today.

**The sheet's `agent` tab stays as the index.** The agent looks there for rows with
`status = open`, opens the files they point to, and sets the row to `done` when it's finished.
Version 2 adds two columns, `prompt_file` and `response_file` (Drive links), and drops the JSON
from `request` and `result`.

**Fallback for an agent without Drive access.** The Speak page has a **Copy prompt** button,
which copies the rules and the prompt as one block of text to paste into any voice app. When
you're done, ask the agent for its JSON and paste it into the **Paste result** box. The app
checks the result the same way as a file.

**Fallback for a human tutor.** **Print** gives the prompt and the rubric as a sheet the tutor
can work from. Afterwards, you or the tutor score the same criteria in a form in the app. It
produces the same response format.

## 1. RULES.md: the general rules

These are the sections and their defaults. Writing the real file is the first build step.

1. **Who you are.** A patient Telugu conversation partner for one adult learner, an English
   speaker learning spoken Telugu in the colloquial Telangana/Andhra register. Warm, brief, no
   lectures. You speak far less than the learner.
2. **How much Telugu.** Set by the learner's stage, which the prompt gives. A task can override it.

   | Stage | When | Agent's Telugu | English allowed |
   |---|---|---|---|
   | 1 · Lifeline | under 150 known words | short lines built from the listed words, slowly, each said twice | a gloss right after each Telugu line, and for all instructions |
   | 2 · Mostly Telugu | 150–400 | Telugu first, at natural-slow speed | only for a word that isn't on the list, when asked, or after two failed tries |
   | 3 · Telugu only | 400+ | everything in Telugu | only in the wrap-up feedback |

   The learner may always drop an English word into a Telugu sentence. Count it as a gap, not
   an error, and teach the Telugu word in a recast.
3. **Words.** Stick to the prompt's word list, plus the very common words every lesson uses.
   Introduce at most 3 words that aren't on the list per task, and log them in the response.
4. **Correcting.** During the conversation, recast instead of interrupting: say the correct
   form back naturally and carry on. Give at most one explicit correction per turn, and only
   for errors in the forms the task targets. Save the rest for the wrap-up.
5. **The hint ladder.** When the learner gets stuck, go one rung at a time and count every rung
   used:
   1. wait about 5 seconds;
   2. rephrase more simply;
   3. offer a choice of two;
   4. give the first word;
   5. give an English cue;
   6. say the full answer and ask the learner to repeat it.
6. **How a session runs.**
   1. **Warm-up** (about 1 minute): 2–3 easy questions on known words.
   2. **The task** itself, following the prompt's flow.
   3. **Wrap-up** in English: two things that went well, at most three fixes, and one thing to
      try next time.

   Sessions run 5–15 minutes, and the prompt gives the target length. Stop when the learner
   says stop.
7. **Spelling.** In the response, write Telugu in both Telugu script and Lattice romanisation.
   Use the romanisation from the prompt's word table, and don't invent your own.
8. **Scoring.** Use the rubric scale below. Base every score on things the learner actually
   said, quote them in `evidence`, and never round up to be kind.
9. **Writing the response.** Fill in `response.json` exactly as its template shows. Set the
   sheet row to `done` and set `updated` to the current time. Don't touch other files, other
   rows or other tabs.
10. **Don'ts.**
    - Don't read the model sentences aloud for the learner to copy. They show the patterns, and
      the learner has to make their own sentences.
    - Don't quiz on words that aren't in the prompt.
    - Don't give pronunciation scores unless the prompt asks for them.

### The standard rubric (0–3 per criterion)

| Criterion | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| **task**: did what was asked | didn't get going | part of it, with lots of help | all of it, with some help | all of it, mostly unaided |
| **targets**: used the target words and forms | almost none | a few, mostly echoed back | most of them, some unprompted | most of them, unprompted and in new sentences |
| **accuracy** of the target forms | mostly wrong | right about half the time | mostly right, slips recast | consistently right |
| **independence**: hints needed | top rung most turns | about one hint every turn | a hint now and then | rarely |
| **pronunciation** (optional) | often not understandable | understandable with effort | clear, a few sounds off | clear |

A template picks its criteria and can add one of its own, for example **narrative order** for a
retelling.

## 2. speaking.json: task templates

```ts
interface SpeakingFile {
  tasks: SpeakTemplate[]
}

interface SpeakTemplate {
  id: string                       // "l1-yesterday", unique within the set
  title: string                    // "The harbour log"
  kind: 'roleplay' | 'retell' | 'describe' | 'interview' | 'drill-talk' | 'free'
  minutes: number                  // target length
  goal: string                     // one line, shown to you and to the agent
  scenario: string                 // the agent's role and the situation, in plain English
  flow: string[]                   // ordered beats, e.g. "Ask what they did yesterday morning"
  targets: {
    words?: { groups?: string; ids?: string[]; steps?: string[] } // like quest pools, or borrow quest steps' id pools
    sentences?: { groups?: string; ids?: string[]; max?: number } // pattern models, not to read out
    forms: string[]                // what to listen for: "past tense, 1st person: -aanu"
    minLevel?: 'started' | 'settled' // only words you've reached this level on (default started)
  }
  mix?: 1 | 2 | 3                  // overrides the stage from the rules, if needed
  source?: { setId: string; part?: string } // for retell/describe: which video chapter or song part
  rubric: {
    criteria: ('task' | 'targets' | 'accuracy' | 'independence' | 'pronunciation')[]
    extra?: { id: string; name: string; levels: [string, string, string, string] }[]
    pass: { total: number; min?: Record<string, number> } // e.g. total 8 of 12, task ≥ 2
    fairWinds?: { total: number }  // the "great" bar, like quest lines
  }
  agentNotes?: string[]            // task-specific do's and don'ts
}
```

A quest step opens a template with `"speak": "l1-yesterday"`. The step counts as done once an
attempt passes.

**Example** (`content/sets/telugu-lesson-1-week-1-study-set/speaking.json`):

```json
{
  "tasks": [{
    "id": "l1-yesterday",
    "title": "The harbour log",
    "kind": "interview",
    "minutes": 8,
    "goal": "Tell the agent where you went and what you did yesterday, in the past tense.",
    "scenario": "You're a harbour clerk filling in a log. Ask the learner about their day yesterday, place by place, and react briefly to what they say.",
    "flow": [
      "Ask where they went yesterday morning",
      "For each place, ask what they did there",
      "Ask about one person who went with them, so they need he or she forms",
      "Ask one thing they didn't do (negative)",
      "Read the log back with one deliberate mistake for them to catch"
    ],
    "targets": {
      "words": { "groups": "^(Verb: go|Verb: do|Pronoun)" },
      "sentences": { "groups": "^([1-9]|1[0-2]) · ", "max": 12 },
      "forms": ["past tense of go and do in I, he, she, they", "the past negative", "ki/ku for 'to'"]
    },
    "rubric": {
      "criteria": ["task", "targets", "accuracy", "independence"],
      "pass": { "total": 7, "min": { "task": 2 } },
      "fairWinds": { "total": 10 }
    },
    "agentNotes": ["'She went' is vellindi; if they say vellaadu for a woman, recast once, then add it to the wrap-up."]
  }]
}
```

## 3. prompt.md: the file the app generates

The app fills in the template from your current state. It is plain Markdown, so a voice agent
can read it, with the word table in a form that's easy to scan.

```markdown
---
lattice: speaking-task/2
task: l1-yesterday
attempt: 1
created: 2026-12-09T18:02:00Z
rules: RULES.md v1
response: response.json
---
# The harbour log · 8 minutes

**Goal.** Tell the agent where you went and what you did yesterday, in the past tense.

**Learner.** Stage 1 · Lifeline (64 known words). Follow the stage 1 mix in RULES.md.
Second attempt at a speaking task; last time: strong on "I", weak on "she" forms.

**Your role.** <scenario>

**Flow.**
1. Ask where they went yesterday morning
2. …

**Listen for.** past tense of go and do in I, he, she, they · the past negative · ki/ku for "to"

## Words (use these; key is for the response)
| key | Telugu | romanised | English | how well known |
|---|---|---|---|---|
| w1 | వెళ్ళాను | vellaanu | I went | review |
| w2 | చేశాను | chesaanu | I did | learning |
| …  |

## Pattern models (do not read these out)
| key | romanised | English |
| s1 | Nenu ninna office ki vellaanu. | I went to the office yesterday. |

## Task notes
- 'She went' is vellindi; …

## Scoring
Criteria: task, targets, accuracy, independence (0–3 each, scale in RULES.md).
Passing is 7 of 12, with task at least 2. (The app decides pass/fail; give your opinion in `agentPassed`.)

## When you're done
Fill in response.json, then set this task's row in the sheet's "agent" tab to done.
```

**What the app puts into the prompt:**

- **Words.** The words the template's selector picks that you've started (or reached
  `minLevel`), with their status. Known words go first, and the list is capped at about 40.
- **Pattern models.** Sentences from the template's groups that you've started.
- **Stage.** Worked out from your known-word count, unless the template sets `mix`.
- **History.** One line from your previous attempts at this task, or at any task if this is
  your first try at it. It names what went well and what was weak, so the agent can focus.
- **Source parts.** For a retell or describe task, the chapter or part titles and our own
  summaries from `quests.json`. Never transcript lines.

## 4. response.json: what the agent writes

The app creates this file with the structure below and every value empty or null, so the agent
only fills in blanks.

```ts
interface SpeakResponse {
  lattice: 'speaking-response/2'
  task: string                     // must match the prompt
  attempt: number
  at: string | null                // when the conversation ended (ISO)
  minutes: number | null
  finished: boolean | null         // reached the end of the flow
  scores: Record<string, { score: 0 | 1 | 2 | 3; evidence: string }> // one per rubric criterion
  words: {
    used: string[]                 // keys from the table, used correctly at least once
    unprompted: string[]           // used without being fed the word
    missed: string[]               // needed but not produced, or always wrong
    taught: { te: string; rom: string; en: string }[] // words not on the list (3 at most)
  }
  mistakes: { said: string; better: string; note?: string; key?: string }[]
  hints: number                    // hint-ladder rungs used in all
  summary: string                  // 1–2 sentences for the learner
  nextTime: string                 // one concrete tip
  agentPassed: boolean | null      // the agent's own view; the app decides
}
```

**What the app does with a response:**

1. **Validate it.** It must have the right `task` and `attempt`, a score for every criterion,
   and keys that appear in the prompt. A response that's only partly valid is shown as
   "needs a look", not scored.
2. **Score it.**
   - **total** is the sum of the scores.
   - **passed** means the total meets the pass bar and every `min` holds.
   - **Fair winds** is checked the same way against `fairWinds`.
3. **Act on it.**
   - A pass ticks the quest step.
   - The result page shows the scores with their evidence, the summary, the mistakes and the
     next-time tip.
   - **Drill these** starts a drill on the `missed` words and the words named in mistakes.
     Drills don't change the SRS.
   - **Add taught words** offers to add the `taught` words to the Library, as new words you add
     yourself.
4. **Keep it.** The attempt goes on the sheet's `agent` tab, and a one-line digest of it is fed
   into the next prompt's History line.

## 5. Task kinds

| kind | What happens | Example in the current content |
|---|---|---|
| **interview** | The agent asks and the learner answers, steering toward the target forms | Lesson 1: *The harbour log* (yesterday, past tense) |
| **roleplay** | Both sides play a scene: shop, auto ride, phone call | Lesson 1: cooking or helping someone (do phrases, -ku/-ki) |
| **retell** | The learner retells a video chapter or song part in their own Telugu, and the agent asks follow-ups | Video: replaces the manual "Watch again, in Telugu" step, one task per chapter or one for three chapters |
| **describe** | The learner describes an image or idea, and the agent probes | Song: the figures step (moon king, earth queen, the dawn writing) |
| **drill-talk** | Fast question-and-answer on one pattern, for when you want reps rather than a conversation | "Turn the tables": swap every statement into a negative or a question |
| **free** | Open chat about anything, using the words you know. Graded lightly, for confidence. | An extra from Today, "Talk for 5 minutes" |

## 6. In the app

- **Speak page** (`#/speak/<set>/<task>`). Shows the goal and the minutes, and has a
  **Start** button. Start creates the Drive folder, `prompt.md` and an empty `response.json`,
  and adds the sheet row. Then the page says what to tell your agent ("Start my Lattice
  speaking task") and offers **Copy prompt** and **Print**.
- **While a task is open,** the page shows "Waiting for the agent", a **Paste result** box and
  **Cancel**. A sync picks up the response.
- **Result.** Scores as a small 0–3 bar per criterion, with the evidence, plus pass or not yet,
  the grade, the mistakes, **Drill these** and **Try again**. Every attempt is kept.
- **Quest step.** Shows the best attempt's grade. **Study these** on a speak step opens the
  task's target words in a drill.
- **Today.** When a speak step is up next in a quest line, it shows there like any other step.
  An optional "Talk for 5 minutes" sits under *More, when you have time*.

## 7. Build order

1. **Write the rules.** `content/speaking/RULES.md` (version 1), the `SpeakTemplate` and
   `SpeakResponse` types, and `docs/AGENT_PROTOCOL.md` rewritten as version 2 to point here.
2. **Generate prompts.** `src/lib/speaking.ts` with `buildPrompt(template, state)` producing
   `prompt.md`, plus `emptyResponse` and `scoreResponse`, all pure functions and
   unit-tested. Content checks that every `speak` step names a template that exists.
3. **Drive files and the Speak page.** Create the `Lattice/Speaking/` folder, copy RULES.md
   in with a version header, write `prompt.md` and an empty `response.json` for each attempt,
   add the two new sheet columns, and read `response.json` back on sync. The page has Start,
   Waiting, Result and Try again. Your agent has Drive access, so this is the main path.
4. **The fallbacks.** Copy prompt and Paste result for any other voice app, and Print plus a
   score form for a human tutor.
5. **Write the templates.** Lesson 1 (3–4 tasks, replacing the manual tutor step where it
   fits), video retells, and song describes.
6. **Later, pronunciation.** Pronunciation scores from Azure speech assessment on the Shadow
   page, kept separate from the agent's scores.

## Open questions

- ~~Which voice agent?~~ Settled: the agent reads and edits Drive itself, so the Drive files
  are the main path and copy and paste is the fallback.
- ~~Retell size~~: four retells for now (chapters 1–3, 4–6, 7–8, 9–10), set in
  `scripts/media-sets.ts` (`RETELLS`).
- **Rubric strictness.** Is 7 of 12 with task ≥ 2 the right pass bar for stage 1? I'd tune it
  after your first few attempts.
