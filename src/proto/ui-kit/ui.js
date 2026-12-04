// Parchment UI prototype: renders the lesson book, review decks, tree card, tip book, letter and kit.
// Everything is plain DOM + CSS; no framework, no build step.

import { LESSON, ANATOMY, CONJUGATION, SOV, NEGATIVES, TRY_IT, TREE, REVIEW, WORDS, TIPS, LETTER } from './content.js';

const $ = (s, el = document) => el.querySelector(s);
const html = (s) => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
const corners = () => ['tl', 'tr', 'bl', 'br'].map((c) => `<svg class="corner ${c}"><use href="#flourish"/></svg>`).join('');
const speaker = '<svg><use href="#speaker"/></svg>';

// ------------------------------------------------------------------ audio (Web Speech as a stand-in for cached Azure audio)
let teVoice = null;
const pickVoice = () => { teVoice = speechSynthesis?.getVoices().find((v) => v.lang?.toLowerCase().startsWith('te')) || null; };
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function say(text, btn) {
  btn?.classList.add('playing');
  const stop = () => btn?.classList.remove('playing');
  if (!('speechSynthesis' in window)) return setTimeout(stop, 900);
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'te-IN';
  if (teVoice) u.voice = teVoice;
  u.rate = 0.85;
  u.onend = stop; u.onerror = stop;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  setTimeout(stop, 4000);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-say]');
  if (b) { e.stopPropagation(); say(b.dataset.say, b); }
});
const audioBtn = (te) => `<button class="audio" data-say="${te}" aria-label="Play audio">${speaker}</button>`;

// ------------------------------------------------------------------ lesson book
const morphHTML = (a) => `
  <div class="morph">${a.parts.map((p, i) => `${i ? '<span class="plus">+</span>' : ''}<div class="mb ${p.kind}"><span class="te">${p.te}</span><span class="tr">${p.tr}</span><span class="lab">${p.lab}</span></div>`).join('')}</div>
  <div class="brace"></div>
  <div class="equals"><span class="te">${a.whole.map(([c, t]) => `<b class="${c}">${t}</b>`).join('')}</span> <span class="tr">${a.tr}</span><div class="muted">${a.en}</div></div>`;

