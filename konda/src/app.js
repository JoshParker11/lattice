// Konda UI: study (meet new words in sentences, drill words both ways), read & listen, word and
// grammar lists, progress, settings. State lives in memory and is written through to IndexedDB.
import * as db from './db.js'
import {
  compareRom, coverage, dueToday, emptyState, forecast, fromSnapshot, grade, history, indexData, introFor, lookedUp,
  markKnown, meet, metSet, newBudget, nextStep, readingSet, summary, today, upcoming,
} from './plan.js'
import { AGAIN, DAY, EASY, GOOD, HARD, addDays, dayStart, preview, recallNow } from './srs.js'
import { onVoices, refresh, selectedVoice, speak, stop, teluguVoices, voiceLabel } from './speech.js'
import * as gd from './gdrive.js'
import { fingerprint, mergeDumps } from './merge.js'

let D
let S
const view = document.getElementById('view')
const popEl = document.getElementById('pop')
const toastEl = document.getElementById('toast')
let keyHandler = null
let timer = null
let unsubscribeVoices
const sess = { active: false, sinceNew: 99, recent: new Map(), done: { cards: 0, new: 0, grammar: 0, again: 0 }, bonus: 0 }
const rs = { mode: 'read', focus: 'all', list: [], pos: 0, revealed: false, tally: { 3: 0, 2: 0, 1: 0 } }
const ui = { wordFilter: 'all', wordSearch: '', open: null }

// ---------- helpers ----------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === false || v == null) continue
    if (k === 'class') el.className = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v)
    else if (k === 'html') el.innerHTML = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : String(k))
  return el
}
const svg = (tag, attrs = {}, ...kids) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) el.append(k.nodeType ? k : document.createTextNode(String(k)))
  return el
}
const mount = (...els) => {
  view.replaceChildren(...els.flat(Infinity).filter((x) => x != null && x !== false))
}
function toast(msg, ms = 2600) {
  toastEl.textContent = msg
  toastEl.hidden = false
  clearTimeout(toast.t)
  toast.t = setTimeout(() => (toastEl.hidden = true), ms)
}
const pct = (x) => `${Math.round(x * 100)}%`
const item = (i) => D.items[i]
const idxOf = (id) => D.byId.get(id)
const keyToSent = new Map()
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
function inDays(ms) {
  const d = Math.round((dayStart(ms, S.settings.dayHour) - dayStart(Date.now(), S.settings.dayHour)) / DAY)
  return d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`
}
const say = (text) => speak(text, { voice: S.settings.voice, rate: S.settings.rate })
const speakBtn = (text, label = 'Listen') => h('button', { class: 'speak', title: 'Play (R)', onclick: () => say(text) || toast('No Telugu voice in this browser: open Konda in Microsoft Edge.') }, `🔊 ${label}`)
const scriptCls = () => ({ te: 'only-te', rom: 'only-rom' })[S.settings.script] ?? ''
const showTe = () => S.settings.script !== 'rom'
const showRom = () => S.settings.script !== 'te'

function apply(ch) {
  for (const m of ch.met ?? []) S.met.set(m.id, { ...S.met.get(m.id), ...m })
  for (const c of ch.cards ?? []) S.cards.set(c.id, c)
  for (const s of ch.sents ?? []) S.sents.set(s.id, s)
  for (const l of ch.log ?? []) S.log.push(l)
  for (const id of ch.deleteMet ?? []) S.met.delete(id)
  for (const id of ch.deleteCards ?? []) S.cards.delete(id)
  if (ch.deleteLog?.length) S.log = S.log.filter((l) => !ch.deleteLog.includes(l.k))
  if (ch.settings) S.settings = ch.settings
  for (const x of ch.edits ?? []) S.edits.set(x.id, x)
  for (const id of ch.deleteEdits ?? []) S.edits.delete(id)
  if (ch.edits?.length || ch.deleteEdits?.length) applyEdits()
}

// ---------- your own meanings ----------
// The course's meaning and note for each item are kept as they came; your edits (synced like the
// rest of your progress) are laid over them everywhere the item shows.
const BASE = new Map()
function applyEdits() {
  for (const it of D.items) {
    if (!BASE.has(it.id)) BASE.set(it.id, { en: it.en, note: it.note ?? '' })
    const base = BASE.get(it.id)
    const e = S.edits.get(it.id)
    it.en = e?.en || base.en
    it.note = e ? e.note ?? '' : base.note
    it.edited = !!e
  }
}
const noteEl = (it) => (it.k === 'w' && it.note ? h('div', { class: 'usage-note' }, it.note) : null)
const editBtn = (i, after) => h('button', { class: 'ghost small', title: 'Change the meaning or add a note', onclick: (e) => (e.stopPropagation(), editMeaning(i, after)) }, '✎ Edit meaning')

/** A small form over the page: the meaning (what the card asks for) and a usage note. */
function editMeaning(i, after) {
  const it = item(i)
  const base = BASE.get(it.id) ?? { en: it.en, note: '' }
  const en = h('input', { type: 'text', value: it.en, 'aria-label': 'Meaning' })
  const note = h('textarea', { rows: 4, 'aria-label': 'Note', placeholder: 'Literal sense, when it\'s said, what it\'s not for…' })
  note.value = it.note ?? ''
  const prevKeys = keyHandler
  const close = () => {
    overlay.remove()
    keyHandler = prevKeys
    after?.()
  }
  async function saveIt() {
    const v = en.value.trim()
    if (!v) return toast('The meaning can\'t be empty')
    if (v === base.en && note.value.trim() === (base.note ?? '')) await commit({ deleteEdits: [it.id] })
    else await commit({ edits: [{ id: it.id, en: v, note: note.value.trim() }] })
    toast('Meaning saved')
    close()
  }
  async function resetIt() {
    await commit({ deleteEdits: [it.id] })
    toast('Back to the course\'s meaning')
    close()
  }
  const overlay = h(
    'div',
    { class: 'overlay', onclick: (e) => e.target === overlay && close() },
    h(
      'div',
      { class: 'panel edit-meaning', role: 'dialog', 'aria-label': `Edit ${it.rom}` },
      h('h3', {}, h('span', { lang: 'te' }, it.te), ' ', it.rom),
      h('label', {}, 'Meaning', h('span', { class: 'muted small' }, 'What the card shows and asks for. Keep it short.'), en),
      h('label', {}, 'Note', h('span', { class: 'muted small' }, 'Shown under the meaning: literal sense, when people say it, what to use instead.'), note),
      it.edited ? h('p', { class: 'muted small' }, `The course had: "${base.en}"${base.note ? ` · ${base.note}` : ''}`) : null,
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'primary', onclick: saveIt }, 'Save'),
        it.edited ? h('button', { onclick: resetIt }, 'Use the course\'s meaning') : null,
        h('button', { class: 'ghost', onclick: close }, 'Cancel'),
      ),
    ),
  )
  keyHandler = (e) => {
    if (e.key === 'Escape') close()
    else if (e.key === 'Enter' && e.target === en) (e.preventDefault(), saveIt())
  }
  document.body.append(overlay)
  setTimeout(() => en.focus(), 0)
}
/** Apply and save a change. With undo, remember how to reverse it. */
async function commit(ch, undo = false) {
  if (ch.log && !Array.isArray(ch.log)) ch.log = [ch.log]
  if (undo) {
    const cardsBefore = (ch.cards ?? []).map((c) => [c.id, S.cards.get(c.id)])
    const metBefore = (ch.met ?? []).map((m) => [m.id, S.met.get(m.id)])
    sess.undo = {
      step: sess.step,
      inverse: {
        cards: cardsBefore.filter(([, c]) => c).map(([, c]) => c),
        deleteCards: cardsBefore.filter(([, c]) => !c).map(([id]) => id),
        met: metBefore.filter(([, m]) => m).map(([, m]) => m),
        deleteMet: metBefore.filter(([, m]) => !m).map(([id]) => id),
        deleteLog: (ch.log ?? []).map((l) => l.k),
      },
      done: { ...sess.done },
    }
  }
  apply(ch)
  try {
    await db.save(ch)
  } catch (e) {
    toast(`Couldn't save: ${e.message}`, 6000)
  }
  queueSync()
}

// ---------- Google Drive sync ----------
// Progress is saved in this browser first (works offline), then merged with the copy in Google
// Drive (Lattice/Konda/konda-progress.json) a few seconds after each change, when the app opens,
// and when you come back to it. Merging keeps both sides' work (merge.js).
const sync = { state: 'off', at: 0, msg: '', running: null, again: false, timer: null, pending: false }

function queueSync(ms = 4000) {
  if (!gd.isSignedIn()) return renderSync()
  clearTimeout(sync.timer)
  sync.timer = setTimeout(() => void syncNow(), ms)
}

