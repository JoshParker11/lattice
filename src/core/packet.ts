// The daily packet: the day's pinned teaching scope, plus the derived work
// that remains. The packet is created once per study date and reused on every reload and device;
// only an explicit replan or an earned same-day extension makes a new revision. Missed days are
// never caught up: the planner only ever plans today.

import { currentUnit, focusTargets, freshEligible, heldBack, isPassed, nextAfter } from './curriculum'
import { isCorrect, isIndependent } from './evidence'
import { seededRandom, shuffled } from './ids'
import { planInterleave } from './interleave'
import type { Mastery } from './mastery'
import { isDue } from './srs'
import { DAY, localDate } from './time'
import type { Allocation, Curriculum, LearnerState, Packet, Unit } from './types'

export const CAPS = { lexical: 6, sentences: 4 }
const DEFAULT_MS = { word: 9_000, sentence: 16_000 }

/**
 * Flashcards hold words and fixed chunks only. Whole sentences are met as models, dialogues,
 * shadowing, speaking turns and practice prompts, where they are new each time, instead of being
 * memorized as cards (history on old sentence cards is kept; they are just no longer scheduled).
 * Set to true to bring sentence cards back.
 */
export const SENTENCE_FLASHCARDS = false

const lexical = (cur: Curriculum, s: Pick<LearnerState, 'items'>, id: string) => s.items[id]?.kind === 'word' || cur.annotations[id]?.role === 'chunk'

/** Whether an item is studied as a flashcard (see SENTENCE_FLASHCARDS). */
export const isFlashcardItem = (cur: Curriculum, s: Pick<LearnerState, 'items'>, id: string) => SENTENCE_FLASHCARDS || lexical(cur, s, id)

export function allocation(budget: number): Allocation {
  if (budget <= 15) return { review: Math.round(budget * 0.5), grammar: 0, fresh: 0, input: Math.round(budget * 0.2), muse: Math.round(budget * 0.3), wrap: 0 }
  if (budget === 60) return { review: 10, grammar: 10, fresh: 5, input: 15, muse: 17, wrap: 3 }
  if (budget === 120) return { review: 20, grammar: 20, fresh: 15, input: 25, muse: 30, wrap: 10 }
  const base = { review: 15, grammar: 15, fresh: 10, input: 20, muse: 25, wrap: 5 }
  const k = budget / 90
  return Object.fromEntries(Object.entries(base).map(([key, v]) => [key, Math.round(v * k)])) as unknown as Allocation
}

/** Due cards, oldest first. Cards whose unit no plan has reached yet are held back (see heldBack). */
export const dueCardIds = (s: LearnerState, now: number, cur: Curriculum, extraUnitIds: string[] = []) => {
  const held = heldBack(cur, Object.values(s.packets), s.explore, extraUnitIds)
  return Object.values(s.cards)
    .filter((c) => isDue(c, now) && !s.items[c.itemId]?.suspended && !held(c.itemId) && isFlashcardItem(cur, s, c.itemId))
    .sort((a, b) => a.due.localeCompare(b.due))
    .map((c) => c.id)
}

/** Minutes to clear `due` cards: rolling median answer time per kind, ×1.4 for learning-step repeats. */
export function estimateReviewMinutes(s: LearnerState, due: string[]): number {
  const recent = s.log.filter((l) => l.mode === 'srs').slice(-300)
  const med = (kind: 'word' | 'sentence') => {
    const ms = recent.filter((l) => s.items[l.itemId]?.kind === kind).map((l) => Math.min(l.ms, 60_000)).sort((a, b) => a - b)
    return ms.length >= 10 ? ms[Math.floor(ms.length / 2)] : DEFAULT_MS[kind]
  }
  const per = { word: med('word'), sentence: med('sentence') }
  const ms = due.reduce((sum, id) => sum + per[s.items[s.cards[id]?.itemId]?.kind ?? 'word'], 0)
  return Math.round((ms * 1.4) / 60_000)
}