const PAGES = [
  () => `
    <div class="kicker">Lesson ${LESSON.number} · the walkthrough</div>
    <h2 class="title">${LESSON.title}</h2>
    <div class="rule"></div>
    <p class="dropcap">${LESSON.intro}</p>
    <h3 class="title">In this lesson</h3>
    <ol>${LESSON.learn.map((l) => `<li>${l}</li>`).join('')}</ol>
    <div class="actions" style="margin-top:22px"><button class="seal" data-next><span><span class="glyph">అ</span>Begin</span></button></div>`,
  () => `
    <div class="kicker">I · the anatomy of a verb</div>
    <h2 class="title">Stem, marker, ending</h2>
    <div class="rule"></div>
    <p>Read a verb from left to right: <b style="color:var(--m-stem)">what</b>, then <b style="color:#b57d12">when</b>, then <b style="color:var(--m-person)">who</b>.</p>
    ${morphHTML(ANATOMY[0])}
    <div class="rule" style="max-width:120px"></div>
    ${morphHTML(ANATOMY[1])}
    <p class="muted" style="margin-top:10px">Stems ending in a vowel take <b>-st-</b> instead of <b>-t-</b>.</p>`,
  () => `
    <div class="kicker">II · who is going?</div>
    <h2 class="title">Six endings</h2>
    <div class="rule"></div>
    <p>The stem and marker stay put. Only the ending changes with the person.</p>
    <table class="ledger"><thead><tr><th>Who</th><th>Goes</th><th>Ending</th></tr></thead><tbody>
      ${CONJUGATION.map((r, i) => `<tr class="${i === 3 ? 'hl' : ''}"><td><span class="te">${r.who}</span><br><span class="tr">${r.whoTr}</span> · ${r.en}</td>
        <td><span class="te">${r.go[0]}<span class="tm">${r.go[1]}</span><span class="end">${r.go[2]}</span></span> ${audioBtnSmall(r.go.join(''))}<br><span class="tr">${r.goTr}</span></td>
        <td class="end sc">${r.end}</td></tr>`).join('')}
    </tbody></table>
    <div class="tip">తను takes <b>-āḍu</b> for a man and <b>-undi</b> for a woman. Listen for it!<span class="who">from your tutor</span></div>`,
  () => `
    <div class="kicker">III · word order</div>
    <h2 class="title">The verb comes last</h2>
    <div class="rule"></div>
    <p>English says <i>I go to the market</i>. Telugu says <i>I the-market-to go</i>. Place words take <b>-ku</b> for “to”.</p>
    <div class="sov">
      <svg viewBox="0 0 600 60" preserveAspectRatio="none">
        <path d="M100 46 C100 6, 500 6, 500 46" fill="none" stroke="var(--m-person)" stroke-width="1.6" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>
        <path d="M300 46 C300 30, 500 30, 500 46" fill="none" stroke="var(--sea)" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
        <path d="M493 39 L500 47 L507 39" fill="none" stroke="var(--sea)" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
      </svg>
      <div class="note" style="left:50%;top:0;color:var(--m-person)">the ending agrees with “who”</div>
      <div class="note" style="left:67%;top:27px;color:var(--sea);font-size:16px">to where</div>
      <div class="words">${SOV.words.map((w) => `<div class="w" style="--c:${w.c}"><span class="te">${w.te}</span><span class="tr">${w.tr}</span><span class="role">${w.role}</span></div>`).join('')}</div>
      <div class="gloss">${SOV.gloss}</div>
    </div>
    <p style="text-align:center;font:400 22px var(--f-title);margin-top:12px">${SOV.en} ${audioBtnSmall(SOV.words.map((w) => w.te).join(' '))}</p>`,
  () => `
    <div class="kicker">IV · saying no</div>
    <h2 class="title">Three kinds of negative</h2>
    <div class="rule"></div>
    <p>Starting from <span class="te">వెళ్ళు</span> <span class="tr">veḷḷu</span>, to go:</p>
    <div class="branches">${NEGATIVES.map((n) => `<div class="branch"><span class="te">${n.te}</span> <span class="tr">${n.tr}</span> ${audioBtnSmall(n.te)}<div class="meaning">${n.meaning}</div><div class="how">${n.how}</div></div>`).join('')}</div>`,
  () => `
    <div class="kicker">V · try it</div>
    <h2 class="title">${TRY_IT.ask}</h2>
    <div class="rule"></div>
    <p class="muted">Tap the pieces in order: what, when, who.</p>
    <div class="build">
      <div class="slots" id="slots">${TRY_IT.answer.map(() => '<div class="slot"></div>').join('')}</div>
      <div class="feedback" id="fb"></div>
      <div class="tiles" id="tiles">${TRY_IT.tiles.map((t) => `<button class="tile ${t.kind}" data-id="${t.id}"><span class="te">${t.te}</span><span class="tr">${t.tr}</span></button>`).join('')}</div>
      <div class="actions" style="margin-top:14px"><button class="btn ghost sm" id="reset">Start over</button></div>
    </div>`,
  () => `
    <div class="reward">
      <div class="kicker">Lesson complete</div>
      <h2 class="title">Well walked</h2>
      <div class="rule"></div>
      <div class="seal gold"><span><span class="glyph">౧</span>Learned</span></div>
      <p style="font:italic 20px var(--f-title)">${LESSON.reward}</p>
      <p class="muted">The walkthrough stays in the house; reread it any time. Practice now happens at the trees.</p>
      <div class="actions"><button class="btn sea" data-goto="review">Water the trees</button><button class="btn ghost" data-page="0">Read again</button></div>
    </div>`,
];
function audioBtnSmall(te) { return `<button class="audio" style="width:30px;height:30px;vertical-align:middle" data-say="${te}" aria-label="Play">${speaker}</button>`; }

let pageIdx = 0;
function renderPage(dir = 0) {
  const el = $('#page');
  const draw = () => {
    el.innerHTML = corners() + PAGES[pageIdx]() + `
      <div class="page-foot">
        <button class="btn sm" data-prev ${pageIdx === 0 ? 'disabled' : ''}>‹ Back</button>
        <div><div class="folio">— ${pageIdx + 1} of ${PAGES.length} —</div><div class="dots">${PAGES.map((_, i) => `<i class="${i === pageIdx ? 'on' : i < pageIdx ? 'done' : ''}"></i>`).join('')}</div></div>
        <button class="btn sm" data-next ${pageIdx === PAGES.length - 1 ? 'disabled' : ''}>Next ›</button>
      </div>`;
    el.classList.remove('leave');
    el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter');
    if (pageIdx === 5) wireTryIt();
  };
  if (dir > 0) { el.classList.add('leave'); setTimeout(draw, 380); } else draw();
}
$('#page').addEventListener('click', (e) => {
  if (e.target.closest('[data-next]')) { pageIdx = Math.min(PAGES.length - 1, pageIdx + 1); renderPage(1); }
  else if (e.target.closest('[data-prev]')) { pageIdx = Math.max(0, pageIdx - 1); renderPage(-1); }
  else if (e.target.closest('[data-page]')) { pageIdx = +e.target.closest('[data-page]').dataset.page; renderPage(-1); }
});

