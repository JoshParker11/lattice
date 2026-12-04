#!/usr/bin/env node
// Ingest a real-world Telugu source (video/podcast transcript) into a dungeon for the game.
//
//   node tools/ingest/ingest.mjs sources/<id>            analyse and write the game module + report
//   node tools/ingest/ingest.mjs sources/<id> --review   also print what the agent should annotate
//
// Input folder:  transcript.txt (Telugu script, any line breaks), meta.json, annotations.json (optional,
//                written by the agent/editor: glosses, names, translations, chambers, the quest line).
// Output:        src/game/sources/<id>.js (loaded by the game) and sources/<id>/report.md.
// See docs/INGESTION.md for the whole process.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalize, tokenize, romanize, stem, aksharas, isTeluguWord, capitalize, wordKey } from '../../src/game/telugu.js';
import { grade, coverage, GRADES } from '../../src/game/grading.js';
import { LESSONS } from '../../src/game/content.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dir = path.resolve(process.argv[2] || 'sources/vidya-telugu-history');
const review = process.argv.includes('--review');
const read = (f, d = null) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : d);
const meta = JSON.parse(read('meta.json', '{}'));
const ann = JSON.parse(read('annotations.json', '{}'));
const id = meta.id || path.basename(dir);

// ------------------------------------------------------------------ 1. clean
// Caption line breaks are spaces; sentence punctuation often has no space after it.
let text = normalize(read('transcript.txt'))
  .replace(/\r?\n/g, ' ')
  .replace(/([.?!])(?=\S)/g, '$1 ')
  .replace(/(\d)(?=[\u0c00-\u0c7f])/g, '$1 ')
  .replace(/([\u0c00-\u0c7f])(?=\d)/g, '$1 ')
  .replace(/\s+/g, ' ')
  .trim();
for (const [a, b] of Object.entries(ann.fix || {})) text = text.split(a).join(b);

// ------------------------------------------------------------------ 2. un-glue caption joins
// Auto-captions glue the last word of one caption to the first of the next (జీవనదిమన = జీవనది + మన).
// A token is split where both halves stand alone elsewhere in the text; candidates go in the report
// so a reviewer can veto them (annotations.noSplit) or add missed ones (annotations.split).
const rawTokens = tokenize(text).filter((t) => !t.num && !t.latin).map((t) => t.t);
const freq = new Map();
for (const t of rawTokens) freq.set(t, (freq.get(t) || 0) + 1);
const stemFreq = new Map();
for (const t of rawTokens) { const k = stem(romanize(t)); stemFreq.set(k, (stemFreq.get(k) || 0) + 1); }
const standalone = (p, self) => (freq.get(p) || 0) - (p === self ? 1 : 0);
const noSplit = new Set(ann.noSplit || []);
const splits = [];
const strength = (p, self) => standalone(p, self) + (stemFreq.get(stem(romanize(p))) || 0) - (stem(romanize(p)) === stem(romanize(self)) ? 1 : 0);
function manualSplit(w, spec) {
  // Cut at code points, not aksharas: a virama-final word glued to the next forms one conjunct.
  const cp = [...w];
  const out = [];
  let from = 0;
  for (const piece of spec.split('|').slice(0, -1)) {
    let i = from + 1;
    const sign = (j) => j < cp.length && /[\u0c01-\u0c03\u0c3e-\u0c4d\u0c55\u0c56]/.test(cp[j]);
    while (i < cp.length && (sign(i) || romanize(cp.slice(from, i).join('')) !== piece)) i++;
    if (i >= cp.length) { console.warn(`split "${spec}" does not fit ${romanize(w)}`); return [w]; }
    out.push(cp.slice(from, i).join(''));
    from = i;
  }
  out.push(cp.slice(from).join(''));
  return out;
}
function splitWord(w, depth = 0) {
  const ro = romanize(w);
  if (ann.split?.[ro]) return manualSplit(w, ann.split[ro]);
  if (noSplit.has(ro) || (freq.get(w) || 0) > 1 || depth > 2) return [w];
  const ak = aksharas(w);
  if (ak.length < 4) return [w];
  let best = null;
  for (let i = 1; i < ak.length - 1; i++) {
    const a = ak.slice(0, i).join(''), b = ak.slice(i).join('');
    const la = i, lb = ak.length - i;
    const fa = strength(a, w), fb = strength(b, w);
    if (lb < 2) continue;
    if (la === 1 && (standalone(a, w) < 3 || fb < 1)) continue;   // one-letter heads (ఈ, ఆ) only before a real word
    // Both halves attested, or one well attested and the other long enough to be a word.
    const ok = (fa >= 1 && fb >= 1) || (fa >= 2 && lb >= 3 && la >= 2) || (fb >= 3 && la >= 3);
    if (!ok) continue;
    const score = Math.min(fa, 6) + Math.min(fb, 6) + (fa && fb ? 6 : 0) + Math.min(la, lb) * 0.5;
    if (!best || score > best.score) best = { a, b, score };
  }
  if (!best) return [w];
  splits.push(`${ro} → ${romanize(best.a)} + ${romanize(best.b)}`);
  return [...splitWord(best.a, depth + 1), ...splitWord(best.b, depth + 1)];
}

