# Lessons: the app's content

Every lesson ships with the app. It lives in this repository under
`content/sets/<lesson-id>/`, versioned like the code. Each lesson becomes an
island.

Your **progress** is not here. It lives in your own Google Drive (the Lattice
sheet and the game save):
- what you've studied and when;
- your review schedule;
- quests done;
- conversations with the speaking agent.

This repository is **public**, and so is everything the app loads. Keep personal
details (real names, family, private notes) out of lessons.

```
content/sets/telugu-lesson-1-week-1-study-set/
  set.json      the lesson: its words and sentences (required)
  island.json   its island: lesson book, quests, tree species, pictures (optional, docs/ISLAND_FORMAT.md)
```

## Adding a lesson

The easiest source is a study-set workbook (`.xlsx`, format in
[IMPORT_FORMAT.md](IMPORT_FORMAT.md)). Convert it, add an island file if you have
one, check, and commit:

```bash
npm run content -- add "Lesson 2.xlsx" --date 2026-12-10
npm run content -- island lesson2.island.json
npm run content -- check
npm test
```

- `--date` is the lesson's date. It sets the order of the islands and the dates in
  your history. It defaults to today.
- `--id` sets the lesson id. It defaults to the workbook's title in lower case
  with dashes.

Open a pull request. Once it merges into `main`, the site rebuilds and the new
island appears on every device. The deploy runs the tests first, and they
include the content check, so a broken lesson can't go live.

You can also write `set.json` by hand (the shape is below) or edit it directly
to fix a typo. Run the check afterwards.

## Correcting a lesson

Re-run `add` with the corrected workbook. The tool keeps every item's `id` if
it can match the item, trying in order:
1. the same Telugu;
2. the same romanization;
3. the same English, group and form.

Your progress is attached to the id, so fixing a spelling never loses it.

When editing `set.json` by hand, **never change an item's `id`.** Change its text
instead.

## set.json

```json
{
  "set": { "id": "telugu-lesson-1-week-1-study-set", "title": "Telugu Lesson 1 — Week 1 Study Set", "lang": "te", "date": "2026-12-03T08:22:24.715Z", "notes": "…" },
  "items": [
    { "id": "w0ffams40phbk", "kind": "word", "lang": "te", "target": "నేను", "rom": "Nenu", "en": "I", "group": "Pronoun" },
    { "id": "s0yap1jb1qyv8", "kind": "sentence", "lang": "te", "target": "అతను నిన్న ఆఫీస్ కి వెళ్ళాడు.", "rom": "Athanu ninna office ki vellaadu.", "en": "He went to the office yesterday.", "hint": "that man", "group": "3 · Go · past", "form": "statement" }
  ]
}
```

| Item field | Required | Meaning |
|---|---|---|
| `id` | yes | Stable id. `w…` for words, `s…` for sentences. The tool makes it from the Telugu. Never change it once published. |
| `kind` | yes | `word` or `sentence` |
| `lang`, `target`, `rom`, `en` | yes | Language code, Telugu script, romanization (Lattice spelling: th = త, t = ట, dh where it matters), English |
| `hint` | no | Disambiguation shown with the English, e.g. `you – informal` |
| `group` | sentences | The cluster, e.g. `3 · Go · past`. Sentences with the same group grow on one tree; the middle part (`Go`) picks the species. |
| `form` | sentences | `statement`, `negative`, `question` or `open-question` |
| `pos`, `notes`, `gloss`, `forms`, `examples`, `tags`, `pic` | no | As in the workbook format |

An item can be in several lessons: use the same `id`. The app shows it on each
island, and your history records it as revisited.

If you remove an item from every lesson, it disappears from the app, unless you
already have progress on it. Then it stays, so nothing you studied vanishes.
