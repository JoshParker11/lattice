#!/usr/bin/env node
// Analyse a song for a song dungeon.
//
//   node dungeon/tools/ingest/song.mjs <folder> [--json out.json]
//
// The folder holds:
//   lyrics.txt        the lyrics, one line per lyric line (Telugu script or loose romanisation; blank
//                     lines are ignored). Save this yourself: lyrics stay on your machine and out of the repo.
//   annotations.json  the agent's part: sections (by line number, the refrain marked), a lexicon of
//                     [key, forms, gloss, counts per section, tag] and glued-word splits.
//
// It normalises loose romanisation (th/t, dh/d, aa/a, doubled letters) so "thaluku" and "taluku" meet,
// finds repeated blocks of lines (the refrain), counts every word per section, checks the lexicon covers
// every word and that its hand counts match, finds echo words and grammar patterns, and works out how
// many words each section needs to reach each grade. Coverage is over running words, like grading.js.

import fs from 'node:fs';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) { console.error('usage: song.mjs <folder> [--json out.json]'); process.exit(1); }
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
const read = (f) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : null);
const ann = JSON.parse(read('annotations.json') || '{}');
const lyrics = read('lyrics.txt');
if (!lyrics) { console.error(`No lyrics.txt in ${dir}. Save the lyrics there first (one lyric line per line).`); process.exit(1); }

// ------------------------------------------------------------------ normalise
let romanize = null;
if (/[ఀ-౿]/.test(lyrics)) romanize = (await import('../../../src/proto/game/telugu.js')).romanize;
export function norm(w) {
  let s = String(w).normalize('NFC');
  if (romanize && /[ఀ-౿]/.test(s)) s = romanize(s);
  return s.toLowerCase().replace(/[^a-z]/g, '').replace(/ii/g, 'ee').replace(/th/g, 't').replace(/dh/g, 'd').replace(/(.)\1+/g, '$1');
}
const splits = new Map(Object.entries(ann.split || {}).map(([a, b]) => [norm(a), b.split(/\s+/).map(norm)]));
const tokensOf = (line) => line.split(/[\s,.;:!?'"()-]+/).filter(Boolean).map(norm).filter(Boolean).flatMap((t) => splits.get(t) || [t]);

const lines = lyrics.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const toks = lines.map(tokensOf);

// ------------------------------------------------------------------ refrain: blocks of 2+ lines that repeat
const lineKey = toks.map((t) => t.join(' '));
const repeats = [];
for (let len = 6; len >= 2; len--) {
  for (let i = 0; i + len <= lines.length; i++) {
    const block = lineKey.slice(i, i + len).join('|');
    const at = [];
    for (let j = 0; j + len <= lines.length; j++) if (lineKey.slice(j, j + len).join('|') === block) at.push(j + 1);
    if (at.length > 1 && !repeats.some((r) => r.at.includes(i + 1) || (r.len >= len && r.at.some((a) => i + 1 >= a && i + 1 < a + r.len)))) repeats.push({ len, at });
  }
}

// ------------------------------------------------------------------ sections
const sections = (ann.sections || [{ id: 'all', title: 'The song', lines: [[1, lines.length]] }]);
const sectionOf = new Array(lines.length).fill(-1);
sections.forEach((s, si) => s.lines.forEach(([a, b]) => { for (let l = a; l <= b && l <= lines.length; l++) sectionOf[l - 1] = si; }));

// ------------------------------------------------------------------ lexicon
const lex = (ann.lexicon || []).map(([key, forms, en, counts, tag]) => ({ key, forms: forms.split(/,\s*/), en, hand: counts, tag, n: 0, where: sections.map(() => 0) }));
const byForm = new Map();
for (const e of lex) for (const f of e.forms) byForm.set(norm(f), e);
const unknown = new Map();
toks.forEach((ts, li) => ts.forEach((t) => {
  const e = byForm.get(t);
  if (!e) { unknown.set(t, (unknown.get(t) || 0) + 1); return; }
  e.n++;
  if (sectionOf[li] >= 0) e.where[sectionOf[li]]++;
}));
const mismatches = lex.filter((e) => e.hand && e.hand.some((h, i) => h !== e.where[i]));

// ------------------------------------------------------------------ patterns and echo words
const forms = toks.flat();
// Patterns run on a softer spelling (vowel length kept) and skip echo words and interjections.
const soft = (w) => w.toLowerCase().replace(/[^a-z]/g, '').replace(/ii/g, 'ee').replace(/th/g, 't').replace(/dh/g, 'd');
const skip = new Set(lex.filter((e) => e.tag === 'i' || e.tag === 'x').map((e) => e.key));
const softForms = [];
lines.forEach((l, li) => l.split(/\s+/).forEach((w) => { const e = byForm.get(norm(w)); if (soft(w) && !(e && skip.has(e.key))) softForms.push(soft(w)); }));
const PATTERNS = [
  ['in: -lo', /lo$/], ['to: -ki / -ku / -ke', /(ki|ku|ke)$/], ['becoming: -ai', /[^a]ai$/], ['that did: -ina', /[^a]ina$/],
  ['is doing: -tunna / -stu', /(tunna|stu)$/], ['object: -ni', /[^i]ni$/], ['poetic manner: -una / -ana', /(una|sana)$/], ['emphasis: -e', /(me|ke|le|de|lem)$/],
];
const patterns = PATTERNS.map(([name, re]) => ({ name, count: softForms.filter((f) => re.test(f)).length, examples: [...new Set(softForms.filter((f) => re.test(f)))].slice(0, 8) }));
patterns.push({ name: 'not even: -ne ledu', count: lines.filter((l) => /ne\s+ledu/i.test(l)).length, examples: [] });
const echo = new Map();
toks.forEach((ts) => ts.forEach((t, i) => { if (i && t === ts[i - 1]) echo.set(t, (echo.get(t) || 0) + 1); }));
// Rhyming pairs (kuluku loluku, teradaati cheradaati): adjacent words sharing their last three letters.
const rhymes = new Map();
toks.forEach((ts) => ts.forEach((t, i) => { if (i && t !== ts[i - 1] && t.length > 3 && t.slice(-3) === ts[i - 1].slice(-3)) rhymes.set(`${ts[i - 1]} ${t}`, (rhymes.get(`${ts[i - 1]} ${t}`) || 0) + 1); }));

// ------------------------------------------------------------------ coverage
const total = lex.reduce((a, e) => a + e.n, 0);
const cov = (known, si = -1) => {
  let t = 0, k = 0;
  for (const e of lex) { const n = si < 0 ? e.n : e.where[si]; t += n; if (known.has(e.key)) k += n; }
  return t ? k / t : 0;
};
const GR = [['D', 0.98], ['C', 0.95], ['B', 0.9], ['A', 0.8], ['S', 0.6], ['S+', 0]];
const ranked = [...lex].sort((a, b) => b.n - a.n);
const curve = [5, 10, 20, 30, 50, 75, 100, lex.length].map((n) => ({ n, cov: +cov(new Set(ranked.slice(0, n).map((e) => e.key))).toFixed(3) }));
const refrainIdx = sections.findIndex((s) => s.refrain);
const refrainKeys = new Set(refrainIdx >= 0 ? lex.filter((e) => e.where[refrainIdx]).map((e) => e.key) : []);
const sectionStats = sections.map((s, si) => {
  const running = lex.reduce((a, e) => a + e.where[si], 0);
  const order = lex.filter((e) => e.where[si] && !refrainKeys.has(e.key)).sort((a, b) => b.where[si] - a.where[si] || b.n - a.n);
  const need = {};
  for (const [g, min] of GR.slice(0, 5)) { const k = new Set(refrainKeys); let n = 0; while (cov(k, si) < min && n < order.length) k.add(order[n++].key); need[g] = n; }
  return { id: s.id, title: s.title, lines: s.lines, running, unique: lex.filter((e) => e.where[si]).length, own: lex.filter((e) => e.where[si] && e.where.filter(Boolean).length === 1).length, refrainCov: +cov(refrainKeys, si).toFixed(3), need };
});

const out = {
  id: ann.id, lines: lines.length, tokens: total, keys: lex.filter((e) => e.n).length, surface: new Set(forms).size,
  once: lex.filter((e) => e.n === 1).length, refrain: { blocks: repeats, keys: refrainKeys.size, cov: +cov(refrainKeys).toFixed(3) },
  sections: sectionStats, curve, patterns, echo: [...echo], rhymes: [...rhymes],
  unknown: [...unknown], mismatches: mismatches.map((e) => ({ key: e.key, hand: e.hand, counted: e.where })),
  words: ranked.map((e) => ({ key: e.key, en: e.en, n: e.n, where: e.where, tag: e.tag })),
};
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 1));

