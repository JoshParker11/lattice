// Dungeon views for the parchment panel: the dungeon overview (stats, grade, coverage, quest line,
// key, chambers), quest views (words, grammar pages with recall cards, shadowing) and the chamber
// reader. Installed onto UI by panel.js, which passes its helpers in `kit`.

import { getSource, GRADES, W } from './sources.js';
import { DUN } from './dungeon.js';
import { romanize, stem, capitalize } from './telugu.js';

export function installDungeonViews(UI, kit) {
  const { html, esc, corners, audioBtn, say, fmt } = kit;
  const P = UI.prototype;
  const pct = (x, d = 0) => `${(x * 100).toFixed(d)}%`;
  const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const gradeClass = (g) => `g-${g.replace('+', 'p')}`;
  const bar = (p, cls = '') => `<div class="ink-bar ${cls}" style="margin:4px 0"><i style="width:${Math.min(100, p * 100)}%"></i></div>`;
  const split = (arg) => String(arg || '').split('|');

  // ---------------------------------------------------------------- overview
  P.renderDungeon = function (id) {
    const g = this.g, I = g.dungeonInfo(id), S = I.src, st = I.st, s = S.stats;
    this.dsrc = id;
    const top100 = S.curve.find(([n]) => n === 100)?.[1];
    const doneN = I.quests.filter((x) => x.done).length;
    const marks = GRADES.slice(0, -1).map((x) => `<b style="left:${x.min * 100}%" title="${x.g} at ${pct(x.min)}">${x.g}</b>`).join('');
    const el = html(`<div>${this.head(S.titleEn || S.title, `dungeon isle · ${S.kind} · ${S.channel}`)}
      <div class="dun-top">
        <div class="grade-seal ${gradeClass(I.grade.g)}"><span>${I.grade.g}</span></div>
        <div><div class="ro" style="font-size:18px">${esc(S.titleRo || '')}</div><p class="need" style="margin:2px 0 0">${esc(capitalize(I.grade.label))}.</p>
          ${I.next ? `<p class="need" style="margin:2px 0 0">Know about <b>${fmt(I.next.words)}</b> more of its words to reach <b>${I.next.g}</b>.</p>` : ''}</div>
      </div>
      <h3 class="title">What you know</h3>
      <div class="rowx"><span><b class="big-num" style="font-size:26px">${pct(I.cov.cov, 1)}</b> <span class="muted">of its running words are Known</span></span><span class="muted">${fmt(I.cov.knownTypes)} / ${fmt(I.cov.types)} words</span></div>
      <div class="covbar"><i class="met" style="width:${I.covMet.cov * 100}%"></i><i class="known" style="width:${I.cov.cov * 100}%"></i>${marks}</div>
      <p class="need">Light ink: words you're still learning (${pct(I.covMet.cov, 1)} with them). ${top100 ? `Its 100 most frequent words cover <b>${pct(top100)}</b> of it.` : ''} Names and numbers don't count either way.</p>
      <dl class="stat">
        <dt>Length</dt><dd>${S.durationSec ? mmss(S.durationSec) : '—'}</dd>
        <dt>Running words</dt><dd>${fmt(s.tokens)}</dd>
        <dt>Different words</dt><dd>${fmt(s.types - s.nameTypes)} <span class="muted">+ ${s.nameTypes} names</span></dd>
        <dt>Used only once</dt><dd>${fmt(s.hapax)}</dd>
        <dt>Sentences</dt><dd>${s.sentences} <span class="muted">· ${s.avgLen} words on average</span></dd>
        <dt>Speech rate</dt><dd>${s.wpm ? `${s.wpm} words/min` : '—'}</dd>
      </dl>
      <h3 class="title">The quest line <span class="chip ${doneN === I.quests.length ? 'sea' : ''}">${doneN} / ${I.quests.length}</span></h3>
      <p class="need">Prepare before you go in. Every quest done forges the key to the gate.</p>
      <ul class="list">${I.quests.map((x, i) => `<li class="q-row ${x.done ? 'done' : ''}" data-q="${x.q.id}">
          <div class="rowx"><span><span class="qn">${x.done ? '✓' : i + 1}</span> <b>${esc(x.q.title)}</b></span><span class="chip">${{ words: 'words', grammar: 'grammar', shadow: 'shadowing' }[x.q.kind]}</span></div>
          ${bar(x.progress, x.done ? 'leaf' : '')}<div class="need">${esc(x.label)}</div></li>`).join('')}</ul>
      <div class="key-box">${st.key ? '<div class="seal gold"><span><span class="glyph">⚿</span>Key</span></div><p>The key is forged and the gate stands open.</p>'
        : I.ready ? `<button class="seal" data-forge><span><span class="glyph">⚿</span>Forge</span></button><p>Every quest is done. Forge the key (+${DUN.keyPay}) and the chambers open.</p>`
        : `<div class="seal dim"><span><span class="glyph">⚿</span>Locked</span></div><p class="need">The key is forged when the quest line is done.</p>`}</div>
      <h3 class="title">Chambers <span class="chip">${I.chambersCleared} / ${S.chambers.length}</span></h3>
      <ul class="list">${S.chambers.map((c, i) => { const r = st.chambers[i]; return `<li class="rowx ch-row ${st.key ? '' : 'locked'}" ${st.key ? `data-ch="${i}"` : ''}>
          <span><span class="qn">${r ? '✓' : st.key ? i + 1 : '🔒'}</span> <b>${esc(c.title)}</b> <span class="ro muted">${esc(c.titleRo || '')}</span><br><span class="need">${c.to - c.from + 1} sentences${r ? ` · followed: ${['', 'a little', 'some', 'most'][r.best]}` : ''}</span></span>
          ${st.key ? `<button class="btn sm ${r ? '' : 'sea'}">${r ? 'Reread' : 'Enter'}</button>` : ''}</li>`; }).join('')}</ul>
      ${st.cleared ? '<div class="tip">You cleared the chronicle. Its banner flies gold over the isle; reread any chamber as your words grow.<span class="who">the isle keeper</span></div>' : ''}
      <h3 class="title">Phrases worth learning</h3>
      <ul class="list">${S.phrases.filter((p) => p.en).slice(0, 8).map((p) => `<li><span class="ro" style="font-size:17px">${esc(p.ro)}</span> <span class="muted">×${p.count}</span><br><span class="need">${esc(p.en)}</span></li>`).join('')}</ul>
      <h3 class="title">Grammar it leans on</h3>
      <dl class="stat">${S.patterns.slice(0, 7).map((p) => `<dt>${esc(p.name)}</dt><dd>~${p.count}</dd>`).join('')}</dl>
      <p class="need">Source: ${esc(S.channel)} ${esc(S.kind)}, transcript from auto-captions. Ingested with <i>tools/ingest</i>.</p></div>`);
    el.querySelectorAll('[data-q]').forEach((li) => (li.onclick = () => this.open('dquest', `${id}|${li.dataset.q}`)));
    el.querySelectorAll('[data-ch]').forEach((li) => (li.onclick = () => this.open('chamber', `${id}|${li.dataset.ch}`)));
    el.querySelector('[data-forge]')?.addEventListener('click', () => { g.forgeKey(id); this.toast('The key is forged', 'The gate of the chronicle opens', 'leaf'); this.renderDungeon(id); this.refreshHud(); });
    this.set(el);
  };

  // ---------------------------------------------------------------- quests
  P.renderQuest = function (arg) {
    const [id, qid] = split(arg);
    const g = this.g, S = getSource(id), q = S.quests.find((x) => x.id === qid), pr = g.questProgress(S, q);
    this.dsrc = id;
    const back = `<div class="actions" style="justify-content:flex-start"><button class="btn sm ghost" data-back>‹ The dungeon</button></div>`;
    let body = '';
    if (q.kind === 'words') {
      const rows = q.words.map((k) => { const wid = g.wordForKey(S, k), w = g.word(wid), status = g.wordStatus(id, k); return `<li class="rowx"><span><span class="ro" style="font-size:17px">${esc(w?.ro || k)}</span> <span class="muted">${esc(w?.en || '')}</span></span><span class="chip ${status === 'known' ? 'sea' : status === 'learning' ? '' : 'rubric'}">${status}</span></li>`; }).join('');
      const toBring = pr.total - pr.brought;
      body = `<p>${esc(q.text)}</p>${bar(pr.progress, pr.done ? 'leaf' : '')}<p class="need">${esc(pr.label)} (met = sorted as Known, or seen in the raid). Pays ${DUN.wordsPay} when done.</p>
        <div class="actions">${toBring ? `<button class="seal sea" data-bring><span><span class="glyph">⚖</span>Bring ${toBring}</span></button>` : g.stats().unsorted ? `<button class="btn sea" data-act="sort" data-arg="${S.short}">Sort at the market</button>` : '<button class="btn sea" data-act="raid">To the raid</button>'}</div>
        <ul class="list">${rows}</ul>`;
    } else if (q.kind === 'grammar') {
      g.readQuestPage(id, qid);
      body = `<p class="dropcap">${esc(q.page.intro)}</p>
        <table class="ledger"><thead><tr><th>Pattern</th><th>Meaning</th></tr></thead><tbody>${q.page.rows.map(([ro, en, note]) => `<tr><td><span class="ro">${esc(ro)}</span></td><td>${esc(en)}<br><span class="muted" style="font-size:14px">${esc(note)}</span></td></tr>`).join('')}</tbody></table>
        <div class="tip">${esc(q.page.tip)}<span class="who">the isle keeper</span></div>
        <h3 class="title">From the chronicle</h3>
        <ul class="list">${q.cards.map((c) => `<li><div class="rowx"><span class="ro" style="font-size:17px">${esc(c.ro)}</span>${audioBtn(c.te, true)}</div><div class="need">${esc(c.en)}</div></li>`).join('')}</ul>
        <div class="actions"><button class="seal" data-practise><span><span class="glyph">✎</span>${pr.done ? 'Again' : 'Recall'}</span></button></div>
        <p class="need" style="text-align:center">Recall all four from the English, out loud. ${pr.done ? 'Done; practise any time.' : `Pays ${DUN.grammarPay} the first time.`}</p>`;
    } else {
      body = `<p>${esc(q.text)}</p>${bar(pr.progress, pr.done ? 'leaf' : '')}<p class="need">${esc(pr.label)}. Pays ${DUN.shadowPay} when every line has ${q.reps}, plus wood for every rep.</p>
        <ul class="list">${q.lines.map((c, i) => `<li><div class="rowx"><span class="ro" style="font-size:17px">${esc(c.ro)}</span>${audioBtn(c.te, true)}</div><div class="need">${esc(c.en)} · ${Math.min(pr.reps[i], q.reps)} / ${q.reps}</div></li>`).join('')}</ul>
        <div class="actions"><button class="seal" data-shadow><span><span class="glyph">🪓</span>Shadow</span></button></div>`;
    }
    const el = html(`<div>${back}${this.head(q.title, `quest · ${S.titleEn}`)}${body}</div>`);
    el.querySelector('[data-back]').onclick = () => this.open('dungeon', id);
    el.querySelector('[data-bring]')?.addEventListener('click', () => { const n = g.bringWords(id, qid); this.toast('To the market', `${n} words from the chronicle wait to be sorted`); this.refreshHud(); this.open('sort', S.short); });
    el.querySelector('[data-practise]')?.addEventListener('click', () => this.startGrammar(id, q));
    el.querySelector('[data-shadow]')?.addEventListener('click', () => { this.session = { kind: 'dshadow', id, q, i: 0, reps: 0 }; this.renderDShadow(); });
    this.set(el);
    this.wireActs();
  };

  // Recall cards: English first, say it in Telugu, turn it over to check.
  P.startGrammar = function (id, q) {
    this.session = { kind: 'grammar', id, q, cards: q.cards.map((c) => c).sort(() => Math.random() - 0.5), done: 0, total: q.cards.length };
    this.nextGrammar();
  };
  P.nextGrammar = function () {
    const S = this.session;
    if (!S.cards.length) {
      this.g.finishGrammar(S.id, S.q.id);
      this.session = null;
      this.set(html(`<div class="interlude">${this.head(S.q.title, 'quest complete')}<div class="seal gold"><span><span class="glyph">✎</span>Done</span></div>
        <p>All ${S.total} recalled. These are real lines from the chronicle: you'll meet them again inside.</p>
        <div class="actions"><button class="btn" data-back>The dungeon</button></div></div>`));
      this.body.querySelector('[data-back]').onclick = () => this.open('dungeon', S.id);
      this.refreshHud();
      return;
    }
    const c = S.cards[0];
    const gl = `<div class="gloss-row">${c.gloss.map(([a, b]) => `<span class="g"><b>${esc(a)}</b><small>${esc(b)}</small></span>`).join('<span class="muted">·</span>')}</div>`;
    const el = this.card({
      front: `<div class="prompt-kind"><span class="chip rubric">From the chronicle</span><span class="chip">${esc(S.q.title)}</span></div><div class="prompt"><div class="en">${esc(c.en)}</div><div class="say">say it aloud in Telugu</div></div>`,
      back: `<div class="prompt answer"><div class="ro mid">${esc(c.ro)}</div>${audioBtn(c.te)}<div class="en-line">${esc(c.en)}</div>${gl}</div>`,
      pay: 'Again comes back in a moment; the set ends when all are got',
      onFlip: () => { if (this.autoplay) say(c.te); },
      onGrade: (ok) => {
        const x = S.cards.shift();
        if (!ok) S.cards.splice(Math.min(2, S.cards.length), 0, x); else S.done++;
        this.slideOut(el, ok, () => this.nextGrammar());
      },
    });
    const wrap = html(`<div>${this.deckTop(`Quest · ${S.q.title}`, `${S.done} of ${S.total}`, S.done / S.total)}</div>`);
    wrap.appendChild(el);
    this.set(wrap);
  };

  P.renderDShadow = function () {
    const S = this.session, g = this.g, src = getSource(S.id);
    const c = S.q.lines[S.i], sid = `${src.short}:e${S.i}`, n = g.shadows(sid);
    const gl = `<div class="gloss-row">${c.gloss.map(([a, b]) => `<span class="g"><b>${esc(a)}</b><small>${esc(b)}</small></span>`).join('<span class="muted">·</span>')}</div>`;
    const el = html(`<div>${this.deckTop(`Quest · ${S.q.title}`, `line ${S.i + 1} of ${S.q.lines.length}`)}
      <article class="parchment frame echo-card">${corners()}
        <div class="prompt-kind"><span class="chip rubric">From the chronicle</span></div>
        <div class="prompt answer"><div class="ro mid">${esc(c.ro)}</div>${audioBtn(c.te)}<div class="en-line">${esc(c.en)}</div>${gl}</div>
        <div class="rowx"><span class="echo-count">${fmt(n)} shadows</span><span class="need">${n >= S.q.reps ? 'this line is done' : `${S.q.reps - n} to go`}</span></div>
        ${bar(Math.min(1, n / S.q.reps), n >= S.q.reps ? 'leaf' : '')}
        <div class="actions"><button class="btn" data-back>Done</button><button class="btn" id="nextS">Next line</button><button class="seal" id="chop"><span><span class="glyph">🪓</span>Chop</span></button></div>
        <div class="pay-note"><kbd>space</kbd> to chop · the woodcutter splits a log for every rep</div></article></div>`);
    el.querySelector('#chop').onclick = (e) => {
      const res = g.shadow(sid);
      g.checkDungeons();
      this.h.chop?.();
      const r = e.currentTarget.getBoundingClientRect();
      this.pop(res.pay, [r.left + r.width / 2, r.top]);
      S.reps++;
      if (this.autoplay && S.reps % 3 === 0) say(c.te);
      this.renderDShadow();
    };
    el.querySelector('#nextS').onclick = () => { S.i = (S.i + 1) % S.q.lines.length; this.renderDShadow(); if (this.autoplay) say(S.q.lines[S.i].te); };
    el.querySelector('[data-back]').onclick = () => this.open('dquest', `${S.id}|${S.q.id}`);
    this.set(el);
  };

  // ---------------------------------------------------------------- the chamber reader
  P.renderChamber = function (arg) {
    const [id, ci] = split(arg);
    const g = this.g, S = getSource(id), i = +ci, ch = S.chambers[i], st = g.dungeon(id);
    this.dsrc = id;
    this.session = { kind: 'chamber', id, i };
    // Word status by key, for colouring.
    const statusOf = (k) => {
      const w = S.words[S.byKey?.get(k)];
      if (!w) return 'x';
      if (w[W.flags] & 1) return 'n';
      if (!w[W.en]) return 'x';
      const s = g.wordStatus(id, k);
      return s === 'known' ? 'k' : s === 'learning' ? 'l' : 'u';
    };
    let tok = 0, kTok = 0;
    const sentHtml = [];
    for (let si = ch.from; si <= ch.to; si++) {
      const s = S.sentences[si];
      const toks = s.te.split(' ').map((t, ti) => {
        const bare = t.replace(/[.?!,]/g, '');
        if (/^\d/.test(bare)) return `<span class="w num">${esc(t)}</span>`;
        const k = stem(romanize(bare)), cls = statusOf(k);
        if (cls !== 'n') { tok++; if (cls === 'k') kTok++; }
        const ro = romanize(t);
        return `<span class="w ${cls}" data-k="${esc(k)}">${esc(ti === 0 ? capitalize(ro) : ro)}</span>`;
      }).join(' ');
      sentHtml.push(`<div class="rd-s" data-s="${si}"><div class="rd-tools">${audioBtn(s.te, true)}<button class="btn sm ghost" data-en>EN</button></div><p class="rd-line">${toks}</p>${s.en ? `<p class="rd-en" hidden>${esc(s.en)}</p>` : ''}<div class="wpop" hidden></div></div>`);
    }
    const r = st.chambers[i];
    const el = html(`<div><div class="actions" style="justify-content:flex-start"><button class="btn sm ghost" data-back>‹ The dungeon</button></div>
      ${this.head(ch.title, `chamber ${i + 1} of ${S.chambers.length} · ${ch.titleRo || ''}`)}
      <div class="rowx"><span class="muted">${ch.to - ch.from + 1} sentences · you know <b>${tok ? pct(kTok / tok) : '—'}</b> of the words here</span><button class="btn sm ghost" data-sum>Summary</button></div>
      <p class="need rd-sum" hidden>${esc(ch.summary || '')}</p>
      <p class="need rd-key"><span class="w k">known</span> <span class="w l">learning</span> <span class="w u">new</span> <span class="w n">name</span> · tap a word for its meaning, EN for a sentence's translation.</p>
      <div class="reader">${sentHtml.join('')}</div>
      <div class="clear-box"><h3 class="title">How much did you follow?</h3>
        <p class="need">Be honest; it only tells you when to come back. Clearing pays ${r ? 25 : DUN.chamberPay} logs.</p>
        <div class="actions"><button class="btn" data-rate="1">A little</button><button class="btn" data-rate="2">Some</button><button class="btn sea" data-rate="3">Most of it</button></div></div></div>`);
    el.querySelector('[data-back]').onclick = () => this.open('dungeon', id);
    el.querySelector('[data-sum]').onclick = () => { const p = el.querySelector('.rd-sum'); p.hidden = !p.hidden; };
    el.querySelector('.reader').addEventListener('click', (e) => {
      const box = e.target.closest('.rd-s');
      if (!box) return;
      if (e.target.closest('[data-en]')) { const p = box.querySelector('.rd-en'); if (p) p.hidden = !p.hidden; return; }
      const span = e.target.closest('.w[data-k]');
      if (!span) return;
      this.wordPop(id, span, box.querySelector('.wpop'));
    });
    el.querySelectorAll('[data-rate]').forEach((b) => (b.onclick = () => {
      const res = g.clearChamber(id, i, +b.dataset.rate);
      this.h.chamber?.(id, i);
      const next = i + 1 < S.chambers.length ? i + 1 : null;
      this.session = null;
      this.set(html(`<div class="interlude">${this.head(res.cleared ? 'The chronicle is cleared!' : `${ch.title} cleared`, `chamber ${i + 1} of ${S.chambers.length}`)}
        <div class="seal ${res.cleared ? 'gold' : 'sea'}"><span><span class="glyph">${res.cleared ? '♛' : '🔥'}</span>+${fmt(res.pay)}</span></div>
        <p>${res.first ? 'A torch is lit before the gate.' : 'Read again: a little extra wood.'} ${res.cleared ? 'Every chamber is done, and the banner on the isle turns gold.' : ''}</p>
        <div class="actions"><button class="btn" data-back>The dungeon</button>${next != null ? `<button class="seal sea" data-next><span><span class="glyph">›</span>Next</span></button>` : ''}</div></div>`));
      this.body.querySelector('[data-back]').onclick = () => this.open('dungeon', id);
      this.body.querySelector('[data-next]')?.addEventListener('click', () => this.open('chamber', `${id}|${next}`));
      this.refreshHud();
    }));
    this.set(el);
  };

  // A small card under the sentence: the word, its meaning and status, and sort buttons.
  P.wordPop = function (id, span, pop) {
    const g = this.g, S = getSource(id), k = span.dataset.k;
    const w = S.words[S.byKey.get(k)];
    span.parentElement.querySelectorAll('.w.sel').forEach((x) => x.classList.remove('sel'));
    span.classList.add('sel');
    if (!w) { pop.hidden = true; return; }
    const name = w[W.flags] & 1, status = name ? 'a name' : w[W.en] ? g.wordStatus(id, k) : 'no gloss yet';
    const canSort = !name && w[W.en] && (status === 'unknown' || status === 'unsorted');
    pop.innerHTML = `<div class="rowx"><span><span class="ro" style="font-size:19px">${esc(w[W.ro])}</span> ${audioBtn(w[W.te], true)} <span class="muted">×${w[W.count]} in the chronicle</span></span><span class="chip">${esc(status)}</span></div>
      <div style="font:400 19px var(--f-title)">${esc(w[W.en] || (name ? 'a person or place' : '—'))}</div>
      ${canSort ? '<div class="actions" style="justify-content:flex-start;margin-top:6px"><button class="btn sm" data-take="0">Learn it</button><button class="btn sm sea" data-take="1">I know it</button></div>' : ''}`;
    pop.hidden = false;
    pop.querySelectorAll('[data-take]').forEach((b) => (b.onclick = () => {
      const known = b.dataset.take === '1';
      g.takeWord(id, k, known);
      // Recolour every occurrence in the chamber.
      this.body.querySelectorAll(`.w[data-k="${CSS.escape(k)}"]`).forEach((x) => { x.classList.remove('u'); x.classList.add(known ? 'k' : 'l'); });
      this.toast(known ? 'A villager settles in' : 'To the raid', `${w[W.ro]}: ${w[W.en]}`);
      this.wordPop(id, span, pop);
      this.refreshHud();
    }));
  };
}