async function syncNow() {
  clearTimeout(sync.timer)
  if (!gd.isSignedIn()) {
    sync.state = gd.wasConnected() ? 'expired' : 'off'
    return renderSync()
  }
  if (sync.running) {
    sync.again = true
    return sync.running
  }
  sync.running = (async () => {
    sync.state = 'syncing'
    renderSync()
    try {
      const remote = await gd.readProgress()
      const local = await db.exportAll()
      const merged = mergeDumps(local, remote)
      const fm = fingerprint(merged)
      if (fm !== fingerprint(local)) {
        // Don't swap progress under a running study session: apply it when the session ends.
        if (sess.active) sync.pending = true
        else await takeMerged(merged, local)
      }
      if (!remote || fm !== fingerprint(remote)) await gd.writeProgress({ ...merged, exportedAt: new Date().toISOString() })
      Object.assign(sync, { state: 'ok', at: Date.now(), msg: '' })
    } catch (e) {
      Object.assign(sync, { state: e instanceof gd.AuthExpired ? 'expired' : 'error', msg: e.message })
    } finally {
      sync.running = null
      renderSync()
      if (sync.again) {
        sync.again = false
        queueSync(500)
      }
    }
  })()
  return sync.running
}

/** Bring in what the other device added: only rows that changed, so a write made meanwhile isn't lost. */
async function takeMerged(merged, local) {
  if ((merged.epoch ?? 0) !== (local.epoch ?? 0)) {
    await db.replaceAll(merged)
  } else {
    const ch = { settings: merged.settings }
    const key = { met: 'id', cards: 'id', sents: 'id', log: 'k', edits: 'id' }
    for (const store of Object.keys(key)) {
      const mine = new Map(local[store].map((x) => [x[key[store]], JSON.stringify(x)]))
      const theirs = new Set(merged[store].map((x) => x[key[store]]))
      ch[store] = merged[store].filter((x) => mine.get(x[key[store]]) !== JSON.stringify(x))
      ch[`gone_${store}`] = [...mine.keys()].filter((k) => !theirs.has(k))
    }
    await db.putRaw(ch, merged.dead)
  }
  const onRead = (location.hash.slice(1) || 'study') === 'read' && rs.list.length
  await boot({ quiet: !!onRead })
}

function syncLabel() {
  if (!gd.isSignedIn()) return gd.wasConnected() ? 'Reconnect Drive' : 'Not synced'
  if (sync.state === 'syncing') return 'Syncing…'
  if (sync.state === 'error') return 'Sync failed'
  if (sync.state === 'ok') return 'Synced'
  return 'Drive'
}
function renderSync() {
  const el = document.getElementById('sync')
  if (!el) return
  const signed = gd.isSignedIn()
  el.textContent = `☁ ${syncLabel()}`
  el.className = `sync ${signed && sync.state !== 'error' ? 'ok' : 'warn'}`
  el.title = sync.msg || (sync.at ? `Last synced ${new Date(sync.at).toLocaleTimeString()}` : '')
}
async function connectDrive() {
  try {
    await gd.signIn()
    toast('Connected to Google Drive')
    await syncNow()
    if (sync.state === 'ok') toast('Synced with Google Drive')
    route()
  } catch (e) {
    toast(`Couldn't connect: ${e.message}`, 6000)
    renderSync()
  }
}
function syncBanner() {
  if (gd.isSignedIn()) return null
  const again = gd.wasConnected()
  return h(
    'div',
    { class: 'banner warn row spread' },
    h('span', {}, again ? 'Google Drive sync paused (sign-ins last an hour). Reconnect to save today to Drive.' : "Your progress is only in this browser. Connect Google Drive to keep it safe and use the same progress on your phone and computer."),
    h('button', { class: 'primary', onclick: connectDrive }, again ? 'Reconnect' : 'Connect Google Drive'),
  )
}
async function undo() {
  const u = sess.undo
  if (!u) return toast('Nothing to undo')
  sess.undo = null
  await commit(u.inverse)
  sess.step = u.step
  sess.done = u.done
  sess.revealed = false
  renderStudy()
  toast('Undone')
}

// ---------- sentences and words ----------
function hidePop() {
  popEl.hidden = true
}
function showPop(anchor, s, j) {
  const [w, , label] = s.k[j]
  const it = w >= 0 ? item(w) : null
  const roms = s.r.split(' ')
  const tes = s.t.split(' ')
  popEl.replaceChildren(
    ...[
      h('div', { class: 'te' }, tes[j]),
      h('div', { class: 'rom' }, roms[j].replace(/[.,!?]/g, '')),
      it ? h('div', {}, h('b', {}, it.rom), ` = ${it.en}`) : null,
      label ? h('div', { class: 'muted small' }, it ? `form: ${label}` : label) : null,
      it && !S.met.has(it.id) ? h('div', { class: 'small', style: 'color:var(--red)' }, 'not met yet') : null,
      w < 0 && !label ? h('div', { class: 'muted small' }, 'English loanword or name') : null,
    ].filter(Boolean),
  )
  const r = anchor.getBoundingClientRect()
  popEl.hidden = false
  popEl.style.left = `${Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + innerWidth - 320))}px`
  popEl.style.top = `${window.scrollY + r.bottom + 6}px`
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('.tok') && !e.target.closest('#pop')) hidePop()
})

/** A sentence, token by token: script over romanization; click any word for its meaning. */
function sentenceEl(si, { target = -1, gram = -1, known = null, small = false, onTok = null } = {}) {
  const s = D.sentences[si]
  const roms = s.r.split(' ')
  const tes = s.t.split(' ')
  const allow = target >= 0 ? new Set([target, ...D.via[target]]) : new Set()
  return h(
    'div',
    { class: `sent ${small ? 'small' : ''} ${scriptCls()}`, lang: 'te' },
    roms.map((rom, j) => {
      const [w, g] = s.k[j]
      const unknown = known && w >= 0 && !known.has(w) && !allow.has(w)
      const cls = ['tok', w === target && target >= 0 ? 'target' : '', gram >= 0 && g.includes(gram) ? 'gram' : '', unknown ? 'unknown' : ''].join(' ')
      return h(
        'span',
        {
          class: cls,
          onclick: (e) => {
            e.stopPropagation()
            showPop(e.currentTarget, s, j)
            onTok?.(w)
          },
        },
        h('span', { class: 'te' }, tes[j] ?? ''),
        h('span', { class: 'rom' }, rom),
        unknown ? h('span', { class: 'gl' }, item(w).en) : null,
      )
    }),
  )
}
const sentBadge = (si) => (D.sentences[si].v ? h('span', { class: 'badge tutor', title: 'Every word spelled as the tutor wrote it' }, 'tutor spelling') : h('span', { class: 'badge draft', title: 'Composed by the course: not yet checked by the tutor' }, 'draft'))

function formsEl(it) {
  if (!it.forms?.length) return null
  return h('div', { class: 'forms' }, it.forms.map(([rom, te, label]) => h('div', {}, h('small', {}, label), h('span', {}, showRom() ? rom : null, showRom() && showTe() ? ' · ' : null, showTe() ? h('span', { class: 'te' }, te) : null))))
}
function wordBox(i) {
  const it = item(i)
  return h(
    'div',
    { class: 'wordbox' },
    h('div', { class: 'head' }, h('span', { class: 'te', lang: 'te' }, it.te), h('span', { class: 'rom' }, it.rom), h('span', { class: 'big-en', style: 'font-size:22px' }, it.en)),
    noteEl(it),
    h('div', { class: 'row muted small' }, it.pos, it.topic ? `· ${it.topic}` : null, it.tutor ? h('span', { class: 'badge tutor' }, 'from tutor') : h('span', { class: 'badge draft' }, 'draft'), it.edited ? h('span', { class: 'badge' }, 'your meaning') : null, speakBtn(it.te, 'Word'), editBtn(i, route)),
    formsEl(it),
  )
}
function grammarNote(g) {
  const it = item(g)
  return h('div', { class: 'note' }, h('h3', {}, it.rom), h('div', { class: 'muted small' }, it.rule), h('p', {}, it.note))
}
/** A sentence to show with a word's card: the one it was met in, or the best known one. */
function exampleFor(i) {
  const m = S.met.get(item(i).id)
  if (m?.sent && keyToSent.has(m.sent)) return keyToSent.get(m.sent)
  const intro = introFor(D, S, i)
  return intro.main >= 0 && intro.mainNew === 0 ? intro.main : -1
}

// ---------- router ----------
const VIEWS = { study, read, words, grammar, progress, settings }
function route() {
  unsubscribeVoices?.()
  unsubscribeVoices = null
  const name = location.hash.slice(1) || 'study'
  for (const a of document.querySelectorAll('nav a')) a.classList.toggle('on', a.getAttribute('href') === `#${name}`)
  keyHandler = null
  clearInterval(timer)
  hidePop()
  stop()
  ;(VIEWS[name] ?? study)()
  view.focus({ preventScroll: true })
}
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return
  const typing = e.target.matches?.('input, textarea, select')
  if (typing && e.key !== 'Enter' && e.key !== 'Escape') return
  if (e.key === 'Escape') hidePop()
  keyHandler?.(e, typing)
})