/** Share of first answers graded Again over the last three study days. */
export function recentFailureRate(s: LearnerState, timeZone?: string): number {
  const srs = s.log.filter((l) => l.mode === 'srs')
  const days = [...new Set(srs.map((l) => localDate(l.ts, timeZone)))].sort().slice(-3)
  const firsts = new Map<string, number>()
  for (const l of srs) {
    const k = `${localDate(l.ts, timeZone)}|${l.cardId}`
    if (days.includes(localDate(l.ts, timeZone)) && !firsts.has(k)) firsts.set(k, l.grade)
  }
  const g = [...firsts.values()]
  return g.length >= 10 ? g.filter((x) => x === 1).length / g.length : 0
}

export interface PlanOptions {
  cur: Curriculum
  state: LearnerState
  mastery: Mastery
  now: number
  timeZone?: string
  budgetMinutes: number
  /** Force a new revision (explicit replan). */
  replan?: boolean
}

export function packetsFor(s: LearnerState, date: string): Packet[] {
  return Object.values(s.packets).filter((p) => p.localDate === date).sort((a, b) => a.revision - b.revision)
}

/** Today's canonical packet: the active one with the highest revision. */
export function activePacket(s: LearnerState, date: string): Packet | null {
  const ps = packetsFor(s, date).filter((p) => p.status === 'active')
  return ps.at(-1) ?? null
}

const started = (s: LearnerState, itemId: string) => Object.values(s.cards).some((c) => c.itemId === itemId && c.state !== 'new')
/**
 * Sentences for free shadowing: the sentences of units you've reached (they're shown on the unit's
 * Learn page), least shadowed first, then most recent unit first. Never a sentence no lesson has reached.
 */
export function shadowLibrary(cur: Curriculum, s: LearnerState, totals: Record<string, number> = {}): { id: string; unitId: string }[] {
  const reached = new Set(Object.values(s.packets).filter((p) => p.status !== 'superseded').flatMap((p) => p.unitIds))
  const seen = new Set<string>()
  const out: { id: string; unitId: string; order: number }[] = []
  for (const u of cur.units) {
    if (!reached.has(u.id)) continue
    for (const id of [...u.newItemIds, ...u.practicePool]) {
      if (seen.has(id) || s.items[id]?.kind !== 'sentence') continue
      seen.add(id)
      out.push({ id, unitId: u.id, order: u.order })
    }
  }
  return out.sort((a, b) => (totals[a.id] ?? 0) - (totals[b.id] ?? 0) || b.order - a.order).map(({ id, unitId }) => ({ id, unitId }))
}

/**
 * Today's packet: reuse the pinned one, or plan it. Returns `{ packet, created }`; the caller
 * persists a created packet before any other side effect.
 */
export function ensurePacket(o: PlanOptions): { packet: Packet; created: boolean } {
  const date = localDate(o.now, o.timeZone)
  const existing = activePacket(o.state, date)
  // A plan made without knowing its unit was already passed (on a device that hadn't synced yet) is
  // out of date: plan the day again from what's known now. Passing a unit during the day is different:
  // that plan keeps going and may open a bonus unit.
  const stale = existing && staleUnit(o, existing)
  if (existing && stale) {
    const revision = (packetsFor(o.state, date).at(-1)?.revision ?? 0) + 1
    const base = planPacket(o, date, revision, [])
    base.reasons = [`Updated today's plan: Unit ${stale.code} was already passed, but the earlier plan was made on a device that hadn't synced yet.`, ...base.reasons]
    return { packet: extend(o, base, revision), created: true }
  }
  if (existing && !o.replan) {
    const packet = extend(o, existing, existing.revision + 1)
    return packet === existing ? { packet: existing, created: false } : { packet, created: true }
  }
  // A replan changes the budget, not the day's own units (A3); an earned bonus is re-derived.
  const revision = (packetsFor(o.state, date).at(-1)?.revision ?? 0) + 1
  const base = planPacket(o, date, revision, existing ? existing.unitIds.filter((id) => !existing.bonus?.unitIds.includes(id)) : [])
  return { packet: extend(o, base, revision), created: true }
}