function wireTryIt() {
  const picked = [];
  const slots = [...document.querySelectorAll('#slots .slot')];
  const fb = $('#fb');
  const reset = () => { picked.length = 0; slots.forEach((s) => { s.innerHTML = ''; s.className = 'slot'; }); document.querySelectorAll('#tiles .tile').forEach((t) => t.classList.remove('used')); fb.textContent = ''; fb.className = 'feedback'; };
  $('#reset').onclick = reset;
  $('#tiles').onclick = (e) => {
    const t = e.target.closest('.tile');
    if (!t || picked.length >= slots.length) return;
    const tile = TRY_IT.tiles.find((x) => x.id === t.dataset.id);
    picked.push(tile.id);
    const s = slots[picked.length - 1];
    s.className = `slot filled`;
    s.innerHTML = `<div class="mb ${tile.kind}" style="min-width:0;border:0;background:none"><span class="te">${tile.te}</span><span class="tr">${tile.tr}</span></div>`;
    t.classList.add('used');
    if (picked.length === slots.length) {
      if (picked.join() === TRY_IT.answer.join()) {
        fb.className = 'feedback ok';
        fb.innerHTML = `<span class="te" style="font-size:30px">${TRY_IT.result}</span> ${TRY_IT.resultTr} · just right!`;
        say(TRY_IT.result);
      } else {
        fb.className = 'feedback no';
        fb.textContent = 'Not quite: which ending means “she”?';
        $('#slots').classList.add('shake');
        setTimeout(() => { $('#slots').classList.remove('shake'); reset(); }, 1100);
      }
    }
  };
}

// ------------------------------------------------------------------ review decks (shared card engine)
const GRADES = [['Again', '< 1m'], ['Hard', '6m'], ['Good', '1d'], ['Easy', '4d']];
const gradeColors = ['var(--rubric)', 'var(--umber)', 'var(--sea)', 'var(--leaf)'];

function makeDeck(root, cards, { renderFront, renderBack, onDone, onProgress }) {
  const queue = cards.slice();
  let done = 0;
  const total = cards.length;
  function next() {
    onProgress?.(done, total);
    if (!queue.length) { root.innerHTML = ''; root.appendChild(onDone()); return; }
    const card = queue[0];
    const el = html(`
      <div class="flip">
        <div class="flip-inner">
          <div class="face front parchment"><div class="frame">${corners()}${renderFront(card)}<div class="reveal-hint">Tap the card to turn it over</div></div></div>
          <div class="face back parchment"><div class="frame">${corners()}${renderBack(card)}
            <div class="grades">${GRADES.map(([g, t]) => `<button class="stamp" data-g="${g}">${g}<small>${t}</small></button>`).join('')}</div></div></div>
        </div>
      </div>`);
    root.innerHTML = '';
    root.appendChild(el);
    el.querySelector('.front').addEventListener('click', () => el.classList.add('flipped'));
    el.querySelector('.grades').addEventListener('click', (e) => {
      const b = e.target.closest('.stamp');
      if (!b) return;
      const gi = GRADES.findIndex(([g]) => g === b.dataset.g);
      const imp = html(`<div class="impression" style="--c:${gradeColors[gi]}">${b.dataset.g}</div>`);
      el.querySelector('.back .frame').appendChild(imp);
      queue.shift();
      if (gi === 0) queue.push(card); else done++;   // Again comes back this session
      setTimeout(() => {
        el.style.transition = 'transform .45s ease, opacity .45s';
        el.style.transform = `translateX(${gi === 0 ? -120 : 120}%) rotate(${gi === 0 ? -8 : 8}deg)`;
        el.style.opacity = '0';
        setTimeout(next, 420);
      }, 550);
    });
  }
  next();
}