// ---------- study ----------
function counts() {
  const now = Date.now()
  const { budget, braking } = newBudget(S, now)
  const t = today(S, now)
  const learning = [...S.cards.values()].filter((c) => c.state === 'learning' || c.state === 'relearning').length
  return { budget: budget + sess.bonus, braking, newToday: t.newWords, reviewsDone: t.reviews, due: dueToday(S, now).length, learning }
}
function countsBar() {
  const c = counts()
  return h(
    'div',
    { class: 'counts' },
    h('span', {}, 'New today ', h('b', { class: 'n' }, `${c.newToday}/${c.budget}`)),
    h('span', {}, 'Due ', h('b', {}, c.due)),
    h('span', {}, 'Learning ', h('b', {}, c.learning)),
    h('span', {}, 'Answered ', h('b', {}, c.reviewsDone)),
  )
}

function study() {
  if (sess.active) return renderStudy()
  const now = Date.now()
  const c = counts()
  const t = today(S, now)
  const readToday = [...S.sents.values()].filter((x) => x.last >= t.start).length
  const nextItems = upcoming(D, S, 40).filter((i) => item(i).k === 'w').slice(0, Math.max(0, c.budget - c.newToday))
  const fresh = S.met.size === 0
  mount(
    h('div', { class: 'row spread' }, h('h1', {}, 'Today'), countsBar()),
    syncBanner(),
    fresh ? null : climb(now),
    fresh ? onboarding() : null,
    c.braking ? h('div', { class: 'banner warn' }, `Reviews are piling up (${c.due} due), so today's new words are halved. Clearing reviews is the fastest way back to full speed.`) : null,
    h(
      'div',
      { class: 'panel' },
      h('h3', {}, '1 · Words'),
      h('p', {}, c.newToday >= c.budget ? `All ${c.budget} new words met today.` : `${plural(c.budget - c.newToday, 'new word')} to meet, each in a sentence where it's the only new thing, then drilled both ways (Telugu → English now, English → Telugu from its first review on).`),
      nextItems.length ? h('p', { class: 'muted small' }, 'Up next: ', nextItems.slice(0, 12).map((i) => item(i).rom).join(' · '), nextItems.length > 12 ? ' …' : '') : null,
      h('p', {}, `${plural(c.due, 'review')} due${c.learning ? `, ${c.learning} still in today's short steps` : ''}.`),
      h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: startSession }, 'Start studying', h('kbd', {}, 'Enter'))),
    ),
    h(
      'div',
      { class: 'panel' },
      h('h3', {}, '2 · Sentences'),
      h('p', {}, 'Read, listen to and say sentences made only of words you have met. This is where grammar sinks in: no drilling, just lots of meaning-focused repetition.'),
      h('p', { class: 'muted small' }, `${plural(readToday, 'sentence')} practised today. Aim for 30–45 (a few sets of 15, mixing read, listen and say).`),
      h('div', { class: 'actions' }, h('button', { onclick: () => (location.hash = 'read') }, 'Read & listen', h('kbd', {}, 'R'))),
    ),
    h(
      'div',
      { class: 'panel' },
      h('h3', {}, '3 · Away from the desk'),
      h('p', { class: 'muted' }, "In the car: replay tutor clips and say this week's sentences out loud (Read & listen → Say). Short, known material over and over beats new material you can't follow."),
    ),
  )
  keyHandler = (e, typing) => {
    if (typing) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      startSession()
    } else if (e.key.toLowerCase() === 'r') location.hash = 'read'
  }
}

/** Overall progress up the hill: words and patterns met (and how many words are solid), all answers. */
function climb(now) {
  const sm = summary(D, S, now)
  const part = (n, of) => (of ? n / of : 0)
  return h(
    'a',
    { class: 'panel climb', href: '#progress' },
    h('div', { class: 'row spread' },
      h('b', {}, 'Your climb'),
      h('span', { class: 'muted small' }, `${pct(part(sm.words, sm.totalWords))} of the baseline`)),
    h('div', { class: 'meter' },
      h('i', { style: `left:0; width:${part(sm.solid, sm.totalWords) * 100}%; background:#7fbf7a` }),
      h('i', { style: `left:${part(sm.solid, sm.totalWords) * 100}%; width:${part(sm.words - sm.solid, sm.totalWords) * 100}%; background:#e0a84f` })),
    h('div', { class: 'counts' },
      h('span', {}, h('b', {}, sm.words), ` of ${sm.totalWords} words`),
      h('span', {}, h('b', {}, sm.solid), ' solid'),
      h('span', {}, h('b', {}, sm.grammar), ` of ${sm.totalGrammar} patterns`),
      h('span', {}, h('b', {}, S.log.length), ' answers in all')),
  )
}

function onboarding() {
  const file = h('input', { type: 'file', hidden: true, onchange: (e) => importSnapshot(takeFile(e)) })
  const lesson1 = D.items.map((it, i) => [it, i]).filter(([it]) => it.lesson === 1).map(([, i]) => i)
  return h(
    'div',
    { class: 'panel', style: 'border-color: var(--gold)' },
    h('h3', {}, 'Where are you starting?'),
    h('p', {}, `Konda covers ${D.words} words and phrases and ${D.items.length - D.words} grammar patterns: Lattice Lessons 1–4 in one order. Mark what you already know so you start at your own edge.`),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'primary', onclick: () => file.click() }, 'Import a Lattice snapshot or Konda backup…'),
      h('button', { onclick: () => markMany(lesson1, 'Lesson 1') }, `I know tutor Lesson 1 (${lesson1.length} items)`),
      h('button', { onclick: () => (location.hash = 'words') }, 'Pick in the word list'),
    ),
    h('p', { class: 'muted small' }, 'Or just press Start: items you already know can be skipped with K when they come up.'),
    file,
  )
}
async function markMany(idxs, label) {
  const ch = markKnown(D, S, idxs, Date.now())
  await commit(ch)
  toast(`Marked ${ch.met.length} items from ${label} as known. Their reviews are spread over the next few days.`, 4000)
  route()
}
/** The chosen file, with the input cleared so picking the same file again still fires. (No `accept`
 * filter on these inputs: iPhone greys out .json files when one is set.) */
function takeFile(e) {
  const f = e.target.files?.[0]
  e.target.value = ''
  return f
}
async function importSnapshot(f) {
  if (!f) return
  try {
    const snap = JSON.parse(await f.text())
    // A Konda backup picked here: restore it instead of reading it as a Lattice snapshot.
    if (snap?.app === 'Konda') return restoreDump(snap)
    const idxs = fromSnapshot(D, snap).filter((i) => !S.met.has(item(i).id))
    if (!idxs.length) return toast('Nothing new to mark from that snapshot.')
    if (!confirm(`Mark ${idxs.length} items you've answered right in Lattice as known?\n\n${idxs.map((i) => item(i).rom).join(', ')}`)) return
    await markMany(idxs, 'the snapshot')
  } catch (e) {
    toast(`That file couldn't be read: ${e.message}`, 5000)
  }
}

function startSession() {
  Object.assign(sess, { active: true, sinceNew: 99, recent: new Map(), last: null, undo: null, done: { cards: 0, new: 0, grammar: 0, again: 0 } })
  nextStudy()
}
function nextStudy() {
  sess.step = nextStep(D, S, Date.now(), sess)
  sess.revealed = false
  sess.typed = ''
  sess.verdict = null
  if (sess.step.type === 'meet') sess.step.intro = introFor(D, S, sess.step.item)
  sess.autoplayed = false
  renderStudy()
}
function renderStudy() {
  clearInterval(timer)
  hidePop()
  const step = sess.step
  const top = h('div', { class: 'row spread' }, countsBar(), h('div', { class: 'row' }, sess.undo ? h('button', { class: 'ghost small', onclick: undo }, 'Undo', h('kbd', {}, 'Z')) : null, h('button', { class: 'ghost small', onclick: endSession }, 'End session')))
  if (step.type === 'card') return renderCard(top, step.card, step.early)
  if (step.type === 'meet') return item(step.item).k === 'g' ? renderMeetGrammar(top, step.item) : renderMeetWord(top, step.item)
  if (step.type === 'wait') return renderWait(top, step.until)
  return renderDone(step)
}
function endSession() {
  sess.active = false
  study()
  if (sync.pending) {
    sync.pending = false
    void syncNow()
  } else queueSync(500)
}
const autoplay = (text) => {
  if (S.settings.autoplay && !sess.autoplayed) {
    sess.autoplayed = true
    setTimeout(() => say(text), 120)
  }
}

