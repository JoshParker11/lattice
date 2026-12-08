#!/usr/bin/env node
// Plan a dungeon's quest line from an ingested source module.
//
//   node dungeon/tools/ingest/plan.mjs <module.js> [--json out.json]
//
// Reads the module written by ingest.mjs (words, sentences, chambers) and answers the questions the
// quest line is built from:
//   - which words open every chamber (spread across the source) and which belong to one chamber;
//   - how many words each chamber needs to reach each grade, once the core is known;
//   - the cumulative path: learn the core, then each chamber's words in order, and what the whole
//     dungeon's grade is at every step.
// Coverage is over running words with names and numbers left out, the same as grading.js.

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const file = process.argv[2];
if (!file) { console.error('usage: plan.mjs <module.js> [--json out.json]'); process.exit(1); }
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
const src = (await import(pathToFileURL(path.resolve(file)).href)).default;

const GRADES = [['D', 0.98], ['C', 0.95], ['B', 0.9], ['A', 0.8], ['S', 0.6], ['S+', 0]];
const gradeOf = (c) => GRADES.find(([, m]) => c >= m)[0];
const pct = (x) => `${(100 * x).toFixed(1)}%`;

const words = src.words.map((w, i) => ({ i, key: w[0], count: w[1], ro: w[2], te: w[3], en: w[4], name: (w[5] & 1) === 1 }));
const chambers = src.chambers.map((c, ci) => ({ ...c, ci, sents: src.sentences.slice(c.from, c.to + 1) }));

// Counts per chamber, per word.
const per = chambers.map(() => new Map());
chambers.forEach((c, ci) => c.sents.forEach((s) => s.k.forEach((k) => { if (!words[k].name) per[ci].set(k, (per[ci].get(k) || 0) + 1); })));
for (const w of words) {
  w.where = chambers.map((_, ci) => per[ci].get(w.i) || 0);
  w.spread = w.where.filter(Boolean).length;
  w.first = w.where.findIndex(Boolean);
}
const content = words.filter((w) => !w.name && w.count > 0);
const total = content.reduce((a, w) => a + w.count, 0);
const cov = (known, map = null) => {
  let t = 0, k = 0;
  if (map) { for (const [i, n] of map) { t += n; if (known.has(i)) k += n; } }
  else for (const w of content) { t += w.count; if (known.has(w.i)) k += w.count; }
  return t ? k / t : 0;
};

// The core: words that turn up in three or more chambers, most frequent first.
const core = content.filter((w) => w.spread >= 3).sort((a, b) => b.count - a.count);
const coreSet = new Set(core.map((w) => w.i));

// Per chamber: running words, unique words, its own words, and the words it needs per grade.
const chamberPlans = chambers.map((c, ci) => {
  const map = per[ci];
  const running = [...map.values()].reduce((a, n) => a + n, 0);
  const own = [...map.keys()].filter((i) => words[i].spread === 1);
  const fresh = [...map.keys()].filter((i) => words[i].first === ci);
  const names = c.sents.reduce((a, s) => a + s.k.filter((k) => words[k].name).length, 0);
  const avgLen = c.sents.reduce((a, s) => a + s.k.length, 0) / c.sents.length;
  // With only the core known, then adding this chamber's words, most frequent in the chamber first.
  const order = [...map.entries()].filter(([i]) => !coreSet.has(i)).sort((a, b) => b[1] - a[1] || words[b[0]].count - words[a[0]].count);
  const need = {};
  for (const [g, min] of GRADES.slice(0, 5)) {
    const known = new Set(coreSet);
    let n = 0;
    while (cov(known, map) < min && n < order.length) known.add(order[n++][0]);
    need[g] = n;
  }
  return {
    ci, title: c.title, titleRo: c.titleRo, from: c.from + 1, to: c.to + 1, sentences: c.sents.length,
    running, unique: map.size, own: own.length, fresh: fresh.length, names, avgLen: +avgLen.toFixed(1),
    coreCov: +cov(coreSet, map).toFixed(3), need,
    top: order.slice(0, 12).map(([i, n]) => ({ ro: words[i].ro, en: words[i].en, n })),
  };
});

