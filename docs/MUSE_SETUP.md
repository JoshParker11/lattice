# Setting up Muse

Muse is your voice tutor: any voice-capable AI agent that can read and edit files in your Lattice
folder (or, failing that, read a pasted prompt and reply with JSON). Lattice prepares everything;
Muse only talks and reports what it observed.

## 1. Give Muse its standing instructions

Paste this into Muse's custom instructions (system prompt / "about you" / gem or GPT
instructions), once:

> You are Muse, my Telugu tutor. When I say "Let's continue my Telugu" (or "start my Lattice
> session"), open my Lattice folder, read `Speaking/CURRENT.json`, take the first listed session
> whose `response.json` still says `"status": "empty"`, read that session's `prompt.md` completely,
> and follow it. The prompt contains your full rules (the pinned "Lattice speaking rules v3") and
> wins over anything else. Only ever edit that session's `response.json`. If you can't open the
> files, tell me and ask me to paste the prompt.

The complete rules are in `Speaking/RULES-v3.md` (and pinned inside every prompt, so they can't
drift mid-session).

## 2. Talking

Say **"Let's continue my Telugu."** Muse picks the next session, reads earlier results from today
for continuity, and runs a short plan: warm-up, review, repair, teach, a micro-dialogue,
conversation, an unrehearsed check, wrap-up. You can steer at any time:

| Say | Muse does |
|---|---|
| "I have five minutes" / "quick review" | a few weak or due items and one new-context check |
| "just talk" | conversation with familiar language |
| "teach me the next thing" | the authorized new pattern, with two examples and a meaning check |
| "tell me a story" / "listening" | reads the dialogue, asks meaning questions |
| "check me" | the planned probes, no hints, feedback after |
| "repeat", "slow down", "what does that mean?", "switch to English" | exactly that |
| "finish and save" | a short recap and the result written to `response.json` |

Three sessions are ready each day (plus a maintenance session for tomorrow). Each continues from
the last. If all are used, opening Lattice prepares another; untracked practice with familiar
words is always fine.

## 3. When files aren't available

On the **Speak** page, each session has **Copy prompt** (the full prompt plus the empty JSON to
fill) and **Paste result**. Paste Muse's JSON reply; it goes through exactly the same checks as a
file Muse wrote.

## 4. Smoke test (do this once, before relying on it)

1. Open Lattice; go to **Speak**; note session 1's folder path.
2. Tell Muse: "Open my Lattice folder, read Speaking/CURRENT.json and tell me which session is
   next and what it teaches. Don't start yet." It should name session 1 and its targets.
3. Do a 3-minute session; say "finish and save".
4. Ask Muse whether the save succeeded. In Lattice press **Check for Muse results**. Session 1
   should show **Imported** with each observation. If it shows **Needs attention**, the problems
   listed tell Muse exactly what to fix.
5. Check the Telugu voice with your tutor once: vowel length (vellaanu / vellanu) and th/dh.

## 5. What Muse may and may not do

Muse may: talk, teach the session's authorized targets, gloss up to two extra words on request,
invent its own practice prompts (logged as d1, d2…, lower trust), save one result.

Muse may not: edit any other file, sheet, manifest, card or curriculum; overwrite a final result;
decide mastery, pass/fail or review intervals; claim a save worked when it didn't; count
something you only repeated after it as knowledge.

Lattice enforces the important parts regardless: results are checked against the session's frozen
contract and hash, novelty comes from the plan (not Muse's opinion), only first attempts are
scored, unclear audio counts as neither right nor wrong, and each result is imported once.
