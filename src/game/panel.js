// Game UI: the HUD (logs, goal bars, the one "next step" seal), the parchment panel and
// everything shown in it (tile cards, the market, the raid, watering trees, shadowing at the
// lumber camp, the lesson book, quests, builds, letters), toasts and log pops. Plain DOM; the
// 3D world is driven through `hooks`.

import { LESSONS, getLesson } from './content.js';
import { ECON, BUILDS, STAGES, STAGE_POINTS } from './state.js';
import { installDungeonViews } from './dungeonPanel.js';

const $ = (s, el = document) => el.querySelector(s);
const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
const corners = () => ['tl', 'tr', 'bl', 'br'].map((c) => `<svg class="corner ${c}"><use href="#flourish"/></svg>`).join('');
const plank = '<svg><use href="#plank"/></svg>';
export const fmt = (n) => {
  n = Math.round(n);
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e10 ? 1 : 2) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
  if (a >= 1e5) return Math.round(n / 1e3) + 'K';
  return n.toLocaleString('en-US');
};
const KIND = { S: 'Statement', N: 'Negative', Q: 'Yes/no question', O: 'Open question' };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ------------------------------------------------------------------ audio (Web Speech stand-in for cached audio)
let teVoice = null;
const pickVoice = () => { teVoice = globalThis.speechSynthesis?.getVoices().find((v) => v.lang?.toLowerCase().startsWith('te')) || null; };
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
export function say(te, btn) {
  if (!te) return;
  btn?.classList.add('playing');
  const stop = () => btn?.classList.remove('playing');
  if (!('speechSynthesis' in window)) return setTimeout(stop, 900);
  const u = new SpeechSynthesisUtterance(te);
  u.lang = 'te-IN';
  if (teVoice) u.voice = teVoice;
  u.rate = 0.85;
  u.onend = stop; u.onerror = stop;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  setTimeout(stop, 4000);
}
const audioBtn = (te, small = false) => te ? `<button class="audio"${small ? ' style="width:32px;height:32px;vertical-align:middle"' : ''} data-say="${esc(te)}" aria-label="Play audio"><svg><use href="#speaker"/></svg></button>` : '';
const gloss = (s) => `<div class="gloss-row">${s.gloss.map(([a, b]) => `<span class="g"><b>${esc(a)}</b><small>${esc(b)}</small></span>`).join('<span class="muted">·</span>')}</div>`;

