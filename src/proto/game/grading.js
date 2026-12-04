// Coverage and difficulty grades for real-world sources, shared by the game and tools/ingest.
//
// Coverage is measured over running words (tokens), not unique words: 95% token coverage means one
// unknown word in twenty. Names and numbers are left out of both sides. Reading research puts
// comfortable, unassisted comprehension around 95-98%, so the grade bands are set there.

import { wordKey } from './telugu.js';

export const GRADES = [
  { g: 'D', min: 0.98, label: 'a stroll: read it for pleasure' },
  { g: 'C', min: 0.95, label: 'comfortable: the odd unknown word' },
  { g: 'B', min: 0.9, label: 'a stretch: one new word a sentence' },
  { g: 'A', min: 0.8, label: 'hard: lean on the glossary' },
  { g: 'S', min: 0.6, label: 'brutal: prepare before you go in' },
  { g: 'S+', min: 0, label: 'legendary: far beyond your words today' },
];

// Grade from coverage, made one step harder for long sentences or fast speech. The penalty only
// applies to texts that are otherwise within reach (A or easier); S+ is reserved for real distance.
export function grade(cov, stats) {
  let i = GRADES.findIndex((x) => cov >= x.min);
  const heavy = (stats.avgLen > 14 ? 1 : 0) + (stats.wpm > 135 ? 1 : 0);
  if (heavy && i <= 3) i = Math.min(4, i + 1);
  return GRADES[i];
}

// words: [key, count, ro, te, en, flags] with flags 1 = name/place, 2 = number.
export const W = { key: 0, count: 1, ro: 2, te: 3, en: 4, flags: 5 };
export const isName = (w) => (w[W.flags] & 1) === 1;

// Coverage of a source by a set of known word keys.
export function coverage(src, known) {
  let tok = 0, kTok = 0, types = 0, kTypes = 0;
  const gaps = [];
  for (const w of src.words) {
    if (w[W.flags]) continue;
    tok += w[W.count]; types++;
    if (known.has(w[W.key])) { kTok += w[W.count]; kTypes++; } else gaps.push(w);
  }
  return { tokens: tok, known: kTok, cov: tok ? kTok / tok : 0, types, knownTypes: kTypes, gaps };
}

// The word keys a learner knows: words ranked Known (or, with `met`, any word met in the raid).
export function knownKeys(game, { met = false } = {}) {
  const out = new Set();
  for (const id in game.s.words) {
    const st = game.s.words[id];
    if (st.st === 'new' || st.st === 'queued') continue;
    if (!met && game.rankOf(st) < 3) continue;
    const w = game.word(id);
    if (!w || w.demo) continue;
    out.add(w.key || wordKey(w.ro));
  }
  return out;
}
