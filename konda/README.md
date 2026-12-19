# Konda (కొండ, "hill")

A local study app for the first hill of Telugu: the 459 baseline words and phrases and 49 grammar
patterns from Lattice Lessons 1–4. It's built to get you to the point where you can start learning
from real content.

## Run it

**Portable macOS copy:** extract the whole ZIP, then double-click
`start.command`. Keep the Terminal window open while studying. The portable folder includes
the Node runtime, the site and the generated course. No installation is needed.
If Konda is already running on port 5183, close that server before starting a
different copy. Don't open `index.html` directly.

*First launch only:* macOS blocks scripts downloaded from the internet. If double-clicking
says `start.command` can't be opened, Control-click it → **Open** → **Open**. On macOS 15
(Sequoia) and later, double-click once, then go to **System Settings → Privacy & Security**,
scroll down and click **Open Anyway** next to the `start.command` message. Or clear the
download flag for the whole folder in Terminal, once:

```
xattr -dr com.apple.quarantine /path/to/konda-mac
```

*Runtime:* the bundled `runtime/node` is the official Node.js 22 Intel build. On an Apple
Silicon Mac (M1 and later) it runs through Rosetta 2. If Rosetta isn't installed,
`start.command` tells you how to install it. If this Mac already has Node 20 or newer
(from nodejs.org or Homebrew), `start.command` uses that one instead.

On a new computer, go to **Settings → Restore a backup…** and select the JSON
in `backup`. This replaces the destination profile's Konda progress. Export
existing progress first if needed. Restore **once**, not on every launch.
New progress stays in the browser; use **Export backup** before moving again.
Treat the archive as private. The backup and runtime are not served by the website.

Under **Settings → Reading and audio**, choose **Mohan** (male) or **Shruti**
(female) if offered, then **Test voice**. **Refresh voices** asks the browser
for its current list. Availability depends on the browser, device and connectivity.
If a saved voice isn't available, Settings shows which fallback is in use.

Double-click `start.command`, or run:

```
npm start            # → http://localhost:5183
```

Use **Microsoft Edge** for the best chance of natural Telugu voices.
For a source checkout without the portable runtime, install Node first.

## How it teaches

**One new thing at a time.** Every item (a word, a phrase or a grammar pattern) is met first in a
sentence where it is the *only* new thing. This works for 432 of the 459 words. The rest are:
- phrases, which are whole sentences themselves;
- the first six Lesson 1 words;
- a few tight clusters such as *ishtam* and *kaavaali* with their pattern. Here the sentence still
  shows, and the other new word is glossed under it.

A word that brings its own pattern (*tho* "with", *kaani* "but", *kadha* "isn't it") is met
together with that pattern, because the word and its pattern are one thing. A new verb never
arrives in a new tense.

**Order.** The order follows Lattice's curated interleaved order:
- tutor lessons first;
- then the baseline, with kinds of word mixed rather than six near-synonyms side by side;
- grammar patterns slotted in as soon as a sentence can show them.

The build checks every sentence with Lattice's own analyzer, so a sentence never uses a word or
pattern before its turn.

**Words are drilled; grammar isn't.**
- Each word gets a Telugu → English card when you meet it.
- Its English → Telugu card starts once the first card passes a review on a later day:
  recognise first, then produce.
- Patterns get no cards. They come back in sentences, which is where they're acquired.

**Spacing.** Scheduling uses FSRS-4.5, the same model modern Anki uses:
- learning steps of 1 and 10 minutes;
- a just-met word is first quizzed a minute later, after the next new item, not straight away;
- the first review is the next day, then FSRS takes over.

Reviews are shuffled, and the two directions of the same word are kept apart within a session.
New words are interleaved with reviews so both finish together.

**Load brake.** When the day's reviews pass 250, new words halve. A pile-up of reviews is what
breaks a fast ramp.

**Read & listen.** These are sentences made only of words and patterns you've met:
- **Read**: Telugu → understand → check.
- **Listen**: audio first, no text.
- **Say**: English → say it aloud → check.

The sentences lean towards the last 3 days' words, the last week's patterns and your weakest cards.
Consecutive sentences don't share words, and no sentence repeats the same day. Clicking a word
shows its meaning and form. Looking a word up while reading brings its card forward to tomorrow.

## A day at 20 new words

| What | Time | Why |
|---|---|---|
| **Study**: reviews plus 20 new words | ~50–70 min | Deliberate learning is what works below about 90% coverage. |
| **Read & listen**: 2–3 sets of 15 (read, listen, say) | ~20–30 min | Meaning-focused repetition of known material; grammar sinks in here. |
| **Car**: tutor clips and this week's sentences, said out loud | 60 min | Known material, over and over. |

Watch **Progress**:
- **Recall on reviews:** below 80% means you're outrunning your memory. Drop to 15 new words a
  day for a few days and read more. Above 94% means you can go faster.
- **The video meter:** how much of the BHARAT FUTURE CITY video you'd recognise.

The baseline tops out near 55% on that video, because it's news-register Telugu. Past the summit,
the next step is to pre-learn a video's own 150–300 most frequent words, then watch related videos
with Telugu subtitles.

## Your data

Progress is saved in the browser first, so studying works offline. Connect **Google Drive**
(the Study page or **Settings**) and it also syncs to `Lattice/Konda/konda-progress.json` in
your Drive:
- every device signed in to the same Google account gets the same progress;
- syncing happens a few seconds after each change, when Konda opens, when you come back to it,
  and every five minutes;
- the two copies are merged, not overwritten: answers from both are kept, and for a word studied
  on both, the later one wins;
- undo and "forget" aren't brought back by the other copy, and **Reset everything** clears the
  Drive copy too;
- Konda can only see files it made in your Drive. Google sign-ins last about an hour; after
  that, one tap on **Reconnect** catches up, and nothing studied meanwhile is lost.

**Settings → Export backup** still saves a JSON file. **Restore** (or the Study page's import
button) adds a backup's progress to what's there; anything newer is kept.

To start where you are, import a Lattice progress snapshot (on the Study page the first time, or
in **Settings**). Words and patterns you've answered right there become known, and their reviews
are spread over the next few days. You can also mark items in **Words** or press **K** when a known
word comes up.

## Content

`data/konda.json` is generated from the Lattice baseline working copy (`../lattice-baseline`):

```
npm run build-data                 # or set LATTICE_DIR to another Lattice copy
```

The script ([build/build-data.ts](build/build-data.ts)):
- collects candidate sentences from the tutor sets, the lesson models, Lesson 3, the exit-test pool
  and the baseline word frames;
- analyzes each one;
- builds the order.

It reports anything met without a one-new-thing sentence.

Sentences are badged:
- **tutor spelling**: every word is spelled as the tutor wrote it;
- **draft**: composed by the course and not yet checked by the tutor.

`build/future-city.json` is the target video's transcript, with loanwords, names and numbers marked
so they count as free.

## Tests

```
npm test
```

The tests cover:
- FSRS scheduling;
- the learning order;
- a simulated week at 20 words a day, checking the budget, one-new-thing intros and the
  English → Telugu card timing;
- reading selection;
- snapshot import;
- video coverage;
- typed-answer checking.
