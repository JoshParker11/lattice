# Speaking quests: the conversation-agent protocol

Some quests ask the learner to hold a real conversation in Telugu. The game
hands these to a **conversation agent**, for example a voice agent. The agent
needs read and write access to the learner's Lattice sheet in Google Drive (the
spreadsheet titled "Lattice — Language Hub").

The game and the agent talk through one tab of that sheet: **`agent`**. The game
can only read files it created itself, so the agent must write into this
existing tab, not into new files.

## The agent tab

| Column | Written by | Meaning |
|---|---|---|
| `id` | game | Task id |
| `created` | game | When the learner asked (ISO time) |
| `island_id`, `quest_id` | game | Which island and quest |
| `status` | game: `open` / `cancelled`; agent: `done` | Only work on rows with `status = open` |
| `request` | game | JSON: what to do (below) |
| `result` | agent | JSON: how it went (below) |
| `updated` | both | ISO time of the last change. **Set it to the current time whenever you write a result**, or the game may keep its older copy. |

## request (written by the game)

```json
{
  "version": 1,
  "task": "Tell your tutor where you went and what you did yesterday, in five past-tense sentences.",
  "island": "Lesson 1 · Going and doing",
  "words":     [{ "rom": "Vellaanu", "te": "వెళ్ళాను", "en": "I went", "status": "review" }],
  "sentences": [{ "rom": "Nenu ninna gym ki vellaanu.", "te": "నేను నిన్న జిమ్ కి వెళ్ళాను.", "en": "I went to the gym yesterday." }],
  "pass": "The learner holds a short conversation and says at least five correct sentences using this island's words and patterns, with help if needed."
}
```

- **`words`** are the island's words the learner has started. `status` is
  `learning`, `review` or `known`. Stick mostly to these.
- **`sentences`** are model sentences from the island's planted trees. They show
  the patterns to practise. Don't read them out; get the learner to make their
  own.
- **`pass`** is the bar for passing.
- The learner's full progress is in the same sheet if you need more context:
  `items` (status of every word and sentence), `log` and `history`.

## result (written by the agent)

When the conversation is over, set `result` to JSON like this, `status` to
`done`, and `updated` to now:

```json
{
  "passed": true,
  "summary": "Talked about yesterday: gym, office, home. Past tense solid; 'she' forms needed one prompt.",
  "used": ["vellaanu", "vellaadu", "chesaanu", "ninna"],
  "missed": ["vellindi"],
  "mistakes": [{ "said": "aame vellaadu", "better": "aame vellindi", "note": "she takes -indi in the past" }],
  "at": "2026-12-05T18:30:00Z"
}
```

Only `passed` and `summary` are required.

When `passed` is true, the game completes the quest. That also counts toward
the Grand stage of every tree on that island. The learner sees the summary and
any mistakes on the quest board.

## Rules

- Only edit `status`, `result` and `updated`, and only on rows whose status is
  `open`.
- Don't add, delete or reorder rows, and don't touch other tabs.
- The result can pass or fail a speaking quest. It can't change the review
  schedule, hand out timber or edit lessons. The game ignores anything else in
  it.
- If the learner cancels a task in the game, its status becomes `cancelled`:
  leave it alone.
