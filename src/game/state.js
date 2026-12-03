// Game state for the phase 1 loop: word SRS (the only thing that changes what counts as known),
// sentence recall at the mill (rewarded, never scheduled), villagers and idle income, the
// storehouse, builds, milestones and tree stages. Persisted to localStorage.
//
// Design rules this file enforces:
//  - Rewards never depend on the self-grade: Again and Got it pay the same.
//  - Neglect is penalised, honesty is not: a lapse costs nothing; only words left overdue for
//    two days put their villager to sleep (no income) and droop their tree. Nothing is lost.
//  - Earned progress (villager rank, tree stage) is never taken away.

import { LESSONS, allSentences, allWords } from './content.js';

export const HOUR = 3600e3, DAY = 24 * HOUR;
const KEY = 'telugu-isle-phase1';

export const ECON = {
  villagerRate: [1, 2, 4, 6],           // wood/hour by rank: newcomer, settled (1d), worker (7d), known (20d)
  rankGap: [0, 1, 7, 20],               // days between reviews a word must survive to reach each rank
  rankNames: ['Newcomer', 'Settled', 'Worker', 'Known'],
  napAfterDays: 2,                      // a due word left this many days puts its villager to sleep
  newPerDay: 10,
  backlogPause: 30,                     // no new words while more than this many reviews are due
  wave: 12,
  raidCard: 5, raidWave: 30, raidClear: 80,
  orderSize: 8, orderCard: 15, orderClear: 120,
  chop: 10, echo: 3, fresh: [1.5, 1, 0.75, 0.5, 0.35, 0.25],
  dayBonus: 100,
  grandRate: 30, elderRate: 80, elderBonus: 0.1,
  stageGift: 15,
};

export const BUILDS = [
  { id: 'saw', name: 'Sharpen the saw', where: 'mill', max: 25, cost: (l) => Math.round(200 * 1.55 ** l), desc: (l) => `Wood per chop ×${(1 + 0.25 * (l + 1)).toFixed(2)}`, look: 'A new pennant on the mill roof' },
  { id: 'cottage', name: 'Raise a cottage', where: 'village', max: 6, cost: (l) => Math.round(300 * 1.9 ** l), desc: (l) => `Villagers +${20 * (l + 1)}% wood`, look: 'Another cottage in the village' },
  { id: 'store', name: 'Extend the storehouse', where: 'mill', max: 3, cost: (l) => Math.round(500 * 2.4 ** l), desc: (l) => `Holds ${[16, 20, 24][l]} hours of income`, look: 'The storehouse grows a lean-to' },
  { id: 'lanterns', name: 'Lantern path', where: 'plaza', max: 1, cost: () => 400, desc: () => 'All income +5%', look: 'Lanterns along the plaza paths' },
  { id: 'pier', name: 'Fishing pier', where: 'harbour', max: 1, cost: () => 1500, desc: () => 'All income +5%', look: 'A second pier with a fishing boat' },
  { id: 'windmill', name: 'Windmill', where: 'village', max: 1, cost: () => 4000, desc: () => 'All income +5%', look: 'A turning windmill above the village' },
  { id: 'lighthouse', name: 'Lighthouse', where: 'harbour', max: 1, cost: () => 12000, desc: () => 'All income +5%', look: 'A lighthouse that sweeps the sea at night' },
];

export const MILESTONES = [
  { n: 5, name: 'Bunting over the plaza', gift: 100 },
  { n: 10, name: 'The monolith wakes', gift: 200 },
  { n: 16, name: 'Festival fires on the beach', gift: 300 },
  { n: 22, name: 'Every word of Lesson 1 at home', gift: 500 },
];

export const STAGES = ['Mound', 'Seed', 'Sprout', 'Seedling', 'Sapling', 'Young tree', 'Tree', 'Shade tree', 'Flowering', 'Fruiting', 'Nesting', 'Old tree', 'Grand tree', 'Elder tree'];

