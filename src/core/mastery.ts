// Mastery is a projection of evidence, never stored as truth. Everything here is a pure
// function of (curriculum, evidence, events, cards, asOf): replaying the same evidence in any
// import order gives the same result.
//
// Levels per skill: unseen → introduced → developing → usable → stable (+ fragile flag).
//   developing: one independent success.
//   usable:     2+ independent successes on different prompts, the latest clear attempt correct,
//               and 75%+ of the last five independent attempts correct.
//   stable:     usable + independent successes ≥24h and ≥7d after introduction, on two different
//               days, one of them a novel prompt (cells).
//   fragile:    was usable, but the latest clear independent attempt failed.

import { heldBack } from './curriculum'
import { formCounts, type FormCounts } from './forms'
import { byTime, isClear, isCorrect, isGateGrade, isIndependent, productionLike } from './evidence'
import { DAY, HOUR, localDate } from './time'
import type { Band, Card, Curriculum, Evidence, Item, LearningEvent, Outcome, Packet, Unit } from './types'

export const LADDER_DAYS = [0, 1, 3, 7, 14, 30]
export type Level = 'unseen' | 'introduced' | 'developing' | 'usable' | 'stable'
export const LEVELS: Level[] = ['unseen', 'introduced', 'developing', 'usable', 'stable']
const rank = (l: Level) => LEVELS.indexOf(l)

interface Trial {
  at: string
  ok: boolean
  promptId: string
  sessionId: string
  novel: boolean
  gate: boolean
}

export interface SkillState {
  level: Level
  trials: number
  correct: number
  lastOutcome: Outcome | null
  firstSuccessAt: string | null
  sessions: number
}

export interface TargetState {
  id: string
  introducedAt: string | null
  rec: SkillState
  prod: SkillState
  transfer: { n: number; correct: number }
  listening: { n: number; correct: number }
  spoken: boolean
  stage: Level
  fragile: boolean
  lastError: Evidence | null
  /** Latest clear independent attempt failed (any skill). */
  unresolved: boolean
  errorTags: Record<string, number>
  recent: Evidence[]
  schedule: { step: number; due: string | null }
  failSessions: string[]
}

/** One gate requirement over a sliding window: the last `window` answers, `need` of them right. */
export interface GateWindow {
  n: number
  correct: number
  window: number
  need: number
  /** The answers in the window, oldest first (true = right). */
  recent: boolean[]
  ok: boolean
  /** Right answers still needed in a row to meet it (0 when met). */
  toGo: number
}

export type GatePart = 'recognition' | 'production' | 'transfer' | 'cells'

export interface GateDetail {
  recognition: GateWindow
  production: GateWindow & { shapes: number; needShapes: number }
  transfer: GateWindow & { planned: boolean }
  cells: { id: string; success: boolean; unresolved: boolean; covered: boolean }[]
  met: boolean
  /** Plain-language steps still needed, most useful first. */
  missing: string[]
  /** The part the first missing step belongs to (for routing to the right practice). */
  nextPart: GatePart | null
}

/** Fewest right answers in a row that would meet a window of `w` needing `k` right. */
function rightToGo(recent: boolean[], w: number, k: number): number {
  for (let extra = 0; extra <= w; extra++) {
    const win = [...recent, ...Array(extra).fill(true)].slice(-w)
    if (win.length >= w && win.filter(Boolean).length >= k) return extra
  }
  return w
}

