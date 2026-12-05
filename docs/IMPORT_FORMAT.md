# Lattice study-set format

Read this before you write new study material for Lattice. It describes the
study-set workbook a lesson is written in. The workbook is converted into the
repo's content with `npm run content -- add <file.xlsx>`; see
[CONTENT.md](CONTENT.md) for the whole flow. This guide also covers how words and
sentences already in other lessons are handled.

The repository is public, so keep personal details (real names, family) out of
notes and hints.

## The short version

- Produce **one `.xlsx` workbook per study set**, which is usually one lesson or one week.
- Put three sheets in it: **About** (optional but recommended), **Words**, and **Sentences**.
- Row 1 of each sheet holds headers. Headers are matched case-insensitively, and punctuation is ignored.
- You don't need to remove words the learner already has. The app matches them by script, as described below. Do still check that a word you *think* is new really is (see **Checking what already exists**).
- Never invent IDs. The app derives them.

## About sheet

The About sheet has two columns: a key in column A and its value in column B. A header row is optional.

| Key | Example | Notes |
|---|---|---|
| `Title` | `Telugu Lesson 2 — Week 2 Study Set` | The set's name. If you leave it out, the file name is used. Keep it the same when you re-issue a corrected file, so the import updates the set instead of making a second one. |
| `Language` | `Telugu` | A language name or BCP-47 code (`te`). If you leave it out, the app takes the language from the script column's header. |
| `Date` | `2026-12-09` | When the lesson happened (YYYY-MM-DD). It becomes each new item's `added` date. If you leave it out, the import date is used. |
| `Notes` | `Lesson 2: past tense of eat/drink` | Free text that describes the set. |

## Words sheet

| Column | Required | Example | Meaning |
|---|---|---|---|
| `Romanized` | yes* | `Vellaanu` | Romanization. |
| `Meaning` (or `English`) | yes | `I went` | The English meaning. Any text in `[...]` at the end becomes the hint (see below). |
| `Telugu` | yes* | `వెళ్ళాను` | The native script. The header is the language name: `Telugu`, `Hindi`, `Tamil`, … (`Target` also works). |
| `Group` | recommended | `Verb: go · past` | A grouping inside the set. Suggested values: `Pronoun`, `Ending`, `Question word`, `Other`, `Verb: <verb>`, `Verb: <verb> · past/future/now/negative`, `Phrase with <verb>`. |
| `Note` | no | `with meeru / vaallu` | Usage notes. Write anything a reviewer must check here as well, e.g. `Check spelling with your tutor`. |
| `Hint` | no | `informal` | Disambiguation that appears next to the English on the card. |
| `Picture` | no | `🛕` | A picture for picture → Telugu cards in the island's Market. An emoji for now. |
| `Part of speech` | no | `verb` | |
| `Forms` | no | `వెళ్ళాను, వెళ్ళాము` | Inflected forms. |
| `Examples` | no | `Nenu vellaanu. (I went.) \| …` | Example sentences, separated by ` \| `. |
| `Tags` | no | `travel; family` | Tags, separated by `;`. |

\* Every row needs at least one of `Telugu` or `Romanized`. Leave `Telugu` empty only when the spelling is unknown, and add a note saying so. Rows without script can't be matched reliably against other sets.

## Sentences sheet

| Column | Required | Example | Meaning |
|---|---|---|---|
| `Set` (or `Group`) | recommended | `3 · Go · past` | A cluster number, then the verb, then the tense. Sentences that share a cluster are variations on one idea. |
| `Kind` | recommended | `Statement` | One of `Statement`, `Negative`, `Question` (yes/no), `Open question`, `Negative question`. |
| `English (with hint)` (or `English`) | yes | `Did you go? [you – informal]` | The English sentence. A trailing `[...]` becomes the **hint**, which is shown on English → Telugu cards so the learner knows which form is wanted (formal or informal, inclusive or exclusive "we", who "he" or "she" is). |
| `Romanized` | yes* | `Nuvvu ninna gym ki vellaavaa?` | |
| `Telugu` | yes* | `నువ్వు నిన్న జిమ్ కి వెళ్ళావా?` | Same rule as for words: the header is the language name. |
| `Note` | no | `Check: true for you?` | |
| `Gloss` | no | `you / yesterday / gym / to / went-you?` | A word-by-word gloss. |
| `Words` | no | `నువ్వు, నిన్న, వెళ్ళావా(వెళ్ళు)` | The words used, each with its dictionary form. |
| `Tags` | no | | |

