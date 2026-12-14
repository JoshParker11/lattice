# Study method: what changed and why

This document explains the December 2026 refinement of how Lattice paces study, after about two
weeks of daily use. It covers what wasn't working, what the research says, every change with its
evidence and cost, where interleaving now happens, what deliberately stayed the same, every
setting that can be tuned or reverted, and which signals say to slow down or speed up.

The short version is [METHODOLOGY_SUMMARY.md](METHODOLOGY_SUMMARY.md). How the engine works is in
[ARCHITECTURE.md](ARCHITECTURE.md).

## Contents

1. [What wasn't working](#1-what-wasnt-working)
2. [Six principles from the research](#2-six-principles-from-the-research)
3. [The changes](#3-the-changes)
4. [Interleaving: where it helps and where it now happens](#4-interleaving-where-it-helps-and-where-it-now-happens)
5. [Time: before and after](#5-time-before-and-after)
6. [What stayed the same, and why](#6-what-stayed-the-same-and-why)
7. [Settings: tuning and reverting](#7-settings-tuning-and-reverting)
8. [Signals to slow down or speed up](#8-signals-to-slow-down-or-speed-up)
9. [Limits of the evidence](#9-limits-of-the-evidence)
10. [References](#10-references)

---

## 1. What wasn't working

The progression engine works: units teach one contrast at a time, an unrehearsed typed check opens
the next unit, and grammar practice mixes forms once each is secure. The friction was in how much
each unit cost and in what that time went to.

| Observation | Cause in the code (before) | Why it matters |
|---|---|---|
| 12–14 units a week, each set up like a full day | A bonus unit got its own learn, cards, listen, **practice**, check and **speaking** tasks, all repeated for every unit opened early | The same practice and speaking were done twice; the day's plan grew with every unit |
| Flashcard time was dominated by sentences | Each unit started up to 6 words **and 4 sentences** as cards, both directions | Sentence cards take almost twice as long per showing (the planner's own estimate: 16 s vs 9 s) and are memorized as one fixed string |
| Many first-day showings | Three same-day learning steps (1, 5 and 15 minutes) for every new card | 60 showings for a unit's 20 new cards before any spaced review |
| A word's two sides came back to back | The queue was in due order, so both sides of a new word, due at the same moment, sat next to each other | The second side was answered from what you'd just seen, not recalled: a repetition with little learning in it, and a false sense of knowing |
| Correct grammar failed on spelling | Typed answers had to match the romanization exactly (e.g. *velthunanu* for *velthunnaanu* failed) | A romanization slip was marked wrong, sent back, and counted against the unit's check, though the grammar was right |

## 2. Six principles from the research

These are the findings the changes rest on. The studies are listed in [References](#10-references).

**P1. Spaced retrieval across days does most of the work; extra same-day repetitions add little.**
Rawson & Dunlosky (2011) varied how many correct recalls learners reached in the first session
(1 to 4) and how many later relearning sessions followed. Going from 1 to 3 first-session recalls
raised one-month recall only from about 33% to 38% (not reliable, p = .054); later relearning
sessions mattered far more (about 56% with three sessions vs 38% with one), and the two effects
overlapped (more of one made the other matter less). Nakata (2017) found the same for L2 words:
more retrievals in one session help, but per minute spent, fewer retrievals in the session were
more efficient. Kim & Webb's (2022) meta-analysis of L2 studies: spaced practice beats massed,
and longer spacing is better when the test is later. In a semester-long course, review scheduled
from each learner's own history improved end-of-term retention (Lindsey et al. 2014), which is
what an SRS does.

**P2. A recall only counts if the answer isn't still in your head.** Pyc & Rawson (2009): items
retrieved after a long lag (34 other items in between) were remembered much better than items
retrieved after a short one (6 items), even though the long lag made practice harder. Karpicke &
Roediger (2007): delaying the first test a little improved retention (about 52% vs 44%). Kornell
(2009): studying one big shuffled stack beat several small stacks for 90% of learners, yet 72%
believed the small stacks had worked better. Feeling fluent during practice is a poor guide to
what will be remembered.

**P3. Words are learned efficiently as pairs; patterns are learned by meeting them in varied new
sentences, not by memorizing one.** Webb (2007): adding one glossed example sentence to a word
pair added nothing measurable to what was learned about the word. Laufer & Shmueli (1997): words
alone and words in a single sentence were remembered about equally well. Prince (1996): learning
with translations produced more words than learning in context, especially for less advanced
learners. Bolger et al. (2008): meeting a word in several different contexts built better meaning
knowledge than one context repeated. Nakata & Elgort (2021) found spacing helps sentence-level
learning too, so sentences still need spaced encounters; the question is only what form those
take.

**P4. Interleaving helps when the skill is telling similar things apart, not for word lists.**
Brunmair & Richter's (2019) meta-analysis: interleaving helps overall (g = 0.42), most when the
categories are similar and hard to tell apart, and it *hurt* for learning words (g = −0.39).
Nakata & Suzuki (2019): mixing five English grammar structures gave better one-week retention
than practising them in blocks (d = 0.64), even though accuracy during practice was lower (77% vs
87%). Pan et al. (2019): interleaved Spanish verb conjugation practice paid off only when practice
spanned two sessions. Carpenter & Mueller (2013): blocking was better for first learning French
pronunciation rules. Taken together: practise something new on its own first, then mix it with
its look-alikes, across sessions.

**P5. Spend effort on meaning and form, not on spelling a romanization.** Barcroft (2006): being
made to write new words while learning them *reduced* how well they could be produced later;
Barcroft's (2002) TOPRA model explains this as attention spent on one aspect (spelling) taken from
another (meaning, form). Nakata (2016): when spelling isn't the goal, formats that don't demand
exact spelling are preferable. Saying an answer to yourself works as well as typing it (Smith,
Roediger & Karpicke 2013, covert vs overt retrieval), and typing works as well as speaking
(Putnam & Roediger 2013). The one caution is self-grading: people overrate what they know
(Dunlosky & Rawson 2012), and seeing the correct answer before judging helps (Rawson & Dunlosky
2007).

**P6. Mastery gates work; overlearning doesn't; new patterns spread across days last longer.**
Mastery learning programmes have a solid average effect (Kulik et al. 1990, ES 0.52). Drilling past
mastery in one sitting is inefficient (Rohrer et al. 2005); spreading the same practice over
sessions nearly doubled four-week scores in Rohrer & Taylor (2006). For L2 grammar specifically,
distributed practice beats massed at delayed tests (Bird 2010; Rogers 2015; Suzuki 2017; Suzuki &
DeKeyser 2017; Kasprowicz et al. 2019). Nakata & Webb (2016): the number of words studied at once
matters little; spacing matters. No study gives a number of new grammar patterns per day.

## 3. The changes

Each change lists what it was, what it is now, the evidence, and its cost.

### 3.1 Sentences leave the flashcard deck

**Before.** Each unit started up to 4 sentences as flashcards (both directions), next to its
words.
**Now.** Flashcards are for words and fixed chunks only (`SENTENCE_FLASHCARDS = false`,
[packet.ts](../src/core/packet.ts)). A unit's sentences are shown on its Learn page under
*Sentences you'll meet in practice and speaking* and on the day's Learn card, then come back as
practice prompts, dialogues, shadowing and speaking turns, which are new each time. Free shadowing
draws on the sentences of every unit you've reached; it no longer waits for a sentence card to
start. Old sentence cards keep their history but are no longer scheduled, so switching the
setting back resumes them where they were.

**Why.** A sentence card trains recall of one fixed string. What the gates measure, and what
conversation needs, is building a new sentence with the pattern (P3). Varied new sentences build
that better than one repeated sentence (Bolger et al. 2008), and Lattice already brings sentences
back on a spaced schedule through the construction ladder (1 → 3 → 7 → 14 → 30 days), so the
spacing that helps sentence learning (Nakata & Elgort 2021) is kept. The words in those sentences
stay on cards, where pairs are efficient (Webb 2007; Prince 1996). Your own observation, that
recall in practice prompts did more than sentence reviews, fits this.

**Honest caveat.** No study directly compares the efficiency of sentence flashcards with word
cards plus varied practice. This change combines the indirect evidence above with the observed
time cost.

**Cost saved.** About 54% of flashcard time per unit (see [Time](#5-time-before-and-after)).

### 3.2 Two same-day steps instead of three

**Before.** A new card was shown at 1, 5 and 15 minutes on its first day.
**Now.** 1 and 10 minutes, then tomorrow (`LEARNING_STEPS_MIN = [1, 10]`,
[srs.ts](../src/core/srs.ts)). These are Anki's current defaults. Relearning after a lapse stays
at 10 minutes.

**Why.** The third same-day recall buys little once spaced reviews follow, and the later reviews
are where retention comes from (P1: Rawson & Dunlosky 2011; Nakata 2017). The longer second step
(10 rather than 5 minutes) also makes that recall more effortful and so more useful (P2).

**Cost saved.** One showing per card on its first day: 12 showings per unit.

### 3.3 Shuffled reviews, with a word's two sides kept apart

**Before.** Cards came in due order. Both sides of a new word fall due together, so they usually
sat next to each other, and a card answered in the session went back exactly 4 cards later,
often right beside its other side.
**Now.** Each session's queue is shuffled with a seed (the date, direction and mode, so a reload
or sync keeps the same order) and then spaced so the two sides of a word are at least 8 cards
apart (`SIBLING_GAP`), or as far apart as a short queue allows (half its length: 6 apart in a
queue of 12). A card you miss comes back after 5 others; one still in its first-day steps comes
back after at least 8, or half the remaining queue, whichever is more. Neither lands next to its
other side. Old reviews, new cards and both directions are mixed together, across units.

**Why.** Seeing *nenu → I* and then *I → nenu* one card later is reading, not recall (P2: Pyc &
Rawson 2009; Karpicke & Roediger 2007). Shuffling across units also avoids grouping related words
(all family words together, say), which makes them interfere with each other (Tinkham 1993;
Waring 1997). Expect the session to feel harder; that is the effect working, not a sign it's
worse (Kornell 2009; Nakata & Suzuki 2019).

**Cost.** None in time. Fewer cards will feel easy, so "Good" may be pressed a little less often
at first.

### 3.4 Spelling doesn't count; grammar does

**Before.** A typed answer had to match the romanized words exactly.
**Now.** Before an answer is judged, each typed word that isn't a real word in the curriculum is
read as the nearest real word: up to 1 letter off for words of 4–6 letters, 2 for longer words,
none for words of 1–3 letters ([drills.ts](../src/core/drills.ts), `spellingTolerance`,
`nearestWord`). If two real words are equally near, the one the prompt expects wins; if it's still
a tie, the word is left as typed. The feedback says how it was read: *Read "velthunaanu" as
velthunnaanu: spelling doesn't count against you.* Telugu script answers work as before, and
*d/dh* variants are still accepted.

**What stays wrong.** A typed word that is itself a real word is never changed. Several Telugu
contrasts differ by one letter: *vellaanu* (I went) vs *vellanu* (I won't go), *thinnaanu* vs
*thinanu*, *-aanu* (I) vs *-aaru* (you, respectful). Those are grammar, so they are still marked
wrong, with the same diagnosis as before ("You chose I; this needed you (respectful)"). This is
why the checker doesn't simply ignore vowel length or doubled letters.

**Why.** The aim is meaning and form, not a romanization's spelling conventions (P5: Barcroft
2002, 2006; Nakata 2016). This applies to practice, repair and the unit checks alike, so a slip no
longer delays a gate.

**Cost.** A misspelling that happens to land on another real word is still marked wrong. With the
current curriculum that is rare, and when it happens it is usually a real contrast worth noticing.

### 3.5 One practice task and one speaking session a day

**Before.** Every bonus unit added its own *Practise and transform* task (8 drills) and its own
*Speak it* session, on top of the day's.
**Now.** A bonus unit adds only what is new about it: its pattern (Learn), its words, its
listening and its check. Its drills join the day's mixed practice rounds (a bonus unit is part of
the day's units, so practice already includes it), and the speaking session already covers it.
So there is one practice task and one speaking task a day, however many units you open.

**Why.** The separate bonus practice was a second block of the same drills, practised alone; in
the shared rounds the new unit's forms are mixed with the day's other forms once they're ready,
which is where interleaving helps (P4). The separate speaking task repeated a session that already
included the unit. The unit's check is untouched, so nothing opens without evidence.

**Cost saved.** Up to about 15 minutes of duplicated tasks per bonus unit.

### 3.6 A nudge at the third unit of the day

**Before.** Bonus units chained with no limit and no comment.
**Now.** Still no limit. When the bonus is your third new unit that day (`MANY_UNITS_A_DAY = 3`),
its note adds: *That makes 3 new units today: new patterns spread over days last longer, and
tomorrow's mixed practice brings today's back.*

**Why.** Spreading new grammar over days improves delayed retention (P6: Bird 2010; Suzuki 2017;
Rohrer & Taylor 2006), and the delayed check (20 hours or more later) is the app's own test of
that. Two units a day, the pace you've been keeping, is reasonable; past that, new patterns start
competing for the same consolidation. It is a nudge because the gate and the delayed check, not a
quota, are what decide.

## 4. Interleaving: where it helps and where it now happens

You asked whether more interleaving is worthwhile. The evidence says: yes for grammar, which
Lattice already does and now does more consistently; no for word cards, where what helps is
spacing and lag; and there is no good evidence for mixing activity types just for the sake of it.

| Layer | What happens now | Evidence |
|---|---|---|
| Grammar practice | Each form is practised **on its own** until it's acquired (4 of the last 5 different sentences right, unaided), then **paired with one look-alike** (e.g. *-aanu* vs *-aaru*), then **mixed widely** once choosing is reliable. A round of 10: 2 targeted, 4 contrast, 2 earlier material, 2 words. Bonus units now join these same rounds instead of a separate block | Blocked first, then mixed (Carpenter & Mueller 2013); mixing similar forms (Brunmair & Richter 2019; Nakata & Suzuki 2019); across sessions (Pan et al. 2019) |
| Across days | The construction ladder (1 → 3 → 7 → 14 → 30 days), the delayed check, and 2 earlier-material items in every round bring older patterns back among new ones | Distributed grammar practice (Bird 2010; Suzuki 2017; Kim & Webb 2022) |
| Flashcards | Shuffled across units and directions, a word's two sides kept apart. This is spacing within the session, not category interleaving: it avoids clusters of related words rather than mixing categories on purpose | Lag (Pyc & Rawson 2009); semantic clustering interferes (Tinkham 1993; Waring 1997); category interleaving hurts word learning (Brunmair & Richter 2019) |
| Speaking | The day's units plus review from earlier units, weak spots first, and a mixed pair once two alternatives come without help | Retrieval across contexts (Bolger et al. 2008) |

**What wasn't added.** Rotating between cards, practice and listening every few minutes. The
interleaving research is about mixing *problem types within a skill*, not switching tasks, and
switching has its own cost.

**One practical step that is supported:** if you do two units in a day, do them in two sittings
(for example, unit A in the morning; reviews and unit B in the evening). The second sitting then
opens with a spaced retrieval of the first unit's material. This is a judgment from the spacing
research (P1, P6), not a tested protocol for this exact case.

## 5. Time: before and after

Estimates use the planner's own timings (9 s per word-card showing, 16 s per sentence-card
showing), assume every answer is "Good", and use the scheduler's actual intervals: the first-day
steps, then reviews on days 1, 4 and 12 (the next comes around day 32). Misses add to
both columns, and sentence cards were missed more often, so the real saving is likely larger.

| Per unit | Before | Now |
|---|---|---|
| New cards | 6 words + 4 sentences, ×2 directions = 20 | 6 words ×2 = 12 |
| First-day showings | 20 × 3 steps = 60 (about 12 min) | 12 × 2 steps = 24 (about 4 min) |
| Card time over the unit's first month | about 24 min | about 9 min |
| Separate bonus practice and speaking | up to about 15 min per bonus unit | none (folded into the day's tasks) |

At your pace of about 13 units a week, flashcards alone go from roughly 44 minutes a day to
roughly 17, a saving of about **27 minutes a day**, before counting misses, spelling repeats and
the duplicated bonus tasks. That time is meant to go into practice rounds, listening, shadowing
and speaking: the parts that build use rather than recognition.

## 6. What stayed the same, and why

| Kept | Why |
|---|---|
| Unit gates need typed, unaided answers on new sentences; self-marked answers ("I said it aloud", flashcards) never open a unit | Mastery gating works (Kulik et al. 1990). A gate is a measurement, and a typed answer can be checked; a self-mark can't (Dunlosky & Rawson 2012) |
| Both card directions (Telugu → English and English → Telugu) | Learning to produce builds more kinds of word knowledge than recognition alone (Webb 2009; Griffin & Harley 1996; Schneider et al. 2002), and the two directions don't fully transfer (Mondria & Wiersma 2004) |
| Up to 6 new words per unit; halved automatically when reviews take over 35% of the day or recent misses exceed 20% | Set size matters little (Nakata & Webb 2016); the load-based brake is the right kind of limit |
| Targeted → contrast → mixed stages and their thresholds | Matches the evidence on blocking first and mixing look-alikes later (section 4) |
| The construction ladder and the delayed check | Distributed practice and successive relearning (Rawson & Dunlosky 2022; Bird 2010) |
| "I said it aloud" in practice | Saying an answer to yourself is as good for learning as typing it (Smith et al. 2013; Putnam & Roediger 2013), and it's faster. Use it freely in practice rounds; type in the checks, which need typed evidence |
| Missed days are never caught up | Avoids review debt spirals; the load brake handles backlog |

## 7. Settings: tuning and reverting

All are constants in `src/core/` or the Review page. Each change can be reverted independently.

| Setting | Where | Now | Before | Effect |
|---|---|---|---|---|
| `SENTENCE_FLASHCARDS` | [packet.ts](../src/core/packet.ts) | `false` | (always on) | `true` brings sentence cards back, with their history, capped at `CAPS.sentences` (4) per unit |
| `LEARNING_STEPS_MIN` | [srs.ts](../src/core/srs.ts) | `[1, 10]` | `[1, 5, 15]` | Same-day steps for a new card, in minutes |
| `SIBLING_GAP` | [srs.ts](../src/core/srs.ts) | `8` | (none: due order) | Minimum cards between a word's two sides |
| `AGAIN_AFTER`, `LATER_AFTER` | [Review.tsx](../src/ui/views/Review.tsx) | 5; max(8, half the rest) | 4 for both | Where a missed or still-learning card returns in the session |
| `spellingTolerance` | [drills.ts](../src/core/drills.ts) | 0 / 1 / 2 letters by word length | exact match | Return 0 always to require exact spelling again |
| `MANY_UNITS_A_DAY` | [packet.ts](../src/core/packet.ts) | `3` | (no nudge) | The bonus unit number that triggers the spread-it-out note |
| Bonus practice and speaking tasks | `workState` in [packet.ts](../src/core/packet.ts) | none | one each per bonus unit | Restoring them means reinstating the removed `bonus-speak` objective and the bonus practice objective |

To see the order algorithm's behaviour, `src/core/srs.test.ts` has the review-order tests; the
spelling rules are tested in `src/core/drills.test.ts`.

## 8. Signals to slow down or speed up

Earlier you asked where the breakpoints are for too much new input. No study gives a fixed number
for a learner like you; the most reliable guide is your own delayed performance. Lattice already
watches some of these.

| Signal | Where to see it | What it means | What to do |
|---|---|---|---|
| Reviews take more than about a third of the day | Today (new words are halved automatically above 35%, stopped above 50%) | New words are arriving faster than they're being consolidated | Let the brake work; don't open bonus units that day |
| More than about 1 in 5 reviews missed | Review (the planner halves new words above 20%) | Intervals are outrunning memory | Same; notice which words keep lapsing and give them a memory hook (an image, a sound-alike, a sentence about you) |
| Delayed checks failing (20+ hours after a pass) | Today's repair task, Progress | Units are passing on short-term memory | One unit a day for a few days; take the repair tasks first |
| The same mix-up keeps showing (e.g. *-aanu* / *-aaru*) | Progress › Most common mix-ups (30 days), the weekly report | The contrast isn't secure | Keep going: contrast practice targets it automatically; mention it to the tutor |
| All of the above are quiet at 2 units a day | | You have room | A third unit on some days is fine; the nudge is a reminder, not a limit |

## 9. Limits of the evidence

- Most studies are short laboratory or classroom studies with learners of English, Spanish,
  French or Japanese; none are on Telugu or on a self-paced learner over a year.
- No study measures the efficiency of sentence flashcards against word cards plus varied practice
  (section 3.1 combines indirect evidence).
- No study gives a safe number of new grammar patterns per day; `MANY_UNITS_A_DAY` and the load
  thresholds are judgment, to be tuned from your own data (section 8).
- Effect sizes from meta-analyses are averages; the direction of the effects (spacing, lag,
  blocked-then-mixed for grammar) is more reliable than their size.

## 10. References

- Anki Manual. Deck options: learning steps (default 1m 10m). <https://docs.ankiweb.net/deck-options.html>
- Barcroft, J. (2002). Semantic and structural elaboration in L2 lexical acquisition. *Language Learning*.
- Barcroft, J. (2006). Can writing a new word detract from learning it? More negative effects of forced output during vocabulary learning. *Second Language Research*.
- Bird, S. (2010). Effects of distributed practice on the acquisition of second language English syntax. *Applied Psycholinguistics*.
- Bolger, D. J., Balass, M., Landen, E., & Perfetti, C. A. (2008). Context variation and definitions in learning the meanings of words. *Discourse Processes*.
- Brunmair, M., & Richter, T. (2019). Similarity matters: A meta-analysis of interleaved learning and its moderators. *Psychological Bulletin*.
- Carpenter, S. K., & Mueller, F. E. (2013). The effects of interleaving versus blocking on foreign language pronunciation learning. *Memory & Cognition*.
- Dunlosky, J., & Rawson, K. A. (2012). Overconfidence produces underachievement: Inaccurate self evaluations undermine students' learning and retention. *Learning and Instruction*.
- Griffin, G., & Harley, T. A. (1996). List learning of second language vocabulary. *Applied Psycholinguistics*.
- Karpicke, J. D., & Roediger, H. L. (2007). Expanding retrieval practice promotes short-term retention, but equally spaced retrieval enhances long-term retention. *Journal of Experimental Psychology: Learning, Memory, and Cognition*.
- Karpicke, J. D., & Roediger, H. L. (2008). The critical importance of retrieval for learning. *Science*.
- Kasprowicz, R. E., Marsden, E., & Sephton, N. (2019). Investigating distribution of practice effects for the learning of foreign language verb morphology in the young learner classroom. *The Modern Language Journal*.
- Kim, S. K., & Webb, S. (2022). The effects of spaced practice on second language learning: A meta-analysis. *Language Learning*.
- Kornell, N. (2009). Optimising learning using flashcards: Spacing is more effective than cramming. *Applied Cognitive Psychology*.
- Kulik, C.-L. C., Kulik, J. A., & Bangert-Drowns, R. L. (1990). Effectiveness of mastery learning programs: A meta-analysis. *Review of Educational Research*.
- Laufer, B., & Shmueli, K. (1997). Memorizing new words: Does teaching have anything to do with it? *RELC Journal*.
- Lindsey, R. V., Shroyer, J. D., Pashler, H., & Mozer, M. C. (2014). Improving students' long-term knowledge retention through personalized review. *Psychological Science*.
- Mondria, J.-A., & Wiersma, B. (2004). Receptive, productive, and receptive + productive L2 vocabulary learning: What difference does it make? In P. Bogaards & B. Laufer (Eds.), *Vocabulary in a Second Language*. John Benjamins.
- Nakata, T. (2016). Effects of retrieval formats on second language vocabulary learning. *International Review of Applied Linguistics in Language Teaching*.
- Nakata, T. (2017). Does repeated practice make perfect? The effects of within-session repeated retrieval on second language vocabulary learning. *Studies in Second Language Acquisition*.
- Nakata, T., & Elgort, I. (2021). Effects of spacing on contextual vocabulary learning. *Second Language Research*.
- Nakata, T., & Suzuki, Y. (2019). Mixing grammar exercises facilitates long-term retention: Effects of blocking, interleaving, and increasing practice. *The Modern Language Journal*.
- Nakata, T., & Webb, S. (2016). Does studying vocabulary in smaller sets increase learning? The effects of part and whole learning on second language vocabulary acquisition. *Studies in Second Language Acquisition*.
- Pan, S. C., Tajran, J., Lovelett, J., Osuna, J., & Rickard, T. C. (2019). Does interleaved practice enhance foreign language learning? The effects of training schedule on Spanish verb conjugation skills. *Journal of Educational Psychology*.
- Prince, P. (1996). Second language vocabulary learning: The role of context versus translations as a function of proficiency. *The Modern Language Journal*.
- Putnam, A. L., & Roediger, H. L. (2013). Does response mode affect amount recalled or the magnitude of the testing effect? *Memory & Cognition*.
- Pyc, M. A., & Rawson, K. A. (2009). Testing the retrieval effort hypothesis: Does greater difficulty correctly recalling information lead to higher levels of memory? *Journal of Memory and Language*.
- Rawson, K. A., & Dunlosky, J. (2007). Improving students' self-evaluation of learning for key concepts in textbook materials. *European Journal of Cognitive Psychology*.
- Rawson, K. A., & Dunlosky, J. (2011). Optimizing schedules of retrieval practice for durable and efficient learning: How much is enough? *Journal of Experimental Psychology: General*.
- Rawson, K. A., & Dunlosky, J. (2022). Successive relearning: An underexplored but potent technique for obtaining and maintaining knowledge. *Current Directions in Psychological Science*.
- Rogers, J. (2015). Learning second language syntax under massed and distributed conditions. *TESOL Quarterly*.
- Rohrer, D., & Taylor, K. (2006). The effects of overlearning and distributed practise on the retention of mathematics knowledge. *Applied Cognitive Psychology*.
- Rohrer, D., Taylor, K., Pashler, H., Wixted, J. T., & Cepeda, N. J. (2005). The effect of overlearning on long-term retention. *Applied Cognitive Psychology*.
- Schneider, V. I., Healy, A. F., & Bourne, L. E. (2002). What is learned under difficult conditions is hard to forget: Contextual interference effects in foreign vocabulary acquisition, retention, and transfer. *Journal of Memory and Language*.
- Smith, M. A., Roediger, H. L., & Karpicke, J. D. (2013). Covert retrieval practice benefits retention as much as overt retrieval practice. *Journal of Experimental Psychology: Learning, Memory, and Cognition*.
- Suzuki, Y. (2017). The optimal distribution of practice for the acquisition of L2 morphology: A conceptual replication and extension. *Language Learning*.
- Suzuki, Y., & DeKeyser, R. (2017). Effects of distributed practice on the proceduralization of morphology. *Language Teaching Research*.
- Tinkham, T. (1993). The effect of semantic clustering on the learning of second language vocabulary. *System*.
- Waring, R. (1997). The negative effects of learning words in semantic sets: A replication. *System*.
- Webb, S. (2007). Learning word pairs and glossed sentences: The effects of a single context on vocabulary knowledge. *Language Teaching Research*.
- Webb, S. (2009). The effects of receptive and productive learning of word pairs on vocabulary knowledge. *RELC Journal*.