// ------------------------------------------------------------------ 3. sentences and tokens
const sentTexts = text.split(/(?<=[.?!])\s+/).map((s) => s.trim()).filter(Boolean);
const names = new Set((ann.names || []).map((n) => n.toLowerCase()));
const words = new Map();     // key -> { key, count, forms: Map(te -> n), en, name }
const sentences = sentTexts.map((s) => {
  const parts = [];
  for (const tok of tokenize(s)) {
    if (tok.num) { parts.push({ te: tok.t, num: true }); continue; }
    if (tok.latin) { parts.push({ te: tok.t, latin: true }); continue; }
    for (const p of splitWord(tok.t)) parts.push({ te: p });
  }
  const te = parts.map((p) => p.te).join(' ') + (/[.?!]$/.test(s) ? s.slice(-1) : '');
  const keys = [];
  for (const p of parts) {
    if (p.num || p.latin) continue;
    const ro = romanize(p.te), k = stem(ro);
    if (!words.has(k)) words.set(k, { key: k, count: 0, forms: new Map(), en: null, name: false });
    const w = words.get(k);
    w.count++;
    w.forms.set(p.te, (w.forms.get(p.te) || 0) + 1);
    keys.push(k);
  }
  return { te, ro: capitalize(romanize(te)), keys, nums: parts.filter((p) => p.num).length, len: parts.length };
});
const gl = ann.glossary || {};
for (const w of words.values()) {
  const top = [...w.forms.entries()].sort((a, b) => b[1] - a[1])[0][0];
  w.te = top; w.ro = romanize(top);
  w.name = names.has(w.key);
  const g = gl[w.key];
  if (g) { w.en = typeof g === 'string' ? g : g.en; if (g.ro) w.ro = g.ro; if (g.pos) w.pos = g.pos; }
}
const list = [...words.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
const idx = new Map(list.map((w, i) => [w.key, i]));

// ------------------------------------------------------------------ 4. statistics
const teTokens = sentences.reduce((n, s) => n + s.keys.length, 0);
const numbers = sentences.reduce((n, s) => n + s.nums, 0);
const nameTokens = list.filter((w) => w.name).reduce((n, w) => n + w.count, 0);
const lens = sentences.map((s) => s.len);
const dur = meta.durationSec || null;
const stats = {
  tokens: teTokens + numbers, teluguTokens: teTokens, numbers, nameTokens,
  types: list.length, nameTypes: list.filter((w) => w.name).length, surfaceTypes: new Set(sentences.flatMap((s) => s.te.split(' '))).size,
  sentences: sentences.length, avgLen: +(lens.reduce((a, b) => a + b, 0) / lens.length).toFixed(1), maxLen: Math.max(...lens),
  durationSec: dur, wpm: dur ? Math.round((teTokens + numbers) / (dur / 60)) : null,
  hapax: list.filter((w) => w.count === 1 && !w.name).length,
};
const content = list.filter((w) => !w.name);
const contentTokens = content.reduce((n, w) => n + w.count, 0);
const curve = [10, 25, 50, 100, 200, 400, 800].filter((n) => n < content.length).map((n) => [n, +(content.slice(0, n).reduce((a, w) => a + w.count, 0) / contentTokens).toFixed(3)]);
curve.push([content.length, 1]);

// ------------------------------------------------------------------ 5. repeated phrases
const ngrams = new Map();
sentences.forEach((s, si) => {
  const toks = s.ro.toLowerCase().replace(/[.?!,]/g, '').split(' ');
  for (let n = 2; n <= 4; n++) for (let i = 0; i + n <= toks.length; i++) {
    const g = toks.slice(i, i + n);
    if (g.some((t) => /^\d/.test(t))) continue;
    const ks = g.map(stem);
    if (ks.every((k) => words.get(k)?.name)) continue;
    const key = g.join(' ');
    if (!ngrams.has(key)) ngrams.set(key, { ro: key, count: 0, sents: [] });
    const e = ngrams.get(key);
    e.count++; if (e.sents.length < 3) e.sents.push(si);
  }
});
let phrases = [...ngrams.values()].filter((p) => p.count >= 2);
phrases = phrases.filter((p) => !phrases.some((q) => q !== p && q.count >= p.count && q.ro.includes(p.ro) && q.ro.length > p.ro.length));
phrases.sort((a, b) => b.count * b.ro.split(' ').length - a.count * a.ro.split(' ').length);
phrases = phrases.slice(0, 30).map((p) => ({ ...p, en: ann.phrases?.[p.ro] || null }));

// ------------------------------------------------------------------ 6. grammar patterns
// Detected over romanized tokens. Heuristic counts ("about"), used to rank what to teach first.
const PATTERNS = [
  { id: 'past-they', name: 'Past tense, people did: -aaru', re: /[^v]aaru$/ },
  { id: 'past-he', name: 'Past tense, he did: -aadu', re: /aadu$/ },
  { id: 'past-it', name: 'Past tense, it did: -indi', re: /[^a]indi$/ },
  { id: 'past-things', name: 'Past tense, things did: -aayi', re: /aayi$/ },
  { id: 'rel-past', name: 'Describing with a past verb: -ina (which/who did)', re: /[^aeo]ina$/ },
  { id: 'loc', name: 'In / at / on: -lo, meeda', re: /(lo|loni|lone|loki|meeda|pai)$/ },
  { id: 'from-to', name: 'From … to: nundi … varaku / daakaa', re: /(nundi|nunde|varaku|daakaa)$/ },
  { id: 'time', name: 'Before, after, ago: poorvam, tarvaata, kritam', words: ['poorvam', 'tarvaata', 'kritam', 'mundu', 'samayaaniki', 'kaalamlo'] },
  { id: 'quote', name: 'Quoting and naming: ani / ane', words: ['ani', 'ane'] },
  { id: 'adverb', name: '-gaa: as a …, -ly', re: /gaa$/ },
  { id: 'if', name: 'If / when: -te', re: /(ite|ste|ndite|pite)$/ },
  { id: 'without', name: 'Without doing: -kundaa', re: /kundaa$/ },
  { id: 'link', name: 'Story links: kaani, anduke, ayite, sariggaa ikkade', words: ['kaani', 'kaanee', 'anduke', 'ayite', 'sariggaa', 'ikkade', 'aapai', 'ika'] },
  { id: 'cause', name: 'For, because of: kosam, valla', words: ['kosam', 'valla'] },
];
const patterns = PATTERNS.map((P) => {
  let count = 0;
  const ex = [];
  sentences.forEach((s, si) => {
    const toks = s.ro.toLowerCase().replace(/[.?!,]/g, '').split(' ');
    const hit = toks.filter((t) => (P.re ? P.re.test(t) : P.words.includes(t))).length;
    count += hit;
    if (hit && ex.length < 4) ex.push(si);
  });
  return { id: P.id, name: P.name, count, examples: ex };
}).sort((a, b) => b.count - a.count);

// ------------------------------------------------------------------ 7. chambers (story sections)
let chambers = ann.chambers;
if (!chambers) {
  chambers = [];
  for (let i = 0; i < sentences.length; i += 12) chambers.push({ title: `Chamber ${chambers.length + 1}`, from: i });
}
chambers = chambers.map((c, i) => ({ ...c, to: (chambers[i + 1]?.from ?? sentences.length) - 1 }));

// ------------------------------------------------------------------ 8. baseline grade
const words5 = list.map((w) => [w.key, w.count, w.ro, w.te, w.en, w.name ? 1 : 0, w.pos || '']);
const srcForGrade = { words: words5 };
const lesson1 = new Set(LESSONS.flatMap((L) => L.words.map((w) => wordKey(w.ro))));
const base = coverage(srcForGrade, lesson1);
const baseGrade = grade(base.cov, stats);
const fluentGrade = (n) => grade(coverage(srcForGrade, new Set(content.slice(0, n).map((w) => w.key))).cov, stats);

// ------------------------------------------------------------------ 8b. the quest line
// Excerpt cards must occur in the text (after cleaning); their word-by-word gloss comes from the
// glossary, so the agent only writes the Telugu excerpt and an English translation.
const flat = (s) => s.replace(/[.,?!]/g, '').replace(/\s+/g, ' ').trim();
const card = (c) => {
  const te = flat(normalize(c.te));
  const si = sentences.findIndex((s) => flat(s.te).includes(te));
  if (si < 0) console.warn(`quest excerpt not found in the text: ${c.te}`);
  const gloss = te.split(' ').map((t) => {
    if (/^\d/.test(t)) return [t, t];
    const k = stem(romanize(t)), w = words.get(k);
    if (!w?.en && !w?.name) console.warn(`no gloss for "${romanize(t)}" (${k}) in excerpt: ${c.te}`);
    return [romanize(t), w?.name ? 'name' : w?.en || '?'];
  });
  return { te: c.te.trim(), ro: capitalize(romanize(normalize(c.te.trim()))), en: c.en, gloss, sent: si };
};
const glossedContent = content.filter((w) => w.en);
const quests = (ann.quests || []).map((q) => {
  if (q.kind === 'words') return { ...q, words: glossedContent.slice(q.from, q.from + q.count).map((w) => w.key) };
  if (q.cards) return { ...q, cards: q.cards.map(card) };
  if (q.lines) return { ...q, lines: q.lines.map(card) };
  return q;
});

// ------------------------------------------------------------------ 9. write the game module
const out = {
  id, short: meta.short || id, title: meta.title, titleRo: meta.titleRo, titleEn: meta.titleEn, kind: meta.kind, channel: meta.channel, url: meta.url || null,
  durationSec: dur, audio: meta.audio || null, stats, curve,
  words: words5,
  sentences: sentences.map((s, i) => ({ te: s.te, ro: s.ro, en: ann.translations?.[i] || null, k: s.keys.map((k) => idx.get(k)) })),
  chambers, phrases: phrases.map(({ ro, count, sents, en }) => ({ ro, count, sents, en })), patterns,
  quests,
  baseline: { known: 'Lesson 1', cov: +base.cov.toFixed(4), grade: baseGrade.g },
};
const mod = `// Generated by tools/ingest/ingest.mjs from sources/${id}. Do not edit by hand:\n// edit sources/${id}/annotations.json and re-run the tool.\n/* eslint-disable */\nexport default ${JSON.stringify(out)};\n`;
fs.writeFileSync(path.join(root, 'src/game/sources', `${id}.js`), mod);

// ------------------------------------------------------------------ 10. the report
const pct = (x) => `${(x * 100).toFixed(1)}%`;
const glossed = content.filter((w) => w.en).length;
const rep = [
  `# ${meta.title}`, '',
  `Source: ${meta.channel || ''} ${meta.kind || ''}${dur ? `, ${Math.round(dur / 60)} min` : ''}. Generated by \`tools/ingest/ingest.mjs\`.`, '',
  '## Numbers', '',
  '| | |', '|---|---|',
  `| Running words | ${stats.tokens} (${stats.teluguTokens} Telugu, ${stats.numbers} numbers) |`,
  `| Unique words (stemmed) | ${stats.types} (${stats.nameTypes} names/places) |`,
  `| Unique surface forms | ${stats.surfaceTypes} |`,
  `| Words seen once | ${stats.hapax} |`,
  `| Sentences | ${stats.sentences}, average ${stats.avgLen} words, longest ${stats.maxLen} |`,
  `| Speech rate | ${stats.wpm ?? '?'} words/min |`,
  `| Names and places | ${stats.nameTokens} running words |`,
  `| Grade for a Lesson 1 learner | **${baseGrade.g}** (${pct(base.cov)} coverage) |`,
  '', '## Coverage curve (most frequent words first, names excluded)', '',
  '| Learn the top… | Coverage | Grade |', '|---|---|---|',
  ...curve.map(([n, c]) => `| ${n} | ${pct(c)} | ${fluentGrade(n).g} |`),
  '', `Glossed: ${glossed} of ${content.length} words (${pct(content.filter((w) => w.en).reduce((a, w) => a + w.count, 0) / contentTokens)} of running words).`,
  '', '## Most frequent words', '',
  '| # | Word | Count | Gloss |', '|---|---|---|---|',
  ...content.slice(0, 60).map((w, i) => `| ${i + 1} | ${w.ro} | ${w.count} | ${w.en || '—'} |`),
  '', '## Repeated phrases', '',
  ...phrases.map((p) => `- **${p.ro}** ×${p.count}${p.en ? ` — ${p.en}` : ''}`),
  '', '## Grammar patterns (approximate counts)', '',
  ...patterns.map((p) => `- ${p.name}: ${p.count}`),
  '', '## Chambers', '',
  ...chambers.map((c, i) => `${i + 1}. ${c.title} (sentences ${c.from + 1}–${c.to + 1})`),
  '', '## Caption joins split', '', ...splits.map((s) => `- ${s}`),
];
fs.writeFileSync(path.join(dir, 'report.md'), rep.join('\n') + '\n');

console.log(`${id}: ${stats.tokens} words, ${stats.types} unique, ${stats.sentences} sentences, ${splits.length} joins split; ${glossed} glossed; baseline ${baseGrade.g} (${pct(base.cov)})`);
if (review) {
  console.log('\n--- sentences');
  sentences.forEach((s, i) => console.log(`${i}\t${s.ro}`));
  console.log('\n--- unglossed words by frequency');
  console.log(content.filter((w) => !w.en).slice(0, 400).map((w) => `${w.key}:${w.count}`).join(' '));
  console.log('\n--- splits'); console.log(splits.join('\n'));
}