// The path: core, then each chamber's words up to grade A (or all of them, for the full clear).
function walk(target) {
  const known = new Set();
  const steps = [];
  const add = (ids) => ids.forEach((i) => known.add(i));
  add(core.map((w) => w.i));
  steps.push({ step: 'core', words: known.size, cov: +cov(known).toFixed(3), grade: gradeOf(cov(known)) });
  chambers.forEach((c, ci) => {
    const map = per[ci];
    const order = [...map.entries()].filter(([i]) => !known.has(i)).sort((a, b) => b[1] - a[1] || words[b[0]].count - words[a[0]].count);
    let n = 0;
    while (cov(known, map) < target && n < order.length) known.add(order[n++][0]);
    steps.push({ step: c.title, added: n, words: known.size, chamberCov: +cov(known, map).toFixed(3), cov: +cov(known).toFixed(3), grade: gradeOf(cov(known)) });
  });
  return steps;
}

// Frequency bands, for the vocabulary list.
const ranked = [...content].sort((a, b) => b.count - a.count);
const bands = [10, 25, 50, 100, 150, 200, 300, 400, 500, 600, 700, 822].map((n) => {
  const k = new Set(ranked.slice(0, n).map((w) => w.i));
  return { n, cov: +cov(k).toFixed(3), grade: gradeOf(cov(k)) };
});
const byCount = {};
for (const w of content) byCount[w.count >= 5 ? '5+' : w.count] = (byCount[w.count >= 5 ? '5+' : w.count] || 0) + 1;

const out = {
  id: src.id, stats: src.stats, total, contentTypes: content.length, byCount, bands,
  core: { size: core.length, cov: +cov(coreSet).toFixed(3), words: core.map((w) => ({ ro: w.ro, en: w.en, n: w.count, spread: w.spread })) },
  chambers: chamberPlans,
  pathS: walk(0.6), pathA: walk(0.8), pathB: walk(0.9),
  vocab: ranked.map((w) => [w.ro, w.te, w.en, w.count, w.where]),
  chamberLen: chambers.map((c) => +(c.sents.reduce((a, s) => a + s.k.length, 0) / c.sents.length).toFixed(1)),
};

if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out));
console.log(`${src.id}: ${total} running content words, ${content.length} different (names excluded)`);
console.log(`Words by count: ${JSON.stringify(byCount)}`);
console.log(`Core (in 3+ chambers): ${core.length} words, ${pct(out.core.cov)} of the source`);
console.log('\nChamber            sents run uniq own fresh names avg  core%   S   A   B   C');
for (const c of chamberPlans) console.log(`${String(c.ci + 1).padStart(2)} ${c.title.padEnd(16).slice(0, 16)} ${String(c.sentences).padStart(4)} ${String(c.running).padStart(4)} ${String(c.unique).padStart(4)} ${String(c.own).padStart(3)} ${String(c.fresh).padStart(5)} ${String(c.names).padStart(5)} ${String(c.avgLen).padStart(4)} ${pct(c.coreCov).padStart(6)} ${String(c.need.S).padStart(3)} ${String(c.need.A).padStart(3)} ${String(c.need.B).padStart(3)} ${String(c.need.C).padStart(3)}`);
for (const [label, p] of [['S (60%)', out.pathS], ['A (80%)', out.pathA], ['B (90%)', out.pathB]]) {
  console.log(`\nPath, each chamber to ${label}:`);
  for (const s of p) console.log(`  ${s.step.padEnd(28)} +${String(s.added ?? s.words).padStart(3)} = ${String(s.words).padStart(3)} words, whole source ${pct(s.cov)} ${s.grade}`);
}