/** Opens bonus units one after another while each latest one is passed today. */
function extend(o: PlanOptions, p: Packet, revision: number): Packet {
  for (let k = 0; k < 50; k++) {
    const next = extensionUnit(o, p)
    if (!next) break
    p = withBonus(o, p, next, revision)
  }
  return p
}

/**
 * The packet's main unit, if it was passed on an earlier day than the packet's own (a normal plan
 * never picks a passed unit, so the plan was made from data that hadn't synced yet).
 */
function staleUnit(o: PlanOptions, p: Packet): Unit | null {
  const u = o.cur.units.find((x) => x.id === p.primaryUnitId)
  const passedAt = u?.gate ? o.mastery.units[u.id]?.passedAt : null
  return u && passedAt && passedAt < p.createdAt && localDate(passedAt, o.timeZone) < p.localDate ? u : null
}

function planPacket(o: PlanOptions, date: string, revision: number, pinnedUnits: string[]): Packet {
  const { cur, state: s, mastery: m, now } = o
  const reasons: string[] = []
  let units: Unit[]
  if (pinnedUnits.length) units = pinnedUnits.map((id) => cur.units.find((u) => u.id === id)).filter((u): u is Unit => !!u)
  else {
    const cu = currentUnit(cur, m)
    units = cu ? [cu] : []
    // Orientation has no gate: day one pairs it with the first real unit.
    if (cu && !cu.gate) {
      const nx = nextAfter(cur, m, cu)
      if (nx) units.push(nx)
    }
  }
  const due = dueCardIds(s, now, cur, units.map((u) => u.id))
  const reviewMin = estimateReviewMinutes(s, due)
  const budget = o.budgetMinutes
  const ratio = budget ? reviewMin / budget : 0
  const failRate = recentFailureRate(s, o.timeZone)
  let mode: Packet['mode'] = 'full'
  if (ratio > 0.5) {
    mode = 'maintenance'
    reasons.push(`Reviews would take about ${reviewMin} of your ${budget} minutes, so no new material today: reviews, repair and familiar conversation.`)
  } else if (ratio > 0.35 || failRate > 0.2) {
    mode = 'reduced'
    reasons.push(ratio > 0.35 ? `Reviews are heavy today (about ${reviewMin} min), so new cards are halved.` : `Recent reviews had many misses (${Math.round(failRate * 100)}%), so new cards are halved.`)
  }

  // New cards: today's units first, then anything still unstarted from earlier passed units.
  const candidates: string[] = []
  for (const u of cur.units) {
    const inScope = units.some((x) => x.id === u.id) || (isPassed(m.units[u.id]) && units.length && u.order < units[0].order)
    if (inScope) for (const id of u.newItemIds) if (!started(s, id) && !candidates.includes(id) && !s.items[id]?.suspended) candidates.push(id)
  }
  const capL = mode === 'full' ? CAPS.lexical : mode === 'reduced' ? Math.ceil(CAPS.lexical / 2) : 0
  const capS = !SENTENCE_FLASHCARDS ? 0 : mode === 'full' ? CAPS.sentences : mode === 'reduced' ? Math.ceil(CAPS.sentences / 2) : 0
  const lex = candidates.filter((id) => lexical(cur, s, id)).slice(0, capL)
  const sen = candidates.filter((id) => !lexical(cur, s, id)).slice(0, capS)
  const newItemIds = [...lex, ...sen]

  const teachTargetIds = mode === 'maintenance' ? [] : units.flatMap((u) => [...u.introduceLexemes, ...u.introduceTargets]).filter((t) => !m.targets[t]?.introducedAt)
  const reviewTargetIds = m.dueTargets.filter((t) => !teachTargetIds.includes(t)).slice(0, 8)
  const repairTargetIds = [
    ...new Set([
      ...cur.units.flatMap((u) => (m.units[u.id]?.repairCells ?? []).filter(() => isPassed(m.units[u.id]) || units.some((x) => x.id === u.id))),
      ...m.weaknesses.filter((w) => cur.cells[w.targetId]).map((w) => w.targetId),
    ]),
  ].slice(0, 3)
  if (repairTargetIds.length) reasons.push(`Needs attention: ${repairTargetIds.map((t) => cur.cells[t]?.label ?? t).join(', ')}. One short repair first.`)

  // Input: today's unit dialogues not yet heard, newly unlocked cumulative clips, else a familiar replay.
  const heard = heardInputs(s)
  const rand = seededRandom(`${date}|${revision}`)
  const fresh = units.flatMap((u) => u.inputIds).filter((id) => !heard.has(id))
  const cumulative = Object.values(cur.inputs).filter((a) => a.kind !== 'micro' && !heard.has(a.id) && isPassed(m.units[a.unitId])).map((a) => a.id)
  const familiar = shuffled(Object.values(cur.inputs).filter((a) => heard.has(a.id) && (isPassed(m.units[a.unitId]) || units.some((u) => u.id === a.unitId))).map((a) => a.id), rand)
  const inputIds = [...fresh.slice(0, 2), ...cumulative.slice(0, 1)]
  if (!inputIds.length && familiar.length) inputIds.push(familiar[0])

  // Shadowing: sentences of today's and recent units, newest unit first (shown on each unit's Learn page).
  const shadowPool = cur.units
    .filter((u) => u.order <= (units.at(-1)?.order ?? 0))
    .flatMap((u) => [...u.newItemIds, ...u.practicePool])
    .filter((id) => s.items[id]?.kind === 'sentence')
  const shadowIds = [...new Set(shadowPool.reverse())].slice(0, 4)

  const primaryUnit = units.at(-1)
  if (primaryUnit && mode !== 'maintenance' && m.units[primaryUnit.id]?.passedAt) reasons.unshift(`${primaryUnit.title}: passed; today confirms and consolidates it.`)
  const alloc = allocation(budget)
  if (mode === 'maintenance') {
    alloc.review += alloc.fresh + Math.round(alloc.grammar / 2)
    alloc.grammar -= Math.round(alloc.grammar / 2)
    alloc.fresh = 0
  }
  const code = primaryUnit?.id.split('.').at(-1) ?? 'review'
  return {
    version: 1,
    packetId: `te-${primaryUnit?.id.split('.')[1] ?? 'l01'}-${code}-${date}-r${revision}`,
    localDate: date,
    revision,
    primaryUnitId: primaryUnit?.id ?? '',
    unitIds: units.map((u) => u.id),
    contentRevision: cur.revision,
    budgetMinutes: budget,
    mode,
    allocation: alloc,
    newItemIds,
    teachTargetIds,
    reviewTargetIds,
    repairTargetIds,
    dueCardIds: due,
    inputIds,
    shadowIds,
    teachingAuthorized: [...new Set([...teachTargetIds, ...units.flatMap((u) => [...u.introduceLexemes, ...u.introduceTargets])])],
    reasons,
    // What practice mixes today, pinned so the day stays stable; its minutes come out of grammar practice.
    ...(Object.keys(cur.contrasts ?? {}).length && { interleave: planInterleave(cur, s, m, units, mode, alloc.grammar, `${date}|${revision}`, now) }),
    createdAt: new Date(now).toISOString(),
    status: 'active',
  }
}