function renderCard(top, card, early) {
  const i = idxOf(card.item)
  const it = item(i)
  const rec = card.dir === 'r'
  const now = Date.now()
  const pv = preview(card, now, { retention: S.settings.retention, dayHour: S.settings.dayHour })
  const ex = exampleFor(i)
  const input = rec ? null : h('input', { placeholder: 'Type it (optional), or say it out loud', autocomplete: 'off', spellcheck: 'false', value: sess.typed, oninput: (e) => (sess.typed = e.target.value) })
  const front = rec
    ? [showTe() ? h('div', { class: 'big-te', lang: 'te' }, it.te) : null, showRom() ? h('div', { class: 'big-rom' }, it.rom) : null, h('div', {}, speakBtn(it.te))]
    : [h('div', { class: 'big-en' }, it.en), h('div', { class: 'muted small' }, it.pos, it.topic ? ` · ${it.topic}` : ''), sess.revealed ? null : h('div', { class: 'typed' }, input)]
  const answer = sess.revealed
    ? h(
        'div',
        { class: 'answer' },
        rec ? h('div', { class: 'big-en' }, it.en) : h('div', { class: 'row' }, showTe() ? h('span', { class: 'big-te', lang: 'te' }, it.te) : null, h('span', { class: 'big-rom' }, it.rom), speakBtn(it.te)),
        !rec && sess.verdict ? h('div', { class: `verdict ${sess.verdict}` }, { exact: `✓ ${sess.typed}`, close: `≈ ${sess.typed}: nearly (check the spelling)`, wrong: `✗ you typed ${sess.typed}` }[sess.verdict]) : null,
        noteEl(it),
        rec ? h('div', { class: 'muted small' }, it.pos, it.topic ? ` · ${it.topic}` : '') : null,
        h('div', { class: 'row' }, editBtn(i, renderStudy)),
        formsEl(it),
        ex >= 0 ? h('div', { class: 'extra' }, sentenceEl(ex, { target: i, small: true }), h('div', { class: 'en-line dim' }, D.sentences[ex].e)) : null,
      )
    : null
  const grades = sess.revealed
    ? h(
        'div',
        { class: 'grades' },
        [
          [AGAIN, 'Again', 'g1'],
          [HARD, 'Hard', 'g2'],
          [GOOD, 'Good', 'g3'],
          [EASY, 'Easy', 'g4'],
        ].map(([g, label, cls]) => h('button', { class: cls, onclick: () => answerCard(card, g) }, h('span', {}, label, h('kbd', {}, g)), h('small', {}, pv[g]))),
      )
    : h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: reveal }, 'Show answer', h('kbd', {}, 'Space')))
  mount(
    top,
    h(
      'div',
      { class: 'stage' },
      h(
        'div',
        { class: 'card' },
        h('div', { class: 'kind' }, rec ? 'Telugu → English' : 'English → Telugu', card.state === 'new' ? h('span', { class: 'badge new', style: 'margin-left:8px' }, 'first time this way') : null, early ? h('span', { class: 'badge', style: 'margin-left:8px' }, 'a little early') : null),
        front,
        answer,
        grades,
      ),
    ),
  )
  if (rec) autoplay(it.te)
  else if (sess.revealed) autoplay(it.te)
  if (input && !sess.revealed) setTimeout(() => input.focus(), 0)
  function reveal() {
    if (!rec && sess.typed.trim()) sess.verdict = compareRom(sess.typed, it.rom)
    sess.revealed = true
    sess.autoplayed = rec
    renderStudy()
  }
  keyHandler = (e, typing) => {
    if (!sess.revealed && (e.key === ' ' || e.key === 'Enter')) {
      if (typing && e.key !== 'Enter') return
      e.preventDefault()
      reveal()
    } else if (sess.revealed && ['1', '2', '3', '4'].includes(e.key)) answerCard(card, Number(e.key))
    else if (sess.revealed && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault()
      answerCard(card, sess.verdict === 'wrong' ? AGAIN : GOOD)
    } else if (!typing && e.key.toLowerCase() === 'r') say(it.te)
    else if (!typing && e.key.toLowerCase() === 'z') undo()
  }
}
async function answerCard(card, g) {
  const now = Date.now()
  const ch = grade(S, card, g, now)
  await commit(ch, true)
  sess.sinceNew++
  sess.recent.set(card.item, now)
  sess.last = card.id
  sess.done.cards++
  if (g === AGAIN) sess.done.again++
  nextStudy()
}

function renderMeetWord(top, i) {
  const it = item(i)
  const intro = sess.step.intro
  const c = counts()
  const known = metSet(D, S)
  const main = intro.main
  const s = main >= 0 ? D.sentences[main] : null
  const carriedGrammar = D.via[i].filter((g) => !S.met.has(item(g).id))
  const showAll = sess.revealed || main < 0
  mount(
    top,
    h(
      'div',
      { class: 'stage' },
      h(
        'div',
        { class: 'card' },
        h('div', { class: 'kind' }, h('span', { class: 'badge new' }, it.pos === 'phrase' ? 'new phrase' : 'new word'), ` ${c.newToday + 1} of ${c.budget} today`, carriedGrammar.length ? h('span', { class: 'badge grammar', style: 'margin-left:8px' }, '+ its pattern') : null),
        s
          ? [
              sentenceEl(main, { target: i, known }),
              h('div', { class: 'row' }, speakBtn(s.t, 'Sentence'), sentBadge(main), intro.mainNew ? h('span', { class: 'muted small' }, 'Dotted words are new too: they come up soon.') : null),
              showAll ? h('div', { class: 'en-line' }, s.e) : h('p', { class: 'muted' }, 'Read it (and listen). Guess what the highlighted word means, then reveal.'),
            ]
          : h('p', { class: 'muted' }, it.pos === 'phrase' ? 'A whole phrase: learn it as one piece.' : 'Met on its own first: its sentences come right after.'),
        showAll ? [wordBox(i), carriedGrammar.map(grammarNote)] : null,
        showAll && intro.extra >= 0 ? h('div', { class: 'extra' }, h('div', { class: 'muted small' }, 'Another context'), sentenceEl(intro.extra, { target: i, small: true, known }), h('div', { class: 'row' }, h('span', { class: 'en-line dim' }, D.sentences[intro.extra].e), speakBtn(D.sentences[intro.extra].t, ''))) : null,
        h(
          'div',
          { class: 'actions' },
          showAll ? h('button', { class: 'primary', onclick: gotIt }, 'Got it: start practising', h('kbd', {}, 'Space')) : h('button', { class: 'primary', onclick: show }, 'Show meaning', h('kbd', {}, 'Space')),
          h('button', { onclick: knowIt }, 'I already know this', h('kbd', {}, 'K')),
        ),
      ),
    ),
  )
  autoplay(s ? s.t : it.te)
  function show() {
    sess.revealed = true
    renderStudy()
  }
  async function gotIt() {
    const ch = meet(D, S, i, Date.now(), 'meet')
    if (main >= 0) ch.met[0].sent = D.keys[main]
    await commit(ch, true)
    sess.sinceNew = 0
    sess.done.new++
    sess.done.grammar += carriedGrammar.length
    nextStudy()
  }
  async function knowIt() {
    await commit(meet(D, S, i, Date.now(), 'known'), true)
    nextStudy()
  }
  keyHandler = (e, typing) => {
    if (typing) return
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      showAll ? gotIt() : show()
    } else if (e.key.toLowerCase() === 'k') knowIt()
    else if (e.key.toLowerCase() === 'r') say(s ? s.t : it.te)
    else if (e.key.toLowerCase() === 'z') undo()
  }
}

const cellsLine = (it) => {
  const labels = Object.values(it.cells ?? {}).filter((l) => l !== it.rom)
  return labels.length ? h('div', { class: 'muted small' }, labels.join(' · ')) : null
}
function grammarExamples(g, exclude, n = 3) {
  const known = metSet(D, S)
  known.add(g)
  const out = []
  const wordsOf = (si) => D.sentences[si].w.filter((x) => item(x).k === 'w').join(',')
  const shapes = new Set(exclude >= 0 ? [wordsOf(exclude)] : [])
  for (const si of D.inSent[g]) {
    const s = D.sentences[si]
    if (si === exclude || !s.w.every((x) => known.has(x)) || s.k.length < 2) continue
    const shape = wordsOf(si)
    if (shapes.has(shape)) continue
    shapes.add(shape)
    out.push(si)
    if (out.length >= n) break
  }
  return out
}
function renderMeetGrammar(top, g) {
  const it = item(g)
  const intro = sess.step.intro
  const main = intro.main
  const known = metSet(D, S)
  const examples = grammarExamples(g, main)
  mount(
    top,
    h(
      'div',
      { class: 'stage' },
      h(
        'div',
        { class: 'card' },
        h('div', { class: 'kind' }, h('span', { class: 'badge grammar' }, 'new pattern'), ' ', it.rom),
        main >= 0 ? [sentenceEl(main, { gram: g, known }), h('div', { class: 'row' }, speakBtn(D.sentences[main].t, 'Sentence'), sentBadge(main))] : null,
        sess.revealed || main < 0
          ? [
              main >= 0 ? h('div', { class: 'en-line' }, D.sentences[main].e) : null,
              grammarNote(g),
              cellsLine(it),
              examples.length ? h('div', { class: 'extra' }, h('div', { class: 'muted small' }, 'More like it'), h('div', { class: 'examples' }, examples.map((si) => h('div', {}, sentenceEl(si, { gram: g, small: true }), h('div', { class: 'row' }, h('span', { class: 'en-line dim' }, D.sentences[si].e), speakBtn(D.sentences[si].t, '')))))) : null,
              h('p', { class: 'muted small' }, 'No drill for patterns: you will meet this in sentences from now on, and in Read & listen.'),
            ]
          : h('p', { class: 'muted' }, 'Every word here is known. What does the highlighted part add? Guess, then reveal.'),
        h('div', { class: 'actions' }, sess.revealed || main < 0 ? h('button', { class: 'primary', onclick: gotIt }, 'Got it', h('kbd', {}, 'Space')) : h('button', { class: 'primary', onclick: show }, 'Show what it means', h('kbd', {}, 'Space'))),
      ),
    ),
  )
  if (main >= 0) autoplay(D.sentences[main].t)
  function show() {
    sess.revealed = true
    renderStudy()
  }
  async function gotIt() {
    const ch = meet(D, S, g, Date.now(), 'meet')
    if (main >= 0) ch.met[0].sent = D.keys[main]
    await commit(ch, true)
    sess.done.grammar++
    nextStudy()
  }
  keyHandler = (e, typing) => {
    if (typing) return
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      sess.revealed || main < 0 ? gotIt() : show()
    } else if (e.key.toLowerCase() === 'z') undo()
  }
}