const KIND = { S: 'Statement', N: 'Negative', Q: 'Question', O: 'Open question' };
function startWatering() {
  const drops = $('#deckDrops');
  const dueIdx = new Set(REVIEW.map((r) => `${r.s}-${r.dir}`));
  const allCards = TREE.sentences.flatMap((s, i) => ['en-te', 'te-en'].map((d) => `${i}-${d}`));
  const paint = (done) => {
    const watered = new Set(REVIEW.slice(0, done).map((r) => `${r.s}-${r.dir}`));
    drops.innerHTML = allCards.map((k) => `<i class="${!dueIdx.has(k) || watered.has(k) ? 'full' : ''}"></i>`).join('');
  };
  makeDeck($('#deck'), REVIEW, {
    onProgress: (done, total) => { $('#deckCount').textContent = `Watering · Tree ${TREE.number} · ${done} of ${total}`; paint(done); },
    renderFront: (c) => {
      const s = TREE.sentences[c.s];
      const enTe = c.dir === 'en-te';
      return `<div class="prompt-kind"><span class="chip rubric">${KIND[s.k]}</span><span class="chip sea">${enTe ? 'English → Telugu' : 'Telugu → English'}</span></div>
        <div class="prompt">${enTe
          ? `<div class="en">${s.en}</div><div class="say">say it aloud in Telugu</div>`
          : `<div class="big-te" style="font-size:34px">${s.te}</div><div class="tr">${s.tr}</div>${audioBtn(s.te)}<div class="say">what does it mean?</div>`}</div>`;
    },
    renderBack: (c) => {
      const s = TREE.sentences[c.s];
      return `<div class="prompt-kind"><span class="chip rubric">${KIND[s.k]}</span><span class="chip">Tree ${TREE.number}</span></div>
        <div class="prompt answer">
          <div class="te">${s.te}</div><div class="tr">${s.tr}</div>
          ${audioBtn(s.te)}
          <div style="font:400 20px var(--f-title)">${s.en}</div>
          <div class="gloss-row">${s.gloss.map(([t, g]) => `<span><span class="te">${t}</span><small>${g}</small></span>`).join('<span class="muted">·</span>')}</div>
        </div>`;
    },
    onDone: () => html(`<article class="parchment frame done-card">${corners()}
        <div class="kicker">Tree ${TREE.number} is watered</div><h2 class="title">The soil is dark and wet</h2><div class="rule"></div>
        <div class="seal sea" style="margin:10px auto 14px"><span><span class="glyph">💧</span>Watered</span></div>
        <p>All due sentences reviewed. Mastery <b>54% → 56%</b>; three more reviews to <i>Fruiting</i>.</p>
        <div class="actions"><button class="btn" data-again="review">Water again (demo)</button><button class="btn sea" data-goto="tree">See the tree</button></div></article>`),
  });
}

function startWords() {
  makeDeck($('#wordDeck'), WORDS, {
    renderFront: (w) => `<div class="prompt-kind"><span class="chip">Word card</span><span class="chip sea">${w.dir === 'te-en' ? 'Telugu → English' : 'English → Telugu'}</span></div>
      <div class="prompt word-head">${w.dir === 'te-en'
        ? `<div class="big-te" style="font-size:64px">${w.te}</div><div class="tr">${w.tr}</div>${audioBtn(w.te)}<div class="say">what does it mean?</div>`
        : `<div class="en" style="font-size:38px">${w.en}</div><div class="pos">${w.pos}</div><div class="say">say it in Telugu</div>`}</div>`,
    renderBack: (w) => `<div class="word-head">
        <div class="big-te">${w.te}</div><div><span class="tr">${w.tr}</span> ${audioBtnSmall(w.te)}</div>
        <div style="font:400 24px var(--f-title)">${w.en}</div><div class="pos">${w.pos}</div></div>
      <div class="forms">${w.forms.map(([t, g]) => `<div><span class="te">${t}</span><small>${g}</small></div>`).join('')}</div>
      <div class="example"><span class="te" style="font-size:19px">${w.example.te}</span> ${audioBtnSmall(w.example.te)}<br><span class="tr">${w.example.tr}</span><br><i>${w.example.en}</i></div>`,
    onDone: () => html(`<article class="parchment frame done-card">${corners()}
      <div class="kicker">The market is quiet</div><h2 class="title">Words reviewed</h2><div class="rule"></div>
      <p>Two words strengthened. Every tree that uses <span class="te">వెళ్ళు</span> grows a little.</p>
      <div class="actions"><button class="btn" data-again="word">Again (demo)</button></div></article>`),
  });
}