/**
 * Same-day extension: the day's latest unit passed today, so the next unit opens as an optional
 * bonus. No daily limit: pass that one too and the one after opens.
 */
function extensionUnit(o: PlanOptions, p: Packet): Unit | null {
  const primary = o.cur.units.find((u) => u.id === p.primaryUnitId)
  const st = primary && o.mastery.units[primary.id]
  if (!primary || !st?.passedAt || localDate(st.passedAt, o.timeZone) !== p.localDate) return null
  const next = nextAfter(o.cur, o.mastery, primary)
  return next && o.mastery.units[next.id]?.available ? next : null
}

const heardInputs = (s: LearnerState) => new Set(Object.values(s.events).filter((e) => e.type === 'listened').map((e) => e.targetId))

const bonusReason = (passed: Unit | undefined, next: Unit, openedToday = 1) =>
  `You passed ${passed ? `Unit ${passed.code}` : "today's unit"} early, so Unit ${next.code} is open if you want more. Skip it and it's tomorrow's unit.` +
  (openedToday >= MANY_UNITS_A_DAY - 1
    ? ` That makes ${openedToday + 1} new units today: new patterns spread over days last longer, and tomorrow's mixed practice brings today's back.`
    : '')

/** From this many new units in one day, the bonus suggests stopping (a nudge, never a limit). */
export const MANY_UNITS_A_DAY = 3

