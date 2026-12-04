// Game state for the learning loop on a growing island. Persisted to localStorage.
//
//   Market     new words arrive here and are sorted Known / Learn; drill any scope; mark Known or
//              send a word back to learning at any time.
//   Raid       word SRS for words being learned (due words + up to 10 new a day).
//   Trees      one per verb seed (4 sentences + noun variations). Watering = active recall of the
//              set; the first watering while a tree is thirsty pays. A daily list of the trees that
//              most need it keeps the load bounded however big the island gets.
//   Lumber camp  shadowing reps per sentence, with a ladder of milestone payouts up to 1,000.
//   Quests     speaking practice outside the game; passing one is what makes a tree Grand.
//   Dungeons   real-world sources as islets with quest lines and chambers (installed from dungeon.js).
//
// Rules: Again and Got it pay the same; neglect (words left due for 2 days) makes villagers nap
// and trees droop, but nothing earned is ever taken away.

import { LESSONS, getLesson, variant } from './content.js';
import { installDungeons } from './dungeon.js';
import { allocate } from '../../world/worldmap.js';
import { DIRS, key, hexPos } from '../../world/hex.js';

export const HOUR = 3600e3, DAY = 24 * HOUR;
const KEY = 'telugu-isle-v2';

export const ECON = {
  villagerRate: [1, 2, 4, 6], rankGap: [0, 1, 7, 20], rankNames: ['Newcomer', 'Settled', 'Worker', 'Known'],
  napAfterDays: 2, newPerDay: 10, backlogPause: 30, wave: 12,
  raidCard: 5, raidWave: 30, raidClear: 80,
  waterPay: (stage) => 25 + stage * 5, waterList: 20,
  thirst: [1, 1, 1, 1, 2, 2, 2, 3, 4, 5, 6, 7, 10, 14],
  shadow: 1, rungs: [10, 25, 50, 100, 250, 500, 1000], rungPay: [15, 30, 60, 120, 250, 500, 1000],
  drill: 1, dayBonus: 100, stageGift: 15,
  grandRate: 30, elderRate: 80, elderBonus: 0.005,
  knownCheckDays: 45, wordsPerTown: 250, wordGoal: 10000,
};

// Growth points needed for each stage (2+). Stage 1 = lesson read, 2 = first watering, 12 needs a quest.
export const STAGE_POINTS = [0, 0, 0, 20, 35, 55, 80, 105, 130, 155, 180, 205, 205, 300];
export const STAGES = ['Mound', 'Seed', 'Sprout', 'Seedling', 'Sapling', 'Young tree', 'Tree', 'Shade tree', 'Flowering', 'Fruiting', 'Nesting', 'Old tree', 'Grand tree', 'Elder tree'];

export const BUILDS = [
  { id: 'saw', name: 'Sharpen the axe', where: 'mill', max: 25, cost: (l) => Math.round(200 * 1.55 ** l), desc: (l) => `Logs per shadow ×${(1 + 0.25 * (l + 1)).toFixed(2)}`, look: 'A new pennant on the mill house' },
  { id: 'cottage', name: 'Raise a cottage', where: 'village', max: 6, cost: (l) => Math.round(300 * 1.9 ** l), desc: (l) => `Villagers +${20 * (l + 1)}% logs`, look: 'Another house in the first village' },
  { id: 'store', name: 'Extend the storehouse', where: 'mill', max: 3, cost: (l) => Math.round(500 * 2.4 ** l), desc: (l) => `Holds ${[16, 20, 24][l]} hours of income`, look: 'The storehouse grows a lean-to' },
  { id: 'lanterns', name: 'Lantern path', where: 'square', max: 1, cost: () => 400, desc: () => 'All income +5%', look: 'Lanterns around the square' },
  { id: 'pier', name: 'Fishing pier', where: 'harbour', max: 1, cost: () => 1500, desc: () => 'All income +5%', look: 'A second pier with a fishing boat' },
  { id: 'windmill', name: 'Windmill', where: 'village', max: 1, cost: () => 4000, desc: () => 'All income +5%', look: 'A turning windmill above the village' },
  { id: 'lighthouse', name: 'Lighthouse', where: 'harbour', max: 1, cost: () => 12000, desc: () => 'All income +5%', look: 'A lighthouse that sweeps the sea at night' },
];
const LANDMARKS = ['temple', 'stepwell', 'shrine', 'banyan'];
const SPECIES_BY_BIOME = { palm: ['palm', 'mango'], delta: ['palm', 'banyan'], lotus: ['banyan', 'neem'], meadow: ['mango', 'neem', 'tamarind'], paddy: ['mango', 'palm'], redearth: ['tamarind', 'neem'], teak: ['jackfruit', 'banyan'], coffee: ['jackfruit', 'mango'], highland: ['jackfruit', 'neem'] };