export class UI {
  constructor(game, hooks) {
    this.g = game;
    this.h = hooks;
    this.panel = $('#panel');
    this.body = $('#panelBody');
    this.view = null;
    this.autoplay = true;
    $('#panelClose').onclick = () => this.close();
    $('#step').onclick = () => this.doStep();
    $('#buildBtn').onclick = () => this.open('build');
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-say]');
      if (b) { e.stopPropagation(); say(b.dataset.say, b); }
    });
    addEventListener('keydown', (e) => this.key(e));
    game.on((ev) => this.onEvent(ev));
    this.refreshHud();
  }

  // ---------------------------------------------------------------- panel plumbing
  open(view, arg) {
    this.session = null;
    this.view = view;
    this.panel.classList.add('on');
    document.body.classList.add('panel-on');
    this.body.scrollTop = 0;
    const r = {
      tile: () => this.renderTile(arg), raid: () => this.startRaid(), market: () => this.renderMarket(arg), sort: () => this.startSort(arg),
      drill: () => this.startDrill(arg), water: () => this.startWater(arg), tree: () => this.renderTree(arg), shadow: () => this.startShadow(arg),
      lesson: () => this.startLesson(arg), build: () => this.renderBuild(), letter: () => this.renderLetter(arg), quests: () => this.renderQuests(),
      dungeon: () => this.renderDungeon(arg), dquest: () => this.renderQuest(arg), chamber: () => this.renderChamber(arg),
    }[view];
    r();
    this.h.onOpen?.(view, arg);
  }
  close() {
    this.view = null;
    this.session = null;
    this.panel.classList.remove('on');
    document.body.classList.remove('panel-on');
    this.h.onClose?.();
  }
  set(content) { this.body.innerHTML = ''; if (typeof content === 'string') this.body.innerHTML = content; else this.body.appendChild(content); }

  key(e) {
    if (e.target.closest?.('input, select')) return;
    if (e.code === 'Escape' && this.view) { this.close(); return; }
    const card = this.body.querySelector('.flip:not(.leaving)');
    if (card) {
      if ((e.code === 'Space' || e.code === 'Enter') && !card.classList.contains('flipped')) { e.preventDefault(); card.querySelector('.front').click(); }
      else if (card.classList.contains('flipped') && (e.code === 'Digit1' || e.code === 'ArrowLeft')) card.querySelector('[data-g="again"]')?.click();
      else if (card.classList.contains('flipped') && (e.code === 'Digit2' || e.code === 'ArrowRight' || e.code === 'Space')) { e.preventDefault(); card.querySelector('[data-g="got"]')?.click(); }
      return;
    }
    if (['shadow', 'dshadow'].includes(this.session?.kind) && e.code === 'Space') { e.preventDefault(); this.body.querySelector('#chop')?.click(); }
    if (this.session?.kind === 'sort' && (e.code === 'Digit1' || e.code === 'Digit2')) this.body.querySelector(e.code === 'Digit2' ? '[data-sort="known"]' : '[data-sort="learn"]')?.click();
  }

  doStep() {
    const s = this.g.nextStep();
    if (s === 'collect') { const n = this.g.collect(); this.h.collected?.(n); this.refreshHud(); return; }
    if (s === 'lesson') return this.open('lesson', this.g.unreadLessons()[0]);
    if (s === 'water') return this.open('water');
    this.open(s);
  }

  // A two-faced card with Again / Got it stamps. Both pay the same.
  card({ front, back, pay, onFlip, onGrade, extra = '' }) {
    const el = html(`
      <div class="flip">
        <div class="flip-inner">
          <div class="face front parchment"><div class="frame">${corners()}${front}<div class="reveal-hint">Tap the card to turn it over <kbd>space</kbd></div></div></div>
          <div class="face back parchment"><div class="frame">${corners()}${back}
            <div class="grades"><button class="stamp" data-g="again">Again<small>see it again soon</small></button><button class="stamp got" data-g="got">Got it<small>next</small></button></div>
            ${extra}<div class="pay-note">${pay}</div></div></div>
        </div>
      </div>`);
    el.querySelector('.front').addEventListener('click', () => { if (el.classList.contains('flipped')) return; el.classList.add('flipped'); onFlip?.(el); });
    el.querySelector('.grades').addEventListener('click', (e) => {
      const b = e.target.closest('.stamp');
      if (!b || el.classList.contains('leaving')) return;
      const ok = b.dataset.g === 'got';
      el.classList.add('leaving');
      el.querySelector('.back .frame').appendChild(html(`<div class="impression" style="--c:${ok ? 'var(--sea)' : 'var(--rubric)'}">${ok ? 'Got it' : 'Again'}</div>`));
      const r = b.getBoundingClientRect();
      onGrade(ok, [r.left + r.width / 2, r.top]);
    });
    return el;
  }
  slideOut(el, ok, then) {
    setTimeout(() => {
      el.style.transition = 'transform .35s ease, opacity .35s';
      el.style.transform = `translateX(${ok ? 110 : -110}%) rotate(${ok ? 6 : -6}deg)`;
      el.style.opacity = '0';
      setTimeout(then, 300);
    }, 380);
  }

  // ---------------------------------------------------------------- the raid (word SRS)
  startRaid() {
    const queue = this.g.raidQueue();
    if (!queue.length) {
      const q = this.g.stats().queued;
      this.set(html(`<div class="interlude">${this.head('The morning raid', 'All quiet on the shore')}
        <p>No words are due${q ? ', and today\'s new words are in' : ''}. Monsters only come for words when they are due.${!q && this.g.stats().unsorted ? ' New words are waiting to be sorted at the market.' : ''}</p>
        <div class="actions">${this.g.stats().unsorted ? '<button class="btn sea" data-act="sort">Sort new words</button>' : ''}${this.g.wateringLeft().length ? '<button class="btn sea" data-act="water">Water the trees</button>' : ''}<button class="btn" data-act="shadow">Shadow at the camp</button></div></div>`));
      this.wireActs();
      return;
    }
    const total = queue.length;
    this.session = { kind: 'raid', queue, done: 0, total, wave: 0, inWave: 0, waves: Math.max(1, Math.ceil((total - 4) / ECON.wave)) };
    this.nextWord();
  }
  raidRemaining() {
    const ids = this.session?.kind === 'raid' ? this.session.queue : this.g.raidQueue();
    return ids.slice(0, 16).map((id) => ({ leech: this.g.leech(id) }));
  }
  wordFace(id, isNew, prompt) {
    const w = this.g.word(id), st = this.g.s.words[id];
    return `<div class="prompt-kind"><span class="chip ${isNew ? 'new-word' : 'monster'}">${isNew ? '✦ New word' : this.g.leech(id) ? '✹ Stubborn monster' : '✹ Raider'}</span><span class="chip">${esc(w.pos)}</span></div>
      <div class="prompt word-head"><div class="ro big">${esc(w.ro)}</div>${audioBtn(w.te)}<div class="say">${prompt}</div></div>`;
  }
  wordBack(id) {
    const w = this.g.word(id), ex = exampleFor(this.g, id);
    return `<div class="word-head"><div class="ro mid">${esc(w.ro)} ${audioBtn(w.te, true)}</div>
        <div style="font:400 26px var(--f-title)">${esc(w.en)}</div><div class="pos">${esc(w.pos)}</div></div>
      ${w.note ? `<div class="word-note">${esc(w.note)}</div>` : ''}
      ${ex ? `<div class="example"><span class="ro">${esc(ex.ro)}</span> ${audioBtn(ex.te, true)}<br><i>${esc(ex.en)}</i></div>` : ''}`;
  }
  nextWord() {
    const S = this.session;
    if (!S || S.kind !== 'raid') return;
    if (!S.queue.length) { this.g.waveCleared(); this.g.finishRaid(); return this.raidCleared(); }
    if (S.inWave >= ECON.wave && S.queue.length > 4) return this.waveBreak();
    const id = S.queue[0], st = this.g.s.words[id];
    const isNew = st.st === 'queued';
    const el = this.card({
      front: this.wordFace(id, isNew, isNew ? 'a word you chose to learn. Do you know it yet?' : 'what does it mean?'),
      back: this.wordBack(id),
      pay: `+${fmt(ECON.raidCard * (1 + 0.5 * Math.min(4, st.lapses)))} logs either way`,
      onGrade: (ok, at) => {
        const r = this.g.gradeWord(id, ok);
        S.queue.shift();
        if (r.requeue) S.queue.splice(Math.min(3, S.queue.length), 0, id); else S.done++;
        S.inWave++;
        this.pop(r.pay, at);
        this.slideOut(el, ok, () => this.nextWord());
      },
    });
    const wrap = html(`<div>${this.deckTop(`Raid · wave ${S.wave + 1} of ${Math.max(S.waves, S.wave + 1)}`, `${S.queue.length} on the shore`, S.done / S.total)}</div>`);
    wrap.appendChild(el);
    this.set(wrap);
    if (this.autoplay) say(this.g.word(id).te);
  }
  waveBreak() {
    const S = this.session;
    S.wave++; S.inWave = 0;
    this.g.waveCleared();
    const st = this.g.stats();
    this.set(html(`<div class="interlude">${this.head(`Wave ${S.wave} cleared`, `${S.queue.length} still on the shore`)}
      <div class="seal sea"><span><span class="glyph">${S.wave}</span>wave</span></div>
      <p><b>+${ECON.raidWave}</b> logs, and every word you reviewed woke its villager. <b>${fmt(st.villagers - st.napping)}</b> villagers are working.</p>
      <p class="muted">Stopping here is fine. The rest will wait on the shore, and nothing is lost.</p>
      <div class="actions"><button class="btn" data-act="close">Stop here</button><button class="seal" data-act="wave"><span><span class="glyph">⚔</span>Next wave</span></button></div></div>`));
    this.wireActs({ wave: () => this.nextWord() });
  }
  raidCleared() {
    this.session = null;
    const water = this.g.wateringLeft().length;
    this.set(html(`<div class="interlude">${this.head('The shore is clear', 'Every raider sent packing')}
      <div class="seal gold"><span><span class="glyph">✓</span>Raid</span></div>
      <p><b>+${ECON.raidClear}</b> logs for clearing the raid. Your villagers are all awake.</p>
      <div class="actions">${water ? `<button class="seal sea" data-act="water"><span><span class="glyph">💧</span>Water ${water}</span></button>` : '<button class="btn sea" data-act="shadow">Shadow at the camp</button>'}</div></div>`));
    this.wireActs();
    this.refreshHud();
  }

  // ---------------------------------------------------------------- the market: sort, drill, word list
  renderMarket(tab = 'home') {
    const g = this.g, st = g.stats();
    const sets = g.wordSets();
    const board = g.questReadyList().length;
    this.set(html(`<div>${this.head('The market', 'where new words arrive')}
      <div class="rowx"><span><b class="big-num" style="font-size:26px">${fmt(st.unsorted)}</b> <span class="muted">new words to sort</span></span>
        <button class="${st.unsorted ? 'seal sea' : 'btn'}" data-act="sort" ${st.unsorted ? '' : 'disabled'}>${st.unsorted ? '<span><span class="glyph">⚖</span>Sort</span>' : 'Sorted'}</button></div>
      <p class="need">Sort each new word: <b>Known</b> makes it a working villager straight away (with one check in ${ECON.knownCheckDays} days); <b>Learn</b> sends it to the raid, ten new words a day.</p>
      <h3 class="title">Drill</h3>
      <p class="need">Run through any set of words. No schedule changes, a little wood, and their trees grow a little.</p>
      <div class="chips">
        <button class="chip" data-drill="learning">Learning (${fmt(st.villagers - st.known + st.queued)})</button>
        <button class="chip" data-drill="known">Known (${fmt(st.known)})</button>
        <button class="chip" data-drill="all">Every word (${fmt(st.villagers + st.queued)})</button>
      </div>
      <div class="rowx" style="margin:6px 0"><select id="drillLesson" class="pick" style="flex:1">${sets.map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join('')}</select><button class="btn sm" data-drill="lesson">Drill set</button></div>
      <h3 class="title">Words</h3>
      <div class="rowx" style="margin:6px 0"><select id="listLesson" class="pick" style="flex:1">${sets.map((x) => `<option value="${x.id}">${esc(x.label)}</option>`).join('')}</select><button class="btn sm" id="showList">Show</button></div>
      <ul class="list" id="wordList"></ul>
      <h3 class="title">The quest board ${board ? `<span class="chip due">${board}</span>` : ''}</h3>
      <p class="need">Speaking quests come from your tutor sessions. Using a pattern for real is what makes its tree Grand.</p>
      <div class="actions"><button class="btn" data-act="quests">Read the board</button></div></div>`));
    this.body.querySelectorAll('[data-drill]').forEach((b) => (b.onclick = () => {
      const t = b.dataset.drill;
      this.open('drill', t === 'lesson' ? { type: 'lesson', id: $('#drillLesson').value } : { type: t });
    }));
    $('#showList').onclick = () => this.renderWordList($('#listLesson').value);
    this.wireActs();
  }
  renderWordList(lessonId) {
    const g = this.g;
    const ids = (g.wordSets().find((x) => x.id === lessonId)?.ids || []).filter((id) => g.s.words[id]);
    const label = (id) => { const w = g.s.words[id]; if (w.st === 'new') return 'UNSORTED'; if (w.st === 'queued') return 'TO LEARN'; return g.isNapping(id) ? 'NAPPING' : ECON.rankNames[g.rank(id)].toUpperCase(); };
    const row = (id) => {
      const w = g.word(id), r = g.rank(id);
      return `<li class="rowx" data-id="${id}"><span><span class="ro" style="font-size:18px">${esc(w.ro)}</span> <span class="muted">${esc(w.en)}</span><br><span class="villager-rank">${label(id)}</span></span>
        <span>${r >= 3 ? '<button class="btn sm ghost" data-w="demote">Relearn</button>' : '<button class="btn sm" data-w="known">Mark known</button>'}</span></li>`;
    };
    const ul = $('#wordList');
    ul.innerHTML = ids.slice(0, 80).map(row).join('') + (ids.length > 80 ? `<li class="muted">${ids.length - 80} more…</li>` : '');
    ul.onclick = (e) => {
      const b = e.target.closest('[data-w]');
      if (!b) return;
      const id = b.closest('[data-id]').dataset.id;
      if (b.dataset.w === 'known') g.markKnown(id); else g.demote(id);
      b.closest('li').outerHTML = row(id);
      this.refreshHud();
    };
  }

  startSort(set = null) {
    let ids = this.g.unsorted();
    // Opened from a word set (a dungeon's quest): sort that set's words first.
    if (set) ids = [...ids.filter((id) => this.g.word(id)?.lesson === set), ...ids.filter((id) => this.g.word(id)?.lesson !== set)];
    if (!ids.length) return this.renderMarket();
    this.session = { kind: 'sort', ids, i: 0, known: 0 };
    this.nextSort();
  }
  nextSort() {
    const S = this.session;
    if (S.i >= S.ids.length) {
      this.session = null;
      this.set(html(`<div class="interlude">${this.head('All sorted', 'the market is tidy')}<div class="seal gold"><span><span class="glyph">⚖</span>Sorted</span></div>
        <p><b>${S.known}</b> words moved in as Known villagers. ${S.ids.length - S.known} will come to the raid as you learn them, ten a day.</p>
        <div class="actions"><button class="btn sea" data-act="raid">To the raid</button></div></div>`));
      return this.wireActs();
    }
    const id = S.ids[S.i], w = this.g.word(id);
    const el = html(`<div>${this.deckTop('Sorting new words', `${S.i + 1} of ${S.ids.length}`, S.i / S.ids.length)}
      <article class="parchment frame echo-card">${corners()}
        <div class="prompt-kind"><span class="chip new-word">✦ New word</span><span class="chip">${esc(w.pos)}</span></div>
        <div class="prompt word-head"><div class="ro big">${esc(w.ro)}</div>${audioBtn(w.te)}
          <div class="reveal" id="rev" style="cursor:pointer"><span class="say">tap to see the meaning</span></div></div>
        <div class="grades" style="grid-template-columns:1fr 1fr"><button class="stamp" data-sort="learn">Learn it<small>to the raid</small></button><button class="stamp got" data-sort="known">I know it<small>a Known villager</small></button></div>
        <div class="pay-note"><kbd>1</kbd> learn · <kbd>2</kbd> known</div></article></div>`);
    el.querySelector('#rev').onclick = (e) => { e.currentTarget.innerHTML = `<div style="font:400 24px var(--f-title)">${esc(w.en)}</div>${w.note ? `<div class="need">${esc(w.note)}</div>` : ''}`; };
    el.querySelectorAll('[data-sort]').forEach((b) => (b.onclick = () => {
      const known = b.dataset.sort === 'known';
      this.g.sortWord(id, known);
      if (known) S.known++;
      S.i++;
      this.nextSort();
      this.refreshHud();
    }));
    this.set(el);
    if (this.autoplay) say(w.te);
  }

  startDrill(scope) {
    const ids = this.g.drillWords(scope).sort(() => Math.random() - 0.5);
    if (!ids.length) { this.set(html(`<div class="interlude">${this.head('Nothing to drill', 'no words in that set yet')}<div class="actions"><button class="btn" data-act="market">Back to the market</button></div></div>`)); return this.wireActs(); }
    const name = { all: 'Every word', learning: 'Words still learning', known: 'Known words', lesson: this.g.wordSets().find((x) => x.id === scope.id)?.label, tree: 'One tree' }[scope.type];
    this.session = { kind: 'drill', ids, i: 0, name, again: 0 };
    this.nextDrill();
  }
  nextDrill() {
    const S = this.session;
    if (S.i >= S.ids.length) {
      this.session = null;
      this.set(html(`<div class="interlude">${this.head('Drill finished', S.name)}<p>${S.ids.length} words, ${S.again} to look at again.</p><div class="actions"><button class="btn" data-act="market">Back to the market</button></div></div>`));
      return this.wireActs();
    }
    const id = S.ids[S.i], r = this.g.rank(id);
    const el = this.card({
      front: this.wordFace(id, false, 'what does it mean?').replace('✹ Raider', 'Drill').replace('✹ Stubborn monster', 'Drill'),
      back: this.wordBack(id),
      extra: `<div class="actions" style="margin-top:6px">${r >= 3 ? '<button class="btn sm ghost" data-x="demote">Send back to learning</button>' : '<button class="btn sm" data-x="known">Mark known</button>'}</div>`,
      pay: `+${ECON.drill} log · no schedule changes`,
      onGrade: (ok, at) => {
        this.pop(this.g.drill(id), at);
        if (!ok) S.again++;
        S.i++;
        this.slideOut(el, ok, () => this.nextDrill());
      },
    });
    el.querySelector('[data-x]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.currentTarget.dataset.x === 'known') this.g.markKnown(id); else this.g.demote(id);
      e.currentTarget.outerHTML = `<span class="chip sea">${e.currentTarget.dataset.x === 'known' ? 'marked Known' : 'back to learning'}</span>`;
      this.refreshHud();
    });
    const wrap = html(`<div>${this.deckTop(`Drill · ${S.name}`, `${S.i + 1} of ${S.ids.length}`, S.i / S.ids.length)}</div>`);
    wrap.appendChild(el);
    this.set(wrap);
  }

  // ---------------------------------------------------------------- trees: watering (active recall)
  startWater(key) {
    if (!key) key = this.g.wateringLeft()[0];
    if (!key) {
      this.set(html(`<div class="interlude">${this.head('The orchards are watered', 'nothing thirsty on today\'s list')}<p>Trees grow thirsty again on their own schedule; the bigger the tree, the longer it lasts.</p><div class="actions"><button class="btn" data-act="shadow">Shadow at the camp</button></div></div>`));
      return this.wireActs();
    }
    const info = this.g.treeInfo(key);
    const cards = this.g.waterCards(key);
    this.session = { kind: 'water', key, cards, done: 0, total: cards.length, thirsty: info.thirsty };
    this.h.focusTree?.(key);
    this.nextWater();
  }
  nextWater() {
    const S = this.session;
    if (!S.cards.length) return this.waterDone();
    const { sid, s } = S.cards[0];
    const info = this.g.treeInfo(S.key);
    const el = this.card({
      front: `<div class="prompt-kind"><span class="chip rubric">${KIND[s.k]}</span><span class="chip">${esc(info.name)}</span>${s.variation ? '<span class="chip sea">variation</span>' : ''}</div>
        <div class="prompt"><div class="en">${esc(s.en)}</div><div class="say">say it aloud in Telugu</div></div>`,
      back: `<div class="prompt-kind"><span class="chip rubric">${KIND[s.k]}</span><span class="chip">${esc(info.name)}</span></div>
        <div class="prompt answer"><div class="ro mid">${esc(s.ro)}</div>${audioBtn(s.te)}<div class="en-line">${esc(s.en)}</div>${gloss(s)}</div>`,
      pay: S.thirsty ? `watering pays ${ECON.waterPay(info.stage)} logs when the set is done` : 'already watered today, practice freely',
      onFlip: () => { if (this.autoplay) say(s.te); },
      onGrade: (ok) => {
        const c = S.cards.shift();
        if (!ok) S.cards.splice(Math.min(2, S.cards.length), 0, c); else S.done++;
        this.slideOut(el, ok, () => this.nextWater());
      },
    });
    const wrap = html(`<div>${this.deckTop(`Watering · ${info.name}`, `${S.done} of ${S.total} sentences`, S.done / S.total)}</div>`);
    wrap.appendChild(el);
    this.set(wrap);
  }
  waterDone() {
    const S = this.session;
    const pay = this.g.finishWater(S.key);
    this.h.watered?.(S.key, pay);
    const left = this.g.wateringLeft();
    const info = this.g.treeInfo(S.key);
    this.session = null;
    this.set(html(`<div class="interlude">${this.head(`${info.name} is watered`, `${info.lesson.demo ? info.lesson.title : `Lesson ${info.lesson.number}`} · ${STAGES[info.stage]}`)}
      <div class="seal sea"><span><span class="glyph">💧</span>${pay ? `+${pay}` : 'Done'}</span></div>
      <p>${pay ? `<b>+${pay}</b> logs. It will be thirsty again in ${this.g.cadence(info.stage)} day${this.g.cadence(info.stage) > 1 ? 's' : ''}.` : 'Extra practice: it was already watered today.'}</p>
      <p class="need">${info.points} growth points${info.next ? ` · next: ${esc(info.next)}` : ''}</p>
      <div class="actions">${left.length ? `<button class="seal sea" data-act="water"><span><span class="glyph">💧</span>Next (${left.length})</span></button>` : '<button class="btn sea" data-act="shadow">Shadow at the camp</button>'}<button class="btn" data-act="tree" data-arg="${S.key}">The tree</button></div></div>`));
    this.wireActs();
    this.refreshHud();
  }

  renderTree(key) {
    const g = this.g, info = g.treeInfo(key);
    const L = info.lesson;
    const p = info.parts;
    const next = STAGE_POINTS[Math.min(13, info.stage + 1)];
    this.h.focusTree?.(key);
    this.set(html(`<div>${this.head(info.name, `${L.demo ? L.title : `Lesson ${L.number} · ${L.title}`}`)}
      <div class="rowx"><span class="sn" style="font:400 15px var(--f-display);color:var(--leaf)">${STAGES[info.stage].toUpperCase()}${info.withered ? ' · DROOPING' : ''}</span>
        <span class="muted">${info.thirsty ? '💧 thirsty' : `watered · thirsty again in ${Math.max(1, info.st.lw + g.cadence(info.stage) - g.today())} d`}</span></div>
      <div class="mini-stages">${STAGES.map((_, i) => `<i class="${i < info.stage ? 'done' : i === info.stage ? 'now' : ''}"></i>`).join('')}</div>
      <div class="ink-bar" style="margin:8px 0 2px"><i style="width:${Math.min(100, (info.points / Math.max(1, next)) * 100)}%"></i></div>
      <div class="need">${info.points} growth points${info.next ? ` · next: <b>${esc(info.next)}</b>` : ''}</div>
      <dl class="stat"><dt>Watering (${info.st.wd} days)</dt><dd>${p.water}</dd><dt>Words (${info.known}/${info.words.length} Known)</dt><dd>${p.words}</dd><dt>Shadowing (${fmt(info.reps)} reps)</dt><dd>${p.shadow}</dd><dt>Drills</dt><dd>${p.drill}</dd><dt>Speaking quest</dt><dd>${info.st.quest ? 'passed' : '—'}</dd></dl>
      <ul class="list">${info.sids.map((sid) => { const s = g.sentenceIndex.get(sid), n = g.shadows(sid), r = g.nextRung(n); return `<li><div class="rowx"><span class="ro" style="font-size:18px">${esc(s.ro)}</span>${audioBtn(s.te, true)}</div><div class="need">${esc(s.en)} · ${fmt(n)} shadows${r ? ` · next milestone ${r.at}` : ' · all milestones'}</div></li>`; }).join('')}</ul>
      <div class="actions"><button class="${info.thirsty ? 'seal sea' : 'btn'}" data-act="water" data-arg="${key}">${info.thirsty ? '<span><span class="glyph">💧</span>Water</span>' : 'Practise'}</button><button class="btn" data-act="shadow" data-arg="${key}">Shadow</button><button class="btn" data-act="drill" data-arg="${key}">Drill its words</button></div></div>`));
    this.body.querySelector('[data-act="drill"]').onclick = () => this.open('drill', { type: 'tree', id: key });
    this.wireActs();
  }

  // ---------------------------------------------------------------- shadowing at the lumber camp
  startShadow(treeKey = null) {
    if (!this.g.lessons.some((L) => this.g.s.read[L.id])) return this.needLesson();
    this.session = { kind: 'shadow', tree: treeKey, last: null, sid: null, reps: 0 };
    this.nextShadow();
  }
  nextShadow() {
    const S = this.session;
    S.sid = this.g.shadowPick(S.tree, S.last);
    S.last = S.sid;
    this.renderShadow();
  }
  renderShadow() {
    const S = this.session, g = this.g;
    const s = g.sentenceIndex.get(S.sid);
    const n = g.shadows(S.sid), r = g.nextRung(n), prev = r ? (r.i ? ECON.rungs[r.i - 1] : 0) : 1000;
    const tree = g.treeIndex.get(`${s.lesson}:${s.tree}`);
    const el = html(`<div>${this.deckTop('The lumber camp', 'shadow: hear it, say it along, chop')}
      <article class="parchment frame echo-card">${corners()}
        <div class="prompt-kind"><span class="chip rubric">${KIND[s.k]}</span><span class="chip">${esc(tree.T.name)}</span></div>
        <div class="prompt answer"><div class="ro mid">${esc(s.ro)}</div>${audioBtn(s.te)}<div class="en-line">${esc(s.en)}</div>${gloss(s)}</div>
        <div class="rowx"><span class="echo-count">${fmt(n)} shadows</span><span class="need">${r ? `next milestone <b>${r.at}</b> pays ${fmt(r.pay)}` : 'every milestone reached'}</span></div>
        <div class="ink-bar" style="margin:4px 0 10px"><i style="width:${r ? ((n - prev) / (r.at - prev)) * 100 : 100}%"></i></div>
        <div class="actions"><button class="btn" id="nextS">Next sentence</button><button class="seal" id="chop"><span><span class="glyph">🪓</span>Chop</span></button></div>
        <div class="pay-note">+${fmt(ECON.shadow * g.axeMult())} per rep · <kbd>space</kbd> to chop · ladder: ${ECON.rungs.join(' · ')}</div></article></div>`);
    el.querySelector('#chop').onclick = (e) => {
      const res = g.shadow(S.sid);
      S.reps++;
      this.h.chop?.();
      const rect = e.currentTarget.getBoundingClientRect();
      this.pop(res.pay, [rect.left + rect.width / 2, rect.top]);
      if (res.rung) this.toast('Shadowing milestone', `${res.rung.at} reps · +${fmt(res.rung.pay)} logs`, 'leaf');
      if (this.autoplay && S.reps % 3 === 0) say(s.te);
      this.renderShadow();
    };
    el.querySelector('#nextS').onclick = () => this.nextShadow();
    this.set(el);
    if (this.autoplay && !S.spoken?.[S.sid]) { (S.spoken ||= {})[S.sid] = 1; say(s.te); }
  }

  // ---------------------------------------------------------------- lesson book
  startLesson(id = 'l1') {
    const L = getLesson(id);
    this.session = { kind: 'lesson', L, page: 0 };
    if (L.demo) {
      this.set(html(`<div>${this.head(L.title, 'a placeholder lesson')}<p>${esc(L.intro)}</p><p class="need">${L.trees.length} verb seeds · ${L.words.length} words.</p>
        ${this.g.s.read[id] ? '<p>Planted.</p>' : '<button class="seal" data-plant style="margin:16px auto;display:grid"><span><span class="glyph">❦</span>Plant</span></button>'}</div>`));
      this.body.querySelector('[data-plant]')?.addEventListener('click', () => { this.g.readLesson(id); this.h.planted?.(id); this.open('sort'); });
      return;
    }
    this.renderPage();
  }
  renderPage() {
    const S = this.session, L = S.L;
    const pages = lessonPages(L, this.g);
    const p = Math.min(S.page, pages.length - 1);
    const el = html(`<article class="lesson-page">${pages[p]}
      <div class="page-foot">
        <button class="btn sm" data-prev ${p === 0 ? 'disabled' : ''}>‹ Back</button>
        <div><div class="folio">— ${p + 1} of ${pages.length} —</div><div class="dots">${pages.map((_, i) => `<i class="${i === p ? 'on' : i < p ? 'done' : ''}"></i>`).join('')}</div></div>
        <button class="btn sm" data-next ${p === pages.length - 1 ? 'disabled' : ''}>Next ›</button>
      </div></article>`);
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-next]')) { S.page = p + 1; this.renderPage(); this.body.scrollTop = 0; }
      else if (e.target.closest('[data-prev]')) { S.page = p - 1; this.renderPage(); this.body.scrollTop = 0; }
      else if (e.target.closest('[data-plant]')) {
        this.g.readLesson(L.id);
        this.h.planted?.(L.id);
        this.toast('Lesson read', 'Seeds planted in the orchard', 'leaf');
        S.page = p; this.renderPage();
      }
    });
    this.set(el);
    if (p === 5) wireTryIt(el, L);
    this.wireActs();
  }

  // ---------------------------------------------------------------- tile cards
  renderTile(t) {
    const g = this.g, st = g.stats();
    if (t.kind === 'orchard') {
      const L = getLesson(t.lesson);
      const keys = g.treesOnTile(t);
      const read = g.s.read[L.id];
      const infos = keys.map((k) => g.treeInfo(k));
      const thirsty = infos.filter((i) => i.thirsty).length, due = new Set(g.wateringLeft());
      const sibs = this.h.lessonTiles?.(L.id) || [t];
      const nav = sibs.length > 1 ? `<p class="need" style="margin:0">This lesson spans ${sibs.length} tiles, rimmed in gold on the map.</p><div class="tiles-nav">${sibs.map((s, i) => `<button class="btn sm ${s === t ? 'on' : ''}" data-goto="${i}">${i === 0 ? 'House' : `Orchard ${i + 1}`}</button>`).join('')}</div>` : '';
      this.set(html(`<div>${this.head(L.demo ? L.title : `Lesson ${L.number} · ${L.title}`, `${t.part === 0 ? 'the teacher\'s house and orchard' : `orchard ${t.part + 1} of ${sibs.length}`} · ${keys.length} trees`)}
        ${nav}
        <div class="actions" style="justify-content:flex-start">${read ? '<button class="btn" data-act="lesson" data-arg="' + L.id + '">Reread the summary</button>' : `<button class="seal" data-act="lesson" data-arg="${L.id}"><span><span class="glyph">❦</span>Read</span></button><span class="p-sub">Read the summary to plant its trees</span>`}</div>
        <p class="need">${thirsty ? `${thirsty} thirsty tree${thirsty > 1 ? 's' : ''} here, ${infos.filter((i) => due.has(i.key)).length} on today's list.` : 'Every tree here is watered.'} Tap a tree to water it: a quick recall of its four sentences with noun variations.</p>
        <ul class="list">${infos.map((i) => `<li class="tree-row ${i.withered ? 'wither' : ''}" data-tree="${i.key}" style="cursor:pointer">
          <div class="head"><span class="ro" style="font-size:18px">${esc(i.name)}</span><span class="sn">${due.has(i.key) ? '💧 ' : i.thirsty ? '<span style="opacity:.45">💧</span> ' : ''}${STAGES[i.stage].toUpperCase()}</span></div>
          <div class="mini-stages">${STAGES.map((_, s) => `<i class="${s < i.stage ? 'done' : s === i.stage ? 'now' : ''}"></i>`).join('')}</div>
          <div class="need">${esc(g.sentenceIndex.get(i.sids[0]).ro)} · ${i.points} pts</div></li>`).join('')}</ul></div>`));
      this.body.querySelectorAll('[data-tree]').forEach((li) => (li.onclick = () => this.open(read ? 'water' : 'tree', li.dataset.tree)));
      this.body.querySelectorAll('[data-goto]').forEach((b) => (b.onclick = () => this.h.gotoTile?.(sibs[+b.dataset.goto])));
    } else if (t.kind === 'millground') {
      g.accrue();
      const cap = g.storeCap();
      this.set(html(`<div>${this.head('The lumber camp', 'shadowing, storehouse and cord stacks')}
        <h3 class="title" style="margin-top:4px">Storehouse</h3>
        <div class="rowx"><span><b class="big-num" style="font-size:26px">${fmt(g.s.store)}</b> <span class="muted">/ ${fmt(cap)} logs</span></span><button class="btn sea" data-act="collect" ${g.s.store < 1 ? 'disabled' : ''}>Collect</button></div>
        <div class="ink-bar" style="margin:6px 0"><i style="width:${Math.min(100, (g.s.store / cap) * 100)}%"></i></div>
        <p class="need">Villagers fill it at <b>${fmt(g.rate())} logs/hour</b>. It holds ${g.capHours()} hours.</p>
        <h3 class="title">Shadowing</h3>
        <p class="need">Hear a sentence, say it along, and the woodcutter splits a log. Each sentence has a ladder of milestones: ${ECON.rungs.map((r, i) => `${r} (+${fmt(ECON.rungPay[i])})`).join(', ')}.</p>
        <div class="actions"><button class="seal" data-act="shadow"><span><span class="glyph">🪓</span>Shadow</span></button></div></div>`));
    } else if (t.kind === 'town') {
      this.set(html(`<div>${this.head(t.starter ? 'The first village' : 'A village', `${fmt(st.villagers)} villagers on the island · ${fmt(st.villagers - st.napping)} working`)}
        <p>Every word you've met lives on the island. A villager works harder as its word survives longer gaps in the raid, or straight away when you mark it Known. A new village rises for every ${ECON.wordsPerTown} Known words.</p>
        <dl class="stat">${ECON.rankNames.map((n, i) => `<dt>${n} · ${ECON.villagerRate[i]}/h</dt><dd>${fmt(st.ranks[i])}</dd>`).join('')}<dt>Napping (words overdue)</dt><dd>${fmt(st.napping)}</dd><dt>Villages</dt><dd>${g.s.towns + 1}</dd></dl>
        ${st.napping ? '<div class="actions"><button class="btn sea" data-act="raid">Wake them in the raid</button></div>' : ''}</div>`));
    } else if (t.kind === 'harbour') {
      const q = g.raidQueue().length;
      this.set(html(`<div>${this.head('The harbour', q ? `${q} raiders on the shore` : 'calm waters')}
        <p>Words you are learning come back as monsters on the shore when they are due. Every one you review, Got it or Again, pays the same and wakes its villager.</p>
        <div class="actions">${q ? '<button class="seal" data-act="raid"><span><span class="glyph">⚔</span>Raid</span></button>' : '<span class="p-sub">Nothing due.</span>'}</div></div>`));
    } else if (t.kind === 'market') return this.renderMarket();
    else if (t.kind === 'square') {
      const k = st.known;
      this.set(html(`<div>${this.head('The great square', `${fmt(k)} of ${fmt(ECON.wordGoal)} words Known`)}
        <div class="ink-bar gold" style="margin:6px 0"><i style="width:${Math.min(100, (k / ECON.wordGoal) * 100)}%;background:linear-gradient(90deg,#c48a1c,#f0c04a)"></i></div>
        <p>The statue has ten tiers, one for every thousand Known words; its runes climb as you go. Around it, a mosaic of a hundred rosettes gains a tile for every Known word.</p>
        <dl class="stat"><dt>Statue tiers</dt><dd>${g.s.statue} / 10</dd><dt>Rosettes complete</dt><dd>${g.s.rosettes} / 100</dd><dt>Next tile in the mosaic</dt><dd>#${fmt(k + 1)}</dd></dl></div>`));
    } else {
      const b = t.cell?.biome || 'meadow';
      const desc = { palm: 'Coconut palms lean over the sand; fishermen dry their nets here.', lotus: 'Still ponds full of lotus, ducks and patient egrets.', meadow: 'Open grass, grazing cows and goats, haystacks drying in the sun.', paddy: 'Flooded rice terraces, green rows and egrets stalking the water.', redearth: 'Red soil, tamarind trees, termite mounds and scrub.', teak: 'Tall teak and bamboo, cool and shaded.', coffee: 'Rows of coffee bushes under silver oaks on the hillside.', highland: 'Rocky heights, pines and falling water.', delta: 'Where the river meets the sea: paddies and palms.' }[b];
      this.set(html(`<div>${this.head(t.cell ? ({ palm: 'Palm shore', lotus: 'Lotus ponds', meadow: 'Meadow', paddy: 'Paddy terraces', redearth: 'Red earth', teak: 'Teak forest', coffee: 'Coffee hills', highland: 'Highlands', delta: 'River delta' })[b] : 'Wild land', 'wild land')}<p>${desc}</p>${t.cell?.river ? '<p class="need">A river runs through here.</p>' : ''}</div>`));
    }
    this.wireActs();
  }

  renderQuests() {
    const g = this.g;
    const ready = g.questReadyList(), done = Object.keys(g.s.trees).filter((k) => g.s.trees[k].quest && g.treeIndex.has(k));
    this.set(html(`<div>${this.head('The quest board', 'speaking practice with your tutor')}
      <p>When a tree is old enough, its pattern is ready to be used for real. Speaking sessions run outside the game; when one comes back passed, the tree becomes Grand.</p>
      <ul class="list">${ready.slice(0, 40).map((k) => { const i = g.treeInfo(k); return `<li class="rowx"><span><b>${esc(i.name)}</b> <span class="muted">${esc(i.lesson.demo ? i.lesson.title : `Lesson ${i.lesson.number}`)}</span><br><span class="need">${esc(g.sentenceIndex.get(i.sids[0]).ro)}</span></span><button class="btn sm" data-pass="${k}">Mark passed</button></li>`; }).join('') || '<li class="muted">No quests yet. Trees post one when they reach Old tree.</li>'}</ul>
      <p class="need">${done.length} quests passed so far. (“Mark passed” stands in for results from the speaking pipeline.)</p></div>`));
    this.body.querySelectorAll('[data-pass]').forEach((b) => (b.onclick = () => { g.passQuest(b.dataset.pass); this.renderQuests(); this.refreshHud(); }));
  }

  renderBuild() {
    const g = this.g;
    this.set(html(`<div>${this.head('Build', 'spend logs to grow the island')}
      <ul class="list">${BUILDS.map((b) => {
        const lv = g.s.builds[b.id], c = g.buildCost(b.id);
        return `<li class="build-row"><div><b>${esc(b.name)}</b>${b.max > 1 ? `<div class="lv">${Array.from({ length: Math.min(b.max, 12) }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}${b.max > 12 ? `<span class="muted" style="font-size:12px">&nbsp;${lv}/${b.max}</span>` : ''}</div>` : ''}<div class="need">${c == null ? 'Done' : esc(b.desc(lv))}</div></div>
          ${c == null ? '<span class="chip sea">built</span>' : `<button class="btn ${g.s.logs >= c ? 'sea' : ''} buy" data-buy="${b.id}" ${g.s.logs < c ? 'disabled' : ''}><span class="cost">${plank}${fmt(c)}</span></button>`}
          <div class="look">${esc(b.look)}</div></li>`;
      }).join('')}</ul></div>`));
    this.body.querySelectorAll('[data-buy]').forEach((b) => (b.onclick = () => { if (this.g.buy(b.dataset.buy)) { this.renderBuild(); this.refreshHud(); } }));
  }

  renderLetter(kind) {
    const g = this.g;
    if (kind === 'welcome') {
      const w = g.welcome;
      this.set(html(`<article class="letter">
        <div class="date">${w.days} days away</div>
        <div class="salute">Welcome back, friend!</div>
        <p>The island kept your place. Nothing was lost: every rank, every tree stage and every log is right where you left it.</p>
        <p>The storehouse is holding <b>${fmt(w.store)}</b> logs for you.${w.napping ? ` <b>${fmt(w.napping)}</b> villagers dozed off while their words waited.` : ''}</p>
        ${w.due ? `<p>${w.due} words are on the shore. The raid comes in waves of ${ECON.wave}; clear one or two today and the rest can wait.${g.newAllowance() ? '' : ' No new words arrive until the shore is calmer.'}</p>` : ''}
        <div class="sign">— the villagers</div>
        <div class="actions"><button class="seal sea" data-act="collect-step"><span><span class="glyph">⇣</span>Collect</span></button></div></article>`));
      g.welcome = null;
    } else {
      this.set(html(`<article class="letter">
        <div class="date">Day one</div>
        <div class="salute">Welcome to the isle!</div>
        <p>The island grows with what you learn. Each lesson raises new orchards from the sea, and every word you know becomes a villager.</p>
        <ol><li><b>Read</b> a lesson's summary to plant its trees.</li><li><b>Sort</b> its new words at the market: the ones you know become villagers now; the rest go to the raid.</li><li><b>Raid</b>: words you're learning wash up as monsters when due.</li><li><b>Water</b> today's thirsty trees: a quick recall of each tree's four sentences.</li></ol>
        <p>Then shadow at the lumber camp as much as you like. Got it and Again always pay the same, so be honest. A statue in the great square climbs toward ten thousand words.</p>
        <div class="sign">— the teacher</div>
        <div class="actions"><button class="seal" data-act="lesson" data-arg="l1"><span><span class="glyph">❦</span>Lesson</span></button></div></article>`));
    }
    this.wireActs({ 'collect-step': () => { const n = this.g.collect(); this.h.collected?.(n); this.refreshHud(); this.doStep(); } });
  }

  needLesson() {
    this.set(html(`<div class="interlude">${this.head('Nothing to chop yet', 'the camp needs sentences')}<p>Read Lesson 1's summary at the teacher's house to plant its trees.</p>
      <div class="actions"><button class="seal" data-act="lesson" data-arg="l1"><span><span class="glyph">❦</span>Lesson</span></button></div></div>`));
    this.wireActs();
  }

  // ---------------------------------------------------------------- small helpers
  head(title, sub) { return `<div class="kicker">${esc(sub)}</div><h2 class="title">${esc(title)}</h2><div class="rule"></div>`; }
  deckTop(kicker, sub, prog = null) {
    return `<div class="deck-top"><div><div class="kicker">${esc(kicker)}</div><div class="p-sub" style="font-size:14px">${esc(sub)}</div></div>${prog != null ? `<div class="ink-bar deck-progress"><i style="width:${Math.round(prog * 100)}%"></i></div>` : ''}</div>`;
  }
  wireActs(extra = {}) {
    this.body.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => {
      const a = b.dataset.act;
      if (extra[a]) return extra[a]();
      if (a === 'close') return this.close();
      if (a === 'collect') { const n = this.g.collect(); this.h.collected?.(n); this.refreshHud(); if (this.view === 'tile') this.renderTile(this.h.currentTile()); return; }
      if (a === 'lesson') return this.open('lesson', b.dataset.arg || this.g.unreadLessons()[0] || 'l1');
      this.open(a, b.dataset.arg);
    }));
  }

  toast(kicker, text, tone = '') {
    const el = html(`<div class="toast parchment smooth"><div class="kicker" ${tone === 'leaf' ? 'style="color:var(--leaf)"' : ''}>${esc(kicker)}</div><div class="t">${esc(text)}</div></div>`);
    const box = $('#toasts');
    while (box.children.length > 3) box.firstChild.remove();
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 3200);
  }
  pop(n, at) {
    if (!n || !at) return;
    const el = html(`<div class="pop">+${fmt(n)}</div>`);
    el.style.left = `${at[0] - 20}px`; el.style.top = `${at[1] - 24}px`;
    document.body.appendChild(el);
    const box = $('#woodBox').getBoundingClientRect();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.style.transform = `translate(${box.left + 40 - at[0]}px, ${box.top + 10 - at[1]}px) scale(0.7)`;
      el.style.opacity = '0.2';
    }));
    setTimeout(() => el.remove(), 800);
  }

  onEvent(ev) {
    if (ev.type === 'wood') { const b = $('#woodBox'); b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
    if (ev.type === 'stage') { const i = this.g.treeInfo(ev.tree); this.toast('The orchard grows', `${i.name} is now a ${STAGES[ev.stage]} · +${ECON.stageGift * ev.stage}`, 'leaf'); }
    if (ev.type === 'rankUp' && ev.rank === 3) this.toast('A villager settles in', `${this.g.word(ev.id).ro} is Known`);
    if (ev.type === 'tier') this.toast('The statue rises', `Tier ${ev.tier} of 10 · ${ev.tier * 1000} Known words`, 'leaf');
    if (ev.type === 'rosette') this.toast('A rosette is complete', `${ev.n * 100} Known words in the mosaic`, 'leaf');
    if (ev.type === 'tiles' && ev.town) this.toast('A new village', `Village ${ev.town + 1} rises for ${ev.town * ECON.wordsPerTown} Known words`, 'leaf');
    if (ev.type === 'dayDone') this.toast("The day's work is done", `+${ECON.dayBonus} logs. Anything more is extra timber.`, 'leaf');
    if (ev.type === 'build') { const b = BUILDS.find((x) => x.id === ev.id); this.toast('Built', `${b.name}${b.max > 1 ? ` · level ${ev.level}` : ''}`); }
    if (ev.type === 'dquest') this.toast('Quest complete', `${ev.title} · +${fmt(ev.pay)}`, 'leaf');
    clearTimeout(this.hudT);
    this.hudT = setTimeout(() => this.refreshHud(), 30);
  }

  refreshHud() {
    const g = this.g;
    g.accrue();
    const st = g.stats();
    $('#wood').textContent = fmt(g.s.logs);
    $('#rate').textContent = `+${fmt(g.rate())} / hour · ${fmt(g.s.store)} waiting`;
    const t = g.s.today;
    const raidN = g.raidQueue().length;
    const list = g.wateringList(), left = g.wateringLeft().length;
    const raidOk = t.raidDone || !raidN;
    const waterFrac = list.length ? (list.length - left) / list.length : 1;
    const todayFrac = ((raidOk ? 1 : 0) + waterFrac) / 2;
    const known = st.known, tierNext = Math.min(10000, (Math.floor(known / 1000) + 1) * 1000);
    const today = g.today();
    const week = Array.from({ length: 7 }, (_, i) => today - 6 + i);
    const unread = g.unreadLessons().length;
    $('#goals').innerHTML = `
      <div class="goal"><span class="gl">Today</span><div class="ink-bar leaf"><i style="width:${todayFrac * 100}%"></i></div>
        <span class="gt">${unread ? 'Read the lesson to begin' : `${st.unsorted ? `Sort ${st.unsorted} · ` : ''}${raidOk ? 'Raid ✓' : `Raid · ${raidN}`} · ${left ? `Water ${list.length - left}/${list.length}` : 'Watered ✓'}${t.bonus ? ' · done!' : ''}`}</span></div>
      <div class="goal click" data-goal="square"><span class="gl">Statue</span><div class="ink-bar gold"><i style="width:${Math.min(100, (known / 10000) * 100)}%"></i></div>
        <span class="gt">${known >= 10000 ? `All ten tiers · ${fmt(known)} Known` : ` / 10,000 Known · next tier at ${fmt(tierNext)}`}</span></div>
      <div class="goal click" data-goal="build"><span class="gl">Build</span><div class="ink-bar"><i style="width:${(() => { const nb = g.nextBuild(); return nb ? Math.min(100, (g.s.logs / nb.c) * 100) : 100; })()}%"></i></div>
        <span class="gt">${(() => { const nb = g.nextBuild(); return nb ? `${esc(nb.b.name)} · ${fmt(Math.min(g.s.logs, nb.c))}/${fmt(nb.c)}` : 'Everything built'; })()}</span></div>
      <div class="week" title="Days practised this week">${week.map((d) => `<i class="${g.s.practiced.includes(d) ? 'on' : ''} ${d === today ? 'today' : ''}"></i>`).join('')}</div>`;
    $('#goals').onclick = (e) => { const x = e.target.closest('[data-goal]'); if (x?.dataset.goal === 'build') this.open('build'); if (x?.dataset.goal === 'square') this.h.openKind?.('square'); };
    const step = g.nextStep();
    const S = { collect: ['⇣', 'Collect'], lesson: ['❦', 'Lesson'], sort: ['⚖', 'Sort'], raid: ['⚔', 'Raid'], water: ['💧', 'Water'], shadow: ['🪓', 'Shadow'] }[step];
    $('#stepGlyph').textContent = S[0];
    $('#stepLabel').textContent = S[1];
    $('#step').classList.toggle('attn', step !== 'shadow');
    $('#step').classList.toggle('sea', !['raid', 'lesson'].includes(step));
  }
}