/** The day's own plan, unchanged, plus the next unit's teaching, cards and dialogues as a bonus (added to any earlier bonus). */
function withBonus(o: PlanOptions, base: Packet, next: Unit, revision: number): Packet {
  const { cur, state: s, mastery: m } = o
  const fresh = next.newItemIds.filter((id) => !started(s, id) && !s.items[id]?.suspended && !base.newItemIds.includes(id))
  const newItemIds = [...fresh.filter((id) => lexical(cur, s, id)).slice(0, CAPS.lexical), ...(SENTENCE_FLASHCARDS ? fresh.filter((id) => !lexical(cur, s, id)).slice(0, CAPS.sentences) : [])]
  const intro = [...next.introduceLexemes, ...next.introduceTargets]
  const teachTargetIds = intro.filter((t) => !m.targets[t]?.introducedAt && !base.teachTargetIds.includes(t))
  const heard = heardInputs(s)
  const inputIds = next.inputIds.filter((id) => !heard.has(id) && !base.inputIds.includes(id)).slice(0, 2)
  return {
    ...base,
    packetId: `te-${next.id.split('.').slice(1).join('-')}-${base.localDate}-r${revision}`,
    revision,
    primaryUnitId: next.id,
    unitIds: [...base.unitIds, next.id],
    newItemIds: [...base.newItemIds, ...newItemIds],
    teachTargetIds: [...base.teachTargetIds, ...teachTargetIds],
    inputIds: [...base.inputIds, ...inputIds],
    dueCardIds: dueCardIds(s, o.now, cur, [...base.unitIds, next.id]),
    teachingAuthorized: [...new Set([...base.teachingAuthorized, ...intro])],
    bonus: {
      unitIds: [...(base.bonus?.unitIds ?? []), next.id],
      teachTargetIds: [...(base.bonus?.teachTargetIds ?? []), ...teachTargetIds],
      newItemIds: [...(base.bonus?.newItemIds ?? []), ...newItemIds],
      inputIds: [...(base.bonus?.inputIds ?? []), ...inputIds],
      reason: bonusReason(cur.units.find((u) => u.id === base.primaryUnitId), next, (base.bonus?.unitIds.length ?? 0) + 1),
    },
    createdAt: new Date(o.now).toISOString(),
    status: 'active',
  }
}

/** Plans saved before the bonus existed listed an early-opened unit as required work: mark it as the bonus. */
export function upgradeLegacyBonus(packets: Record<string, Packet>, cur: Curriculum): Record<string, Packet> {
  const out = { ...packets }
  for (const p of Object.values(packets)) {
    if (p.bonus || !p.reasons[0]?.startsWith('Earlier unit passed today')) continue
    const prev = Object.values(packets).find((x) => x.localDate === p.localDate && x.revision === p.revision - 1)
    const next = cur.units.find((u) => u.id === p.primaryUnitId)
    if (!prev || !next) continue
    const diff = (a: string[], b: string[]) => a.filter((x) => !b.includes(x))
    const teachTargetIds = diff(p.teachTargetIds, prev.teachTargetIds)
    const inputIds = diff(p.inputIds, prev.inputIds)
    out[p.packetId] = {
      ...p,
      teachTargetIds: [...prev.teachTargetIds, ...teachTargetIds],
      inputIds: [...prev.inputIds, ...inputIds],
      shadowIds: prev.shadowIds,
      repairTargetIds: prev.repairTargetIds,
      reasons: prev.reasons,
      bonus: { unitIds: diff(p.unitIds, prev.unitIds), teachTargetIds, newItemIds: diff(p.newItemIds, prev.newItemIds), inputIds, reason: bonusReason(cur.units.find((u) => u.id === prev.primaryUnitId), next) },
    }
  }
  return out
}

