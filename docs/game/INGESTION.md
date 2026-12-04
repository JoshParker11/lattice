# Ingesting real-world content

How a real Telugu source (a video, podcast or article) becomes a **dungeon** in Telugu Isle: an islet off the coast with a difficulty grade, a quest line that prepares you for it, and chambers where you read (and later listen to) the source itself.

The goal is to move from generated practice sentences to real material as fast as possible, without throwing the learner into something hopeless. Ingestion answers three questions about a source:

1. **How big is it?** Length, running words, different words, sentences, speech rate.
2. **How far is it from me?** The share of its running words I already know, and a grade from that.
3. **What should I learn first?** The words, phrases and grammar that pay off most in *this* source.

The worked example is `sources/vidya-telugu-history/`, a 15-minute Vidya 24/7 documentary on the history of the Telugu people. Its report is [`sources/vidya-telugu-history/report.md`](../sources/vidya-telugu-history/report.md).

## The pipeline at a glance

```
 acquire           clean + analyse            annotate (agent)           re-run + check        play
 transcript.txt ─▶ tools/ingest/ingest.mjs ─▶ annotations.json ───────▶ ingest.mjs ─────────▶ src/game/sources/<id>.js
 meta.json         report.md, --review dump   glossary, names,           warnings must be 0     dungeon islet, quests,
 (audio)                                      translations, chambers,                           chambers, live grade
                                              phrases, quest line
```

Mechanical work (cleaning, tokenizing, counting, stemming, finding patterns) is code. Judgement (glosses, translations, what to teach, how to split the story) is the agent's job, and is written to one reviewable JSON file. The tool merges them and validates the agent's work against the text.

## 1. Acquire

Create `sources/<id>/` with:

