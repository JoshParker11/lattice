# Island file format

Every study set you import rises as an island. An **island file** is optional.
It adds:

- a lesson book in the teacher's house;
- the island's quest line;
- tree species;
- pictures for picture → Telugu cards.

Without one, the island gets the default quest line (below) and no book.

You (or an agent working from your lesson notes) write it as JSON and import it
in **Ledger › Import**. The file name must contain `island`, for example
`lesson2.island.json`. It is stored in the `islands` tab of your Lattice sheet,
one row per island, so an agent can also add or replace a row there directly
(set `updated` to the current ISO time).

Keep it under about 45,000 characters: that's the sheet's cell limit, with room
to spare. A full lesson book is usually 10,000–15,000.

```json
{
  "setId": "telugu-lesson-2-week-2-study-set",
  "title": "Lesson 2 · At the market",
  "species": { "buy": "jackfruit", "want": "tamarind" },
  "pics": { "Ginjalu": "🫘", "Mamidi pandu": "🥭" },
  "book": [ … pages … ],
  "quests": [ … quests … ]
}
```

| Field | Required | Meaning |
|---|---|---|
| `setId` | yes | The study set's id: its title in lower case with dashes, as shown in the sheet's `sets` tab. |
| `title` | no | The island's name. Defaults to the set's title. |
| `species` | no | Tree species by verb, where the verb is the middle part of the sentence `Set` value (`"3 · Buy · past"` → `buy`). Species: `mango`, `neem`, `banyan`, `tamarind`, `jackfruit`, `palm`. |
| `pics` | no | Pictures by romanization (case and punctuation ignored). They're copied onto the set's words and shown on English → Telugu cards. An emoji for now. |
| `book` | no | The lesson book's pages, in order. A last "Close the book" page is added automatically. |
| `quests` | no | The quest line. If missing, the default line is used. |

## Book pages

Every page has `kind` and `title`. Most pages also take:
- `kicker`: the small line above the title;
- `tip`: a handwritten note from your tutor at the bottom.

Telugu in the book is **romanized**, using the same spelling as the workbook. A
`te` field (Telugu script) only drives the audio button.

| `kind` | Fields | Shows |
|---|---|---|
| `title` | `intro`, `learn` (list) | The opening page, with a drop cap and "In this lesson". |
| `text` | `paragraphs` (list) | Plain paragraphs. |
| `morpheme` | `text`, `examples`: `[{ "parts": [["vell","stem","go"],["aa","tense","past"],["nu","person","I"]], "te": "వెళ్ళాను", "en": "I went" }]`, `note` | A word split into coloured blocks. Roles are `stem` (what), `tense` (when), `person` (who) and `neg` (not). |
| `table` | `text`, `columns`, `rows`: `[{ "label": "I", "sub": "nenu", "cells": [["vell","aa","nu"], "vellindi"] }]`, `highlight` (row indexes) | A ledger table. A cell is plain text, or `[stem, marker, ending]` coloured by role. |
| `branches` | `text`, `branches`: `[{ "rom", "te", "meaning", "how" }]` | Side-by-side cards, for example the kinds of negative. |
| `try` | `text`, `puzzle`: `{ "tiles": [["ches","stem"],["thaa","tense"],["ru","person"]], "answer": ["ches","thaa","ru"], "result": "chesthaaru", "te": "…", "wrong": "…" }` | Build a word by tapping tiles in order. |

## Quests

```json
{ "id": "dock", "kind": "build", "title": "Repair the dock", "text": "…", "build": "dock", "cost": 60 }
```

Every quest has an `id` (unique on the island), a `kind`, a `title` and an
optional `text`. Progress is measured from your real study data, so a quest
can't be ticked off without doing the work.

| `kind` | Done when | Extra fields |
|---|---|---|
| `book` | the lesson book has been read to the end | |
| `sort` | every word on the island is sorted (Known or Learn) in the Market | |
| `produce` | every word sorted as *Learn* has been said from English, graded Good or Easy, once | |
| `raid` | the raid has been cleared once | |
| `plant` | every tree is planted | |
| `grow` | every tree has reached stage `n` | `n`: 3 Seedling, 4 Sapling, 5 Young tree, 7 Shade tree (mature) |
| `timber` | `n` timber gathered from shadowing (in total) | `n` |
| `build` | the dock has been repaired, which spends the timber | `build`: `"dock"`, `cost` |
| `puzzle` | every round is answered right in one go | `puzzle`: `{ "rounds": [{ "prompt", "options", "answer" (index), "explain" }] }` |
| `speak` | you mark it done after a real conversation (with your tutor, or the voice agent later) | |

When every quest is done, the route onward opens at the harbour.

### The default quest line

Used when the island has no `quests`:
1. Read the lesson book (only if there is a book).
2. Sort every word.
3. Say each Learn word once.
4. Clear one raid.
5. Plant every tree.
6. Gather 60 timber.
7. Repair the dock (60 timber).
8. Every tree at Sapling.
9. Speak with your tutor.