// ── Work state: what's left today, satisfied by any activity ─────────────────────────────

export type ObjectiveKind = 'repair' | 'review' | 'teach' | 'cards' | 'practice' | 'check' | 'listen' | 'speak' | 'shadow'

export interface Objective {
  id: string
  kind: ObjectiveKind
  title: string
  detail: string
  minutes: number
  done: boolean
  progress: [number, number]
  route: string
  required: boolean
  /** Part of the optional bonus unit, shown apart from the day's own work. */
  bonus?: boolean
}

export interface WorkState {
  objectives: Objective[]
  remainingMinutes: number
  complete: boolean
}

interface Scope {
  units: Unit[]
  teach: string[]
  items: string[]
  inputs: string[]
  review: string[]
}

export function workState(p: Packet, s: LearnerState, m: Mastery, cur: Curriculum, now: number, timeZone?: string, shadowRepsToday = 0): WorkState {
  const today = localDate(now, timeZone)
  // Work done earlier today still counts after a replan or a bonus (later revisions).
  const since = packetsFor(s, p.localDate)[0]?.createdAt ?? p.createdAt
  const evToday = Object.values(s.evidence).filter((e) => localDate(e.at, timeZone) === today)
  const due = dueCardIds(s, now, cur)
  const answered = new Set(s.log.filter((l) => l.mode !== 'drill' && localDate(l.ts, timeZone) === today).map((l) => l.cardId))
  const b = p.bonus
  const without = (xs: string[], drop: string[] = []) => xs.filter((x) => !drop.includes(x))
  const unitsOf = (ids: string[]) => ids.map((id) => cur.units.find((u) => u.id === id)).filter((u): u is Unit => !!u)

  // Teaching, new cards, drills, the gate and listening for one set of units.
  const unitWork = (sc: Scope, bonus: boolean) => {
    const id = (x: string) => (bonus ? `bonus-${x}` : x)
    const extra = bonus ? { bonus: true } : {}
    const gated = sc.units.filter((u) => u.gate)
    const focus = gated.flatMap(focusTargets)
    const learn: Objective[] = []
    const drill: Objective[] = []
    const listen: Objective[] = []
    if (sc.teach.length) {
      const taught = sc.teach.filter((t) => m.targets[t]?.introducedAt)
      learn.push({
        id: id('teach'), kind: 'teach', title: 'Learn the pattern', detail: sc.units.filter((u) => u.teach).map((u) => u.teach!.rule).at(-1) ?? '',
        minutes: p.allocation.grammar > 0 ? Math.min(10, p.allocation.grammar) : 5, done: taught.length === sc.teach.length, progress: [taught.length, sc.teach.length], route: 'learn', required: !bonus, ...extra,
      })
    }
    const fresh = sc.items.filter((x) => freshEligible(x, p) && isFlashcardItem(cur, s, x))
    if (fresh.length) {
      const st = fresh.filter((x) => started(s, x))
      learn.push({
        id: id('cards'), kind: 'cards', title: bonus ? 'Its new words' : "Today's new words", detail: `${fresh.length - st.length} to start`,
        minutes: p.allocation.fresh || 5, done: st.length === fresh.length, progress: [st.length, fresh.length], route: 'review/new', required: !bonus, ...extra,
      })
    }
    if (gated.length && p.mode !== 'maintenance') {
      // One practice task a day. A bonus unit opens only once the day's unit has passed, and its
      // drills come in the same mixed rounds; what it still needs shows on its check.
      if (!bonus) {
        // Answers, not target rows: one answer scoring two forms is still one drill.
        const drills = [...new Set(evToday.filter((e) => e.source === 'drill' && e.first && (focus.includes(e.targetId) || sc.review.includes(e.targetId))).map((e) => e.attemptId ?? e.id))]
        const target = 8
        drill.push({
          id: id('practice'), kind: 'practice', title: 'Practise and transform', detail: p.interleave?.reason ?? "Short drills on today's endings",
          minutes: Math.max(5, p.allocation.grammar - 5), done: drills.length >= target || gated.every((u) => isPassed(m.units[u.id])), progress: [Math.min(drills.length, target), target], route: 'practice', required: true,
        })
      }
      const open = gated.filter((u) => !isPassed(m.units[u.id]))
      const missing = open.flatMap((u) => m.units[u.id]?.gate?.missing ?? [])
      drill.push({
        id: id('check'), kind: 'check', title: open[0] ? `Pass Unit ${open[0].code}` : 'Units passed', detail: open.length ? (missing[0] ? `Still needed: ${missing[0]}` : 'Almost there') : 'Passed',
        minutes: 5, done: open.length === 0, progress: [gated.length - open.length, gated.length], route: open[0] ? `practice/gate/${open[0].id}` : 'practice', required: false, ...extra,
      })
    }
    if (sc.inputs.length) {
      const heard = sc.inputs.filter((x) => Object.values(s.events).some((e) => e.type === 'listened' && e.targetId === x && e.at >= since))
      listen.push({
        id: id('listen'), kind: 'listen', title: 'Listen', detail: sc.inputs.map((x) => cur.inputs[x]?.title).join(' · '),
        minutes: Math.max(5, Math.round(p.allocation.input * 0.6)), done: heard.length === sc.inputs.length, progress: [heard.length, sc.inputs.length], route: 'listen', required: !bonus, ...extra,
      })
    }
    return { learn, drill, listen }
  }

  const objectives: Objective[] = []
  if (p.repairTargetIds.length) {
    const fixed = p.repairTargetIds.filter((t) => evToday.some((e) => e.targetId === t && e.at >= since && isIndependent(e) && isCorrect(e)))
    objectives.push({
      id: 'repair', kind: 'repair', title: 'Repair a weak spot', detail: p.repairTargetIds.map((t) => cur.cells[t]?.label ?? t).join(' · '),
      minutes: 5, done: fixed.length === p.repairTargetIds.length, progress: [fixed.length, p.repairTargetIds.length], route: 'practice/repair', required: true,
    })
  }
  objectives.push({
    id: 'review', kind: 'review', title: 'Review due cards', detail: due.length ? `${due.length} due` : 'All caught up',
    minutes: estimateReviewMinutes(s, due), done: due.length === 0, progress: [answered.size, answered.size + due.length], route: 'review', required: true,
  })
  const own = unitWork(
    { units: unitsOf(without(p.unitIds, b?.unitIds)), teach: without(p.teachTargetIds, b?.teachTargetIds), items: without(p.newItemIds, b?.newItemIds), inputs: without(p.inputIds, b?.inputIds), review: p.reviewTargetIds },
    false,
  )
  objectives.push(...own.learn, ...own.drill, ...own.listen)
  const spoke = Object.values(s.events).filter((e) => e.type === 'spoke' && localDate(e.at, timeZone) === p.localDate)
  objectives.push({
    id: 'speak', kind: 'speak', title: 'Speaking session', detail: spoke.length ? `${spoke.length} session${spoke.length > 1 ? 's' : ''} done` : 'Say it, role-play, answer questions',
    minutes: Math.min(15, p.allocation.muse), done: spoke.length > 0, progress: [Math.min(spoke.length, 1), 1], route: 'speak', required: true,
  })
  if (p.shadowIds.length) {
    const target = p.shadowIds.length * 3
    objectives.push({
      id: 'shadow', kind: 'shadow', title: 'Shadow', detail: `${p.shadowIds.length} sentences × 3`,
      minutes: Math.max(3, Math.round(p.allocation.input * 0.4)), done: shadowRepsToday >= target, progress: [Math.min(shadowRepsToday, target), target], route: 'listen/shadow', required: false,
    })
  }
  if (b) {
    // The bonus shows the latest opened unit; earlier bonus units today are already passed. It adds
    // only what is new about it (the pattern, its words, its dialogue and its check): its drills mix
    // into the day's practice rounds and speaking sessions include it, so neither is a second task.
    const latest = unitsOf(b.unitIds.slice(-1))
    const of = (xs: string[], pick: (u: Unit) => string[]) => xs.filter((x) => latest.some((u) => pick(u).includes(x)))
    const extra = unitWork(
      {
        units: latest, teach: of(b.teachTargetIds, (u) => [...u.introduceLexemes, ...u.introduceTargets]),
        items: of(b.newItemIds, (u) => u.newItemIds), inputs: of(b.inputIds, (u) => u.inputIds), review: [],
      },
      true,
    )
    objectives.push(...extra.learn, ...extra.listen, ...extra.drill)
  }
  const remainingMinutes = objectives.filter((x) => !x.done && x.required).reduce((a, x) => a + x.minutes, 0)
  return { objectives, remainingMinutes, complete: objectives.filter((x) => x.required).every((x) => x.done) }
}

