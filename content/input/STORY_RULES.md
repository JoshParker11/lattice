# Writing graded Telugu stories for Lattice (story/1)

These rules are for whoever writes a story for the Input tab: an AI agent working from the prompt
the app builds ("Write a new story"), or a person. The prompt adds the learner's word lists, the
level and the topic. Reply with the story's JSON only.

## 1. What a story is for

Comprehensible input: the learner should understand almost every word on the first read, and
meet a few new words often enough to pick them up from context. A story that's too hard is worse
than one that's too easy. When in doubt, use a word the learner knows.

## 2. Levels

"Familiar" means the learner's **known** and **learning** words (and any form of a familiar verb or
noun they've met). "New" means anything else. Names, numbers and the English loanwords people
really use in spoken Telugu (phone, office, bus, help) don't count as new, but are glossed like
every other word.

| Level | Sentences | Words per sentence | Familiar running words | New words (distinct) | Grammar |
|---|---|---|---|---|---|
| 1 | 8–15 | at most 7 | at least 90% | at most 6, each used 3+ times | present, past, future and "-ing" forms from the lessons; yes/no questions with -aa; short dialogue |
| 2 | 15–30 | at most 10 | at least 95% | at most 8, each used 3+ times | add -lo, -ki, -nundi; ekkada/eppudu/enduku questions; "and then" sequences |
| 3 | 30–60 | at most 14 | at least 97% | at most 10, each used 2+ times | add kaani, anduke, tarvaata, -ina (describing with a past verb), ani (quoting) |
| 4 | 60+ (in sections) | at most 18 | at least 98% | at most 12 | anything natural; keep sentences clear |

If the learner's word lists are too small for the level's target, stay at level 1, keep the story
short, and lean on the "in the lessons, not started" words before any word from outside the lists.

## 3. Style

- Spoken, everyday Telugu, like the lessons: the forms people say, not a formal written register.
- Concrete, everyday scenes: home, food, family, travel, work, phone calls, the market. A little
  plot (someone wants something, something goes wrong, it gets sorted) and some dialogue.
- Repeat. Reuse the same words and sentence shapes; a new word should come back several times.
- One idea per sentence. No idioms or wordplay at levels 1–2.
- No details about the learner's own life in stories meant for the repo: the repo is public.
  (Personal stories are fine as private imports.)

## 4. Script, romanization and words

- `te` (Telugu script) is the real text. `ro` is its romanization in the lessons' scheme: long
  vowels doubled (aa, ee, oo), dental త/ద as th/dh, retroflex ట/డ as t/d, ళ as l (ళ్ళ as ll),
  చ as ch, శ/ష as sh. Capitalise the first word of the sentence and names.
- `te` and `ro` must split on spaces into **the same number of words**, in the same order.
  Punctuation stays attached to its word ("వెళ్ళాడు." / "vellaadu."). Quotation marks are fine.
- Write the words as separate words the way they're usually written ("ఈ రోజు", "ఫోన్ చేసింది").

## 5. Glossing every word

`words` has one entry per space-separated word of `te`, in order:

- `en`: what this form means here: "he went", "to the office", "you (informal)".
- `base`, `baseTe`, `baseEn`: the dictionary form, when this word is an inflection. Verbs use the
  lessons' -atam form (vellatam / వెళ్ళటం / to go; cheyatam / చేయటం / to do); nouns their plain
  form (illu / ఇల్లు / house, home). Leave them out when the word is already its dictionary form.
- `g`: a short grammar note on the form, for anything inflected: "past, he: -aadu",
  "to: -ki", "is doing, I: -thunnaanu", "question: -aa". Keep the same wording for the same ending
  across stories.
- `name: true` for people's and places' names (with `en` like "Ravi" or "to Ravi").

A sentence may have a `note`: one or two plain sentences about grammar the learner hasn't seen
before. Leave it out otherwise.

## 6. The file

```json
{
  "lattice": "story/1",
  "id": "l1-ravi-at-home",
  "title": "Ravi intlo",
  "titleTe": "రవి ఇంట్లో",
  "titleEn": "Ravi at home",
  "level": 1,
  "date": "2026-12-08",
  "summary": "One line in English: what happens.",
  "tags": ["home", "phone"],
  "sentences": [
    {
      "te": "నిన్న రవి ఆఫీసుకి వెళ్ళాడు.",
      "ro": "Ninna Ravi aafeesuki vellaadu.",
      "en": "Yesterday Ravi went to the office.",
      "words": [
        { "en": "yesterday" },
        { "en": "Ravi", "name": true },
        { "en": "to the office", "base": "aafeesu", "baseTe": "ఆఫీసు", "baseEn": "office", "g": "to: -ki" },
        { "en": "he went", "base": "vellatam", "baseTe": "వెళ్ళటం", "baseEn": "to go", "g": "past, he: -aadu" }
      ]
    }
  ]
}
```

- `id`: lower-case letters, digits and dashes; start with the level (`l1-`, `l2-`…).
- `sections` (optional, for longer stories): `[{ "title": "…", "from": 0 }, …]`, `from` being the
  index of the section's first sentence.

## 7. Before you reply

1. Count the words in `te` and `ro` for every sentence: equal, and equal to `words`.
2. Check every new word against the lists: within the level's limit, each repeated enough.
3. Read it as the learner would: could they follow it on one read?
4. Reply with the JSON only: no explanation before or after.
