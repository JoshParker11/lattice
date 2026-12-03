// Game UI: the HUD (wood, three goal bars, the one "next step" seal), the parchment panel and
// everything shown in it (tile cards, the raid, the daily order, the mill, the lesson book,
// builds, letters), toasts and wood pops. Plain DOM; the 3D world is driven through `hooks`.

import { LESSONS } from './content.js';
import { ECON, BUILDS, MILESTONES, STAGES } from './state.js';

const $ = (s, el = document) => el.querySelector(s);
const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
const corners = () => ['tl', 'tr', 'bl', 'br'].map((c) => `<svg class="corner ${c}"><use href="#flourish"/></svg>`).join('');
const plank = '<svg><use href="#plank"/></svg>';
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const KIND = { S: 'Statement', N: 'Negative', Q: 'Yes/no question', O: 'Open question' };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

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
const audioBtn = (te, small = false) => `<button class="audio"${small ? ' style="width:32px;height:32px;vertical-align:middle"' : ''} data-say="${esc(te)}" aria-label="Play audio"><svg><use href="#speaker"/></svg></button>`;

export class UI {
  constructor(game, hooks) {
    this.g = game;
    this.h = hooks;
    this.panel = $('#panel');
    this.body = $('#panelBody');
    this.view = null;
    this.autoplay = true;
    this.shownWood = game.s.wood;
    $('#panelClose').onclick = () => this.close();
    $('#step').onclick = () => this.doStep();
    $('#buildBtn').onclick = () => this.open('build');
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-say]');
      if (b) { e.stopPropagation(); say(b.dataset.say, b); }
    });
    addEventListener('keydown', (e) => this.key(e));
    game.on((ev) => this.onEvent(ev));
    this.refreshHud(true);
  }

  // ---------------------------------------------------------------- panel plumbing
  open(view, arg) {
    this.session = null;
    this.view = view;
    this.panel.classList.add('on');
    document.body.classList.add('panel-on');
    this.body.scrollTop = 0;
    const r = {
      tile: () => this.renderTile(arg), raid: () => this.startRaid(), order: () => this.startOrder(), mill: () => this.startMill(arg),
      lesson: () => this.startLesson(arg), build: () => this.renderBuild(), letter: () => this.renderLetter(arg),
    }[view];
    r();
    this.h.onOpen?.(view, arg);
  }
  close() {
    if (this.view === 'raid' && this.session?.done < this.session?.total) this.g.save();
    this.view = null;
    this.session = null;
    this.panel.classList.remove('on');
    document.body.classList.remove('panel-on');
    this.h.onClose?.();
  }
  set(content) { this.body.innerHTML = ''; if (typeof content === 'string') this.body.innerHTML = content; else this.body.appendChild(content); }

  key(e) {
    if (e.target.closest?.('input')) return;
    if (e.code === 'Escape' && this.view) { this.close(); return; }
    const card = this.body.querySelector('.flip:not(.leaving)');
    if (!card) return;
    if ((e.code === 'Space' || e.code === 'Enter') && !card.classList.contains('flipped')) { e.preventDefault(); card.querySelector('.front').click(); }
    else if (card.classList.contains('flipped') && (e.code === 'Digit1' || e.code === 'ArrowLeft')) card.querySelector('[data-g="again"]')?.click();
    else if (card.classList.contains('flipped') && (e.code === 'Digit2' || e.code === 'ArrowRight' || e.code === 'Space')) { e.preventDefault(); card.querySelector('[data-g="got"]')?.click(); }
  }

  doStep() {
    const s = this.g.nextStep();
    if (s === 'collect') { const n = this.g.collect(); this.h.collected?.(n); this.refreshHud(); return; }
    if (s === 'lesson') this.open('lesson', 'l1');
    else this.open(s);
  }

  // A two-faced card with Again / Got it stamps. Both pay the same.
  card({ front, back, pay, onFlip, onGrade }) {
    const el = html(`
      <div class="flip">
        <div class="flip-inner">
          <div class="face front parchment"><div class="frame">${corners()}${front}<div class="reveal-hint">Tap the card to turn it over <kbd>space</kbd></div></div></div>
          <div class="face back parchment"><div class="frame">${corners()}${back}
            <div class="grades"><button class="stamp" data-g="again">Again<small>see it again soon</small></button><button class="stamp got" data-g="got">Got it<small>next</small></button></div>
            <div class="pay-note">${pay}</div></div></div>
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
      this.set(html(`<div class="interlude">${this.head('The morning raid', 'All quiet on the shore')}
        <p>No words are due and today's new words are in. Monsters only come for words when they are due.</p>
        <div class="actions"><button class="btn sea" data-act="order">Today's order</button><button class="btn" data-act="mill">Chop at the mill</button></div></div>`));
      this.wireActs();
      return;
    }
    const total = queue.length;
    this.session = { kind: 'raid', queue, done: 0, total, wave: 0, inWave: 0, waves: Math.max(1, Math.ceil((total - 4) / ECON.wave)) };
    this.nextWord();
  }
  raidRemaining() {
    if (this.session?.kind === 'raid') return this.session.queue.map((id) => ({ leech: this.g.leech(id) }));
    return this.g.raidQueue().map((id) => ({ leech: this.g.leech(id) }));
  }
  nextWord() {
    const S = this.session;
    if (!S || S.kind !== 'raid') return;
    if (!S.queue.length) {
      this.g.waveCleared();
      this.g.finishRaid();
      return this.raidCleared();
    }
    if (S.inWave >= ECON.wave && S.queue.length > 4) return this.waveBreak();
    const id = S.queue[0], w = this.g.words[id], st = this.g.s.words[id];
    const isNew = st.state === 'new';
    const ex = exampleFor(this.g, id);
    const left = S.queue.length;
    const el = this.card({
      front: `<div class="prompt-kind"><span class="chip ${isNew ? 'new-word' : 'monster'}">${isNew ? '✦ New word' : this.g.leech(id) ? '✹ Stubborn monster' : '✹ Raider'}</span><span class="chip">${esc(w.pos)}</span></div>
        <div class="prompt word-head"><div class="ro big">${esc(w.ro)}</div>${audioBtn(w.te)}<div class="say">${isNew ? 'a new word from the lesson. Do you know it?' : 'what does it mean?'}</div></div>`,
      back: `<div class="word-head"><div class="ro mid">${esc(w.ro)} ${audioBtn(w.te, true)}</div>
          <div style="font:400 26px var(--f-title)">${esc(w.en)}</div><div class="pos">${esc(w.pos)}</div></div>
        ${w.note ? `<div class="word-note">${esc(w.note)}</div>` : ''}
        ${ex ? `<div class="example"><span class="ro">${esc(ex.ro)}</span> ${audioBtn(ex.te, true)}<br><i>${esc(ex.en)}</i></div>` : ''}`,
      pay: `+${fmt(ECON.raidCard * (1 + 0.5 * Math.min(4, st.lapses)))} wood either way`,
      onGrade: (ok, at) => {
        const r = this.g.gradeWord(id, ok);
        S.queue.shift();
        if (r.requeue) S.queue.splice(Math.min(3, S.queue.length), 0, id); else S.done++;
        S.inWave++;
        this.pop(r.pay, at);
        this.slideOut(el, ok, () => this.nextWord());
      },
    });
    const wrap = html(`<div>${this.deckTop(`Raid · wave ${S.wave + 1} of ${Math.max(S.waves, S.wave + 1)}`, `${left} on the shore`, S.done / S.total)}</div>`);
    wrap.appendChild(el);
    this.set(wrap);
    if (this.autoplay) say(w.te);
  }
  waveBreak() {
    const S = this.session;
    S.wave++; S.inWave = 0;
    this.g.waveCleared();
    const awake = this.g.villagers().length - this.g.napping().length;
    this.set(html(`<div class="interlude">${this.head(`Wave ${S.wave} cleared`, `${S.queue.length} still on the shore`)}
      <div class="seal sea"><span><span class="glyph">${S.wave}</span>wave</span></div>
      <p><b>+${ECON.raidWave}</b> wood, and every word you reviewed woke its villager. <b>${awake}</b> villagers are working.</p>
      <p class="muted">Stopping here is fine. The rest will wait on the shore, and nothing is lost.</p>
      <div class="actions"><button class="btn" data-act="close">Stop here</button><button class="seal" data-act="wave"><span><span class="glyph">⚔</span>Next wave</span></button></div></div>`));
    this.wireActs({ wave: () => this.nextWord() });
  }
  raidCleared() {
    this.session = null;
    const order = this.g.s.today.orderDone;
    this.set(html(`<div class="interlude">${this.head('The shore is clear', 'Every raider sent packing')}
      <div class="seal gold"><span><span class="glyph">✓</span>Raid</span></div>
      <p><b>+${ECON.raidClear}</b> wood for clearing the raid. Your villagers are all awake.</p>
      <div class="actions">${order ? '<button class="btn sea" data-act="mill">Chop at the mill</button>' : '<button class="seal sea" data-act="order"><span><span class="glyph">✎</span>Order</span></button>'}</div></div>`));
    this.wireActs();
    this.refreshHud();
  }

  // ---------------------------------------------------------------- sentences: today's order and the mill
  sentenceCard(sid, { pay, onGrade }) {
    const s = this.g.sentences[sid];
    const L = LESSONS.find((l) => l.id === s.lesson), T = L.trees[s.tree];
    return this.card({
      front: `<div class="prompt-kind"><span class="chip rubric">${KIND[s.k]}</span><span class="chip">${esc(T.name)}</span></div>
        <div class="prompt"><div class="en">${esc(s.en)}</div><div class="say">say it aloud in Telugu</div></div>`,
      back: `<div class="prompt-kind"><span class="chip rubric">${KIND[s.k]}</span><span class="chip">${esc(T.name)}</span></div>
        <div class="prompt answer"><div class="ro mid">${esc(s.ro)}</div>${audioBtn(s.te)}
          <div class="en-line">${esc(s.en)}</div>
          <div class="gloss-row">${s.gloss.map(([a, b]) => `<span class="g"><b>${esc(a)}</b><small>${esc(b)}</small></span>`).join('<span class="muted">·</span>')}</div></div>`,
      pay,
      onFlip: () => { if (this.autoplay) say(s.te); },
      onGrade,
    });
  }

  startOrder() {
    const o = this.g.todaysOrder();
    if (!o) return this.needLesson();
    if (this.g.s.today.orderDone) return this.orderDone(false);
    this.session = { kind: 'order' };
    this.nextOrder();
  }
  nextOrder() {
    const o = this.g.s.today.order;
    if (o.done >= o.ids.length) return this.orderDone(true);
    const sid = o.ids[o.done];
    const pay = Math.round(ECON.orderCard * this.g.sawMult());
    const el = this.sentenceCard(sid, {
      pay: `+${pay} wood either way · order pays ${ECON.orderClear} when filled`,
      onGrade: (ok, at) => {
        const n = this.g.recall(sid, ok, { order: true });
        this.h.chop?.();
        this.pop(n, at);
        this.slideOut(el, ok, () => this.nextOrder());
      },
    });
    const wrap = html(`<div>${this.deckTop("Today's order", `${o.done + 1} of ${o.ids.length}`, o.done / o.ids.length)}</div>`);
    wrap.appendChild(el);
    this.set(wrap);
  }
  orderDone(fresh) {
    this.session = null;
    const t = this.g.s.today;
    const dayDone = t.bonus;
    this.set(html(`<div class="interlude">${this.head("Today's order", fresh ? 'Filled and stacked' : 'Already filled today')}
      <div class="seal gold"><span><span class="glyph">✎</span>Filled</span></div>
      ${fresh ? `<p><b>+${ECON.orderClear}</b> wood for the full order.</p>` : '<p>A new order arrives tomorrow with the sentences that need you most.</p>'}
      ${dayDone ? `<p>That's the day's work done: <b>+${ECON.dayBonus}</b> more. Anything else today is extra timber.</p>` : !t.raidDone && this.g.raidQueue().length ? '<p>The raid is still waiting on the shore.</p>' : ''}
      <div class="actions">${!t.raidDone && this.g.raidQueue().length ? '<button class="btn sea" data-act="raid">To the raid</button>' : ''}<button class="btn" data-act="mill">Keep chopping</button></div></div>`));
    this.wireActs();
    this.refreshHud();
  }

  startMill(treeKey = null) {
    if (!this.g.readSentences().length) return this.needLesson();
    this.session = { kind: 'mill', mode: this.millMode || 'recall', tree: treeKey ?? this.millTree ?? null, last: null, echoes: 0 };
    this.nextMill();
  }
  nextMill() {
    const S = this.session;
    const sid = this.g.millPick(S.tree, S.last);
    S.last = sid;
    S.echoes = 0;
    const trees = this.g.trees();
    const head = html(`<div>
      ${this.deckTop('The lumber mill', S.mode === 'recall' ? 'recall: English → say it' : 'echo: hear it, say it with them')}
      <div class="rowx" style="margin-bottom:8px">
        <div class="seg"><button data-mode="recall" class="${S.mode === 'recall' ? 'on' : ''}">Recall</button><button data-mode="echo" class="${S.mode === 'echo' ? 'on' : ''}">Echo</button></div>
        <span class="muted" style="font-size:14px">${S.mode === 'recall' ? 'heavy timber' : 'light timber'}</span>
      </div>
      <div class="chips"><button class="chip ${!S.tree ? 'on' : ''}" data-tree="">Mill's pick</button>${trees.map((t) => `<button class="chip ${S.tree === t.key ? 'on' : ''}" data-tree="${t.key}">${esc(t.name)}</button>`).join('')}</div></div>`);
    head.addEventListener('click', (e) => {
      const m = e.target.closest('[data-mode]'), t = e.target.closest('[data-tree]');
      if (m) { S.mode = this.millMode = m.dataset.mode; this.nextMill(); }
      if (t) { S.tree = this.millTree = t.dataset.tree || null; this.nextMill(); }
    });
    if (S.mode === 'recall') {
      const fresh = this.g.freshness(sid);
      const pay = Math.round(ECON.chop * this.g.sawMult() * fresh);
      const el = this.sentenceCard(sid, {
        pay: `+${pay} wood either way · ${fresh > 1 ? 'fresh timber ×1.5, first today' : fresh < 1 ? `worked timber ×${fresh}, try another sentence` : 'second cut'}`,
        onGrade: (ok, at) => {
          const n = this.g.recall(sid, ok);
          this.h.chop?.();
          this.pop(n, at);
          this.slideOut(el, ok, () => this.nextMill());
        },
      });
      head.appendChild(el);
    } else {
      const s = this.g.sentences[sid];
      const pay = Math.round(ECON.echo * this.g.sawMult());
      const el = html(`<article class="parchment frame echo-card">${corners()}
        <div class="prompt-kind"><span class="chip rubric">${KIND[s.k]}</span><span class="echo-count" id="echoN">said 0×</span></div>
        <div class="prompt answer"><div class="ro mid">${esc(s.ro)}</div>${audioBtn(s.te)}<div class="en-line">${esc(s.en)}</div>
          <div class="gloss-row">${s.gloss.map(([a, b]) => `<span class="g"><b>${esc(a)}</b><small>${esc(b)}</small></span>`).join('<span class="muted">·</span>')}</div></div>
        <div class="actions"><button class="btn" id="echoNext">Next sentence</button><button class="seal sea" id="echoSaid"><span><span class="glyph">✓</span>Said it</span></button></div>
        <div class="pay-note">+${pay} wood per echo · listen, then say it along</div></article>`);
      el.querySelector('#echoSaid').onclick = (e) => {
        const n = this.g.echo(sid);
        S.echoes++;
        el.querySelector('#echoN').textContent = `said ${S.echoes}×`;
        this.h.chop?.();
        const r = e.currentTarget.getBoundingClientRect();
        this.pop(n, [r.left + r.width / 2, r.top]);
        if (this.autoplay && S.echoes % 2 === 0) say(s.te);
      };
      el.querySelector('#echoNext').onclick = () => this.nextMill();
      head.appendChild(el);
      if (this.autoplay) say(s.te);
    }
    this.set(head);
  }

  // ---------------------------------------------------------------- lesson book (romanized)
  startLesson(id = 'l1') {
    const L = LESSONS.find((l) => l.id === id);
    this.session = { kind: 'lesson', L, page: 0 };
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
    const g = this.g;
    if (t.kind === 'lesson') {
      const L = LESSONS[0];
      const read = g.s.read[L.id];
      const trees = g.trees();
      this.set(html(`<div>${this.head(`Lesson ${L.number} · ${L.title}`, 'the teacher’s house and orchard')}
        <div class="actions" style="justify-content:flex-start">${read ? '<button class="btn" data-act="lesson">Reread the lesson</button><button class="btn sea" data-act="mill">Chop these sentences</button>' : '<button class="seal" data-act="lesson"><span><span class="glyph">❦</span>Read</span></button><span class="p-sub">Read the lesson to plant its trees</span>'}</div>
        <h3 class="title">The orchard</h3>
        <ul class="list">${trees.map((tr) => `<li class="tree-row ${tr.withered ? 'wither' : ''}">
          <div class="head"><span class="ro" style="font-size:19px">${esc(tr.name)}</span><span class="sn">${STAGES[tr.stage].toUpperCase()}${tr.withered ? ' · DROOPING' : ''}</span></div>
          <div class="mini-stages">${STAGES.map((_, i) => `<i class="${i < tr.stage ? 'done' : i === tr.stage ? 'now' : ''}"></i>`).join('')}</div>
          <div class="need">${tr.withered ? 'Some of its words are overdue. Clear them in the raid and it perks up.' : tr.next ? `Next: <b>${esc(tr.next)}</b>` : 'Fully grown.'}</div>
          <div class="need">${tr.reps} recalls · each sentence on ${tr.minDays} day${tr.minDays === 1 ? '' : 's'} · ${Math.round(tr.settled * 100)}% words settled</div>
          <div class="rowx" style="margin-top:4px"><span class="muted" style="font-size:14px">${tr.sids.map((sid) => esc(g.sentences[sid].ro)).join(' · ')}</span>
          ${read ? `<button class="btn sm" data-act="mill" data-arg="${tr.key}">Chop</button>` : ''}</div></li>`).join('')}</ul>
        <p class="muted" style="font-size:14px">Trees grow from real memory: words surviving longer gaps in the raid, and sentences recalled on different days at the mill. A tree never loses a stage; neglected words make it droop until you review them.</p></div>`));
    } else if (t.kind === 'millground') {
      g.accrue();
      const cap = g.storeCap(), fill = g.s.store / cap;
      this.set(html(`<div>${this.head('The lumber mill', 'saw, storehouse and plank yard')}
        <h3 class="title" style="margin-top:4px">Storehouse</h3>
        <div class="rowx"><span><b class="big-num" style="font-size:26px">${fmt(g.s.store)}</b> <span class="muted">/ ${fmt(cap)} wood</span></span><button class="btn sea" data-act="collect" ${g.s.store < 1 ? 'disabled' : ''}>Collect</button></div>
        <div class="ink-bar" style="margin:6px 0"><i style="width:${Math.min(100, fill * 100)}%"></i></div>
        <p class="need">Villagers fill it at <b>${fmt(g.rate())} wood/hour</b>. It holds ${g.capHours()} hours, so there is always something waiting when you come back.</p>
        <h3 class="title">The saw</h3>
        <dl class="stat"><dt>Wood per recall</dt><dd>${fmt(ECON.chop * g.sawMult())}</dd><dt>Wood per echo</dt><dd>${fmt(ECON.echo * g.sawMult())}</dd><dt>Saw level</dt><dd>${g.s.builds.saw}</dd></dl>
        <p class="need">A sentence's first recall each day is <b>fresh timber ×1.5</b>; repeats of the same sentence pay less, so spread your reps around.</p>
        <div class="actions"><button class="btn" data-act="order" ${g.s.today.orderDone ? 'disabled' : ''}>Today's order</button><button class="seal sea" data-act="mill"><span><span class="glyph">⚒</span>Chop</span></button></div></div>`));
    } else if (t.kind === 'village') {
      const vs = g.villagers();
      const nap = new Set(g.napping());
      const byRank = [0, 0, 0, 0];
      vs.forEach((id) => byRank[g.rank(id)]++);
      this.set(html(`<div>${this.head('The village', `${vs.length} villagers · ${vs.length - nap.size} working`)}
        <p>Every word you've met lives here. A villager works harder as its word survives longer gaps in the raid, and its rank is never taken away.</p>
        <dl class="stat">${ECON.rankNames.map((n, i) => `<dt>${n} <span class="muted">(${i ? `${ECON.rankGap[i]}+ day gap` : 'just met'}) · ${ECON.villagerRate[i]}/h</span></dt><dd>${byRank[i]}</dd>`).join('')}</dl>
        ${nap.size ? `<p><b>${nap.size} napping.</b> Their words are overdue. Review them in the raid and they get straight back to work.</p>` : ''}
        <ul class="list">${vs.map((id) => `<li class="rowx"><span><span class="ro" style="font-size:18px">${esc(g.words[id].ro)}</span> <span class="muted">${esc(g.words[id].en)}</span></span><span class="villager-rank ${nap.has(id) ? 'nap' : ''}">${nap.has(id) ? 'NAPPING' : ECON.rankNames[g.rank(id)].toUpperCase()}</span></li>`).join('') || '<li class="muted">No villagers yet. Words move in when you meet them in the raid.</li>'}</ul>
        <div class="actions"><button class="btn" data-act="build">Raise a cottage</button></div></div>`));
    } else if (t.kind === 'harbour') {
      const q = g.raidQueue().length;
      this.set(html(`<div>${this.head('The harbour', q ? `${q} raiders on the shore` : 'calm waters')}
        <p>Words that are due wash up as monsters on the shore. Every one you review, Got it or Again, pays the same and wakes its villager.</p>
        <div class="actions">${q ? '<button class="seal" data-act="raid"><span><span class="glyph">⚔</span>Raid</span></button>' : '<span class="p-sub">Nothing due. Ships arrive in a later phase.</span>'}</div></div>`));
    } else if (t.kind === 'plaza') {
      const n = g.settledCount();
      this.set(html(`<div>${this.head('The square', `${n} settled words`)}
        <p>The monolith lights up as words settle. Milestones are celebrations that stay on the island.</p>
        <ul class="list">${MILESTONES.map((m, i) => `<li class="rowx"><span>${i < g.s.milestones ? '✓ ' : ''}<b>${m.n} words</b> · ${esc(m.name)}</span><span class="cost">${plank}${m.gift}</span></li>`).join('')}</ul></div>`));
    } else {
      this.set(html(`<div>${this.head('The old wood', 'where the logs come from')}<p>Pines and oaks on the island's quiet side. The mill's logs are felled here and rolled down to the saw.</p></div>`));
    }
    this.wireActs();
  }

  renderBuild() {
    const g = this.g;
    this.set(html(`<div>${this.head('Build', 'spend wood to grow the island')}
      <ul class="list">${BUILDS.map((b) => {
        const lv = g.s.builds[b.id], c = g.buildCost(b.id);
        return `<li class="build-row"><div><b>${esc(b.name)}</b>${b.max > 1 ? `<div class="lv">${Array.from({ length: Math.min(b.max, 12) }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}${b.max > 12 ? `<span class="muted" style="font-size:12px">&nbsp;${lv}/${b.max}</span>` : ''}</div>` : ''}<div class="need">${c == null ? 'Done' : esc(b.desc(lv))}</div></div>
          ${c == null ? '<span class="chip sea">built</span>' : `<button class="btn ${g.s.wood >= c ? 'sea' : ''} buy" data-buy="${b.id}" ${g.s.wood < c ? 'disabled' : ''}><span class="cost">${plank}${fmt(c)}</span></button>`}
          <div class="look">${esc(b.look)}</div></li>`;
      }).join('')}</ul></div>`));
    this.body.querySelectorAll('[data-buy]').forEach((b) => (b.onclick = () => {
      if (this.g.buy(b.dataset.buy)) { this.renderBuild(); this.refreshHud(); }
    }));
  }

  renderLetter(kind) {
    const g = this.g;
    if (kind === 'welcome') {
      const w = g.welcome;
      this.set(html(`<article class="letter">
        <div class="date">${w.days} days away</div>
        <div class="salute">Welcome back, friend!</div>
        <p>The island kept your place. Nothing was lost: every rank, every tree stage and every plank is right where you left it.</p>
        <p>The storehouse is holding <b>${fmt(w.store)}</b> wood for you.${w.napping ? ` <b>${w.napping}</b> villagers dozed off while their words waited.` : ''}</p>
        ${w.due ? `<p>${w.due} words are on the shore. The raid comes in waves of ${ECON.wave}; clear one or two today and the rest can wait.${g.newAllowance() ? '' : ' No new words arrive until the shore is calmer.'}</p>` : ''}
        <div class="sign">— the villagers</div>
        <div class="actions"><button class="seal sea" data-act="collect-raid"><span><span class="glyph">⇣</span>Collect</span></button></div></article>`));
      g.welcome = null;
    } else {
      this.set(html(`<article class="letter">
        <div class="date">Day one</div>
        <div class="salute">Welcome to the isle!</div>
        <p>Each day has three steps, and the big seal at the top always shows the next one:</p>
        <ol><li><b>Collect</b> the wood your villagers made.</li><li><b>Raid</b>: words that are due wash up as monsters. Review them to send them off.</li><li><b>Order</b>: say eight sentences from English at the mill.</li></ol>
        <p>After that, chop as much as you like. Every word you meet becomes a villager, and every recall becomes a plank in the yard. Got it and Again always pay the same, so be honest.</p>
        <p>Start at the teacher's house: read Lesson 1 to plant its trees.</p>
        <div class="sign">— the teacher</div>
        <div class="actions"><button class="seal" data-act="lesson"><span><span class="glyph">❦</span>Lesson</span></button></div></article>`));
    }
    this.wireActs({ 'collect-raid': () => { const n = this.g.collect(); this.h.collected?.(n); this.refreshHud(); this.doStep(); } });
  }

  needLesson() {
    this.set(html(`<div class="interlude">${this.head('Nothing to chop yet', 'the mill needs sentences')}<p>Read Lesson 1 at the teacher's house to plant its trees. Then its sentences can be recalled here.</p>
      <div class="actions"><button class="seal" data-act="lesson"><span><span class="glyph">❦</span>Lesson</span></button></div></div>`));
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
      if (a === 'lesson') return this.open('lesson', 'l1');
      this.open(a, b.dataset.arg);
    }));
  }

  toast(kicker, text, tone = '') {
    const el = html(`<div class="toast parchment smooth"><div class="kicker" ${tone === 'leaf' ? 'style="color:var(--leaf)"' : ''}>${esc(kicker)}</div><div class="t">${esc(text)}</div></div>`);
    $('#toasts').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 3200);
  }
  // Floating "+n" that flies from a screen point to the wood counter.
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
    if (ev.type === 'wood') { $('#woodBox').classList.remove('bump'); void $('#woodBox').offsetWidth; $('#woodBox').classList.add('bump'); }
    if (ev.type === 'stage') {
      const t = this.g.trees().find((x) => x.key === ev.tree);
      this.toast('The orchard grows', `${t.name} is now a ${STAGES[ev.stage]} · +${ECON.stageGift * ev.stage}`, 'leaf');
    }
    if (ev.type === 'rankUp') this.toast('A villager rises', `${this.g.words[ev.id].ro} is now ${ECON.rankNames[ev.rank]}`);
    if (ev.type === 'milestone') this.toast('Milestone', `${ev.m.name} · +${ev.m.gift}`, 'leaf');
    if (ev.type === 'dayDone') this.toast("The day's work is done", `+${ECON.dayBonus} wood. Anything more is extra timber.`, 'leaf');
    if (ev.type === 'build') { const b = BUILDS.find((x) => x.id === ev.id); this.toast('Built', `${b.name}${b.max > 1 ? ` · level ${ev.level}` : ''}`); }
    this.refreshHud();
  }

  refreshHud(force = false) {
    const g = this.g;
    g.accrue();
    $('#wood').textContent = fmt(g.s.wood);
    $('#rate').textContent = `+${fmt(g.rate())} / hour · ${fmt(g.s.store)} waiting`;
    const t = g.s.today, o = t.order;
    const raidN = g.raidQueue().length;
    const raidOk = t.raidDone || !raidN;
    const orderDone = t.orderDone;
    const todayFrac = ((raidOk ? 1 : 0) + (orderDone ? 1 : (o ? o.done / o.ids.length : 0))) / 2;
    const nb = g.nextBuild();
    const ms = MILESTONES[g.s.milestones];
    const settled = g.settledCount();
    const today = g.today();
    const week = Array.from({ length: 7 }, (_, i) => today - 6 + i);
    $('#goals').innerHTML = `
      <div class="goal"><span class="gl">Today</span><div class="ink-bar leaf"><i style="width:${todayFrac * 100}%"></i></div>
        <span class="gt">${!Object.keys(g.s.read).length ? 'Read the lesson to begin' : `${raidOk ? 'Raid ✓' : `Raid · ${raidN} due`} · ${orderDone ? 'Order ✓' : `Order ${o ? o.done : 0}/${ECON.orderSize}`}${t.bonus ? ' · done!' : ''}`}</span></div>
      <div class="goal click" data-goal="build"><span class="gl">Build</span><div class="ink-bar"><i style="width:${nb ? Math.min(100, (g.s.wood / nb.c) * 100) : 100}%"></i></div>
        <span class="gt">${nb ? `${esc(nb.b.name)} · ${fmt(Math.min(g.s.wood, nb.c))}/${fmt(nb.c)}` : 'Everything built'}</span></div>
      <div class="goal click" data-goal="plaza"><span class="gl">Milestone</span><div class="ink-bar gold"><i style="width:${ms ? Math.min(100, (settled / ms.n) * 100) : 100}%"></i></div>
        <span class="gt">${ms ? `${settled}/${ms.n} settled · ${esc(ms.name)}` : 'All milestones reached'}</span></div>
      <div class="week" title="Days practised this week">${week.map((d) => `<i class="${g.s.practiced.includes(d) ? 'on' : ''} ${d === today ? 'today' : ''}"></i>`).join('')}</div>`;
    $('#goals').onclick = (e) => { const x = e.target.closest('[data-goal]'); if (x?.dataset.goal === 'build') this.open('build'); if (x?.dataset.goal === 'plaza') this.h.openKind?.('plaza'); };
    const step = g.nextStep();
    const S = { collect: ['⇣', 'Collect'], lesson: ['❦', 'Lesson'], raid: ['⚔', 'Raid'], order: ['✎', 'Order'], mill: ['⚒', 'Chop'] }[step];
    $('#stepGlyph').textContent = S[0];
    $('#stepLabel').textContent = S[1];
    $('#step').classList.toggle('attn', step !== 'mill');
    $('#step').classList.toggle('sea', step !== 'raid' && step !== 'lesson');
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
        <p style="font:italic 19px var(--f-title)">Three trees are in the ground. Their words now come to the morning raid, ten new ones a day.</p>
        <div class="actions"><button class="btn sea" data-act="raid">Meet the words</button><button class="btn" data-act="mill">Chop sentences</button></div>`
      : `<p style="font:italic 19px var(--f-title)">Plant this lesson's trees in the orchard. Its words join the raid and its sentences go to the mill.</p>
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
  const w = g.words[id];
  const needle = w.ro.replace(/[^a-z]/gi, '').toLowerCase();
  const all = g.sentenceList;
  return all.find((s) => s.ro.toLowerCase().replace(/[^a-z ]/g, '').split(' ').includes(needle))
    || all.find((s) => s.ro.toLowerCase().includes(needle))
    || all.find((s) => LESSONS.find((l) => l.id === s.lesson).trees[s.tree].words.includes(id));
}