function renderWait(top, until) {
  const label = h('b', {})
  const tick = () => {
    const s = Math.max(0, Math.round((until - Date.now()) / 1000))
    label.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
    if (s <= 0) nextStudy()
  }
  mount(
    top,
    h(
      'div',
      { class: 'panel' },
      h('h3', {}, 'Letting the newest words settle'),
      h('p', {}, 'Next card in ', label, '. Spacing them out, even by minutes, is what makes them stick.'),
      h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: () => ((sess.step = { type: 'card', card: [...S.cards.values()].filter((c) => c.state === 'learning' || c.state === 'relearning').sort((a, b) => a.due - b.due)[0], early: true }), renderStudy()) }, 'Study it now'), h('button', { onclick: () => (location.hash = 'read') }, 'Read sentences meanwhile')),
    ),
  )
  tick()
  timer = setInterval(tick, 1000)
  keyHandler = (e) => e.key.toLowerCase() === 'z' && undo()
}

function renderDone(step) {
  sess.active = false
  const d = sess.done
  mount(
    h('h1', {}, step.more && step.left === 0 ? 'Done for today' : 'All caught up'),
    h(
      'div',
      { class: 'panel' },
      h('p', {}, `This session: ${plural(d.new, 'new word')}, ${plural(d.grammar, 'pattern')}, ${plural(d.cards, 'card')} answered${d.cards ? ` (${pct(1 - d.again / d.cards)} right first time)` : ''}.`),
      step.braking ? h('p', { class: 'banner warn' }, 'New words were halved today because reviews piled up.') : null,
      !step.more ? h('p', {}, 'You have met every item in Konda. Keep up the reviews and move on to content (see Progress).') : null,
      h('p', { class: 'muted' }, 'Next: read and listen to sentences made only of what you know. It is the best use of extra time now, better than more new words, which would come back as tomorrow\'s reviews.'),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'primary', onclick: () => (location.hash = 'read') }, 'Read & listen', h('kbd', {}, 'R')),
        step.more ? h('button', { onclick: () => ((sess.bonus += 5), startSession()) }, '5 more new words today') : null,
      ),
    ),
  )
  keyHandler = (e, typing) => !typing && e.key.toLowerCase() === 'r' && (location.hash = 'read')
}

// ---------- read & listen ----------
function read() {
  if (rs.list.length && rs.pos < rs.list.length) return renderReadItem()
  if (rs.list.length && rs.pos >= rs.list.length) return renderReadDone()
  const known = metSet(D, S)
  const available = D.sentences.filter((s) => s.w.length && s.w.every((x) => known.has(x))).length
  const metGrammar = D.items.map((it, i) => [it, i]).filter(([it]) => it.k === 'g' && S.met.has(it.id))
  const voices = teluguVoices().length
  const modes = [
    ['read', 'Read', 'Telugu → understand it → check the English'],
    ['listen', 'Listen', 'Hear it first, no text → understand → check'],
    ['say', 'Say', 'English → say it in Telugu out loud → check'],
  ]
  mount(
    h('h1', {}, 'Read & listen'),
    h('p', { class: 'muted' }, `Sentences built only from words and patterns you've met: ${available} so far. Words learned in the last few days, new patterns and your weakest cards come up most. Click any word for its meaning; looking a word up brings its card forward.`),
    h('div', { class: 'panel' }, h('div', { class: 'tabs' }, modes.map(([m, label]) => h('button', { class: rs.mode === m ? 'on' : '', onclick: () => ((rs.mode = m), read()) }, label))), h('p', { class: 'muted small' }, modes.find(([m]) => m === rs.mode)[2]), rs.mode === 'listen' && !voices ? h('div', { class: 'banner warn' }, 'No Telugu voice in this browser. Open Konda in Microsoft Edge for natural Telugu voices (Settings shows which voice is used).') : null,
      h('label', {}, 'Focus', h('select', { onchange: (e) => (rs.focus = e.target.value === 'all' || e.target.value === 'week' ? e.target.value : Number(e.target.value)) }, h('option', { value: 'all', selected: rs.focus === 'all' }, 'Everything I know (weighted to new and weak)'), h('option', { value: 'week', selected: rs.focus === 'week' }, "This week's words"), metGrammar.map(([it, i]) => h('option', { value: i, selected: rs.focus === i }, `Pattern: ${it.rom}`)))),
      h('div', { class: 'actions', style: 'margin-top:14px' }, h('button', { class: 'primary', disabled: available < 3, onclick: startRead }, `Start ${S.settings.readSize}`, h('kbd', {}, 'Enter'))),
    ),
  )
  keyHandler = (e, typing) => {
    if (!typing && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault()
      if (available >= 3) startRead()
    }
  }
}
function startRead() {
  rs.list = readingSet(D, S, Date.now(), { n: S.settings.readSize, focus: rs.focus, mode: rs.mode })
  if (!rs.list.length) return toast('No sentences for that focus yet.')
  rs.pos = 0
  rs.revealed = false
  rs.tally = { 3: 0, 2: 0, 1: 0 }
  rs.played = false
  renderReadItem()
}
function renderReadItem() {
  const si = rs.list[rs.pos]
  const s = D.sentences[si]
  const mode = rs.mode === 'listen' && !teluguVoices().length ? 'read' : rs.mode
  const look = async (w) => {
    if (w < 0) return
    const c = lookedUp(S, item(w).id, Date.now())
    if (c) await commit({ cards: [c] })
  }
  const showTelugu = mode === 'read' || rs.revealed
  const prompt =
    mode === 'say' && !rs.revealed
      ? h('div', { class: 'big-en' }, s.e)
      : mode === 'listen' && !rs.revealed
        ? h('div', { class: 'row' }, h('div', { class: 'big-en muted' }, '🎧 Listen'), speakBtn(s.t, 'Again'))
        : null
  mount(
    h('div', { class: 'row spread' }, h('div', { class: 'counts' }, h('span', {}, `${rs.mode[0].toUpperCase()}${rs.mode.slice(1)} `, h('b', {}, `${rs.pos + 1}/${rs.list.length}`))), h('button', { class: 'ghost small', onclick: () => ((rs.list = []), read()) }, 'Stop')),
    h(
      'div',
      { class: 'stage' },
      h(
        'div',
        { class: 'card' },
        prompt,
        showTelugu ? [sentenceEl(si, { onTok: look }), h('div', { class: 'row' }, speakBtn(s.t, 'Sentence'), sentBadge(si))] : null,
        rs.revealed ? h('div', { class: 'answer' }, mode === 'say' ? null : h('div', { class: 'en-line' }, s.e)) : h('p', { class: 'muted' }, mode === 'say' ? 'Say it out loud in Telugu, then check.' : 'Understand it first, then check.'),
        rs.revealed
          ? h('div', { class: 'grades', style: 'grid-template-columns: repeat(3, 1fr)' }, [
              [1, 'Not yet', 'g1'],
              [2, 'Partly', 'g2'],
              [3, 'Got it', 'g3'],
            ].map(([g, label, cls]) => h('button', { class: cls, onclick: () => gradeRead(g) }, h('span', {}, label, h('kbd', {}, g)))))
          : h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: revealRead }, 'Check', h('kbd', {}, 'Space'))),
      ),
    ),
  )
  if (S.settings.autoplay && !rs.played && (mode === 'listen' || mode === 'read')) {
    rs.played = true
    setTimeout(() => say(s.t), 150)
  }
  keyHandler = (e, typing) => {
    if (typing) return
    if (!rs.revealed && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault()
      revealRead()
    } else if (rs.revealed && ['1', '2', '3'].includes(e.key)) gradeRead(Number(e.key))
    else if (rs.revealed && (e.key === ' ' || e.key === 'Enter')) {
      e.preventDefault()
      gradeRead(3)
    } else if (e.key.toLowerCase() === 'r') say(s.t)
  }
  function revealRead() {
    rs.revealed = true
    if (mode === 'say' && S.settings.autoplay) setTimeout(() => say(s.t), 100)
    renderReadItem()
  }
}
async function gradeRead(g) {
  const si = rs.list[rs.pos]
  const id = D.keys[si]
  const prev = S.sents.get(id) ?? { id, n: 0, ok: 0, part: 0, miss: 0 }
  const now = Date.now()
  await commit({ sents: [{ ...prev, n: prev.n + 1, last: now, ok: prev.ok + (g === 3), part: prev.part + (g === 2), miss: prev.miss + (g === 1), mode: rs.mode }] })
  rs.tally[g]++
  rs.pos++
  rs.revealed = false
  rs.played = false
  read()
}
function renderReadDone() {
  const t = rs.tally
  const n = t[1] + t[2] + t[3]
  mount(
    h('h1', {}, 'Set done'),
    h(
      'div',
      { class: 'panel' },
      h('p', {}, `${t[3]} got it · ${t[2]} partly · ${t[1]} not yet (${pct(n ? t[3] / n : 0)} fully understood).`),
      h('p', { class: 'muted' }, t[3] / Math.max(1, n) < 0.6 ? 'Lots of misses: slow down on new words for a day and do more of these.' : 'Good: this is comprehensible input. More sets are the best extra practice you can do.'),
      h('div', { class: 'actions' }, h('button', { class: 'primary', onclick: startRead }, `Another ${S.settings.readSize}`, h('kbd', {}, 'Enter')), h('button', { onclick: () => ((rs.list = []), read()) }, 'Change mode')),
    ),
  )
  keyHandler = (e, typing) => !typing && e.key === 'Enter' && startRead()
}