export interface Recommendation {
  objective: Objective | null
  reason: string
}

/** One next action, with a one-sentence reason. The bonus only after the day's own work. */
export function recommend(w: WorkState, p: Packet, m: Mastery, cur: Curriculum, s: LearnerState, now: number): Recommendation {
  const by = (k: ObjectiveKind) => w.objectives.find((o) => o.kind === k && !o.done && !o.bonus)
  const urgent = dueCardIds(s, now, cur).some((id) => ['learning', 'relearning'].includes(s.cards[id]?.state))
  const label = (t: string) => cur.cells[t]?.label ?? cur.lexemes[t]?.rom ?? t
  const w0 = m.weaknesses.find((x) => p.repairTargetIds.includes(x.targetId))
  const bonusUnit = cur.units.find((u) => u.id === p.bonus?.unitIds.at(-1))
  const steps: [Objective | undefined, string][] = [
    [by('repair'), w0 ? `Practise ${label(w0.targetId)}: it slipped${w0.quote ? ` (“${w0.quote}”)` : ''}. One short repair keeps it from sticking.` : 'One short repair before new material.'],
    [urgent ? by('review') : undefined, 'Some cards are mid-learning and due now; a quick pass keeps them from slipping.'],
    [by('teach'), `New today: ${by('teach')?.detail || 'the next pattern'}`],
    [by('review'), 'Due cards first, so tomorrow stays light.'],
    [by('cards'), "Start today's few new cards while the pattern is fresh."],
    [by('practice'), 'Use the new endings on fresh sentences until they come without hints.'],
    [by('listen'), 'Hear the pattern in a short real exchange.'],
    [by('speak'), 'Say it out loud: a short speaking session with today\'s sentences and dialogue.'],
    [by('check'), 'Reps on what the unit still needs; passing it opens the next one.'],
    [w.objectives.find((o) => o.bonus && !o.done), `Optional bonus: Unit ${bonusUnit?.code ?? ''} is open early. Keep going now, or stop here and it's tomorrow's unit.`],
    [by('shadow'), 'Shadow a few sentences at natural pace.'],
  ]
  const hit = steps.find(([o]) => o)
  if (hit) return { objective: hit[0]!, reason: hit[1] }
  return { objective: null, reason: 'Everything required today is done. Optional: another speaking session, free shadowing or a Practise round.' }
}

/** The 10-minute minimum day: urgent cards, two oral questions, one familiar clip. */
export function minimumDay(s: LearnerState, p: Packet, cur: Curriculum, now: number) {
  const due = dueCardIds(s, now, cur)
  const urgent = due.filter((id) => ['learning', 'relearning'].includes(s.cards[id]?.state))
  const cards = [...urgent, ...due.filter((id) => !urgent.includes(id))].slice(0, 10)
  const unit = cur.units.find((u) => u.id === p.primaryUnitId)
  const oral = unit ? Object.values(cur.probes).filter((x) => x.tier === 'practice' && x.check && cur.units.find((u) => u.id === x.unitId)!.order <= unit.order).slice(-2) : []
  const heard = Object.values(s.events).filter((e) => e.type === 'listened').sort((a, b) => b.at.localeCompare(a.at))
  return { cardIds: cards, probeIds: oral.map((x) => x.id), inputId: heard[0]?.targetId ?? p.inputIds[0] ?? null }
}

export const daysSince = (iso: string, now: number) => Math.floor((now - Date.parse(iso)) / DAY)
