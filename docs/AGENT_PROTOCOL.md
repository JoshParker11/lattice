# Speaking tasks: the conversation-agent protocol (version 2)

A speaking task is a conversation you hold with an AI voice agent that can read and edit your
Google Drive. The design is in [SPEAKING.md](SPEAKING.md); this page is the short version for
an agent.

## Where things are

```
Lattice/                               in the learner's Google Drive
  Lattice — Language Hub               the sheet; the "agent" tab lists every attempt
  Speaking/
    RULES.md                           how to behave, mix languages, correct, score and report
    tasks/<date> · <title> · open/     one folder per attempt
      prompt.md                        this attempt's scenario, words, flow and pass bar
      response.json                    an empty form for your result
```

## What to do

1. Find the open task: a folder under `Speaking/tasks/` whose name ends in `· open`, or a row
   in the sheet's `agent` tab with `status = open`. The row's `prompt_file` and
   `response_file` columns link to the two files.
2. Read `RULES.md`, then `prompt.md`. Where they differ, the prompt wins.
3. Hold the conversation.
4. Fill in `response.json`: every field, keeping its structure. `RULES.md` §9 says how.
5. If you can, set the row's `status` to `done` and `updated` to the current time. The app
   also notices a filled-in response on its own.

## The agent tab

| Column | Written by | Meaning |
|---|---|---|
| `id`, `created` | app | The attempt's id, and when it was started |
| `island_id`, `quest_id` | app | The study set and the quest step |
| `status` | app: `open` / `cancelled` / `done`; agent: `done` | Only work on `open` rows |
| `request` | app | JSON: the set, step, task id, attempt number, word keys and the full prompt |
| `result` | app | The app's copy of `response.json`, once it has read and scored it |
| `updated` | both | ISO time of the last change |
| `folder`, `prompt_file`, `response_file` | app | Links to the attempt's folder and files |

## Rules

- Edit only `response.json`, plus `status` and `updated` on the attempt's row.
- Don't add, delete or rename files, folders, rows or tabs.
- The result can pass or fail a speaking step. The app decides pass or fail from your scores,
  using the task's bar. It can't change the review schedule; missed words only feed an
  optional drill.

## Version 1

The old island code (`src/game/agent.ts`) wrote a JSON request into `request` and read a JSON
`{ passed, summary, … }` from `result`. The app no longer creates version 1 tasks.