// ---------- words ----------
function wordStatus(it) {
  const c = S.cards.get(`${it.id}|r`)
  const p = S.cards.get(`${it.id}|p`)
  if (!S.met.has(it.id)) return { cls: 'st-new', text: it.via ? 'comes with its word' : 'not met yet', sort: 0 }
  if (it.k === 'g') return { cls: 'st-review', text: 'met', sort: 1 }
  if (!c) return { cls: 'st-new', text: 'met', sort: 1 }
  if (c.state !== 'review') return { cls: 'st-learning', text: 'learning today', sort: 2 }
  const R = recallNow(c, Date.now())
  const weak = R < 0.8 || c.lapses >= 2
  return { cls: weak ? 'st-weak' : 'st-review', text: `next ${inDays(c.due)} · recall ${pct(R)}${p ? '' : ' · E→T not started'}`, sort: weak ? 3 : 4, weak }
}
function words() {
  const q = ui.wordSearch.toLowerCase()
  const rows = []
  D.items.forEach((it, i) => {
    if (it.k !== 'w') return
    const st = wordStatus(it)
    const f = ui.wordFilter
    if (f === 'met' && !S.met.has(it.id)) return
    if (f === 'next' && S.met.has(it.id)) return
    if (f === 'weak' && !st.weak) return
    if (q && !`${it.rom} ${it.en} ${it.te}`.toLowerCase().includes(q)) return
    rows.push(
      h('tr', { class: 'click', onclick: () => ((ui.open = ui.open === i ? null : i), words()) }, h('td', { class: 'muted' }, i + 1), h('td', {}, h('span', { class: 'te' }, it.te), ' ', it.rom), h('td', {}, it.en), h('td', { class: st.cls }, st.text)),
      ui.open === i ? h('tr', { class: 'detail' }, h('td', { colspan: 4 }, wordDetail(i))) : null,
    )
  })
  const upto = h('input', { type: 'number', min: 1, max: D.items.length, placeholder: '#', style: 'width:90px' })
  mount(
    h('h1', {}, 'Words'),
    h('p', { class: 'muted' }, `${D.words} words and phrases in learning order (the number is the position in the order). Click a word for its sentences.`),
    h(
      'div',
      { class: 'row spread' },
      h('div', { class: 'tabs' }, [['all', 'All'], ['met', 'Met'], ['weak', 'Weak'], ['next', 'Not met yet']].map(([f, label]) => h('button', { class: ui.wordFilter === f ? 'on' : '', onclick: () => ((ui.wordFilter = f), words()) }, label))),
      h('input', { placeholder: 'Search', value: ui.wordSearch, oninput: (e) => ((ui.wordSearch = e.target.value), clearTimeout(words.t), (words.t = setTimeout(() => (words(), view.querySelector('input[placeholder=Search]')?.focus()), 250))) }),
    ),
    h('div', { class: 'row small muted', style: 'margin:10px 0' }, 'Already know the start of the list? Mark everything up to #', upto, h('button', { onclick: () => markUpTo(Number(upto.value)) }, 'as known')),
    h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'Word'), h('th', {}, 'Meaning'), h('th', {}, 'Status'))), h('tbody', {}, rows)),
  )
}
async function markUpTo(n) {
  if (!n || n < 1) return toast('Enter a number from the list.')
  const idxs = D.items.map((_, i) => i).filter((i) => i < n && !S.met.has(item(i).id))
  if (!idxs.length) return toast('Everything up to there is already met.')
  if (!confirm(`Mark ${idxs.length} items (words and the patterns between them) up to #${n} as known?`)) return
  await markMany(idxs, `#1–${n}`)
}
function wordDetail(i) {
  const it = item(i)
  const known = metSet(D, S)
  const sents = [...D.inSent[i]].sort((a, b) => Number(D.sentences[b].w.every((x) => known.has(x))) - Number(D.sentences[a].w.every((x) => known.has(x)))).slice(0, 6)
  const met = S.met.has(it.id)
  return h(
    'div',
    { style: 'display:grid; gap:10px; padding:6px 0' },
    wordBox(i),
    D.via[i].map(grammarNote),
    sents.map((si) => h('div', {}, sentenceEl(si, { target: i, known, small: true }), h('div', { class: 'en-line dim' }, D.sentences[si].e))),
    h(
      'div',
      { class: 'actions' },
      !met ? h('button', { onclick: async (e) => (e.stopPropagation(), await commit(markKnown(D, S, [i, ...D.via[i]], Date.now())), words()) }, 'I already know this') : null,
      met ? h('button', { onclick: async (e) => (e.stopPropagation(), confirm(`Forget ${it.rom}? It goes back to "not met" and its cards are removed.`) && (await commit({ deleteMet: [it.id], deleteCards: [`${it.id}|r`, `${it.id}|p`] }), words())) }, 'Forget (meet it again)') : null,
    ),
  )
}

// ---------- grammar ----------
function grammar() {
  const known = metSet(D, S)
  const list = D.items.map((it, i) => [it, i]).filter(([it]) => it.k === 'g')
  mount(
    h('h1', {}, 'Grammar patterns'),
    h('p', { class: 'muted' }, `${list.filter(([it]) => S.met.has(it.id)).length} of ${list.length} met. Patterns are never drilled on their own: each is met in a sentence where it's the only new thing, then keeps coming back in Read & listen.`),
    list.map(([it, g]) => {
      const met = S.met.has(it.id)
      const open = ui.open === `g${g}`
      const ex = open ? grammarExamples(g, -1, 4) : []
      return h(
        'div',
        { class: `gitem ${met ? '' : 'unmet'}` },
        h('div', { class: 'row spread click', style: 'cursor:pointer', onclick: () => ((ui.open = open ? null : `g${g}`), grammar()) }, h('div', {}, h('b', {}, it.rom), h('span', { class: 'muted small' }, `  ${it.rule}`)), h('span', { class: met ? 'st-review small' : 'st-new small' }, met ? 'met' : it.via ? `comes with ${item(idxOf(it.via)).rom}` : 'not yet')),
        open
          ? h(
              'div',
              { style: 'margin-top:10px; display:grid; gap:10px' },
              h('p', {}, it.note),
              cellsLine(it),
              ex.length ? ex.map((si) => h('div', {}, sentenceEl(si, { gram: g, small: true, known }), h('div', { class: 'en-line dim' }, D.sentences[si].e))) : h('p', { class: 'muted small' }, 'Example sentences appear once you know their words.'),
              met ? h('div', {}, h('button', { onclick: () => ((rs.focus = g), (rs.list = []), (location.hash = 'read')) }, 'Practise sentences with this pattern')) : null,
            )
          : null,
      )
    }),
  )
}