// ------------------------------------------------------------------ tree card
function renderTree() {
  const C = 2 * Math.PI * 42;
  $('#treeCard').innerHTML = corners() + `
    <div class="head">
      <div class="mastery"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="none" stroke="rgba(110,75,35,.18)" stroke-width="8"/>
        <circle cx="50" cy="50" r="42" fill="none" stroke="var(--leaf)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - TREE.mastery / 100)}" filter="url(#rough)"/></svg>
        <div class="num"><div>${TREE.mastery}<small>MASTERY</small></div></div></div>
      <div><div class="kicker">${TREE.lesson}</div><h2 class="title" style="margin:0">Tree ${TREE.number} · ${TREE.stageName}</h2>
        <div class="muted">Stage ${TREE.stage + 1} of 14 · blossoms have appeared</div></div>
    </div>
    <div class="stages" title="Growth stages">${Array.from({ length: 14 }, (_, i) => `<i class="${i < TREE.stage ? 'done' : i === TREE.stage ? 'now' : ''}"></i>`).join('')}</div>
    <div class="row" style="justify-content:space-between;font:400 11px var(--f-display);letter-spacing:.1em;color:var(--ink-soft)"><span>MOUND</span><span>SAPLING</span><span>FLOWERING</span><span>ELDER</span></div>
    <div class="rule"></div>
    <ul class="sentences">${TREE.sentences.map((s) => `<li><span class="k">${s.k}</span><div><span class="te">${s.te}</span><small>${s.en}</small></div>
      <span>${s.due ? '<span class="chip due">due</span>' : audioBtnSmall(s.te)}</span></li>`).join('')}</ul>
    <div class="muted" style="font-size:15px">Words <span class="chip sea" style="font-size:11px">known</span> <span class="chip unknown" style="font-size:11px">learning</span><br> ${TREE.words.map((w) => `<span class="chip ${TREE.known.includes(w) ? 'sea' : 'unknown'}"><span class="te">${w}</span></span>`).join(' ')}</div>
    <div class="actions" style="margin-top:18px">
      <button class="btn" data-goto="notes">Tips</button>
      <button class="seal sea" data-goto="review"><span><span class="glyph">💧</span>Water</span></button>
      <button class="btn">🪓 Craft</button>
    </div>`;
}

// ------------------------------------------------------------------ tip book + letter
function renderNotes() {
  $('#tipbook').innerHTML = corners() + `<div class="kicker">The tip book</div><h2 class="title">Notes from your tutor</h2><div class="rule"></div>
    ${TIPS.map((t) => `<div class="entry"><div class="num">${t.n}</div><div><div class="hand">${t.hand}</div><div class="muted" style="font-size:14px"><span class="te">${t.note}</span></div></div></div>`).join('')}`;
  $('#letter').innerHTML = corners() + `
    <div class="date">${LETTER.date}</div>
    <div class="seal grade"><span class="glyph">${LETTER.grade}</span></div>
    <div class="salute">Dear friend,</div>
    <p>${LETTER.body}</p>
    <div class="scores">${LETTER.scores.map(([k, v]) => `<span>${k}</span><div class="ink-bar"><i style="width:${v * 100}%"></i></div>`).join('')}</div>
    <p><b>Worth a few more reps:</b></p>
    ${LETTER.weak.map((w) => `<div class="row" style="justify-content:space-between;border-bottom:1px dashed var(--ink-faint);padding:4px 0"><span class="te" style="font-size:19px">${w.te}</span><button class="btn sm">🪓 Tree ${w.tree}</button></div>`).join('')}
    <div class="sign">— ${LETTER.sign}</div>`;
}