## Conventions

- **Tag `extra`**: use it for words that weren't taught in the lesson but were added so the sentences work (negatives, time words, question words). Put it in `Tags`, not in `Note`.
- **Romanization** follows the lessons:
  - `th` = త and `t` = ట (`velthaanu`, `vellatam`)
  - doubled vowels are long (`aa`, `ee`, `oo`)
  - `ll` = ళ (`vellaanu`)
  - `d` = డ and usually ద too, but write ద as `dh` where it is the only difference between two forms, above all the feminine negatives (`velladhu` వెళ్ళదు "she won't go" vs `velladu` వెళ్ళడు "he won't go").
- **Verb headwords** use the verbal noun ending in -టం (`vellatam` వెళ్ళటం). The -డం spelling (`velladam` వెళ్ళడం) is equally correct, but keep one form per verb so the same verb doesn't turn up twice.
- **Formality labels**:
  - neutral: అతను / ఇతను / ఆమె / ఈమె
  - respectful: ఆయన / ఈయన / ఆవిడ / ఈవిడ
  - semi-formal "he/she": తను
  - you: నువ్వు is informal; మీరు is formal or plural.

## How the app handles overlap

- **Matching.** An item counts as the same item if it has the same language, the same kind (word or sentence), and the same **native-script text**. Case, spacing and end punctuation (`. , ? !`) are ignored. When a row has no script, its romanization is used instead. Romanization spellings drift between sources, which is why script is the key.
- **A word you already have** keeps its ID, its review progress, its first-seen date and its first set. The new set is added to its `sets` list, and a `revisited` event goes into the history. Fields that are empty on the existing item are filled in from the new set. Fields that already have a value are **not** overwritten. So a later set can't wipe out richer notes from an earlier one.
- **Re-importing the same set** (same title, so the same set ID) is safe. It updates that set's items with the corrected text and adds no duplicate history.
- **The same text with two meanings** is merged into one item. If that is wrong, make the script differ: add a disambiguating note, or use a separate row whose script really is different.

## What gets recorded

The import writes these tabs in the learner's Google Sheet ("Lattice — Language Hub", inside the `Lattice` folder in their Drive):

- `sets`: one row per import, holding the title, the import time, the file name, counts, and **how many of its items were new**.
- `items`: holds `added` (the date first met), `first_set`, and `sets` (every set the item has appeared in).
- `history`: the learning path, append-only.
  - `added` is the item's first appearance.
  - `revisited` means it appeared again in a later set.
  - `status` records each change, e.g. `new → learning`, `learning → review`, `review → mature`. Mature means an interval of 21 days or more, which effectively means known.

Together these rebuild the path: what was introduced when, what came back, and when each item became known.

## Checking what already exists

An agent that can read the learner's sheet should check the `items` tab before it writes a new set:

- Pick new words deliberately. Reusing known words inside new sentences is good practice, but don't relist dozens of known words as if they were new.
- Words whose `status` is `learning` (or which have many lapses in `cards` and `log`) are good candidates to recycle into new sentences.
- Keep romanization consistent with what is already in the sheet.

## Writing the file

Agents can write the workbook with openpyxl (Python) or SheetJS (JavaScript). A Google Sheet downloaded as `.xlsx` also works. Keep it to one set per file.

```python
from openpyxl import Workbook
wb = Workbook()
about = wb.active; about.title = "About"
about.append(["Title", "Telugu Lesson 2 — Week 2 Study Set"])
about.append(["Language", "Telugu"])
about.append(["Date", "2026-12-09"])
words = wb.create_sheet("Words")
words.append(["Romanized", "Meaning", "Telugu", "Group", "Note"])
words.append(["Thinnaanu", "I ate", "తిన్నాను", "Verb: eat · past", ""])
sentences = wb.create_sheet("Sentences")
sentences.append(["Set", "Kind", "English (with hint)", "Romanized", "Telugu", "Note"])
sentences.append(["1 · Eat · past", "Statement", "I ate rice yesterday.", "Nenu ninna annam thinnaanu.", "నేను నిన్న అన్నం తిన్నాను.", ""])
wb.save("Telugu Lesson 2 — Week 2 Study Set.xlsx")
```