const tzOff = (t) => new Date(t).getTimezoneOffset() * 60e3;
// Game days roll over at 4am local time.
export const dayIndex = (t) => Math.floor((t - tzOff(t) - 4 * HOUR) / DAY);
export const dayStart = (d) => { const t = d * DAY + 4 * HOUR; return t + tzOff(t); };

function fresh(now) {
  const words = {};
  for (const w of allWords()) words[w.id] = { state: 'new', due: 0, ivl: 0, ease: 2.5, reps: 0, lapses: 0, maxGap: 0, last: 0 };
  const sentences = {};
  for (const s of allSentences()) sentences[s.id] = { reps: 0, echo: 0, days: [] };
  const trees = {};
  for (const L of LESSONS) L.trees.forEach((_, i) => (trees[`${L.id}:${i}`] = { stage: 0, grandAt: null }));
  return {
    v: 1, offset: 0, lastSeen: now, wood: 0, earned: 0, store: 0, storeAt: now,
    read: {}, words, sentences, trees, newDay: -1, newCount: 0,
    today: { day: dayIndex(now), raidDone: false, orderDone: false, bonus: false, chops: {}, order: null, raidCleared: false },
    builds: { saw: 0, cottage: 0, store: 0, lanterns: 0, pier: 0, windmill: 0, lighthouse: 0 },
    milestones: 0, practiced: [],
  };
}

export class Game {
  constructor({ storage = globalThis.localStorage } = {}) {
    this.storage = storage;
    this.listeners = new Set();
    this.words = Object.fromEntries(allWords().map((w) => [w.id, w]));
    this.sentenceList = allSentences();
    this.sentences = Object.fromEntries(this.sentenceList.map((s) => [s.id, s]));
    const raw = storage?.getItem(KEY);
    this.s = raw ? JSON.parse(raw) : fresh(Date.now());
    this.welcome = null;
    const now = this.now();
    const away = dayIndex(now) - dayIndex(this.s.lastSeen);
    if (raw && away >= 2) this.welcome = { days: away };
    this.accrue();
    if (this.welcome) Object.assign(this.welcome, { store: Math.round(this.s.store), napping: this.napping().length, due: this.dueWords().length });
    this.rollDay();
  }

  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(ev) { for (const fn of this.listeners) fn(ev); }
  save() { this.s.lastSeen = this.now(); this.storage?.setItem(KEY, JSON.stringify(this.s)); }
  reset() { this.storage?.removeItem(KEY); this.s = fresh(Date.now()); this.welcome = null; this.emit({ type: 'reset' }); this.save(); }

  now() { return Date.now() + this.s.offset; }
  today() { return dayIndex(this.now()); }

  // Demo clock: jump ahead. Income accrues over the gap; a gap of 2+ days shows the welcome letter.
  skip(hours) {
    const before = this.today();
    this.accrue();
    this.s.offset += hours * HOUR;
    const away = this.today() - before;
    this.accrue();
    this.rollDay();
    if (away >= 2) this.welcome = { days: away, store: Math.round(this.s.store), napping: this.napping().length, due: this.dueWords().length };
    this.emit({ type: 'time', hours });
    this.save();
  }

  rollDay() {
    const d = this.today();
    if (this.s.today.day !== d) this.s.today = { day: d, raidDone: false, orderDone: false, bonus: false, chops: {}, order: null, raidCleared: false };
  }

