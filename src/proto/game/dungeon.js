// Dungeons: real-world sources (videos, podcasts) as islets off the coast. Installed onto Game.
//
//   Words     a source's glossed words join the word system under the source's short id, so they
//             can be sorted at the market, met in the raid, drilled and marked Known like any other.
//             Where a source word is already in the game (a lesson word with the same key), that
//             word stands in for it.
//   Grade     live, from token coverage by the words you know (see grading.js).
//   Quests    words (meet N of the source's most frequent words), grammar (a teaching page and a
//             recall set of real excerpts), shadow (lines from the source, N reps each).
//   Key       forged when every quest is done. It opens the chambers: the source itself, read
//             section by section, cleared on your own word for how much you followed.

import { SOURCES, getSource, coverage, grade, GRADES, W, knownKeys } from './sources.js';
import { wordKey } from './telugu.js';

export const DUN = { wordsPay: 300, grammarPay: 150, shadowPay: 200, keyPay: 500, chamberPay: 250, clearPay: 5000 };

export function installDungeons(Game) {
  const P = Game.prototype;
  const baseIndex = P.indexContent;
  const baseCheck = P.checkProgress;
  P.checkProgress = function () { baseCheck.call(this); this.checkDungeons(); };

  P.indexContent = function () {
    baseIndex.call(this);
    // Every word the game knows by its matching key, so source words reuse lesson words.
    this.keyIndex = new Map();
    for (const [id, w] of this.wordIndex) { const k = wordKey(w.ro); if (!this.keyIndex.has(k)) this.keyIndex.set(k, id); }
    this.sources = SOURCES;
    for (const src of SOURCES) {
      src.byKey = new Map(src.words.map((w, i) => [w[W.key], i]));
      for (const w of src.words) {
        if (!w[W.en] || w[W.flags]) continue;
        const id = `${src.short}.${w[W.key]}`;
        this.wordIndex.set(id, { id, ro: w[W.ro], te: w[W.te], en: w[W.en], pos: w[W.flags + 1] || 'from the chronicle', key: w[W.key], lesson: src.short, source: src.id });
        if (!this.keyIndex.has(w[W.key])) this.keyIndex.set(w[W.key], id);
      }
    }
  };

  P.dungeon = function (id) {
    const all = (this.s.dungeons ||= {});
    return (all[id] ||= { quests: {}, key: false, chambers: {}, cleared: false });
  };
  // The game word that carries a source word: a lesson word with the same key if there is one.
  P.wordForKey = function (src, k) { return this.keyIndex.get(k) || `${src.short}.${k}`; };

  // Coverage and grade, cached until something changes.
  P.dungeonInfo = function (id) {
    const src = getSource(id);
    this.dunCache ||= new Map();
    const c = this.dunCache.get(id);
    if (c && c.ver === this.ver) return c;
    const known = knownKeys(this), met = knownKeys(this, { met: true });
    const cov = coverage(src, known), covMet = coverage(src, met);
    const g = grade(cov.cov, src.stats);
    // How many more of its words (most frequent first) until the next grade.
    let next = null;
    const gi = GRADES.indexOf(g);
    if (gi > 0) {
      const target = GRADES[gi - 1];
      let k = cov.known, n = 0;
      for (const w of cov.gaps) {
        k += w[W.count]; n++;
        if (grade(k / cov.tokens, src.stats) === target || GRADES.indexOf(grade(k / cov.tokens, src.stats)) < gi) { next = { g: target.g, words: n }; break; }
      }
    }
    const st = this.dungeon(id);
    const quests = src.quests.map((q) => ({ q, ...this.questProgress(src, q) }));
    const info = { ver: this.ver, src, st, cov, covMet, grade: g, next, quests, ready: quests.every((x) => x.done), chambersCleared: Object.keys(st.chambers).length };
    this.dunCache.set(id, info);
    return info;
  };

  P.questProgress = function (src, q) {
    const st = this.dungeon(src.id);
    if (q.kind === 'words') {
      const ids = q.words.map((k) => this.wordForKey(src, k));
      const met = ids.filter((id) => { const w = this.s.words[id]; return w && w.st === 'review'; }).length;
      const brought = ids.filter((id) => this.s.words[id]).length;
      return { done: !!st.quests[q.id]?.done || met >= q.need, progress: Math.min(1, met / q.need), label: `${Math.min(met, q.need)} of ${q.need} met`, brought, total: ids.length };
    }
    if (q.kind === 'shadow') {
      const reps = q.lines.map((_, i) => this.shadows(`${src.short}:e${i}`));
      const sum = reps.reduce((a, n) => a + Math.min(n, q.reps), 0);
      return { done: !!st.quests[q.id]?.done || sum >= q.reps * q.lines.length, progress: sum / (q.reps * q.lines.length), label: `${sum} of ${q.reps * q.lines.length} reps`, reps };
    }
    const d = st.quests[q.id];
    return { done: !!d?.done, progress: d?.done ? 1 : d?.read ? 0.4 : 0, label: d?.done ? 'complete' : d?.read ? 'page read' : 'not started' };
  };

  // Pay out (once) for any quest that has just been completed.
  P.checkDungeons = function () {
    for (const src of SOURCES) {
      const st = this.dungeon(src.id);
      for (const q of src.quests) {
        const r = st.quests[q.id] ||= {};
        if (r.paid) continue;
        if (!this.questProgress(src, q).done) continue;
        r.done = true; r.paid = this.today();
        const pay = { words: DUN.wordsPay, grammar: DUN.grammarPay, shadow: DUN.shadowPay }[q.kind] || 0;
        this.addLogs(pay, 'quest', { source: src.id, quest: q.id });
        this.emit({ type: 'dquest', source: src.id, quest: q.id, title: q.title, pay });
      }
    }
  };

  // Bring a words quest's words to the market (the ones the game doesn't already have).
  P.bringWords = function (srcId, qid) {
    const src = getSource(srcId), q = src.quests.find((x) => x.id === qid);
    let n = 0;
    for (const k of q.words) {
      const id = this.wordForKey(src, k);
      if (this.s.words[id] || !this.wordIndex.has(id)) continue;
      this.s.words[id] = { st: 'new', due: 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0, maxGap: 0, last: 0, manual: 0, drills: 0 };
      n++;
    }
    this.dirty();
    this.emit({ type: 'words', source: srcId, n });
    this.save();
    return n;
  };
  // A word met while reading: sort it straight away (Known, or to the raid).
  P.takeWord = function (srcId, k, known) {
    const src = getSource(srcId);
    const id = this.wordForKey(src, k);
    if (!this.wordIndex.has(id)) return null;
    if (!this.s.words[id]) this.s.words[id] = { st: 'new', due: 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0, maxGap: 0, last: 0, manual: 0, drills: 0 };
    const w = this.s.words[id];
    if (known) { if (this.rankOf(w) < 3) this.markKnown(id); }
    else if (w.st === 'new') this.sortWord(id, false);
    this.dirty();
    this.save();
    return id;
  };
  P.wordStatus = function (srcId, k) {
    const id = this.wordForKey(getSource(srcId), k), w = this.s.words[id];
    if (!w) return 'unknown';
    if (w.st === 'new') return 'unsorted';
    if (w.st === 'queued') return 'learning';
    return this.rankOf(w) >= 3 ? 'known' : 'learning';
  };

  P.readQuestPage = function (srcId, qid) { const r = (this.dungeon(srcId).quests[qid] ||= {}); r.read = true; this.dirty(); this.save(); };
  P.finishGrammar = function (srcId, qid) {
    const r = (this.dungeon(srcId).quests[qid] ||= {});
    r.read = true; r.done = true;
    this.markPracticed();
    this.dirty();
    this.afterChange();
  };

  P.forgeKey = function (srcId) {
    const info = this.dungeonInfo(srcId);
    if (!info.ready || info.st.key) return false;
    info.st.key = this.today();
    this.addLogs(DUN.keyPay, 'key', { source: srcId });
    this.dirty();
    this.emit({ type: 'key', source: srcId });
    this.save();
    return true;
  };

  // Clearing a chamber is on the reader's word: rating = how much they followed (3 most, 1 little).
  P.clearChamber = function (srcId, i, rating) {
    const src = getSource(srcId), st = this.dungeon(srcId);
    const first = !st.chambers[i];
    st.chambers[i] = { day: this.today(), rating, best: Math.max(rating, st.chambers[i]?.best || 0), reads: (st.chambers[i]?.reads || 0) + 1 };
    let pay = first ? DUN.chamberPay : 25;
    this.addLogs(pay, 'chamber', { source: srcId, chamber: i });
    this.markPracticed();
    let cleared = false;
    if (!st.cleared && Object.keys(st.chambers).length >= src.chambers.length) {
      st.cleared = this.today();
      this.addLogs(DUN.clearPay, 'dungeon', { source: srcId });
      pay += DUN.clearPay;
      cleared = true;
    }
    this.dirty();
    this.emit({ type: 'chamber', source: srcId, chamber: i, first, cleared });
    this.save();
    return { pay, first, cleared };
  };

  // Word sets for the market's drill and word list: lessons, then sources with words in play.
  P.wordSets = function () {
    const out = this.lessons.map((L) => ({ id: L.id, label: L.demo ? L.title : `Lesson ${L.number} · ${L.title}`, ids: L.words.map((w) => w.id) }));
    for (const src of SOURCES) {
      const ids = Object.keys(this.s.words).filter((id) => this.wordIndex.get(id)?.lesson === src.short);
      if (ids.length) out.push({ id: src.short, label: `Dungeon · ${src.titleEn || src.title}`, ids });
    }
    return out;
  };
}