// ------------------------------------------------------------------ lesson pages
function lessonPages(L, g) {
  const morph = (a) => `
    <div class="morph">${a.parts.map(([ro, kind, lab], i) => `${i ? '<span class="plus">+</span>' : ''}<div class="mb ${kind}"><span class="ro">${ro}</span><span class="lab">${lab}</span></div>`).join('')}</div>
    <div class="brace"></div>
    <div class="equals"><span class="ro">${a.parts.map(([ro, kind]) => `<b class="${kind[0] === 's' ? 's' : kind[0] === 't' ? 't' : 'p'}">${ro}</b>`).join('')}</span> ${audioBtn(a.te, true)}<div class="muted">${a.en}</div></div>`;
  const read = g.s.read[L.id];
  return [
    `<div class="kicker">Lesson ${L.number} · the walkthrough</div><h2 class="title">${L.title}</h2><div class="rule"></div>
     <p class="dropcap">${L.intro}</p><h3 class="title">In this lesson</h3><ol>${L.learn.map((l) => `<li>${l}</li>`).join('')}</ol>`,
    `<div class="kicker">I · the anatomy of a verb</div><h2 class="title">Stem, marker, ending</h2><div class="rule"></div>
     <p>Read a verb from left to right: <b style="color:var(--m-stem)">what</b>, then <b style="color:#b57d12">when</b>, then <b style="color:var(--m-person)">who</b>.</p>
     ${morph(L.anatomy[0])}<div class="rule" style="max-width:120px"></div>${morph(L.anatomy[1])}
     <p class="muted" style="margin-top:10px">Stems ending in a vowel take <b>-st-</b> instead of <b>-t-</b>.</p>`,
    `<div class="kicker">II · who is going?</div><h2 class="title">Six endings</h2><div class="rule"></div>
     <p>The stem and marker stay put. Only the ending changes with the person.</p>
     <table class="ledger"><thead><tr><th>Who</th><th>Will go</th></tr></thead><tbody>
     ${L.conjugation.map((r, i) => `<tr class="${i === 3 ? 'hl' : ''}"><td><span class="ro">${r.who}</span><br><span class="muted">${r.en}</span></td>
       <td><span class="ro">${r.go[0]}<span class="tm">${r.go[1]}</span><span class="end">${r.go[2]}</span></span> ${audioBtn(r.te, true)}</td></tr>`).join('')}
     </tbody></table>
     <div class="tip">For “she” the ending is <b>-undi</b>, not -aadu. Listen for it!<span class="who">from your tutor</span></div>`,
    `<div class="kicker">III · word order</div><h2 class="title">The verb comes last</h2><div class="rule"></div>
     <p>English says <i>I go to the market</i>. Telugu says <i>I the-market-to go</i>. Place words take <b>-ki</b> for “to”.</p>
     <div class="sov">
      <svg viewBox="0 0 600 60" preserveAspectRatio="none">
        <path d="M100 46 C100 6, 500 6, 500 46" fill="none" stroke="var(--m-person)" stroke-width="1.6" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>
        <path d="M300 46 C300 30, 500 30, 500 46" fill="none" stroke="var(--sea)" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
        <path d="M493 39 L500 47 L507 39" fill="none" stroke="var(--sea)" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
      </svg>
      <div class="note" style="left:50%;top:0;color:var(--m-person)">the ending agrees with “who”</div>
      <div class="note" style="left:67%;top:27px;color:var(--sea);font-size:16px">to where</div>
      <div class="words">${L.order.words.map(([ro, role, c]) => `<div class="w" style="--c:${c}"><span class="ro">${ro}</span><span class="role">${role}</span></div>`).join('')}</div>
      <div class="gloss">${L.order.gloss}</div></div>
     <p style="text-align:center;font:400 22px var(--f-title);margin-top:12px">${L.order.en} ${audioBtn(L.order.te, true)}</p>`,
    `<div class="kicker">IV · saying no</div><h2 class="title">Three kinds of negative</h2><div class="rule"></div>
     <p>Starting from <b>vellatam</b>, to go:</p>
     <div class="branches">${L.negatives.map((n) => `<div class="branch"><span class="ro">${n.ro}</span> ${audioBtn(n.te, true)}<div class="meaning">${n.meaning}</div><div class="how">${n.how}</div></div>`).join('')}</div>
     <div class="tip">${L.tip}<span class="who">from your tutor</span></div>`,
    `<div class="kicker">V · try it</div><h2 class="title">${L.tryIt.ask}</h2><div class="rule"></div>
     <p class="muted">Tap the pieces in order: what, when, who.</p>
     <div class="build"><div class="slots" id="slots">${L.tryIt.answer.map(() => '<div class="slot"></div>').join('')}</div>
      <div class="feedback" id="fb"></div>
      <div class="tiles" id="tiles">${L.tryIt.tiles.map(([ro, kind], i) => `<button class="tile ${kind}" data-i="${i}"><span class="ro">${ro}</span></button>`).join('')}</div>
      <div class="actions" style="margin-top:14px"><button class="btn ghost sm" id="reset">Start over</button></div></div>`,
    `<div class="reward" style="padding-top:10px"><div class="kicker">${read ? 'Lesson read' : 'Lesson complete'}</div><h2 class="title">${read ? 'Seeds planted' : 'Well walked'}</h2><div class="rule"></div>
      ${read ? `<div class="seal gold"><span><span class="glyph">❦</span>Planted</span></div>
        <p style="font:italic 19px var(--f-title)">Its trees are in the ground. Its words are waiting at the market: sort the ones you know, and the rest come to the raid.</p>
        <div class="actions"><button class="btn sea" data-act="sort">Sort its new words</button><button class="btn" data-act="water">Water the trees</button></div>`
      : `<p style="font:italic 19px var(--f-title)">Plant this lesson's trees in the orchard. Its words go to the market and its sentences grow on the trees.</p>
        <button class="seal" data-plant style="margin:16px auto;display:grid"><span><span class="glyph">❦</span>Plant</span></button>`}</div>`,
  ];
}