// ------------------------------------------------------------------ kit
function renderKit() {
  const sw = [['Parchment', '#f3e6c8', '#3a2817'], ['Aged', '#e4cf9f', '#3a2817'], ['Ink', '#3a2817'], ['Rubric', '#9b2f22'], ['Sea', '#24716b'], ['Leaf', '#4e7a34'], ['Turmeric', '#d99a24'], ['Wax', '#8a1c1c']];
  $('#kit').innerHTML = `
    <article class="parchment frame">${corners()}<div class="kicker">Palette</div><h3 class="title" style="margin-top:2px">Paper, ink & sea</h3>
      <div class="swatches">${sw.map(([n, c, t]) => `<div class="sw" style="background:${c};${t ? `color:${t};text-shadow:none` : ''}">${n}</div>`).join('')}</div>
      <h3 class="title">Morphemes</h3><div class="row"><span class="chip" style="color:var(--m-stem);border-color:var(--m-stem)">stem</span><span class="chip" style="color:#b57d12;border-color:#b57d12">tense</span><span class="chip" style="color:var(--m-person);border-color:var(--m-person)">person</span><span class="chip" style="color:var(--m-neg);border-color:var(--m-neg)">negative</span></div></article>
    <article class="parchment frame">${corners()}<div class="kicker">Type</div><h3 class="title" style="margin-top:2px">Four voices</h3>
      <div class="type-row"><span style="font:400 24px var(--f-display)">Chapter Heads</span><small>IM FELL SC</small></div>
      <div class="type-row"><span style="font:400 24px var(--f-title)">Titles & <i>glosses</i></span><small>IM FELL</small></div>
      <div class="type-row"><span>Body text for reading</span><small>ALEGREYA</small></div>
      <div class="type-row"><span class="hand" style="font-size:24px">a tutor's note</span><small>CAVEAT</small></div>
      <div class="type-row"><span class="te" style="font-size:26px">తెలుగు నేర్చుకుందాం</span><small>TIRO TELUGU</small></div>
      <div class="type-row"><span style="font:400 30px var(--f-te-display)">తెలుగు దీవి</span><small>RAMARAJA</small></div></article>
    <article class="parchment frame">${corners()}<div class="kicker">Controls</div><h3 class="title" style="margin-top:2px">Buttons & seals</h3>
      <div class="row"><button class="btn">Default</button><button class="btn sea">Sea</button><button class="btn ink">Ink</button><button class="btn ghost">Ghost</button></div>
      <div class="row" style="margin-top:12px"><button class="btn sm">Small</button><button class="btn sm" disabled>Disabled</button>${audioBtn('తెలుగు')}<span class="chip due">5</span><span class="chip sea">known</span><span class="chip rubric">negative</span></div>
      <div class="row" style="margin-top:16px;justify-content:space-around"><button class="seal"><span><span class="glyph">అ</span>Begin</span></button><button class="seal sea"><span><span class="glyph">💧</span>Water</span></button><button class="seal gold"><span><span class="glyph">౧</span>Learned</span></button></div></article>
    <article class="parchment frame">${corners()}<div class="kicker">Feedback</div><h3 class="title" style="margin-top:2px">Grades & progress</h3>
      <div class="grades">${GRADES.map(([g, t]) => `<button class="stamp">${g}<small>${t}</small></button>`).join('')}</div>
      <div style="margin-top:16px" class="ink-bar"><i style="width:62%"></i></div>
      <div class="row" style="margin-top:12px;justify-content:space-between"><div class="drops">${Array.from({ length: 8 }, (_, i) => `<i class="${i < 5 ? 'full' : ''}"></i>`).join('')}</div><div class="dots" style="margin:0"><i class="done"></i><i class="done"></i><i class="on"></i><i></i><i></i></div></div>
      <div class="tip" style="font-size:20px">Sticky notes carry the tutor's voice.<span class="who">tip</span></div></article>`;
}

// ------------------------------------------------------------------ navigation
const SUBS = { lesson: 'the lesson book', review: 'watering the grove', word: 'the word market', tree: 'a tree in the grove', notes: 'tips & letters', kit: 'the component kit' };
function show(view) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('on', v.id === `v-${view}`));
  document.querySelectorAll('.ribbon-tab').forEach((t) => t.setAttribute('aria-selected', t.dataset.view === view));
  $('#shell').classList.toggle('wide', view === 'kit');
  $('#viewSub').textContent = SUBS[view];
  if (view === 'review') startWatering();
  if (view === 'word') startWords();
  scrollTo({ top: 0 });
  history.replaceState(null, '', `#${view}`);
}
document.querySelector('.ribbons').addEventListener('click', (e) => { const t = e.target.closest('.ribbon-tab'); if (t) show(t.dataset.view); });
document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-goto]'); if (g) show(g.dataset.goto);
  const a = e.target.closest('[data-again]'); if (a) show(a.dataset.again);
});

renderPage();
renderTree();
renderNotes();
renderKit();
show(location.hash.slice(1) in SUBS ? location.hash.slice(1) : 'lesson');
window.ui = { show, say };