console.log(`${ann.title || dir}: ${lines.length} lines, ${total} running words, ${out.keys} different words (${out.surface} spellings), ${out.once} used once`);
console.log(`Refrain: ${repeats.map((r) => `${r.len} lines at ${r.at.join(', ')}`).join('; ') || 'none found'}; its ${refrainKeys.size} words cover ${(100 * out.refrain.cov).toFixed(1)}%`);
console.log('\nSection                           run uniq own  refrain%  S  A  B  C');
for (const s of sectionStats) console.log(`${s.id.padEnd(2)} ${s.title.padEnd(30).slice(0, 30)} ${String(s.running).padStart(4)} ${String(s.unique).padStart(4)} ${String(s.own).padStart(3)} ${(100 * s.refrainCov).toFixed(0).padStart(8)}% ${String(s.need.S).padStart(2)} ${String(s.need.A).padStart(2)} ${String(s.need.B).padStart(2)} ${String(s.need.C).padStart(2)}`);
console.log(`\nEcho words: ${[...echo].map(([w, n]) => `${w} ${w} ×${n}`).join(', ') || 'none'}`);
console.log(`Rhyming pairs: ${[...rhymes].map(([w, n]) => `${w} ×${n}`).join(', ') || 'none'}`);
console.log('Patterns (approximate):');
for (const p of patterns) console.log(`  ${p.name.padEnd(28)} ${String(p.count).padStart(3)}  ${p.examples.join(', ')}`);
if (unknown.size) console.warn(`\nNot in the lexicon (${unknown.size}): ${[...unknown].map(([w, n]) => `${w}×${n}`).join(', ')}`);
if (mismatches.length) console.warn(`\nHand counts that differ (${mismatches.length}): ${mismatches.map((e) => `${e.key} ${e.hand.join('/')} → ${e.where.join('/')}`).join('; ')}`);
if (!unknown.size && !mismatches.length) console.log('\nLexicon covers every word and every hand count matches.');