function wireTryIt(root, L) {
  const picked = [];
  const slots = [...root.querySelectorAll('#slots .slot')];
  const fb = root.querySelector('#fb');
  const reset = () => { picked.length = 0; slots.forEach((s) => { s.innerHTML = ''; s.className = 'slot'; }); root.querySelectorAll('#tiles .tile').forEach((t) => t.classList.remove('used')); fb.textContent = ''; fb.className = 'feedback'; };
  root.querySelector('#reset').onclick = reset;
  root.querySelector('#tiles').onclick = (e) => {
    const t = e.target.closest('.tile');
    if (!t || picked.length >= slots.length) return;
    const [ro, kind] = L.tryIt.tiles[+t.dataset.i];
    picked.push(ro);
    const s = slots[picked.length - 1];
    s.className = 'slot filled';
    s.innerHTML = `<div class="mb ${kind}" style="min-width:0;border:0;background:none"><span class="ro">${ro}</span></div>`;
    t.classList.add('used');
    if (picked.length === slots.length) {
      if (picked.join() === L.tryIt.answer.join()) {
        fb.className = 'feedback ok';
        fb.innerHTML = `<b class="ro" style="font-size:26px">${L.tryIt.result}</b> · just right!`;
        say(L.tryIt.te);
      } else {
        fb.className = 'feedback no';
        fb.textContent = 'Not quite: which ending means “she”?';
        root.querySelector('#slots').classList.add('shake');
        setTimeout(() => { root.querySelector('#slots')?.classList.remove('shake'); reset(); }, 1100);
      }
    }
  };
}



function exampleFor(g, id) {
  const w = g.word(id);
  if (!w || w.demo) return null;
  if (w.source) {
    // The shortest sentence of the source that uses the word, with its translation.
    const src = g.sources.find((x) => x.id === w.source), wi = src.byKey.get(w.key);
    const s = src.sentences.filter((x) => x.en && x.k.includes(wi)).sort((a, b) => a.k.length - b.k.length)[0];
    return s ? { ro: s.ro, te: s.te, en: s.en } : null;
  }
  const needle = w.ro.replace(/[^a-z]/gi, '').toLowerCase();
  const same = [...g.sentenceIndex.values()].filter((s) => s.lesson === w.lesson);
  return same.find((s) => s.ro.toLowerCase().replace(/[^a-z ]/g, '').split(' ').includes(needle))
    || same.find((s) => s.ro.toLowerCase().includes(needle))
    || [...g.treeIndex.values()].filter((t) => t.lesson.id === w.lesson && t.T.words.includes(id)).map((t) => g.sentenceIndex.get(t.sids[0]))[0] || null;
}
installDungeonViews(UI, { html, esc, corners, audioBtn, say, fmt });