const tzOff = (t) => new Date(t).getTimezoneOffset() * 60e3;
export const dayIndex = (t) => Math.floor((t - tzOff(t) - 4 * HOUR) / DAY);
export const dayStart = (d) => { const t = d * DAY + 4 * HOUR; return t + tzOff(t); };

function fresh(now) {
  return {
    v: 2, offset: 0, lastSeen: now, logs: 0, earned: 0, store: 0, storeAt: now,
    lessons: [], read: {}, words: {}, trees: {}, shadows: {}, newDay: -1, newCount: 0,
    today: null, builds: { saw: 0, cottage: 0, store: 0, lanterns: 0, pier: 0, windmill: 0, lighthouse: 0 },
    statue: 0, rosettes: 0, practiced: [], tiles: [], towns: 0, demoN: 1,
  };
}

export class Game {
  constructor({ storage = globalThis.localStorage, world }) {
    this.storage = storage;
    this.world = world;
    this.listeners = new Set();
    this.batch = false;
    this.statsCache = null;
    const raw = storage?.getItem(KEY);
    this.s = raw ? JSON.parse(raw) : fresh(Date.now());
    this.indexContent();
    if (!this.s.tiles.length) this.seedIsland();
    this.welcome = null;
    const away = this.today() - dayIndex(this.s.lastSeen);
    this.accrue();
    if (raw && away >= 2) this.welcome = this.welcomeInfo(away);
    this.rollDay();
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(ev) { if (!this.batch) for (const fn of this.listeners) fn(ev); }
  save() { this.s.lastSeen = this.now(); try { this.storage?.setItem(KEY, JSON.stringify(this.s)); } catch (e) { console.warn('save failed', e); } }
  reset() { this.storage?.removeItem(KEY); this.s = fresh(Date.now()); this.indexContent(); this.seedIsland(); this.welcome = null; this.dirty(); this.rollDay(); this.emit({ type: 'reset' }); this.save(); }
  dirty() { this.statsCache = null; this.ver = (this.ver || 0) + 1; }

  now() { return Date.now() + this.s.offset; }
  today() { return dayIndex(this.now()); }

  // ---------------------------------------------------------------- content index
  indexContent() {
    this.lessons = this.s.lessons.map(getLesson);
    this.wordIndex = new Map();
    this.sentenceIndex = new Map();
    this.treeIndex = new Map();
    for (const L of this.lessons) {
      for (const w of L.words) this.wordIndex.set(w.id, { ...w, lesson: L.id });
      L.trees.forEach((T, ti) => {
        const tk = `${L.id}:${ti}`;
        const sids = T.sentences.map((s, si) => { const id = `${L.id}:${ti}:${si}`; this.sentenceIndex.set(id, { ...s, id, lesson: L.id, tree: ti }); return id; });
        this.treeIndex.set(tk, { key: tk, lesson: L, ti, T, sids });
      });
    }
  }

  // The starting island: the square, market, harbour, lumber camp, first village, a wild tile,
  // and Lesson 1's orchard.
  seedIsland() {
    const st = this.world.starter;
    const a = st.anchor;
    const tiles = [{ key: a.key, kind: 'square', part: 'center' }];
    DIRS.forEach(([dq, dr]) => { const [x, z] = hexPos(dq, dr); const l = Math.hypot(x, z); tiles.push({ key: key(a.q + dq, a.r + dr), kind: 'square', part: 'ring', out: [x / l, z / l] }); });
    tiles.push({ key: st.market, kind: 'market' }, { key: st.harbour.key, kind: 'harbour', dock: st.harbour.dock },
      { key: st.mill.saw, kind: 'millground', part: 'saw' }, { key: st.mill.yard, kind: 'millground', part: 'yard' }, { key: st.mill.house, kind: 'millground', part: 'house' },
      { key: st.village, kind: 'town', starter: true, houses: 2 }, { key: st.wild, kind: 'wild' });
    this.s.tiles = tiles;
    this.importLesson('l1', { firstTile: st.lesson1, quiet: true });
  }
  raisedKeys() { return new Set(this.s.tiles.map((t) => t.key)); }

  tilesFor(seeds) { return 1 + Math.ceil(Math.max(0, seeds - 16) / 24); }

  // A lesson arrives: its words land in the market, its seeds are planted on new orchard tiles.
  importLesson(id, { firstTile = null, quiet = false } = {}) {
    if (this.s.lessons.includes(id)) return [];
    const L = getLesson(id);
    this.s.lessons.push(id);
    this.indexContent();
    for (const w of L.words) if (!this.s.words[w.id]) this.s.words[w.id] = { st: 'new', due: 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0, maxGap: 0, last: 0, manual: 0, drills: 0 };
    const biomeSpecies = (k) => { const list = SPECIES_BY_BIOME[this.world.cells.get(k)?.biome] || ['mango']; return list[(L.number * 7) % list.length]; };
    const raised = this.raisedKeys();
    const added = [];
    const n = this.tilesFor(L.trees.length);
    let prev = this.s.tiles.find((t) => t.kind === 'harbour')?.key;
    for (let p = 0; p < n; p++) {
      const k = p === 0 && firstTile ? firstTile : allocate(this.world, raised, 'orchard', p ? prev : null);
      if (!k) break;
      raised.add(k);
      prev = k;
      added.push({ key: k, kind: 'orchard', lesson: id, part: p, landmark: LANDMARKS[(L.number - 1) % LANDMARKS.length], species: biomeSpecies(k), lessonIndex: L.number });
    }
    const wild = allocate(this.world, raised, 'wild', prev);
    if (wild) { raised.add(wild); added.push({ key: wild, kind: 'wild' }); }
    this.s.tiles.push(...added);
    L.trees.forEach((_, ti) => (this.s.trees[`${id}:${ti}`] = { stage: 0, wd: 0, lw: -999, quest: false, grandAt: null }));
    this.dirty();
    if (!quiet) this.emit({ type: 'tiles', tiles: added, lesson: id });
    this.save();
    return added;
  }
  importDemoLesson() { const n = ++this.s.demoN; return this.importLesson(`d${n}`); }

  // Which of a lesson's trees live on which tile.
  treesOnTile(entry) {
    const L = getLesson(entry.lesson);
    const start = entry.part === 0 ? 0 : 16 + (entry.part - 1) * 24, cap = entry.part === 0 ? 16 : 24;
    return L.trees.slice(start, start + cap).map((_, i) => `${L.id}:${start + i}`);
  }

  // ---------------------------------------------------------------- clock
  skip(hours) {
    const before = this.today();
    this.accrue();
    this.s.offset += hours * HOUR;
    this.accrue();
    this.rollDay();
    this.dirty();
    const away = this.today() - before;
    if (away >= 2 && !this.batch) this.welcome = this.welcomeInfo(away);
    this.emit({ type: 'time', hours });
    if (!this.batch) this.save();
  }
  welcomeInfo(days) { const st = this.stats(); return { days, store: Math.round(this.s.store), napping: st.napping, due: this.dueWords().length }; }
  rollDay() {
    const d = this.today();
    if (this.s.today?.day !== d) this.s.today = { day: d, raidDone: false, watered: 0, list: null, bonus: false };
  }

  // ---------------------------------------------------------------- words
  word(id) { return this.wordIndex.get(id); }
  rankOf(w) {
    if (w.st === 'new' || w.st === 'queued') return -1;
    let r = 0;
    for (let i = 1; i < ECON.rankGap.length; i++) if (w.maxGap >= ECON.rankGap[i]) r = i;
    if (w.manual === 1) return 3;
    if (w.manual === 2) return Math.max(2, r);
    return r;
  }
  rank(id) { return this.rankOf(this.s.words[id]); }
  wakeUntil(w) { return dayStart(dayIndex(w.due) + ECON.napAfterDays); }
  napsW(w, t) { return w.st === 'review' && t >= this.wakeUntil(w); }
  isNapping(id) { return this.napsW(this.s.words[id], this.now()); }

  // Counts over every word, cached until something changes.
  stats() {
    if (this.statsCache) return this.statsCache;
    const now = this.now();
    const st = { villagers: 0, napping: 0, ranks: [0, 0, 0, 0], known: 0, settled: 0, unsorted: 0, queued: 0, rate: 0, rateAll: 0 };
    for (const id in this.s.words) {
      const w = this.s.words[id];
      if (w.st === 'new') { st.unsorted++; continue; }
      if (w.st === 'queued') { st.queued++; continue; }
      const r = this.rankOf(w);
      st.villagers++;
      st.ranks[r]++;
      if (r >= 1) st.settled++;
      if (r >= 3) st.known++;
      st.rateAll += ECON.villagerRate[r];
      if (this.napsW(w, now)) st.napping++; else st.rate += ECON.villagerRate[r];
    }
    let grand = 0, elder = 0;
    for (const k in this.s.trees) { const s = this.s.trees[k].stage; if (s >= 13) elder++; else if (s >= 12) grand++; }
    st.grand = grand; st.elder = elder;
    this.statsCache = st;
    return st;
  }

  // ---------------------------------------------------------------- the market
  unsorted() { return Object.keys(this.s.words).filter((id) => this.s.words[id].st === 'new' && this.wordIndex.has(id)); }
  sortWord(id, known) {
    if (!this.batch) this.accrue();
    const w = this.s.words[id];
    if (known) this.makeKnown(w);
    else w.st = 'queued';
    this.dirty();
    if (known) this.emit({ type: 'villager', id, known: true });
    this.afterChange();
    return known;
  }
  makeKnown(w) {
    const today = this.today();
    w.st = 'review';
    w.manual = 1;
    w.ivl = Math.max(w.ivl, ECON.knownCheckDays);
    w.due = Math.max(w.due || 0, dayStart(today + ECON.knownCheckDays));
    if (!w.last) w.last = this.now();
    w.relearn = false;
  }
  markKnown(id) { if (!this.batch) this.accrue(); this.makeKnown(this.s.words[id]); this.dirty(); this.emit({ type: 'rankUp', id, rank: 3 }); this.afterChange(); }
  // Back to learning: it returns to the raid today and earns its rank again.
  demote(id) {
    if (!this.batch) this.accrue();
    const w = this.s.words[id];
    Object.assign(w, { st: 'review', manual: 0, maxGap: 0, ivl: 1, due: dayStart(this.today()), relearn: false });
    this.dirty();
    this.afterChange();
  }
  drillWords(scope) {
    const ids = Object.keys(this.s.words).filter((id) => this.wordIndex.has(id) && this.s.words[id].st !== 'new');
    if (scope.type === 'lesson') return ids.filter((id) => this.wordIndex.get(id).lesson === scope.id);
    if (scope.type === 'tree') return this.treeIndex.get(scope.id).T.words.filter((id) => this.s.words[id]?.st !== 'new');
    if (scope.type === 'known') return ids.filter((id) => this.rank(id) >= 3);
    if (scope.type === 'learning') return ids.filter((id) => this.rank(id) < 3);
    return ids;
  }
  drill(id) {
    const w = this.s.words[id];
    w.drills = (w.drills || 0) + 1;
    this.addLogs(ECON.drill, 'drill');
    this.markPracticed();
    if (!this.batch) { this.checkProgress(); this.save(); }
    return ECON.drill;
  }

  // ---------------------------------------------------------------- the raid (word SRS)
  dueWords() {
    const end = dayStart(this.today() + 1), now = this.now();
    const ids = [];
    for (const id in this.s.words) { const w = this.s.words[id]; if (w.st === 'review' && w.due < end) ids.push(id); }
    return ids.sort((a, b) => { const A = this.s.words[a], B = this.s.words[b]; return (now - B.due) / Math.max(1, B.ivl) - (now - A.due) / Math.max(1, A.ivl); });
  }
  newAllowance(due = this.dueWords().length) {
    if (due > ECON.backlogPause) return 0;
    const used = this.s.newDay === this.today() ? this.s.newCount : 0;
    return Math.max(0, ECON.newPerDay - used);
  }
  newWords(due) {
    const n = this.newAllowance(due);
    if (!n) return [];
    const out = [];
    for (const id in this.s.words) { if (this.s.words[id].st === 'queued') { out.push(id); if (out.length >= n) break; } }
    return out;
  }
  raidQueue() { const due = this.dueWords(); return [...due, ...this.newWords(due.length)]; }
  leech(id) { return this.s.words[id].lapses >= 3; }

  gradeWord(id, ok) {
    if (!this.batch) this.accrue();
    const w = this.s.words[id], now = this.now(), today = this.today();
    const pay = ECON.raidCard * (1 + 0.5 * Math.min(4, w.lapses));
    let requeue = false;
    if (w.st === 'queued' || w.relearn) {
      if (ok) {
        if (w.st === 'queued') {
          if (this.s.newDay !== today) { this.s.newDay = today; this.s.newCount = 0; }
          this.s.newCount++;
          this.emit({ type: 'villager', id });
        }
        w.st = 'review';
        w.relearn = false;
        w.ivl = Math.max(1, w.ivl);
        w.due = dayStart(today + w.ivl);
        w.last = now;
      } else requeue = true;
    } else {
      const gap = Math.max(0, today - dayIndex(w.last));
      const wasNapping = this.napsW(w, now);
      const before = this.rankOf(w);
      if (ok) {
        const base = Math.max(w.ivl, gap);
        w.ivl = Math.min(365, Math.max(w.ivl + 1, Math.round(base * w.ease * (0.95 + Math.random() * 0.1))));
        w.maxGap = Math.max(w.maxGap, gap);
        w.due = dayStart(today + w.ivl);
        if (this.rankOf(w) > before) this.emit({ type: 'rankUp', id, rank: this.rankOf(w) });
      } else {
        w.lapses++;
        w.ease = Math.max(1.3, w.ease - 0.2);
        w.ivl = Math.max(1, Math.round(Math.min(w.ivl, 60) * 0.25));
        w.relearn = true;
        if (w.manual === 1) w.manual = 2;   // a failed check on a hand-marked word steps it down to Worker
        w.due = dayStart(today + w.ivl);
        requeue = true;
      }
      w.last = now;
      if (wasNapping) this.emit({ type: 'wake', id });
    }
    w.reps++;
    this.dirty();
    this.addLogs(pay, 'raid', { id });
    this.markPracticed();
    this.afterChange();
    return { requeue, pay };
  }
  waveCleared() { this.addLogs(ECON.raidWave, 'wave'); this.save(); }
  finishRaid() {
    if (this.s.today.raidDone || this.raidQueue().length) return;
    this.s.today.raidDone = true;
    this.addLogs(ECON.raidClear, 'raidClear');
    this.checkDay();
  }
  raidSatisfied() { return this.s.today.raidDone || !this.raidQueue().length; }

  // ---------------------------------------------------------------- trees: watering (active recall)
  tree(key) { return this.treeIndex.get(key); }
  treeState(key) { return this.s.trees[key]; }
  cadence(stage) { return ECON.thirst[stage]; }
  thirsty(key) {
    const t = this.treeIndex.get(key), st = this.s.trees[key];
    return !!this.s.read[t.lesson.id] && this.today() >= st.lw + this.cadence(st.stage);
  }
  // Today's watering list: the thirsty trees that most need it, so the daily load stays bounded.
  wateringList() {
    const T = this.s.today;
    if (!T.list) {
      const today = this.today();
      const c = [];
      for (const k in this.s.trees) {
        if (!this.treeIndex.has(k) || !this.thirsty(k)) continue;
        const st = this.s.trees[k];
        const over = (today - st.lw) / this.cadence(st.stage);
        c.push([k, (st.wd === 0 ? 50 : 0) + Math.min(over, 10) * 2 - st.stage * 0.6 + Math.random()]);
      }
      c.sort((a, b) => b[1] - a[1]);
      T.list = c.slice(0, ECON.waterList).map((x) => x[0]);
    }
    return T.list;
  }
  wateringLeft() { return this.wateringList().filter((k) => this.thirsty(k)); }
  // The four sentences of a tree, each with a random noun variation.
  waterCards(key) {
    const t = this.treeIndex.get(key);
    return t.sids.map((sid) => ({ sid, s: variant(this.sentenceIndex.get(sid), t.T, Math.random()) }));
  }
  finishWater(key) {
    if (!this.batch) this.accrue();
    const st = this.s.trees[key];
    if (!this.thirsty(key)) { this.markPracticed(); return 0; }
    const pay = ECON.waterPay(st.stage);
    st.wd++;
    st.lw = this.today();
    this.s.today.watered++;
    this.addLogs(pay, 'water', { tree: key });
    this.markPracticed();
    this.afterChange();
    this.checkDay();
    return pay;
  }

  // ---------------------------------------------------------------- shadowing at the lumber camp
  shadows(sid) { return this.s.shadows[sid] || 0; }
  nextRung(n) { const i = ECON.rungs.findIndex((r) => r > n); return i < 0 ? null : { i, at: ECON.rungs[i], pay: ECON.rungPay[i] }; }
  shadow(sid) {
    const n = (this.s.shadows[sid] = this.shadows(sid) + 1);
    let pay = ECON.shadow * this.axeMult(), rung = null;
    const i = ECON.rungs.indexOf(n);
    if (i >= 0) { rung = { i, at: n, pay: ECON.rungPay[i] }; pay += rung.pay; }
    this.addLogs(pay, 'shadow', { sid, rung });
    if (rung) this.emit({ type: 'rung', sid, rung });
    this.markPracticed();
    if (!this.batch) { if (rung) this.checkProgress(); this.save(); }
    return { pay, rung };
  }
  axeMult() { return 1 + 0.25 * this.s.builds.saw; }
  // The sentence that most needs a rep (fewest shadows), optionally within one tree.
  shadowPick(treeKey = null, avoid = null) {
    const keys = treeKey ? [treeKey] : [...this.treeIndex.keys()].filter((k) => this.s.read[this.treeIndex.get(k).lesson.id]);
    let best = null, bs = Infinity;
    for (const k of keys) for (const sid of this.treeIndex.get(k).sids) {
      const s = this.shadows(sid) + (sid === avoid ? 1e6 : 0) + Math.random() * 0.5;
      if (s < bs) { bs = s; best = sid; }
    }
    return best;
  }

  // ---------------------------------------------------------------- quests (speaking, outside the game)
  questReady(key) { const st = this.s.trees[key]; return st.stage >= 11 && !st.quest; }
  passQuest(key) { this.s.trees[key].quest = true; this.afterChange(); }
  questReadyList() { return Object.keys(this.s.trees).filter((k) => this.treeIndex.has(k) && this.questReady(k)); }

  // ---------------------------------------------------------------- tree growth
  treeInfo(key) {
    const t = this.treeIndex.get(key), st = this.s.trees[key];
    const words = t.T.words.filter((id) => this.s.words[id]);
    let known = 0, settled = 0, drills = 0, napping = false;
    const now = this.now();
    for (const id of words) {
      const w = this.s.words[id], r = this.rankOf(w);
      if (r >= 3) known++;
      if (r >= 1) settled++;
      drills += w.drills || 0;
      if (this.napsW(w, now)) napping = true;
    }
    const nW = Math.max(1, words.length);
    const reps = t.sids.reduce((a, sid) => a + this.shadows(sid), 0);
    const parts = {
      water: st.wd * 12,
      words: Math.round((known / nW) * 80 + (settled / nW) * 20),
      shadow: Math.min(100, Math.round(reps / 4)),
      drill: Math.min(30, Math.round(drills / 5)),
      quest: st.quest ? 60 : 0,
    };
    const points = parts.water + parts.words + parts.shadow + parts.drill + parts.quest;
    let live = 0;
    if (this.s.read[t.lesson.id]) live = 1;
    if (live && st.wd >= 1) {
      live = 2;
      while (live < 11 && points >= STAGE_POINTS[live + 1]) live++;
      if (live >= 11 && st.quest) live = 12;
      if (live >= 12 && points >= STAGE_POINTS[13] && st.grandAt && now - st.grandAt > 60 * DAY) live = 13;
    }
    const stage = Math.max(st.stage, live);
    const next = stage >= 13 ? null : stage === 0 ? 'Read the lesson' : stage === 1 ? 'Water it once' : stage === 11 ? 'Pass a speaking quest from the board' : stage === 12 ? `${STAGE_POINTS[13]} growth points, and 60 days as a Grand tree` : `${STAGE_POINTS[stage + 1]} growth points`;
    return { key, name: t.T.name, lesson: t.lesson, sids: t.sids, words, known, settled, reps, parts, points, stage, next, withered: napping, thirsty: this.thirsty(key), st };
  }

  // Stage-ups, statue tiers, mosaic rosettes and new towns.
  checkProgress() {
    for (const key of this.treeIndex.keys()) {
      const st = this.s.trees[key];
      if (!st) continue;
      const info = this.treeInfo(key);
      while (st.stage < info.stage) {
        st.stage++;
        if (st.stage === 12) st.grandAt = this.now();
        this.addLogs(ECON.stageGift * st.stage, 'stage', { tree: key, stage: st.stage });
        this.emit({ type: 'stage', tree: key, stage: st.stage });
      }
    }
    const s = this.stats();
    const tiers = Math.min(10, Math.floor(s.known / 1000)), ros = Math.min(100, Math.floor(s.known / 100));
    while (this.s.statue < tiers) { this.s.statue++; this.addLogs(1000, 'tier'); this.emit({ type: 'tier', tier: this.s.statue }); }
    while (this.s.rosettes < ros) { this.s.rosettes++; this.addLogs(50, 'rosette'); this.emit({ type: 'rosette', n: this.s.rosettes }); }
    const towns = Math.floor(s.known / ECON.wordsPerTown);
    while (this.s.towns < towns) {
      this.s.towns++;
      const raised = this.raisedKeys();
      const k = allocate(this.world, raised, 'town', this.s.tiles.find((t) => t.kind === 'town')?.key);
      if (!k) break;
      const entry = { key: k, kind: 'town', houses: 5 + (this.s.towns % 4) };
      this.s.tiles.push(entry);
      this.emit({ type: 'tiles', tiles: [entry], town: this.s.towns });
    }
  }
  afterChange() { if (!this.batch) { this.checkProgress(); this.save(); } }

  // ---------------------------------------------------------------- income
  projectBonus() { const b = this.s.builds; return 1 + 0.05 * (b.lanterns + b.pier + b.windmill + b.lighthouse); }
  elderMult() { return 1 + ECON.elderBonus * this.stats().elder; }
  villagerMult() { return (1 + 0.2 * this.s.builds.cottage) * this.projectBonus() * this.elderMult(); }
  treeRate() { const s = this.stats(); return (s.grand * ECON.grandRate + s.elder * ECON.elderRate) * this.projectBonus(); }
  rate(all = false) { const s = this.stats(); return (all ? s.rateAll : s.rate) * this.villagerMult() + this.treeRate(); }
  capHours() { return [12, 16, 20, 24][this.s.builds.store]; }
  storeCap() { return Math.max(60, Math.round(this.rate(true) * this.capHours())); }
  accrue() {
    const now = this.now(), from = this.s.storeAt;
    if (now <= from) { this.s.storeAt = now; return; }
    let w = 0;
    const m = this.villagerMult();
    for (const id in this.s.words) {
      const x = this.s.words[id];
      if (x.st !== 'review') continue;
      const end = Math.min(now, this.wakeUntil(x));
      if (end > from) w += (ECON.villagerRate[this.rankOf(x)] * m * (end - from)) / HOUR;
    }
    w += (this.treeRate() * (now - from)) / HOUR;
    this.s.store = Math.min(this.storeCap(), this.s.store + w);
    this.s.storeAt = now;
  }
  collect() {
    this.accrue();
    const n = Math.floor(this.s.store);
    if (n <= 0) return 0;
    this.s.store -= n;
    this.addLogs(n, 'collect');
    this.save();
    return n;
  }
  addLogs(n, src, extra = {}) {
    n = Math.round(n);
    this.s.logs += n;
    this.s.earned += n;
    this.emit({ type: 'wood', amount: n, src, ...extra });
  }
  markPracticed() {
    const d = this.today();
    if (!this.s.practiced.includes(d)) { this.s.practiced.push(d); this.s.practiced = this.s.practiced.slice(-14); }
  }
  checkDay() {
    const t = this.s.today;
    if (!t.bonus && t.raidDone && (t.watered >= 10 || !this.wateringLeft().length)) { t.bonus = true; this.addLogs(ECON.dayBonus, 'day'); this.emit({ type: 'dayDone' }); }
  }

  // ---------------------------------------------------------------- lessons, builds, steps
  readLesson(id) { if (this.s.read[id]) return; this.s.read[id] = true; this.s.today.list = null; this.afterChange(); }
  unreadLessons() { return this.s.lessons.filter((id) => !this.s.read[id]); }
  buildCost(id) { const b = BUILDS.find((x) => x.id === id); return this.s.builds[id] >= b.max ? null : b.cost(this.s.builds[id]); }
  buy(id) {
    const c = this.buildCost(id);
    if (c == null || this.s.logs < c) return false;
    this.accrue();
    this.s.logs -= c;
    this.s.builds[id]++;
    this.emit({ type: 'build', id, level: this.s.builds[id], cost: c });
    this.save();
    return true;
  }
  nextBuild() { return BUILDS.map((b) => ({ b, c: this.buildCost(b.id) })).filter((x) => x.c != null).sort((a, z) => a.c - z.c)[0] || null; }
  nextStep() {
    this.rollDay();
    if (Math.floor(this.s.store) >= 1 && this.s.store >= Math.min(50, this.storeCap() * 0.1)) return 'collect';
    if (this.unreadLessons().length) return 'lesson';
    if (this.stats().unsorted) return 'sort';
    if (this.raidQueue().length) return 'raid';
    if (this.wateringLeft().length) return 'water';
    return 'shadow';
  }

  // ---------------------------------------------------------------- demo: simulate honest practice
  // Fast path: per-card work skips progress checks; they run once a day.
  simulate(days, { accuracy = 0.85, knownShare = 0.4, lessonEvery = 7, shadows = 40, drills = 20, onDay = null } = {}) {
    this.batch = true;
    for (let d = 0; d < days; d++) {
      this.skip(24);
      if (lessonEvery && d % lessonEvery === lessonEvery - 1 && Object.keys(this.s.words).length < ECON.wordGoal * 1.02) this.importDemoLesson();
      for (const id of this.unreadLessons()) this.s.read[id] = true;
      for (const id of this.unsorted()) this.sortWord(id, Math.random() < knownShare);
      this.collect();
      for (let pass = 0; pass < 3; pass++) for (const id of this.raidQueue()) { let r = this.gradeWord(id, Math.random() < accuracy); while (r.requeue) r = this.gradeWord(id, Math.random() < 0.8); }
      this.finishRaid();
      for (const k of this.wateringList()) this.finishWater(k);
      const readTrees = [...this.treeIndex.keys()].filter((k) => this.s.read[this.treeIndex.get(k).lesson.id]);
      for (let i = 0; i < shadows && readTrees.length; i++) { const sid = this.shadowPick(readTrees[Math.floor(Math.random() * Math.min(readTrees.length, 40))]); if (sid) this.shadow(sid); }
      const ids = this.drillWords({ type: 'learning' });
      for (let i = 0; i < drills && ids.length; i++) this.drill(ids[Math.floor(Math.random() * ids.length)]);
      for (const k in this.s.trees) if (this.s.trees[k].stage >= 11 && !this.s.trees[k].quest && Math.random() < 0.15) this.s.trees[k].quest = true;
      this.dirty();
      this.checkProgress();
      for (const b of BUILDS) while (this.buy(b.id));
      onDay?.(d);
    }
    this.batch = false;
    this.welcome = null;
    this.dirty();
    this.emit({ type: 'reset' });
    this.save();
  }
}

installDungeons(Game);