  // ---------------------------------------------------------------- words, villagers, income
  rank(id) {
    const w = this.s.words[id];
    if (w.state === 'new') return -1;
    let r = 0;
    for (let i = 1; i < ECON.rankGap.length; i++) if (w.maxGap >= ECON.rankGap[i]) r = i;
    return r;
  }
  // Awake until the word has been due for napAfterDays whole days.
  wakeUntil(id) {
    const w = this.s.words[id];
    return w.state === 'new' ? 0 : dayStart(dayIndex(w.due) + ECON.napAfterDays);
  }
  isNapping(id, t = this.now()) { return this.s.words[id].state !== 'new' && t >= this.wakeUntil(id); }
  villagers() { return Object.keys(this.s.words).filter((id) => this.s.words[id].state !== 'new'); }
  napping() { return this.villagers().filter((id) => this.isNapping(id)); }
  settledCount() { return this.villagers().filter((id) => this.rank(id) >= 1).length; }
  knownCount() { return this.villagers().filter((id) => this.rank(id) >= 3).length; }

  projectBonus() { const b = this.s.builds; return 1 + 0.05 * (b.lanterns + b.pier + b.windmill + b.lighthouse); }
  villagerMult() { return (1 + 0.2 * this.s.builds.cottage) * this.projectBonus() * this.elderMult(); }
  elderMult() { return 1 + ECON.elderBonus * Object.values(this.s.trees).filter((t) => t.stage >= 13).length; }
  treeRate() {
    let r = 0;
    for (const t of Object.values(this.s.trees)) r += t.stage >= 13 ? ECON.elderRate : t.stage >= 12 ? ECON.grandRate : 0;
    return r * this.projectBonus() * this.elderMult();
  }
  // Wood per hour right now (awake villagers only) and with everyone awake.
  rate(all = false) {
    let r = 0;
    for (const id of this.villagers()) if (all || !this.isNapping(id)) r += ECON.villagerRate[this.rank(id)];
    return r * this.villagerMult() + this.treeRate();
  }
  capHours() { return [12, 16, 20, 24][this.s.builds.store]; }
  storeCap() { return Math.max(60, Math.round(this.rate(true) * this.capHours())); }