| File | What | Notes |
|---|---|---|
| `transcript.txt` | The text in Telugu script | Auto-captions are fine; any line breaks. |
| `meta.json` | `id`, `short` (word-id prefix, e.g. `chron`), `title`, `titleRo`, `titleEn`, `kind`, `channel`, `url`, `durationSec`, `audio` | `durationSec` gives the speech rate. |
| audio (optional) | The media file, or a URL | Not used yet; see [Audio](#audio). |

Getting a transcript:

- **Captions**: for YouTube, `yt-dlp --write-auto-subs --sub-langs te --skip-download <url>`, then strip timestamps. Keep the `.vtt` too if you want sentence timings later.
- **No captions**: transcribe the audio with a Whisper-class model (`language=te`) and keep the segment timestamps.
- **Articles**: paste the text.

Keep sources for personal study. Don't redistribute transcripts or audio you don't have rights to.

## 2. Run the tool

```
node tools/ingest/ingest.mjs sources/<id>            # writes src/game/sources/<id>.js and sources/<id>/report.md
node tools/ingest/ingest.mjs sources/<id> --review   # also prints every sentence and the unglossed words, for the agent
```

No dependencies; Node 18+. What it does:

1. **Normalise.** Unicode NFC; stray letters from other Indic scripts (auto-captions mix in Devanagari, Bengali and Gurmukhi signs) are mapped onto Telugu by code-point offset. Zero-width characters are dropped.
2. **Clean.** Line breaks become spaces; a space is inserted after sentence punctuation and between digits and Telugu (`1947లో` → `1947 లో`).
3. **Un-glue caption joins.** Auto-captions glue the last word of one caption to the first of the next (`జీవనదిమన` = `జీవనది` + `మన`). A word that occurs once is split at an akshara boundary when both halves are attested elsewhere in the text, or one half is well attested and the other is long enough to be a word. Splits are recursive and listed in the report. Reviewers fix mistakes with `noSplit` / `split` in the annotations.
4. **Segment** on `. ? !`.
5. **Romanize** each word in the tutor's style (long vowels doubled, `ee`/`oo`; no diacritics; retroflex and dental written alike). This is `src/game/telugu.js`, the same code the game uses.
6. **Stem.** A light suffix stripper maps inflected forms onto one key (`deshaaniki`, `deshamlo` → `desham`; `kavulanu` → `kavulu`). It isn't a lemmatizer. It only has to be consistent, because the game matches the learner's words with the same function.
7. **Count.** Running words, unique stems, surface forms, words used once, sentence lengths, speech rate, names.
8. **Coverage curve.** The share of the source covered by its top 10/25/50/100/200/400/800 words, with the grade each would give.
9. **Phrases.** Repeated 2–4 word sequences, with sub-phrases of equal frequency removed.
10. **Grammar patterns.** Approximate counts of the structures a beginner needs, detected over romanized words: past endings (`-aaru`, `-aadu`, `-indi`, `-aayi`), `-ina` relative participles, `-lo`/`meeda`, `nundi … varaku`, time words, `ani`/`ane`, `-gaa`, `-te`, `-kundaa`, story connectives, `kosam`/`valla`. Add patterns to the `PATTERNS` table in the tool.
11. **Baseline grade** against Lesson 1's words.
12. **Write** the game module and the report.

## 3. Annotate (the agent's part)

Run with `--review`, read every sentence and the unglossed-word list, then write `sources/<id>/annotations.json`. All keys are the **stemmed romanized keys** printed by the tool.

| Field | What to write | Guidance |
|---|---|---|
| `noSplit` | romanized words the joiner must not split | Real compounds and sandhi (`charitrakekkaadu`). |
| `split` | `"romanized": "left\|right"` | Missed caption joins. Cuts are by romanization, so `karnool\|guhalalo` works even inside a conjunct. |
| `names` | keys of people, places, dynasties, titles | Names don't count toward coverage, aren't taught, and show in italics. |
| `glossary` | `"key": "meaning"` or `{ "en", "ro", "pos" }` | **Every** non-name word: the reader can only explain what is glossed, and the market only accepts glossed words. Give `ro` when the key is an odd stem (`vara` → `varaku`). Keep glosses short and contextual ("ago", "that's why, and so"). |
| `translations` | one English sentence per source sentence, in order | Natural, not word-for-word. Shown behind each sentence's **EN** button. |
| `chambers` | `{ title, titleRo, from, summary }` | Split the story at natural turns, 8–15 sentences each. `from` is a sentence index; the last chamber runs to the end. |
| `phrases` | `"romanized phrase": "meaning"` | Only the useful ones. The dungeon shows the glossed phrases. |
| `quests` | the quest line (below) | |

### The quest line

Quests prepare the learner for *this* source and nothing else. Three kinds:

```jsonc
{ "id": "words1", "kind": "words", "title": "…", "from": 0, "count": 40, "need": 40, "text": "…" }
// The source's most frequent glossed words [from, from+count). Done when `need` of them are met
// (sorted as Known, or reviewed once in the raid). The tool resolves them to concrete keys.

{ "id": "past", "kind": "grammar", "title": "…",
  "page": { "intro": "…", "rows": [["pattern", "meaning", "note"]], "tip": "…" },
  "cards": [{ "te": "<excerpt in Telugu script, verbatim from the text>", "en": "…" }] }
// A teaching page, then recall: English shown, say the Telugu, turn the card. Done when all are got.

{ "id": "echo", "kind": "shadow", "title": "…", "reps": 20, "text": "…",
  "lines": [{ "te": "<verbatim excerpt>", "en": "…" }] }
// Shadowing lines from the source; done when every line has `reps` reps.
```

How to choose them:

- **Words first, by frequency.** The coverage curve shows where the payoff is (for the chronicle, 40 words cover 27% and 100 words cover 41%).
- **Grammar by count and by what the narrator leans on.** Use the pattern counts. The chronicle is a history, so the past tense, dates and eras, place endings, story connectives (`kaanee sariggaa ikkade`, said seven times), `ani`/`ane` and `-ina` descriptions.
- **Excerpts, not inventions.** Every card is a short verbatim stretch of the source. The tool checks each excerpt occurs in the cleaned text, builds its word-by-word gloss from the glossary, and warns otherwise. Prefer short clauses that show one pattern clearly.
- **Shadowing lines**: short, memorable, recurring ones (the hook, a turning point, the refrain).
- **Size the line to the grade.** For an S+ source: two word quests (about 100 words), five or six grammar quests and one shadowing set is a week or two of normal play.

## 4. Re-run and check

Re-run the tool until it prints no warnings:

- `split "…" does not fit …`: a manual split doesn't match the word.
- `quest excerpt not found in the text`: the excerpt isn't verbatim (check the caption joins around it).
- `no gloss for "…"`: a word in an excerpt has no glossary entry.

Then read `report.md`: glossed share (aim for 100% of running words), the splits list, the most-frequent table.

## 5. Register in the game

Import the module in `src/game/sources.js` and add it to `SOURCES`. Each source gets the next offshore site from `world.isles` (three hexes, two hexes of open water from any planned land so the island never grows into it).

## How the game uses it

- **Words.** Each glossed word becomes a game word `<short>.<key>`. If a lesson word has the same key, the lesson word stands in for it, so nothing is learned twice. Source words are sorted at the market, met in the raid, drilled (the market's word-set picker includes the dungeon) and marked Known like any other. Their raid cards use the shortest source sentence containing them as the example.
- **Coverage and grade** are live: the share of the source's running words (names and numbers excluded) whose keys are Known. Learning words show as lighter ink.

  | Grade | Coverage | Meaning |
  |---|---|---|
  | D | ≥ 98% | read it for pleasure |
  | C | ≥ 95% | the odd unknown word |
  | B | ≥ 90% | one new word a sentence |
  | A | ≥ 80% | lean on the glossary |
  | S | ≥ 60% | prepare before you go in |
  | S+ | < 60% | far beyond your words today |

  Bands follow reading research (comfortable unassisted reading starts around 95–98% coverage). Long sentences (over 14 words on average) or fast speech (over 135 words/min) make an A-or-easier source one grade harder. The dungeon panel also shows how many more of the source's words, most frequent first, reach the next grade.
- **Quests** pay on completion (words 300, grammar 150, shadowing 200, plus normal shadow wood). When all are done the learner **forges the key** (+500); the gate's doors open on firelight.
- **Chambers** are the source, section by section, in a reader. Words are coloured known / learning / new / name; tap a word for its gloss and to sort it on the spot (Learn it → raid, I know it → Known); **EN** shows a sentence's translation, 🔊 speaks it. Clearing is on the reader's word ("how much did you follow?": a little, some, most), consistent with trusting the player. Each first clear lights a torch before the gate (+250). All chambers clear the dungeon (+5,000) and turn the isle's banner gold. Rereading is always open and pays a little.

## Audio

The game speaks with the browser's Telugu voice for now, driven by the hidden Telugu script. To use the real recording:

1. Keep caption or Whisper timestamps and map them onto the tool's sentences (align by character offsets in the cleaned text).
2. Add `start`/`end` seconds per sentence to the module, and `audio` (a URL or file) to `meta.json`.
3. In the reader, play the sentence span instead of text-to-speech, and add a "listen to the whole chamber" mode with the current sentence highlighted. That's the listening dungeon: the same chambers, cleared by ear.

## Limitations

- The stemmer is heuristic. Distinct words can share a key, and forms of one verb (`cheshaadu`, `chesina`, `cheyadam`) stay separate. Coverage therefore slightly over- or under-counts. A proper Telugu morphological analyser could replace `stem()` in `telugu.js` without touching anything else.
- Pattern counts are approximate (regexes over romanized words) and only rank what to teach.
- The quality of glosses and translations is the agent's. The tool checks that they exist and that excerpts are verbatim, not that they're right. Have a tutor review a source before relying on it.

## Checklist for a new source

- [ ] `transcript.txt` and `meta.json` (with `durationSec` and `short`)
- [ ] `node tools/ingest/ingest.mjs sources/<id> --review`
- [ ] Fix caption joins (`split` / `noSplit`), list `names`
- [ ] Gloss every word; translate every sentence; split chambers; gloss phrases
- [ ] Write the quest line with verbatim excerpts
- [ ] Re-run: zero warnings, 100% glossed
- [ ] Register in `src/game/sources.js`
- [ ] Open the game, check the islet, the grade, a quest and a chamber
