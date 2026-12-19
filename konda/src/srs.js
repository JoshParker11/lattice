// Spaced repetition: FSRS-4.5 (Ye, Su & Cao 2022; default parameters) with Anki-style same-day learning
// steps. Pure functions: a card in, an updated card (and a log entry) out.

export const W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755]
const DECAY = -0.5
const FACTOR = 19 / 81
export const MIN = 60_000
export const DAY = 86_400_000
export const AGAIN = 1
export const HARD = 2
export const GOOD = 3
export const EASY = 4

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
export const retrievability = (days, S) => Math.pow(1 + (FACTOR * Math.max(0, days)) / S, DECAY)
export const intervalDays = (S, r) => (S / FACTOR) * (Math.pow(r, 1 / DECAY) - 1)
export const initS = (g) => W[g - 1]
export const initD = (g) => clamp(W[4] - (g - 3) * W[5], 1, 10)
export const nextD = (D, g) => clamp(W[7] * initD(GOOD) + (1 - W[7]) * (D - W[6] * (g - 3)), 1, 10)
export const recallS = (D, S, R, g) =>
  S * (1 + Math.exp(W[8]) * (11 - D) * Math.pow(S, -W[9]) * (Math.exp(W[10] * (1 - R)) - 1) * (g === HARD ? W[15] : 1) * (g === EASY ? W[16] : 1))
export const forgetS = (D, S, R) => Math.min(S, W[11] * Math.pow(D, -W[12]) * (Math.pow(S + 1, W[13]) - 1) * Math.exp(W[14] * (1 - R)))

/** Start of the study day containing `ms` (days roll over at `hour`, local time). */
export function dayStart(ms, hour = 4) {
  const d = new Date(ms)
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour)
  if (s.getTime() > ms) s.setDate(s.getDate() - 1)
  return s.getTime()
}
export function addDays(ms, n) {
  const d = new Date(ms)
  d.setDate(d.getDate() + n)
  return d.getTime()
}
export const dayKey = (ms, hour = 4) => {
  const d = new Date(dayStart(ms, hour))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const hash = (s) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return (h >>> 0) / 4294967296
}
/** Spread reviews a little so cards learned together don't stay together (deterministic per card). */
export function fuzz(ivl, seed) {
  if (ivl < 3) return ivl
  const span = Math.max(1, Math.round(ivl * 0.05))
  return ivl - span + Math.floor(hash(seed) * (2 * span + 1))
}

// firstIvl: a word learned today is first reviewed tomorrow (expanding retrieval), whatever FSRS's
// population estimate says; FSRS takes over from the first real review.
export const DEFAULTS = { retention: 0.9, steps: [1, 10], relearn: [10], dayHour: 4, maxIvl: 3650, firstIvl: 1 }

export function newCard(id, item, dir, now) {
  return { id, item, dir, state: 'new', step: 0, due: now, S: 0, D: 0, last: 0, reps: 0, lapses: 0, created: now }
}

function reviewInterval(S, opt, card, g) {
  const raw = Math.round(intervalDays(S, opt.retention))
  return Math.min(opt.maxIvl, Math.max(1, fuzz(raw, `${card.id}:${card.reps}:${g}`)))
}

/** Answer a card. Returns { card, log }. */
export function answer(card, g, now, options = {}) {
  const opt = { ...DEFAULTS, ...options }
  const c = { ...card, reps: card.reps + 1 }
  const log = { t: now, id: card.id, item: card.item, g, from: card.state }
  const toStep = (steps, i) => {
    c.step = i
    c.due = now + steps[i] * MIN
  }
  const graduate = (minIvl = 1, first = false) => {
    const ivl = first && card.state !== 'relearning' ? opt.firstIvl : Math.max(minIvl, reviewInterval(c.S, opt, c, g))
    c.state = 'review'
    c.step = 0
    c.ivl = ivl
    c.due = addDays(dayStart(now, opt.dayHour), ivl)
  }
  if (card.state === 'new') {
    c.S = initS(g)
    c.D = initD(g)
    c.last = now
    if (g === EASY) graduate(2)
    else {
      c.state = 'learning'
      if (g === GOOD) opt.steps.length > 1 ? toStep(opt.steps, 1) : graduate(1, true)
      else {
        toStep(opt.steps, 0)
        if (g === HARD) c.due = now + Math.round(((opt.steps[0] + (opt.steps[1] ?? opt.steps[0] * 2)) / 2) * MIN)
      }
    }
  } else if (card.state === 'learning' || card.state === 'relearning') {
    const steps = card.state === 'learning' ? opt.steps : opt.relearn
    if (g === AGAIN) {
      c.S = Math.min(c.S, initS(AGAIN))
      c.D = nextD(c.D, AGAIN)
      toStep(steps, 0)
    } else if (g === HARD) toStep(steps, card.step)
    else if (g === EASY) {
      c.S = Math.max(c.S, initS(GOOD))
      graduate(2)
    } else if (card.step + 1 < steps.length) toStep(steps, card.step + 1)
    else graduate(1, true)
    c.last = now
  } else {
    const days = Math.max(0, (now - card.last) / DAY)
    const R = retrievability(days, card.S)
    log.R = Math.round(R * 1000) / 1000
    c.last = now
    if (g === AGAIN) {
      c.lapses = card.lapses + 1
      c.S = forgetS(card.D, card.S, R)
      c.D = nextD(card.D, AGAIN)
      c.state = 'relearning'
      toStep(opt.relearn, 0)
    } else {
      c.D = nextD(card.D, g)
      const S = { [HARD]: recallS(card.D, card.S, R, HARD), [GOOD]: recallS(card.D, card.S, R, GOOD), [EASY]: recallS(card.D, card.S, R, EASY) }
      let hard = reviewInterval(S[HARD], opt, card, HARD)
      let good = reviewInterval(S[GOOD], opt, card, GOOD)
      let easy = reviewInterval(S[EASY], opt, card, EASY)
      hard = Math.min(hard, good)
      good = Math.max(good, hard + 1)
      easy = Math.max(easy, good + 1)
      const ivl = { [HARD]: hard, [GOOD]: good, [EASY]: easy }[g]
      c.S = S[g]
      c.state = 'review'
      c.ivl = ivl
      c.due = addDays(dayStart(now, opt.dayHour), ivl)
    }
  }
  log.S = Math.round(c.S * 100) / 100
  log.state = c.state
  log.due = c.due
  return { card: c, log }
}

/** What each grade would do, for the button labels. */
export function preview(card, now, options = {}) {
  const out = {}
  for (const g of [AGAIN, HARD, GOOD, EASY]) {
    const { card: c } = answer(card, g, now, options)
    out[g] = c.state === 'review' ? `${c.ivl}d` : `${Math.max(1, Math.round((c.due - now) / MIN))}m`
  }
  return out
}

/** Current probability of recall (1 for cards not yet in review). */
export const recallNow = (card, now) => (card.state === 'review' ? retrievability((now - card.last) / DAY, card.S) : card.state === 'new' ? 0 : 0.5)