// ---------- progress ----------
function hill(frac, gFrac) {
  const W = 760
  const H = 240
  const x0 = 30
  const x1 = W - 40
  const yb = H - 24
  const top = 58
  const y = (f) => yb - (yb - top) * (1 - Math.pow(1 - f, 1.7))
  const pts = Array.from({ length: 61 }, (_, k) => k / 60)
  const line = pts.map((f) => `${x0 + f * (x1 - x0)},${y(f)}`).join(' L')
  const done = pts.filter((f) => f <= frac).concat([frac])
  const area = `M${x0},${yb} L${done.map((f) => `${x0 + f * (x1 - x0)},${y(f)}`).join(' L')} L${x0 + frac * (x1 - x0)},${yb}Z`
  const mx = x0 + frac * (x1 - x0)
  const marks = [
    [60 / D.words, 'Lessons 1–2'],
    [150 / D.words, 'survival talk'],
    [300 / D.words, 'everyday basics'],
  ]
  return svg(
    'svg',
    { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Hill: ${pct(frac)} of the baseline words met` },
    svg('path', { d: `M${x0},${yb} L${line} L${x1},${yb}Z`, fill: '#2a2219' }),
    svg('path', { d: area, fill: '#e0a84f33' }),
    svg('path', { d: `M${line}`, fill: 'none', stroke: '#6b5a40', 'stroke-width': 2 }),
    svg('path', { d: `M${x0},${y(0)} L${done.map((f) => `${x0 + f * (x1 - x0)},${y(f)}`).join(' L')}`, fill: 'none', stroke: '#e0a84f', 'stroke-width': 4, 'stroke-linecap': 'round' }),
    marks.map(([f, label]) => [svg('line', { x1: x0 + f * (x1 - x0), x2: x0 + f * (x1 - x0), y1: y(f), y2: yb, stroke: '#4a3f30', 'stroke-dasharray': '3 4' }), svg('text', { x: x0 + f * (x1 - x0) + 4, y: yb - 6 }, label)]),
    svg('path', { d: `M${x1},${y(1)} L${x1},${y(1) - 26} L${x1 + 18},${y(1) - 20} L${x1},${y(1) - 14}`, fill: '#7fbf7a', stroke: '#7fbf7a' }),
    svg('text', { x: x1 - 120, y: y(1) - 30 }, 'baseline: ready for content'),
    svg('circle', { cx: mx, cy: y(frac), r: 8, fill: '#f3cf8b', stroke: '#16130f', 'stroke-width': 3 }),
    svg('text', { x: Math.min(mx + 12, W - 150), y: y(frac) + 22, style: 'fill:#f3cf8b;font-size:13px' }, `you: ${pct(frac)} of words · ${pct(gFrac)} of patterns`),
  )
}
function bars(values, { color = '#e0a84f', target = null, labels = [], height = 130 } = {}) {
  const W = 760
  const H = height
  const max = Math.max(1, target ?? 0, ...values) * 1.1
  const bw = (W - 40) / values.length
  return svg(
    'svg',
    { class: 'chart', viewBox: `0 0 ${W} ${H + 18}` },
    values.map((v, k) => svg('rect', { x: 30 + k * bw + 1, y: H - (v / max) * H, width: Math.max(1, bw - 3), height: (v / max) * H, fill: color, rx: 2 }, svg('title', {}, `${labels[k] ?? ''}: ${v}`))),
    target ? [svg('line', { x1: 30, x2: W - 10, y1: H - (target / max) * H, y2: H - (target / max) * H, stroke: '#7fbf7a', 'stroke-dasharray': '5 4' }), svg('text', { x: W - 60, y: H - (target / max) * H - 4 }, `target ${target}`)] : null,
    svg('text', { x: 0, y: 10 }, Math.round(max / 1.1)),
    svg('text', { x: 30, y: H + 14 }, labels[0] ?? ''),
    svg('text', { x: W - 70, y: H + 14 }, labels[labels.length - 1] ?? ''),
  )
}
function progress() {
  const now = Date.now()
  const sm = summary(D, S, now)
  const hist = history(D, S, now, 30)
  const fc = forecast(S, now, 14)
  const cov = coverage(D, S, now)
  const last7 = hist.slice(-7)
  const pace = last7.reduce((a, r) => a + r.newWords, 0) / 7
  const left = sm.totalWords - sm.words
  const daysAt = (r) => (r > 0 ? Math.ceil(left / r) : Infinity)
  const finish = (r) => (r > 0 ? new Date(addDays(now, daysAt(r))).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '—')
  const recallMsg =
    sm.recall == null
      ? 'Recall shows up after your first reviews.'
      : sm.recall < 0.8
        ? 'Below 80%: new words are coming faster than they settle. Drop to 15 a day for a few days, or take a reviews-only day, and do more reading.'
        : sm.recall > 0.94
          ? 'Above 94%: there is room to go faster if you have the time.'
          : 'In the healthy range (80–94%) for this pace.'
  const meter = (parts) => h('div', { class: 'meter' }, parts.map(([from, to, color]) => h('i', { style: `left:${from * 100}%; width:${Math.max(0, to - from) * 100}%; background:${color}` })))
  mount(
    h('h1', {}, 'Progress'),
    h('div', { class: 'hill-wrap' }, hill(sm.words / sm.totalWords, sm.grammar / sm.totalGrammar)),
    h(
      'div',
      { class: 'grid', style: 'margin-top:14px' },
      h('div', { class: 'stat' }, h('b', {}, `${sm.words}`), h('span', {}, `of ${sm.totalWords} words met`)),
      h('div', { class: 'stat' }, h('b', {}, `${sm.solid}`), h('span', {}, 'solid (a week+ and recalled)')),
      h('div', { class: 'stat' }, h('b', {}, `${sm.grammar}`), h('span', {}, `of ${sm.totalGrammar} patterns met`)),
      h('div', { class: 'stat' }, h('b', {}, sm.recall == null ? '—' : pct(sm.recall)), h('span', {}, `recall on reviews, 7 days (${sm.tested})`)),
      h('div', { class: 'stat' }, h('b', {}, pace.toFixed(1)), h('span', {}, 'new words a day, last 7 days')),
    ),
    h('div', { class: 'panel' }, h('h3', {}, 'Recall'), h('p', {}, recallMsg), h('h3', {}, 'Pace'), h('p', {}, left ? `${left} words to go: at ${S.settings.newPerDay} a day you're at the top by ${finish(S.settings.newPerDay)}${pace ? `; at your last-7-day pace, ${finish(pace)}` : ''}.` : 'Every baseline word met.')),
    cov
      ? h(
          'div',
          { class: 'panel' },
          h('h3', {}, `Your target video: ${cov.title}`),
          meter([
            [0, cov.free, '#5d5446'],
            [cov.free, cov.solid, '#7fbf7a'],
            [cov.solid, cov.met, '#e0a84f'],
            [cov.met, cov.baseline, '#3a3127'],
          ]),
          h('div', { class: 'legend' }, h('span', {}, h('i', { style: 'background:#5d5446' }), `loanwords, names, numbers ${pct(cov.free)}`), h('span', {}, h('i', { style: 'background:#7fbf7a' }), `solid ${pct(cov.solid)}`), h('span', {}, h('i', { style: 'background:#e0a84f' }), `met ${pct(cov.met)}`), h('span', {}, h('i', { style: 'background:#3a3127' }), `all of Konda ${pct(cov.baseline)}`)),
          h('p', { class: 'muted small' }, "Share of the video's words you'd recognise. It's news-register Telugu, so the baseline alone tops out near 55%. The bridge to content is pre-learning a video's own 150–300 most frequent words (that gets it to 80–90%), then watching related videos with Telugu subtitles."),
        )
      : null,
    h('h2', {}, 'New words a day (30 days)'),
    bars(hist.map((r) => r.newWords), { target: S.settings.newPerDay, labels: hist.map((r) => r.day.slice(5)) }),
    h('h2', {}, 'Cards answered a day (30 days)'),
    bars(hist.map((r) => r.reviews), { color: '#7fb0d8', labels: hist.map((r) => r.day.slice(5)) }),
    h('h2', {}, 'Reviews coming up (14 days)'),
    bars(fc, { color: '#b99ae0', labels: fc.map((_, k) => (k === 0 ? 'today' : `+${k}d`)), height: 100 }),
  )
}

// ---------- settings ----------
function settings() {
  const s = { ...S.settings }
  const num = (key, label, min, max, step = 1, hint = '') => h('label', {}, label, h('input', { type: 'number', min, max, step, value: s[key], onchange: (e) => save({ [key]: Number(e.target.value) }) }), hint ? h('span', { class: 'small' }, hint) : null)
  const sel = (key, label, options, hint = '') => h('label', {}, label, h('select', { onchange: (e) => save({ [key]: e.target.value === 'true' ? true : e.target.value === 'false' ? false : e.target.value }) }, options.map(([v, t]) => h('option', { value: String(v), selected: String(s[key]) === String(v) }, t))), hint ? h('span', { class: 'small' }, hint) : null)
  const voiceHint = h('p', { class: 'muted small', role: 'status' })
  const voiceSel = h('select', { id: 'voice', onchange: (e) => {
    stop()
    save({ voice: e.target.value })
    describeVoice()
  } })
  const testVoice = h('button', { onclick: () => say('నమస్కారం, మీరు ఎలా ఉన్నారు?') || toast('No Telugu voice available.') }, 'Test voice')
  function describeVoice() {
    const v = selectedVoice(S.settings.voice)
    const unavailable = S.settings.voice && v?.name !== S.settings.voice
    voiceHint.textContent = v
      ? `${unavailable ? 'Saved voice unavailable. Using ' : 'Using '}${v.name}. ${teluguVoices().length === 1 ? 'Only one Telugu voice is available in this browser.' : ''}`
      : 'No Telugu voices detected. Try Microsoft Edge, then refresh voices.'
  }
  refresh()
  unsubscribeVoices = onVoices((vs) => {
    voiceSel.replaceChildren(h('option', { value: '' }, 'Best available'), ...vs.map((v) => {
      const label = voiceLabel(v)
      const duplicate = vs.some((other) => other !== v && voiceLabel(other) === label)
      return h('option', { value: v.name, selected: v.name === S.settings.voice }, duplicate ? v.name : label)
    }))
    voiceSel.disabled = testVoice.disabled = !vs.length
    describeVoice()
  })
  const backup = h('input', { type: 'file', hidden: true, onchange: (e) => restore(takeFile(e)) })
  const snap = h('input', { type: 'file', hidden: true, onchange: (e) => importSnapshot(takeFile(e)) })
  async function save(patch) {
    await commit({ settings: { ...S.settings, ...patch } })
    toast('Saved')
  }
  mount(
    h('h1', {}, 'Settings'),
    h('h2', {}, 'Study pace'),
    h(
      'div',
      { class: 'panel settings-grid' },
      num('newPerDay', 'New words a day', 0, 60, 1, 'Patterns don\'t count. 20 a day ≈ the whole baseline in under 4 weeks.'),
      num('brake', 'Daily review threshold', 50, 1000, 10, 'Above this many reviews, new words are halved.'),
      num('retention', 'Target recall (0.80–0.95)', 0.8, 0.95, 0.01, 'Higher = more reviews.'),
      num('dayHour', 'New day starts at (hour)', 0, 12, 1),
      sel('production', 'English → Telugu cards start', [['review', 'After first successful review'], ['graduate', 'After the short steps'], ['meet', 'When the word is met']], 'Recommended: after the first successful review.'),
      num('readSize', 'Sentences per Read & listen set', 5, 50, 1),
    ),
    h('h2', {}, 'Reading and audio'),
    h(
      'div',
      { class: 'panel settings-grid' },
      sel('script', 'Show Telugu as', [['both', 'Script and romanization'], ['te', 'Script only'], ['rom', 'Romanization only']], 'Script only is the goal: transcripts and subtitles are in script.'),
      sel('autoplay', 'Play audio automatically', [['true', 'Yes'], ['false', 'No']]),
      num('rate', 'Speech rate', 0.5, 1.3, 0.05),
      h('div', { class: 'voice-picker' },
        h('div', { class: 'row' },
          h('label', {}, 'Telugu voice', voiceSel),
          testVoice,
          h('button', { onclick: refresh }, 'Refresh voices')),
        voiceHint),
    ),
    h(
      'div',
      { class: 'panel' },
      h('h3', {}, 'Your data'),
      h('p', { class: 'muted' }, gd.isSignedIn() || gd.wasConnected()
        ? 'Saved in this browser and synced with Google Drive (Lattice/Konda/konda-progress.json), so every device signed in to the same Google account has the same progress. Konda can only see files it made in your Drive.'
        : `Saved only in this browser (${location.host}). Connect Google Drive to keep it safe and share it between your phone and computer.`),
      h(
        'div',
        { class: 'actions' },
        gd.isSignedIn()
          ? [h('button', { class: 'primary', onclick: async () => (await syncNow(), toast(sync.state === 'ok' ? 'Synced' : `Sync failed: ${sync.msg}`, 4000), settings()) }, 'Sync now'), h('button', { onclick: () => (gd.signOut(), settings()) }, 'Disconnect Google Drive')]
          : h('button', { class: 'primary', onclick: connectDrive }, gd.wasConnected() ? 'Reconnect Google Drive' : 'Connect Google Drive'),
      ),
      h('p', { class: 'muted small' }, sync.at ? `Last synced ${new Date(sync.at).toLocaleString()}.` : '', sync.msg ? ` ${sync.msg}` : ''),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'primary', onclick: exportBackup }, 'Export backup (.json)'),
        h('button', { onclick: () => backup.click() }, 'Restore a backup…'),
        h('button', { onclick: () => snap.click() }, 'Import a Lattice snapshot…'),
        h('button', { onclick: resetAll }, 'Reset everything'),
      ),
      backup,
      snap,
      h('p', { class: 'muted small' }, `Content: ${D.words} words, ${D.items.length - D.words} patterns, ${D.sentences.length} sentences (built ${new Date(D.builtAt).toLocaleDateString()} from ${D.source}).`),
    ),
  )
}
async function exportBackup() {
  const dump = await db.exportAll()
  const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(dump)], { type: 'application/json' })), download: `konda-backup-${new Date().toISOString().slice(0, 10)}.json` })
  a.click()
  URL.revokeObjectURL(a.href)
}
async function restore(f) {
  if (!f) return
  let dump
  try {
    dump = JSON.parse(await f.text())
  } catch (e) {
    return toast(`Couldn't restore: that file isn't readable JSON (${e.message})`, 5000)
  }
  return restoreDump(dump)
}
async function restoreDump(dump) {
  try {
    if (dump?.app !== 'Konda') throw new Error('not a Konda backup')
    if (!confirm(`Add the progress in this backup (from ${dump.exportedAt}) to what's here? Anything newer here is kept.`)) return
    const here = await db.exportAll()
    await db.replaceAll(mergeDumps(here, { ...dump, epoch: here.epoch ?? 0 }))
    await boot()
    toast('Backup restored')
    queueSync(500)
  } catch (e) {
    toast(`Couldn't restore: ${e.message}`, 5000)
  }
}
async function resetAll() {
  if (!confirm(`Delete all progress in Konda${gd.isSignedIn() || gd.wasConnected() ? ', here and in Google Drive' : ''}? (Export a backup first if you might want it.)`)) return
  if (!confirm('Really delete everything?')) return
  await db.replaceAll({ met: [], cards: [], sents: [], log: [], settings: S.settings, epoch: Date.now(), dead: {} })
  await boot()
  toast('Reset')
  queueSync(500)
}