  // Integrate income since storeAt exactly: each villager works until its word has been overdue too long.
  accrue() {
    const now = this.now(), from = this.s.storeAt;
    if (now <= from) { this.s.storeAt = now; return; }
    let w = 0;
    const m = this.villagerMult();
    for (const id of this.villagers()) {
      const end = Math.min(now, this.wakeUntil(id));
      if (end > from) w += (ECON.villagerRate[this.rank(id)] * m * (end - from)) / HOUR;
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
    this.addWood(n, 'collect');
    this.save();
    return n;
  }

  addWood(n, src, extra = {}) {
    n = Math.round(n);
    this.s.wood += n;
    this.s.earned += n;
    this.emit({ type: 'wood', amount: n, src, ...extra });
  }

  // ---------------------------------------------------------------- the morning raid (word SRS)
  dueWords() {
    const end = dayStart(this.today() + 1);
    const ids = Object.keys(this.s.words).filter((id) => { const w = this.s.words[id]; return w.state === 'review' && w.due < end; });
    // Most at-risk first: furthest past due relative to the interval.
    const now = this.now();
    return ids.sort((a, b) => { const A = this.s.words[a], B = this.s.words[b]; return (now - B.due) / Math.max(1, B.ivl) - (now - A.due) / Math.max(1, A.ivl); });
  }
  newAllowance() {
    if (this.dueWords().length > ECON.backlogPause) return 0;
    const used = this.s.newDay === this.today() ? this.s.newCount : 0;
    return Math.max(0, ECON.newPerDay - used);
  }
  newWords() {
    return allWords().filter((w) => this.s.read[w.lesson] && this.s.words[w.id].state === 'new').map((w) => w.id).slice(0, this.newAllowance());
  }
  raidQueue() { return [...this.dueWords(), ...this.newWords()]; }
  leech(id) { return this.s.words[id].lapses >= 3; }

  // grade: true = Got it, false = Again. Returns { requeue } for the session.
  gradeWord(id, ok) {
    this.accrue();
    const w = this.s.words[id], now = this.now(), today = this.today();
    const pay = ECON.raidCard * (1 + 0.5 * Math.min(4, w.lapses));
    let requeue = false;
    if (w.state === 'new' || w.relearn) {
      if (ok) {
        if (w.state === 'new') {
          if (this.s.newDay !== today) { this.s.newDay = today; this.s.newCount = 0; }
          this.s.newCount++;
          this.emit({ type: 'villager', id });
        }
        w.state = 'review';
        w.relearn = false;
        w.ivl = Math.max(1, w.ivl);
        w.due = dayStart(today + w.ivl);
        w.last = now;
      } else requeue = true;
    } else {
      const gap = Math.max(0, today - dayIndex(w.last));
      const wasNapping = this.isNapping(id);
      if (ok) {
        const base = Math.max(w.ivl, gap);
        w.ivl = Math.min(365, Math.max(w.ivl + 1, Math.round(base * w.ease * (0.95 + Math.random() * 0.1))));
        const before = this.rank(id);
        w.maxGap = Math.max(w.maxGap, gap);
        if (this.rank(id) > before) this.emit({ type: 'rankUp', id, rank: this.rank(id) });
        w.due = dayStart(today + w.ivl);
      } else {
        w.lapses++;
        w.ease = Math.max(1.3, w.ease - 0.2);
        w.ivl = Math.max(1, Math.round(w.ivl * 0.25));
        w.relearn = true;
        w.due = dayStart(today + w.ivl);
        requeue = true;
      }
      w.last = now;
      if (wasNapping) this.emit({ type: 'wake', id });
    }
    w.reps++;
    // Every card pays the same whatever the grade; struggling words (big monsters) pay a little more.
    this.addWood(pay, 'raid', { id });
    this.markPracticed();
    this.checkProgress();
    this.save();
    return { requeue, pay };
  }
  waveCleared() { this.addWood(ECON.raidWave, 'wave'); this.save(); }
  // Called when a raid session ends with nothing left in its queue.
  finishRaid() {
    if (this.s.today.raidDone || this.raidQueue().length) return;
    this.s.today.raidDone = true;
    this.addWood(ECON.raidClear, 'raidClear');
    this.checkDay();
  }

  // ---------------------------------------------------------------- sentences: the order and the mill
  recallDays(sid) { return this.s.sentences[sid].days.length; }
  readSentences() { return this.sentenceList.filter((s) => this.s.read[s.lesson]); }

  todaysOrder() {
    const t = this.s.today;
    if (!t.order) {
      const pool = this.readSentences().map((s) => s.id);
      if (!pool.length) return null;
      const st = this.s.sentences;
      const score = (id) => st[id].days.length * 10 + (st[id].days.length ? (st[id].days[st[id].days.length - 1] - this.today()) * 0.5 : -50) + Math.random() * 4;
      const ids = pool.sort((a, b) => score(a) - score(b)).slice(0, ECON.orderSize);
      // Interleave trees so neighbours differ.
      ids.sort((a, b) => (a.split(':')[2] - b.split(':')[2]) || (a.split(':')[1] - b.split(':')[1]));
      t.order = { ids, done: 0 };
      this.save();
    }
    return t.order;
  }

  // A sentence said from English, then checked. Same pay for Again or Got it.
  recall(sid, ok, { order = false } = {}) {
    this.accrue();
    const st = this.s.sentences[sid], d = this.today();
    st.reps++;
    if (!st.days.includes(d)) st.days.push(d);
    let pay;
    if (order) {
      pay = ECON.orderCard * this.sawMult();
      const o = this.s.today.order;
      o.done++;
      if (o.done >= o.ids.length && !this.s.today.orderDone) {
        this.s.today.orderDone = true;
        this.addWood(ECON.orderClear, 'orderClear');
        this.checkDay();
      }
    } else {
      const c = this.s.today.chops[sid] || 0;
      this.s.today.chops[sid] = c + 1;
      pay = ECON.chop * this.sawMult() * ECON.fresh[Math.min(c, ECON.fresh.length - 1)];
    }
    this.addWood(pay, 'chop', { sid, ok });
    this.markPracticed();
    this.checkProgress();
    this.save();
    return pay;
  }
  echo(sid) {
    this.s.sentences[sid].echo++;
    const pay = ECON.echo * this.sawMult();
    this.addWood(pay, 'echo', { sid });
    this.save();
    return pay;
  }
  freshness(sid) { return ECON.fresh[Math.min(this.s.today.chops[sid] || 0, ECON.fresh.length - 1)]; }
  sawMult() { return 1 + 0.25 * this.s.builds.saw; }

  // Mill's pick: the sentence that most needs a rep (fewest recall days, least chopped today).
  millPick(treeKey = null, avoid = null) {
    const pool = this.readSentences().filter((s) => !treeKey || `${s.lesson}:${s.tree}` === treeKey);
    if (!pool.length) return null;
    const st = this.s.sentences, ch = this.s.today.chops;
    const score = (s) => (ch[s.id] || 0) * 6 + st[s.id].days.length + (s.id === avoid ? 100 : 0) + Math.random() * 2;
    return pool.sort((a, b) => score(a) - score(b))[0].id;
  }

  markPracticed() {
    const d = this.today();
    if (!this.s.practiced.includes(d)) { this.s.practiced.push(d); this.s.practiced = this.s.practiced.slice(-14); }
  }
  checkDay() {
    const t = this.s.today;
    if (t.raidDone && t.orderDone && !t.bonus) { t.bonus = true; this.addWood(ECON.dayBonus, 'day'); this.emit({ type: 'dayDone' }); }
  }
  // Raid "done" also when nothing is due at all today.
  raidSatisfied() { return this.s.today.raidDone || (!this.dueWords().length && !this.newWords().length); }

  // ---------------------------------------------------------------- lessons, trees, milestones
  readLesson(id) {
    if (this.s.read[id]) return;
    this.s.read[id] = true;
    this.s.today.raidDone = false;
    this.checkProgress();
    this.save();
  }

  treeInfo(lessonId, ti) {
    const L = LESSONS.find((l) => l.id === lessonId), T = L.trees[ti];
    const sids = T.sentences.map((_, i) => `${lessonId}:${ti}:${i}`);
    const st = sids.map((id) => this.s.sentences[id]);
    const words = T.words;
    const frac = (f) => words.filter(f).length / words.length;
    const reps = st.reduce((a, x) => a + x.reps, 0);
    const minDays = Math.min(...st.map((x) => x.days.length));
    const gapFrac = (g) => frac((w) => this.s.words[w].maxGap >= g);
    const settled = frac((w) => this.rank(w) >= 1);
    const rec = this.s.trees[`${lessonId}:${ti}`];
    // Middle stages ask for most words, not all, so one stubborn word can't stall a tree for weeks.
    const req = [
      ['Planted when the lesson arrives', () => true],
      ['Read the lesson at the house', () => !!this.s.read[lessonId]],
      ['Recall any of its sentences at the mill', () => reps > 0],
      ['Recall all four sentences', () => minDays >= 1],
      ['Half its words settled', () => settled >= 0.5],
      ['All its words settled, each sentence on 2 days', () => settled >= 1 && minDays >= 2],
      ['40 recalls, each sentence on 3 days', () => reps >= 40 && minDays >= 3],
      ['70 recalls, each sentence on 5 days', () => reps >= 70 && minDays >= 5],
      ['Half its words remembered after a 7-day gap', () => gapFrac(7) >= 0.5],
      ['150 recalls, each sentence on 8 days', () => reps >= 150 && minDays >= 8],
      ['Most words remembered after a 7-day gap', () => gapFrac(7) >= 0.8],
      ['300 recalls, each sentence on 15 days, most words Known', () => reps >= 300 && minDays >= 15 && gapFrac(20) >= 0.8],
      ['Every word remembered after a 30-day gap', () => gapFrac(30) >= 1],
      ['Grand for 60 days, each sentence on 20 days', () => rec.grandAt != null && this.now() - rec.grandAt >= 60 * DAY && minDays >= 20],
    ];
    let live = 0;
    while (live + 1 < req.length && req[live + 1][1]()) live++;
    const withered = words.some((w) => this.isNapping(w));
    return { key: `${lessonId}:${ti}`, name: T.name, sids, words, reps, minDays, settled, stage: Math.max(rec.stage, live), next: req[Math.max(rec.stage, live) + 1]?.[0] || null, withered, req };
  }
  trees() {
    const out = [];
    for (const L of LESSONS) L.trees.forEach((_, i) => out.push({ lesson: L.id, ...this.treeInfo(L.id, i) }));
    return out;
  }

  checkProgress() {
    for (const t of this.trees()) {
      const rec = this.s.trees[t.key];
      while (rec.stage < t.stage) {
        rec.stage++;
        if (rec.stage === 12) rec.grandAt = this.now();
        this.addWood(ECON.stageGift * rec.stage, 'stage', { tree: t.key, stage: rec.stage });
        this.emit({ type: 'stage', tree: t.key, stage: rec.stage });
      }
    }
    const n = this.settledCount();
    while (this.s.milestones < MILESTONES.length && n >= MILESTONES[this.s.milestones].n) {
      const m = MILESTONES[this.s.milestones++];
      this.addWood(m.gift, 'milestone');
      this.emit({ type: 'milestone', m });
    }
  }

  // ---------------------------------------------------------------- builds
  buildLevel(id) { return this.s.builds[id]; }
  buildCost(id) { const b = BUILDS.find((x) => x.id === id); return this.s.builds[id] >= b.max ? null : b.cost(this.s.builds[id]); }
  buy(id) {
    const c = this.buildCost(id);
    if (c == null || this.s.wood < c) return false;
    this.accrue();
    this.s.wood -= c;
    this.s.builds[id]++;
    this.emit({ type: 'build', id, level: this.s.builds[id], cost: c });
    this.save();
    return true;
  }
  nextBuild() {
    const opts = BUILDS.map((b) => ({ b, c: this.buildCost(b.id) })).filter((x) => x.c != null).sort((a, z) => a.c - z.c);
    return opts[0] || null;
  }

  // What the next step of the day is (drives the one main button).
  nextStep() {
    this.rollDay();
    if (Math.floor(this.s.store) >= 1 && this.s.store >= Math.min(50, this.storeCap() * 0.1)) return 'collect';
    if (!Object.keys(this.s.read).length) return 'lesson';
    if (this.raidQueue().length) return 'raid';
    if (!this.s.today.orderDone && this.todaysOrder()) return 'order';
    return 'mill';
  }

  // ---------------------------------------------------------------- demo: simulate days of honest practice
  simulate(days, { accuracy = 0.85, chops = 25, skipChance = 0 } = {}) {
    const quiet = this.listeners;
    this.listeners = new Set();
    for (const L of LESSONS) this.s.read[L.id] = true;
    for (let d = 0; d < days; d++) {
      this.skip(24);
      this.welcome = null;
      if (Math.random() < skipChance) continue;
      this.collect();
      for (let pass = 0; pass < 4; pass++) for (const id of this.raidQueue()) { let r = this.gradeWord(id, Math.random() < accuracy); while (r.requeue) r = this.gradeWord(id, Math.random() < 0.8); }
      this.finishRaid();
      const o = this.todaysOrder();
      if (o) for (const id of o.ids.slice(o.done)) this.recall(id, Math.random() < accuracy, { order: true });
      for (let i = 0; i < chops; i++) { const id = this.millPick(); if (id) this.recall(id, Math.random() < accuracy); }
      for (const b of BUILDS) while (this.buy(b.id));
    }
    this.listeners = quiet;
    this.emit({ type: 'reset' });
    this.save();
  }
}