const windowOf = (es: Evidence[], w: number, k: number): GateWindow => {
  const recent = es.map(isCorrect)
  const toGo = rightToGo(recent, w, k)
  return { n: es.length, correct: recent.filter(Boolean).length, window: w, need: k, recent, ok: toGo === 0, toGo }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export type UnitState = 'locked' | 'available' | 'passed' | 'confirmed'

export interface UnitStatus {
  id: string
  state: UnitState
  /** Prerequisites all passed (provisionally is enough). */
  available: boolean
  /** Every target the unit introduces has been taught. */
  taught: boolean
  gate: GateDetail | null
  passedAt: string | null
  confirmedAt: string | null
  /** The delayed confirmation check failed: unlock stays, cells marked for repair. */
  delayedFail: boolean
  narrowMiss: boolean
  repairCells: string[]
  /** Failed in 3+ sessions: ask the tutor; independent branches stay open. */
  blocked: boolean
}

export interface WordCounts {
  met: string[]
  recognized: string[]
  productive: string[]
  retained: string[]
}

export interface Weakness {
  targetId: string
  at: string
  quote?: string
  errorTags: string[]
  fragile: boolean
}

export interface Mastery {
  asOf: string
  targets: Record<string, TargetState>
  words: WordCounts
  phrases: WordCounts
  /** Individual word forms (velthunnaanu, velthunnaavu…), counted with the same rule as words. */
  forms: FormCounts
  legacy: { studyEntries: number; matureEntries: number }
  units: Record<string, UnitStatus>
  capabilities: Record<string, { demonstratedAt: string | null; solid: boolean }>
  dueTargets: string[]
  weaknesses: Weakness[]
  band: Band
}

const emptySkill = (): SkillState => ({ level: 'unseen', trials: 0, correct: 0, lastOutcome: null, firstSuccessAt: null, sessions: 0 })

function usableFrom(trials: Trial[], byPrompt: boolean): boolean {
  const ok = trials.filter((t) => t.ok)
  const distinct = new Set(ok.map((t) => (byPrompt ? t.promptId : t.sessionId))).size
  if (distinct < 2) return false
  if (!trials.at(-1)?.ok) return false
  const last5 = trials.slice(-5)
  return last5.filter((t) => t.ok).length / last5.length >= 0.75
}

function levelOf(trials: Trial[], introducedAt: string | null, cell: boolean, otherNovelDelayed: boolean): Level {
  if (!introducedAt && !trials.length) return 'unseen'
  if (!trials.some((t) => t.ok)) return 'introduced'
  if (!usableFrom(trials, cell)) return 'developing'
  const intro = Date.parse(introducedAt ?? trials[0].at)
  const after = (h: number) => trials.filter((t) => t.ok && Date.parse(t.at) >= intro + h)
  const d1 = after(24 * HOUR)
  const d7 = after(7 * DAY)
  const days = new Set(d1.map((t) => t.at.slice(0, 10)))
  const novelOk = !cell || d1.some((t) => t.novel) || otherNovelDelayed
  return d7.length && days.size >= 2 && novelOk ? 'stable' : 'usable'
}

const lexemeMetricsOk = (trials: Trial[]) => new Set(trials.filter((t) => t.ok).map((t) => t.sessionId)).size >= 2 && trials.at(-1)?.ok !== false

export interface MasteryInput {
  cur: Curriculum
  evidence: Evidence[]
  events: LearningEvent[]
  cards: Record<string, Card>
  items: Record<string, Item>
  asOf: number
  timeZone?: string
  /** Day plans so far and practise-ahead items: a card whose unit no plan had reached by `asOf` doesn't introduce its words (see heldBack). */
  packets?: Record<string, Packet>
  explore?: string[]
}

export function computeMastery({ cur, evidence, events, cards, items, asOf, timeZone, packets, explore }: MasteryInput): Mastery {
  const asOfIso = new Date(asOf).toISOString()
  const ev = withExposure(cur, evidence.filter((e) => e.at <= asOfIso).sort(byTime), cards, items, asOfIso)
  const intro = new Map<string, string>()
  for (const e of events) if (e.type === 'introduced' && e.targetId && e.at <= asOfIso) {
    const had = intro.get(e.targetId)
    if (!had || e.at < had) intro.set(e.targetId, e.at)
  }
  // A started flashcard introduces its word's headword (once its unit has been reached).
  const held = packets ? heldBack(cur, Object.values(packets).filter((p) => p.createdAt <= asOfIso), explore) : () => false
  for (const c of Object.values(cards)) {
    if (c.state === 'new' || !c.lastReview || c.lastReview > asOfIso || held(c.itemId)) continue
    const a = cur.annotations[c.itemId]
    if (a?.role === 'sentence') continue
    for (const l of a?.lexemeIds ?? []) if (!intro.has(l) || c.lastReview < intro.get(l)!) intro.set(l, c.lastReview)
  }

  const raw = new Map<string, { rec: Trial[]; prod: Trial[]; all: Evidence[]; firsts: Evidence[] }>()
  const bucket = (id: string) => raw.get(id) ?? raw.set(id, { rec: [], prod: [], all: [], firsts: [] }).get(id)!
  for (const e of ev) {
    const b = bucket(e.targetId)
    b.all.push(e)
    if (!intro.has(e.targetId) || e.at < intro.get(e.targetId)!) intro.set(e.targetId, e.at)
    if (!e.first) continue
    b.firsts.push(e)
    if (!isIndependent(e)) continue
    const t: Trial = { at: e.at, ok: isCorrect(e), promptId: e.promptId, sessionId: e.sessionId, novel: e.novel, gate: isGateGrade(e) }
    ;(e.skill === 'recognition' ? b.rec : b.prod).push(t)
  }

  const targets: Record<string, TargetState> = {}
  const ids = new Set([...raw.keys(), ...intro.keys()])
  for (const id of ids) {
    const b = raw.get(id) ?? { rec: [], prod: [], all: [], firsts: [] }
    const isCell = !!cur.cells[id]
    const introducedAt = intro.get(id) ?? null
    const novelDelayed = (ts: Trial[]) => ts.some((t) => t.ok && t.novel && introducedAt && Date.parse(t.at) >= Date.parse(introducedAt) + 24 * HOUR)
    const skill = (ts: Trial[], other: Trial[]): SkillState => ({
      level: levelOf(ts, introducedAt, isCell, novelDelayed(other)),
      trials: ts.length,
      correct: ts.filter((t) => t.ok).length,
      lastOutcome: ts.length ? (ts.at(-1)!.ok ? 'correct' : 'incorrect') : null,
      firstSuccessAt: ts.find((t) => t.ok)?.at ?? null,
      sessions: new Set(ts.filter((t) => t.ok).map((t) => t.sessionId)).size,
    })
    const rec = b.rec.length || introducedAt ? skill(b.rec, b.prod) : emptySkill()
    const prod = b.prod.length || introducedAt ? skill(b.prod, b.rec) : emptySkill()
    const indep = b.firsts.filter(isIndependent)
    const transferT = indep.filter((e) => productionLike(e.skill) && (e.novel || e.skill === 'transfer'))
    const listenT = indep.filter((e) => e.skill === 'recognition' && e.modality === 'audio')
    const merged = [...b.rec, ...b.prod].sort((x, y) => (x.at < y.at ? -1 : 1))
    const lastIndep = merged.at(-1)
    const wasUsable = merged.length > 1 && usableFrom(merged.slice(0, -1), isCell)
    const fragile = !!lastIndep && !lastIndep.ok && wasUsable
    const errs = b.firsts.filter((e) => isClear(e) && e.outcome === 'incorrect')
    const errorTags: Record<string, number> = {}
    for (const e of errs) for (const t of e.errorTags) errorTags[t] = (errorTags[t] ?? 0) + 1

    // Construction review ladder: one event per (target, session), from its first valid attempt.
    let step = 0
    let due: string | null = isCell && introducedAt ? introducedAt : null
    if (isCell) {
      const done = new Set<string>()
      for (const e of b.firsts) {
        if (done.has(e.sessionId) || !isClear(e)) continue
        done.add(e.sessionId)
        if (e.assistance !== 'none') continue
        const at = Date.parse(e.at)
        if (isCorrect(e)) {
          if (due && at < Date.parse(due) - 12 * HOUR && step > 0) continue
          step = Math.min(step + 1, LADDER_DAYS.length - 1)
          due = new Date(at + LADDER_DAYS[step] * DAY).toISOString()
        } else if (e.outcome === 'incorrect') {
          step = 1
          due = new Date(at + DAY).toISOString()
        }
      }
    }
    const failSessions = [...new Set(errs.filter((e) => e.assistance === 'none').map((e) => e.sessionId))]
    const stage: Level =
      rank(rec.level) >= rank('stable') && rank(prod.level) >= rank('stable') ? 'stable'
      : rank(rec.level) >= rank('usable') && rank(prod.level) >= rank('usable') ? 'usable'
      : Math.max(rank(rec.level), rank(prod.level)) >= rank('developing') ? 'developing'
      : introducedAt ? 'introduced' : 'unseen'
    targets[id] = {
      id, introducedAt, rec, prod,
      transfer: { n: transferT.length, correct: transferT.filter(isCorrect).length },
      listening: { n: listenT.length, correct: listenT.filter(isCorrect).length },
      spoken: indep.some((e) => isCorrect(e) && e.modality === 'speech'),
      stage, fragile, lastError: errs.at(-1) ?? null, unresolved: !!lastIndep && !lastIndep.ok,
      errorTags, recent: b.firsts.slice(-3).reverse(), schedule: { step, due }, failSessions,
    }
  }

  const words = wordCounts(cur, targets, raw, 'lexeme', asOf)
  const phrases = wordCounts(cur, targets, raw, 'chunk', asOf)
  const units: Record<string, UnitStatus> = {}
  for (const u of cur.units) units[u.id] = unitStatus(u, cur, targets, ev, events, units, asOfIso)
  const capabilities: Mastery['capabilities'] = {}
  for (const c of Object.values(cur.capabilities)) {
    const firsts = c.requires.map((t) => {
      const b = raw.get(t)
      const ok = (b?.firsts ?? []).filter((e) => isIndependent(e) && isGateGrade(e) && isCorrect(e) && (c.skill === 'recognition' ? e.skill === 'recognition' : c.skill === 'transfer' ? e.novel && productionLike(e.skill) : productionLike(e.skill)))
      return ok[0]?.at ?? null
    })
    const demonstratedAt = firsts.every(Boolean) ? (firsts as string[]).sort().at(-1)! : null
    capabilities[c.id] = { demonstratedAt, solid: !!demonstratedAt && c.requires.every((t) => !targets[t]?.unresolved) }
  }
  const dueTargets = Object.values(targets).filter((t) => t.schedule.due && t.schedule.due <= asOfIso).map((t) => t.id).sort()
  const weaknesses: Weakness[] = Object.values(targets)
    .filter((t) => t.unresolved || t.fragile)
    .map((t) => ({ targetId: t.id, at: t.lastError?.at ?? '', quote: t.lastError?.quote, errorTags: t.lastError?.errorTags ?? [], fragile: t.fragile }))
    .sort((a, b) => b.at.localeCompare(a.at))
  const itemList = Object.values(items)
  return {
    asOf: asOfIso, targets, words, phrases,
    forms: formCounts(cur, ev, items, (t) => !!targets[t]?.introducedAt),
    legacy: { studyEntries: itemList.filter((i) => i.kind === 'word').length, matureEntries: itemList.filter((i) => i.kind === 'word' && i.status === 'mature').length },
    units, capabilities, dueTargets, weaknesses, band: bandOf(ev, timeZone),
  }
}

function wordCounts(cur: Curriculum, targets: Record<string, TargetState>, raw: Map<string, { rec: Trial[]; prod: Trial[] }>, kind: 'lexeme' | 'chunk', asOf: number): WordCounts {
  const pool = Object.values(cur.lexemes).filter((l) => l.kind === kind && l.countable)
  const out: WordCounts = { met: [], recognized: [], productive: [], retained: [] }
  for (const l of pool) {
    const t = targets[l.id]
    if (!t?.introducedAt) continue
    out.met.push(l.id)
    const b = raw.get(l.id)
    if (!b || !lexemeMetricsOk(b.rec)) continue
    out.recognized.push(l.id)
    if (!lexemeMetricsOk(b.prod)) continue
    out.productive.push(l.id)
    const intro = Date.parse(t.introducedAt)
    const delayed = [...b.rec, ...b.prod].some((x) => x.ok && Date.parse(x.at) >= intro + 7 * DAY && Date.parse(x.at) <= asOf)
    if (delayed && !t.fragile) out.retained.push(l.id)
  }
  return out
}

/**
 * "New sentence" means new to you: an answer recorded with an attempt id (the current practice
 * screen) stops counting as novel once you've answered, studied or heard that sentence before.
 * Older rows keep their recorded flag, so nothing already earned is taken back.
 */
export function withExposure(cur: Curriculum, ev: Evidence[], cards: MasteryInput['cards'], items: MasteryInput['items'], asOfIso: string): Evidence[] {
  if (!ev.some((e) => e.attemptId && e.novel)) return ev
  const sig = (rom: string) => rom.toLowerCase().replace(/[.,!?]/g, '').replace(/\s+/g, ' ').trim()
  // Studied sentence cards, with when they were first reviewed.
  const cardSeen = new Map<string, string>()
  for (const c of Object.values(cards)) {
    if (c.state === 'new' || !c.lastReview || c.lastReview > asOfIso) continue
    // Only the latest review is kept: one before the answer proves the sentence was seen.
    const rom = items[c.itemId]?.rom
    if (rom) cardSeen.set(sig(rom), c.lastReview)
  }
  const seen = new Map<string, string>()
  return ev.map((e) => {
    const p = cur.probes[e.promptId]
    const s = cur.practice?.[e.promptId]?.signature ?? (p?.expected[0] ? sig(p.expected[0]) : '')
    const before = s ? seen.get(s) : undefined
    const out = e.attemptId && e.novel && s && ((before && before !== e.attemptId) || (cardSeen.get(s) ?? '\uffff') < e.at) ? { ...e, novel: false } : e
    if (s && !seen.has(s)) seen.set(s, e.attemptId ?? e.id)
    return out
  })
}

/** One row per answer for windows that count answers: a prompt scoring two cells is one try, wrong if any part was. */
function perAttempt(rows: Evidence[]): Evidence[] {
  const out: Evidence[] = []
  const at = new Map<string, number>()
  for (const e of rows) {
    if (!e.attemptId) {
      out.push(e)
      continue
    }
    const k = at.get(e.attemptId)
    if (k === undefined) at.set(e.attemptId, out.push(e) - 1)
    else if (isCorrect(out[k]) && !isCorrect(e)) out[k] = e
  }
  return out
}

/** Gate: cluster samples + every mandatory cell covered, with no unresolved error. */
interface GateSupply {
  /** Kinds of typed prompt (translate, transform, answer…) the content has for the gate cells. */
  shapes: number
  /** Different prompts the unit can ask (repeats of one prompt don't widen a window). */
  production: number
  recognition: number
  /** Different new-sentence prompts (each counts as new only the first time). */
  transfer: number
}

const supplies = new WeakMap<Curriculum, Map<string, GateSupply>>()

/** What the curriculum can actually ask about a unit's gate cells, so a gate never needs more. */
export function gateSupply(u: Unit, cur: Curriculum): GateSupply {
  let byUnit = supplies.get(cur)
  if (!byUnit) supplies.set(cur, (byUnit = new Map()))
  const known = byUnit.get(u.id)
  if (known) return known
  const cells = new Set(u.gate?.cellIds ?? [])
  // Only prompts this unit can be asked: its own and earlier units' (later units' come later).
  const mine = Object.values(cur.probes).filter((p) => p.targetIds.some((t) => cells.has(t)) && (cur.units.find((x) => x.id === p.unitId)?.order ?? Infinity) <= u.order)
  // Different prompts, not repeats: the same question answered five times shows memory of that question.
  const most = (ps: typeof mine) => ps.length
  const prod = mine.filter((p) => productionLike(p.skill))
  const out = { shapes: new Set(prod.map((p) => p.shape)).size, production: most(prod), recognition: most(mine.filter((p) => p.skill === 'recognition')), transfer: most(prod.filter((p) => p.novel || p.skill === 'transfer')) }
  byUnit.set(u.id, out)
  return out
}

/** A window of `w` needing `k`, shrunk to the different prompts available (same proportion, never stricter: 4 of 5 → 3 of 4). */
const fit = (w: number, k: number, available: number) => {
  if (available >= w) return [w, k]
  const n = Math.max(1, available)
  return [n, Math.min(n, Math.max(1, Math.round((k * n) / w)))]
}

export function evaluateGate(u: Unit, sample: Evidence[], cur: Curriculum): GateDetail {
  const g = u.gate!
  const cells = new Set(g.cellIds)
  const trials = sample.filter((e) => cells.has(e.targetId) && isIndependent(e) && isGateGrade(e))
  const answers = perAttempt(trials)
  const supply = gateSupply(u, cur)
  const [recWin, recNeed] = fit(g.recognition.window, g.recognition.correct, supply.recognition)
  const [prodWin, prodNeed] = fit(g.production.window, g.production.correct, supply.production)
  const rec = answers.filter((e) => e.skill === 'recognition').slice(-recWin)
  const prodAll = answers.filter((e) => productionLike(e.skill))
  const prod = prodAll.slice(-prodWin)
  const [transWin, transNeed] = fit(Math.min(g.transfer.window, 3), g.transfer.correct, supply.transfer)
  const novel = prodAll.filter((e) => e.novel || e.skill === 'transfer').slice(-transWin)
  const shapes = new Set(prod.map((e) => e.shape ?? e.promptId.split('.')[0])).size
  const cellRows = g.cellIds.map((id) => {
    const mine = trials.filter((e) => e.targetId === id)
    const contrast = mine.some((e) => e.novel || e.shape === 'transform' || e.shape === 'contrast' || e.skill === 'transfer')
    return { id, success: mine.some(isCorrect), unresolved: mine.length > 0 && !isCorrect(mine.at(-1)!), covered: contrast }
  })
  const recW = windowOf(rec, recWin, recNeed)
  const prodW = windowOf(prod, prodWin, prodNeed)
  // Never ask for more kinds of prompt than the content has for these cells (some units only translate).
  const needShapes = Math.min(g.production.shapes, 2, Math.max(1, supply.shapes))
  const prodOk = prodW.ok && shapes >= needShapes
  const plannedTransfer = novel.some((e) => isCorrect(e) && (e.trust === 'planned' || e.trust === 'recall'))
  const transW = windowOf(novel, transWin, transNeed)
  const transOk = transW.ok && plannedTransfer
  const steps: [GatePart, string][] = []
  if (!recW.ok) steps.push(['recognition', `Get ${plural(recW.toGo, 'more meaning or listening question')} right`])
  if (!prodW.ok) steps.push(['production', `Get ${plural(prodW.toGo, 'more Telugu answer')} right, without hints`])
  else if (shapes < needShapes) steps.push(['production', 'Answer a different kind of prompt in Telugu (translate or transform)'])
  if (!transW.ok) steps.push(['transfer', `Get ${plural(transW.toGo, 'more new sentence')} right`])
  else if (!plannedTransfer) steps.push(['transfer', 'Get a new sentence right in Practise'])
  for (const c of cellRows) {
    const label = cur.cells[c.id]?.label ?? c.id
    if (!c.success) steps.push(['cells', `${label}: get one right`])
    else if (c.unresolved) steps.push(['cells', `${label}: your last try missed; get the next one right`])
    else if (!c.covered) steps.push(['cells', `${label}: try it in a new sentence`])
  }
  const met = recW.ok && prodOk && transOk && cellRows.every((c) => c.success && !c.unresolved && c.covered)
  return {
    recognition: recW,
    production: { ...prodW, ok: prodOk, shapes, needShapes },
    transfer: { ...transW, ok: transOk, planned: plannedTransfer },
    cells: cellRows, met, missing: steps.map(([, t]) => t), nextPart: steps[0]?.[0] ?? null,
  }
}

function unitStatus(u: Unit, cur: Curriculum, targets: Record<string, TargetState>, ev: Evidence[], events: LearningEvent[], done: Record<string, UnitStatus>, asOf: string): UnitStatus {
  const available = u.prerequisites.every((p) => done[p] && (done[p].state === 'passed' || done[p].state === 'confirmed'))
  const taught = [...u.introduceLexemes, ...u.introduceTargets].every((t) => !!targets[t]?.introducedAt) &&
    (u.introduceLexemes.length + u.introduceTargets.length > 0 || events.some((e) => e.type === 'introduced' && e.unitId === u.id && e.at <= asOf))
  const base: UnitStatus = { id: u.id, state: available ? 'available' : 'locked', available, taught, gate: null, passedAt: null, confirmedAt: null, delayedFail: false, narrowMiss: false, repairCells: [], blocked: false }
  if (!u.gate) {
    if (taught) {
      const at = events.filter((e) => e.type === 'introduced' && (e.unitId === u.id || [...u.introduceLexemes, ...u.introduceTargets].includes(e.targetId ?? ''))).map((e) => e.at).sort().at(-1) ?? asOf
      return { ...base, state: 'confirmed', passedAt: at, confirmedAt: at }
    }
    return base
  }
  const cells = new Set(u.gate.cellIds)
  const relevant = ev.filter((e) => cells.has(e.targetId))
  // The first moment the gate was met: passing is permanent (later slips mean repair, not re-locking).
  let passedAt: string | null = null
  for (let i = 0; i < relevant.length && !passedAt; i++) if (evaluateGate(u, relevant.slice(0, i + 1), cur).met) passedAt = relevant[i].at
  const gate = evaluateGate(u, relevant, cur)
  let confirmedAt: string | null = null
  let delayedFail = false
  if (passedAt) {
    const later = relevant.filter((e) => Date.parse(e.at) >= Date.parse(passedAt!) + 20 * HOUR && isIndependent(e) && isGateGrade(e)).slice(0, 3)
    const ok = later.filter(isCorrect)
    if (ok.length >= 2) confirmedAt = ok[1].at
    else if (later.length - ok.length >= 2) delayedFail = true
  }
  const repairCells = u.gate.cellIds.filter((c) => {
    const f = (targets[c]?.recent ?? []).filter(isIndependent)
    return (f.length >= 2 && !isCorrect(f[0]) && !isCorrect(f[1])) || (delayedFail && targets[c]?.unresolved) || targets[c]?.fragile
  })
  const blocked = !passedAt && u.gate.cellIds.some((c) => (targets[c]?.failSessions.length ?? 0) >= 3 && targets[c]?.unresolved)
  const narrowMiss = !passedAt && gate.recognition.n >= gate.recognition.window && gate.production.n >= gate.production.window && gate.missing.length <= 2
  const state: UnitState = confirmedAt ? 'confirmed' : passedAt ? 'passed' : base.state
  return { ...base, state, gate, passedAt, confirmedAt, delayedFail, narrowMiss, repairCells, blocked }
}

/** Language band from measured performance, not word counts. */
function bandOf(ev: Evidence[], timeZone?: string): Band {
  const listen = ev.filter((e) => e.first && isClear(e) && e.skill === 'recognition' && e.trust !== 'self')
  const unaided = listen.filter((e) => e.assistance === 'none')
  const days = new Set(unaided.map((e) => localDate(e.at, timeZone)))
  const rate = listen.length ? unaided.filter(isCorrect).length / listen.length : 0
  const spoken = (e: Evidence) => e.source === 'muse' || e.source === 'speak'
  const spoke = ev.some((e) => e.first && isIndependent(e) && isCorrect(e) && productionLike(e.skill) && spoken(e))
  if (listen.length < 10 || days.size < 2 || rate < 0.8 || !spoke) return 'B0'
  const museSessions = new Map<string, Evidence[]>()
  for (const e of ev) if (spoken(e) && e.first && isClear(e)) museSessions.set(e.sessionId, [...(museSessions.get(e.sessionId) ?? []), e])
  const strong = [...museSessions.values()].filter((xs) => xs.length >= 5 && xs.filter((e) => e.assistance === 'none' && isCorrect(e)).length / xs.length >= 0.7)
  return strong.length >= 3 ? 'B2' : 'B1'
}

export const levelRank = rank