// ---------- boot ----------
async function boot({ quiet = false } = {}) {
  if (!D) {
    const res = await fetch('data/konda.json')
    if (!res.ok) throw new Error(`data/konda.json: ${res.status}`)
    D = indexData(await res.json())
    D.keys.forEach((k, si) => keyToSent.has(k) || keyToSent.set(k, si))
  }
  const saved = await loadSaved()
  S = emptyState(saved.settings)
  for (const m of saved.met) S.met.set(m.id, m)
  for (const c of saved.cards) S.cards.set(c.id, c)
  for (const s of saved.sents) S.sents.set(s.id, s)
  S.log = saved.log.sort((a, b) => a.t - b.t)
  S.edits = new Map((saved.edits ?? []).map((x) => [x.id, x]))
  applyEdits()
  if (quiet) return
  sess.active = false
  rs.list = []
  route()
}
window.addEventListener('hashchange', route)
document.querySelector('header .bar')?.append(h('a', { id: 'sync', class: 'sync', href: '#settings' }))
gd.onAuth(renderSync)
renderSync()
// Coming back: pick up the other device's work. Leaving: save this one's now.
document.addEventListener('visibilitychange', () => void syncNow())
setInterval(() => document.visibilityState === 'visible' && gd.isSignedIn() && !sync.running && void syncNow(), 5 * 60_000)
// Never leave the page stuck on "Loading…": say what went wrong, or what's probably holding it up.
const startFailed = (title, ...lines) =>
  view.replaceChildren(
    h('div', { class: 'panel' }, h('h3', {}, title), lines.map((l) => h('p', {}, l)), h('p', { class: 'muted small' }, 'Your progress is safe: it\'s still saved in this browser and in Google Drive.'), h('button', { class: 'primary', onclick: () => location.reload() }, 'Reload')),
  )
/** Opening the saved progress only hangs when another copy of Konda holds it: say so after 8 s. */
async function loadSaved() {
  const stuck = setTimeout(() => startFailed(
    'Konda is waiting for another copy of itself',
    'Another Konda tab or window in this browser, opened before the last update, is holding its saved progress, so this one can\'t open it yet.',
    'Close every other Konda tab and window in this browser (check all its windows, and any installed Konda app window), or quit the browser completely and reopen it. Then reload.',
  ), 8000)
  try {
    return await db.load()
  } finally {
    clearTimeout(stuck)
  }
}
boot()
  .catch((err) => {
    console.error(err)
    startFailed('Konda couldn\'t start', String(err?.message ?? err), 'Close any other Konda tabs or windows, then reload.')
  })
  .then(() => void syncNow())
  .then(() => db.persist())
  .catch((e) => mount(h('div', { class: 'banner warn' }, `Konda couldn't start: ${e.message}. Run "npm start" in the konda folder and open http://localhost:5183.`)))
