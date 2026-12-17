// Interleaved practice: mixing related forms so practice trains choosing the right one, not only
// producing a form the prompt already named. Pure functions of curriculum + mastery + evidence.
//
// Stages, per contrast member and skill (a scheduling policy, never a gate or a mastery level):
//   model      not taught yet: nothing scored
//   targeted   taught, not yet acquired: drilled on its own with familiar words
//   contrast   acquired (4 of the last 5 distinct unaided prompts right): mixed with one acquired rival
//   mixed      the contrast is ready (80% of the last 10 distinct uncued mixed prompts, 3+ tries and
//              2+ right per alternative): mixed more widely with older material
// Readiness reads the evidence ledger: first, unaided, high-confidence, planned answers, one per
// answer (not per target row), distinct sentences only. Older answers count for acquisition (their
// prompts are known), but only answers given in a mixed round count as evidence of choosing.

import { focusTargets, isPassed } from './curriculum'
import { seededRandom, shuffled } from './ids'
import type { Mastery } from './mastery'
import type { ContrastMember, ContrastObservation, ContrastSpec, Curriculum, Evidence, InterleavePlan, LearnerState, Packet, PracticeContext, Probe, ProbePracticeMeta, Unit } from './types'

export const POLICY_REVISION = 'interleave-1.1'
/** Tunable starting values, not validated constants. */
export const READINESS = {
  acquire: { window: 5, need: 4 },
  contrast: { window: 10, rate: 0.8, minTries: 3, minRight: 2 },
}
export const WEIGHTS = { weakness: 0.35, due: 0.25, focus: 0.2, neglect: 0.15, useful: 0.05 }
const DAY = 86_400_000

export const signatureOf = (rom: string) => rom.toLowerCase().replace(/[.,!?]/g, '').replace(/\s+/g, ' ').trim()

export type SkillKey = 'recognition' | 'production'
export const skillKey = (p: Pick<Probe, 'skill' | 'options'>): SkillKey => (p.skill === 'recognition' || p.options ? 'recognition' : 'production')

// ── Scope ────────────────────────────────────────────────────────────────────────────────

/** Targets actually taught: introduced, or taught by a unit already passed. */
export function taughtSet(cur: Curriculum, m: Mastery): Set<string> {
  const out = new Set(Object.values(m.targets).filter((t) => t.introducedAt).map((t) => t.id))
  for (const u of cur.units) if (isPassed(m.units[u.id])) [...u.introduceLexemes, ...u.introduceTargets].forEach((t) => out.add(t))
  return out
}

const holdoutSignatures = new WeakMap<Curriculum, Set<string>>()
/** Sentences reserved for the independent check: never shown in ordinary or mixed practice. */
export function holdoutSigs(cur: Curriculum): Set<string> {
  let s = holdoutSignatures.get(cur)
  if (!s) {
    s = new Set(Object.values(cur.probes).filter((p) => p.tier === 'holdout').map((p) => cur.practice?.[p.id]?.signature ?? signatureOf(p.expected[0] ?? '')))
    holdoutSignatures.set(cur, s)
  }
  return s
}

/**
 * Practice prompts whose every dependency is taught (prompt, given line and Telugu options, not
 * only the scored targets), from units you've reached, never a held-out sentence. Prompts without
 * metadata fall back to their scored targets.
 */
export function eligiblePracticeProbes(cur: Curriculum, m: Mastery, taught = taughtSet(cur, m)): Probe[] {
  const holds = holdoutSigs(cur)
  const reached = (u: Unit | undefined) => !!u && (isPassed(m.units[u.id]) || !!m.units[u.id]?.available)
  return Object.values(cur.probes).filter((p) => {
    if (p.tier !== 'practice' || !reached(cur.units.find((u) => u.id === p.unitId))) return false
    const meta = cur.practice?.[p.id]
    if (!meta) return p.targetIds.every((t) => taught.has(t))
    return meta.requires.every((t) => taught.has(t)) && !(p.check && holds.has(meta.signature))
  })
}

export const memberTaught = (mb: ContrastMember, taught: Set<string>) => mb.requires.every((t) => taught.has(t))

/** Contrasts with two or more taught members: the ones mixing can use. */
export function activeContrasts(cur: Curriculum, taught: Set<string>): ContrastSpec[] {
  return Object.values(cur.contrasts ?? {}).filter((c) => c.members.filter((mb) => memberTaught(mb, taught)).length >= 2)
}

// ── Attempts: one per answer ─────────────────────────────────────────────────────────────

export interface Attempt {
  key: string
  promptId: string
  at: string
  /** Every row right (the whole message). */
  ok: boolean
  /** Every grammar row right (the choice of form, even if a noun was missing). */
  formOk: boolean
  skill: SkillKey
  independent: boolean
  ctx?: PracticeContext
  meta: ProbePracticeMeta
  diag: ContrastObservation[]
}

// Keyed on the evidence object and its size, so an object that gains rows is re-read.
const attemptCache = new WeakMap<object, { n: number; out: Attempt[] }>()

/** First answers to planned prompts, one per answer however many targets it scored. */
export function attemptsOf(cur: Curriculum, evidence: Record<string, Evidence>): Attempt[] {
  const n = Object.keys(evidence).length
  const hit = attemptCache.get(evidence)
  if (hit && hit.n === n) return hit.out
  const groups = new Map<string, Evidence[]>()
  for (const e of Object.values(evidence)) {
    if (!e.first || e.source !== 'drill' || (e.trust !== 'planned' && e.trust !== 'recall')) continue
    const key = e.attemptId ?? `${e.sessionId}:${e.promptId}`
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  const out: Attempt[] = []
  for (const [key, rows] of groups) {
    const e = rows[0]
    const meta = cur.practice?.[e.promptId]
    const p = cur.probes[e.promptId]
    if (!meta || !p) continue
    const grammar = rows.filter((r) => cur.cells[r.targetId])
    out.push({
      key, promptId: e.promptId, at: rows.map((r) => r.at).sort()[0], ok: rows.every((r) => r.outcome === 'correct'),
      formOk: (grammar.length ? grammar : rows).every((r) => r.outcome === 'correct'), skill: skillKey(p),
      independent: rows.every((r) => r.assistance === 'none' && r.confidence === 'high' && r.outcome !== 'unknown'),
      ctx: rows.find((r) => r.ctx)?.ctx, meta, diag: rows.flatMap((r) => r.diag ?? []),
    })
  }
  out.sort((a, b) => a.at.localeCompare(b.at) || a.key.localeCompare(b.key))
  attemptCache.set(evidence, { n, out })
  return out
}

/** Latest attempt per sentence, oldest first: repeats of one prompt never pass for several. */
const distinctBySignature = (xs: Attempt[]) => {
  const last = new Map<string, Attempt>()
  for (const a of xs) last.set(a.meta.signature, a)
  return [...last.values()].sort((a, b) => a.at.localeCompare(b.at))
}

// ── Readiness ────────────────────────────────────────────────────────────────────────────

export interface MemberReadiness {
  tries: number
  right: number
  ready: boolean
}

/** Acquisition: 4 of the last 5 distinct unaided prompts on this member and skill right. */
export function memberReadiness(attempts: Attempt[], contrastId: string, memberId: string, skill: SkillKey): MemberReadiness {
  const mine = distinctBySignature(attempts.filter((a) => a.independent && a.skill === skill && a.meta.members[contrastId] === memberId))
  const last = mine.slice(-READINESS.acquire.window)
  const right = last.filter((a) => a.formOk).length
  return { tries: last.length, right, ready: right >= READINESS.acquire.need }
}

export interface ContrastReadiness {
  tries: number
  right: number
  perMember: Record<string, { tries: number; right: number }>
  ready: boolean
}

/** Choosing between `members`: uncued answers given in mixed rounds only (older answers can't show choice). */
export function contrastReadiness(attempts: Attempt[], c: ContrastSpec, members: string[], skill: SkillKey): ContrastReadiness {
  const mine = distinctBySignature(
    attempts.filter((a) => a.independent && a.skill === skill && (a.ctx === 'contrast' || a.ctx === 'mixed') && a.meta.selection !== 'cued' && members.includes(a.meta.members[c.id] ?? '')),
  ).slice(-READINESS.contrast.window)
  const perMember: ContrastReadiness['perMember'] = {}
  for (const mb of members) {
    const xs = mine.filter((a) => a.meta.members[c.id] === mb)
    perMember[mb] = { tries: xs.length, right: xs.filter((a) => a.formOk).length }
  }
  const right = mine.filter((a) => a.formOk).length
  const ready =
    mine.length > 0 && right / mine.length >= READINESS.contrast.rate &&
    members.every((mb) => perMember[mb].tries >= READINESS.contrast.minTries && perMember[mb].right >= READINESS.contrast.minRight)
  return { tries: mine.length, right, perMember, ready }
}

export type Stage = 'model' | 'targeted' | 'contrast' | 'mixed'

export interface ContrastState {
  contrast: ContrastSpec
  /** Taught members. */
  members: string[]
  /** Members acquired for each skill. */
  acquired: Record<SkillKey, string[]>
  ready: Record<SkillKey, boolean>
  stage: Record<string, Record<SkillKey, Stage>>
}

export function contrastState(c: ContrastSpec, taught: Set<string>, attempts: Attempt[]): ContrastState {
  const members = c.members.filter((mb) => memberTaught(mb, taught)).map((mb) => mb.id)
  const acquired = { recognition: [] as string[], production: [] as string[] }
  for (const sk of ['recognition', 'production'] as SkillKey[]) for (const mb of members) if (memberReadiness(attempts, c.id, mb, sk).ready) acquired[sk].push(mb)
  const ready = {
    recognition: acquired.recognition.length >= 2 && contrastReadiness(attempts, c, acquired.recognition, 'recognition').ready,
    production: acquired.production.length >= 2 && contrastReadiness(attempts, c, acquired.production, 'production').ready,
  }
  const stage: ContrastState['stage'] = {}
  for (const mb of c.members) {
    stage[mb.id] = { recognition: 'model', production: 'model' }
    if (!members.includes(mb.id)) continue
    for (const sk of ['recognition', 'production'] as SkillKey[])
      stage[mb.id][sk] = !acquired[sk].includes(mb.id) ? 'targeted' : acquired[sk].length < 2 ? 'targeted' : ready[sk] ? 'mixed' : 'contrast'
  }
  return { contrast: c, members, acquired, ready, stage }
}

// ── Confusion profile (a projection of the ledger, never stored) ─────────────────────────

export interface ConfusionProfile {
  contrastId: string
  /** expected → observed → count (correct on the diagonal). */
  matrix: Record<string, Record<string, number>>
  /** expected → misses whose alternative couldn't be told. */
  unknown: Record<string, number>
  /** expected → opportunities. */
  n: Record<string, number>
  lastAt: string | null
}

/**
 * Who-chose-what over the last `days` days: first, unaided, uncued or contextual answers whose
 * expected and observed alternatives are both known. Self-marked speaking never joins.
 */
export function confusionProfiles(cur: Curriculum, s: Pick<LearnerState, 'evidence'>, asOf: number, days = 30): Record<string, ConfusionProfile> {
  const since = new Date(asOf - days * DAY).toISOString()
  const out: Record<string, ConfusionProfile> = {}
  for (const a of attemptsOf(cur, s.evidence)) {
    if (a.at < since || !a.independent) continue
    for (const o of a.diag) {
      if (o.cue === 'cued') continue
      const p = (out[o.contrastId] ??= { contrastId: o.contrastId, matrix: {}, unknown: {}, n: {}, lastAt: null })
      p.n[o.expectedMemberId] = (p.n[o.expectedMemberId] ?? 0) + 1
      if (!p.lastAt || a.at > p.lastAt) p.lastAt = a.at
      if (o.result === 'unknown') {
        if (!a.formOk) p.unknown[o.expectedMemberId] = (p.unknown[o.expectedMemberId] ?? 0) + 1
        continue
      }
      const obs = o.observedMemberId ?? o.expectedMemberId
      const row = (p.matrix[o.expectedMemberId] ??= {})
      row[obs] = (row[obs] ?? 0) + 1
    }
  }
  return out
}

/** Smoothed error rate for one expected alternative: (wrong + 1) / (tries + 2). */
export function errorRate(p: ConfusionProfile | undefined, member: string): number {
  if (!p) return 0.5
  const n = p.n[member] ?? 0
  const right = p.matrix[member]?.[member] ?? 0
  return (n - right + 1) / (n + 2)
}

/** The most frequent wrong choices, largest first: [contrast, expected, observed, count, of]. */
export function topConfusions(cur: Curriculum, profiles: Record<string, ConfusionProfile>, n = 3): { contrast: ContrastSpec; expected: ContrastMember; observed: ContrastMember; count: number; of: number }[] {
  const out = []
  for (const p of Object.values(profiles)) {
    const c = cur.contrasts[p.contrastId]
    if (!c) continue
    for (const [exp, row] of Object.entries(p.matrix))
      for (const [obs, count] of Object.entries(row)) {
        if (obs === exp) continue
        const expected = c.members.find((x) => x.id === exp)
        const observed = c.members.find((x) => x.id === obs)
        if (expected && observed) out.push({ contrast: c, expected, observed, count, of: p.n[exp] ?? count })
      }
  }
  return out.sort((a, b) => b.count - a.count || b.count / b.of - a.count / a.of).slice(0, n)
}

// ── Ranking ──────────────────────────────────────────────────────────────────────────────

export interface RankedContrast {
  state: ContrastState
  score: number
  focus: boolean
}

/** Today's focus members first, then weakness, due pressure and neglect, with a small authored prior. */
export function rankContrasts(cur: Curriculum, m: Mastery, attempts: Attempt[], profiles: Record<string, ConfusionProfile>, focus: string[], taught: Set<string>, asOf: number): RankedContrast[] {
  const maxPriority = Math.max(1, ...Object.values(cur.contrasts ?? {}).map((c) => c.priority))
  const due = new Set(m.dueTargets)
  const focusSet = new Set(focus)
  return activeContrasts(cur, taught)
    .map((c) => {
      const st = contrastState(c, taught, attempts)
      const mbs = c.members.filter((x) => st.members.includes(x.id))
      const weakness = Math.max(0, ...mbs.map((x) => errorRate(profiles[c.id], x.id)))
      const duePressure = mbs.filter((x) => x.requires.some((t) => due.has(t))).length / mbs.length
      const isFocus = mbs.some((x) => x.requires.some((t) => focusSet.has(t))) || focusMembers(cur, c, focus).length > 0
      const last = profiles[c.id]?.lastAt
      const neglect = last ? Math.min(1, (asOf - Date.parse(last)) / (7 * DAY)) : 0.5
      const score = WEIGHTS.weakness * weakness + WEIGHTS.due * duePressure + WEIGHTS.focus * (isFocus ? 1 : 0) + WEIGHTS.neglect * neglect + WEIGHTS.useful * (c.priority / maxPriority)
      return { state: st, score, focus: isFocus }
    })
    .sort((a, b) => b.score - a.score || a.state.contrast.id.localeCompare(b.state.contrast.id))
}

/** Alternatives of `c` that today's units introduce (e.g. the past, at Unit 6): what has to be learned on its own first. */
export function focusMembers(_cur: Curriculum, c: ContrastSpec, focus: string[]): string[] {
  const f = new Set(focus)
  return c.members.filter((mb) => mb.requires.some((t) => f.has(t))).map((mb) => mb.id)
}

// ── Round ────────────────────────────────────────────────────────────────────────────────

export interface Round {
  probes: Probe[]
  ctx: Record<string, PracticeContext>
  /** Contrasts the round mixes (for diagnostics and the summary). */
  contrastIds: string[]
  /** One plain sentence about the round, never naming each answer. */
  reason: string
}

export interface RoundOptions {
  cur: Curriculum
  units: Unit[]
  packet: Packet
  mastery: Mastery
  state: Pick<LearnerState, 'evidence'>
  answered: Set<string>
  seed: string
  now: number
  /** Word questions to fold in (already chosen by the caller). */
  words?: Probe[]
  size?: number
}

const metaOf = (cur: Curriculum, p: Probe) => cur.practice?.[p.id]
const uncued = (cur: Curriculum, p: Probe) => (metaOf(cur, p)?.selection ?? 'cued') !== 'cued'

/**
 * A practice round: new forms drilled on their own until acquired; then two-way contrasts with an
 * acquired rival; then wider mixing with older material. Never fabricates prompts: with too few
 * eligible prompts the round is shorter.
 */
export function interleavedRound(o: RoundOptions): Round {
  const { cur, mastery: m, packet: p } = o
  const size = o.size ?? 10
  const rand = seededRandom(o.seed)
  const taught = taughtSet(cur, m)
  const pool = eligiblePracticeProbes(cur, m, taught)
  const attempts = attemptsOf(cur, o.state.evidence)
  const profiles = confusionProfiles(cur, o.state, o.now)
  const gated = o.units.filter((u) => u.gate)
  const focus = [...new Set(gated.flatMap(focusTargets))]
  const ranked = rankContrasts(cur, m, attempts, profiles, focus, taught, o.now)
  const pinned = new Set(p.interleave?.contrastIds ?? [])
  ranked.sort((a, b) => Number(pinned.has(b.state.contrast.id)) - Number(pinned.has(a.state.contrast.id)))
  const words = (o.words ?? []).slice(0, 2)
  const used = new Set<string>()
  const usedSig = new Set<string>()
  const take = (x: Probe) => {
    used.add(x.id)
    const sig = metaOf(cur, x)?.signature
    if (sig) usedSig.add(sig)
  }
  const free = (x: Probe) => !used.has(x.id) && !usedSig.has(metaOf(cur, x)?.signature ?? x.id)
  // Unanswered prompts first, then the rest, each group in seeded order.
  const fresh = (xs: Probe[]) => shuffled(xs, rand).sort((a, b) => Number(o.answered.has(a.id)) - Number(o.answered.has(b.id)))
  const ctx: Record<string, PracticeContext> = {}
  const maintenance = p.mode === 'maintenance'

  // 1. Targeted: today's new members not yet acquired, any prompt shape (named changes are fine here).
  const unready: { c: ContrastSpec; mb: string; sk: SkillKey }[] = []
  if (!maintenance)
    for (const r of ranked)
      for (const mb of focusMembers(cur, r.state.contrast, focus))
        for (const sk of ['production', 'recognition'] as SkillKey[])
          if (r.state.stage[mb]?.[sk] === 'targeted' && !r.state.acquired[sk].includes(mb)) unready.push({ c: r.state.contrast, mb, sk })
  const todays = pool.filter((x) => x.targetIds.some((t) => focus.includes(t)))
  const targetedPool = fresh(todays).sort((a, b) => {
    const hits = (x: Probe) => unready.filter((u) => metaOf(cur, x)?.members[u.c.id] === u.mb && skillKey(x) === u.sk).length
    return hits(b) - hits(a)
  })
  // Production mixing waits for production; recognition still gets its targeted share below.
  const acquiring = unready.some((u) => u.sk === 'production') || (!ranked.some((r) => r.focus && r.state.acquired.production.length >= 2) && todays.length > 0)
  const nTargeted = maintenance ? 0 : acquiring ? size - words.length - 2 : 2
  const targeted: Probe[] = []
  for (const x of targetedPool) if (targeted.length < nTargeted && free(x)) (targeted.push(x), take(x), (ctx[x.id] = 'targeted'))

  // 2. Two-way contrasts between acquired members (up to two contrasts), matched pair first.
  const contrastIds: string[] = []
  const contrast: Probe[] = []
  const nContrast = maintenance ? 0 : acquiring ? 0 : 4
  for (const r of ranked) {
    if (contrast.length >= nContrast || contrastIds.length >= 2) break
    const c = r.state.contrast
    for (const sk of ['production', 'recognition'] as SkillKey[]) {
      if (contrast.length >= nContrast) break
      const acq = r.state.acquired[sk]
      if (acq.length < 2) continue
      // The pair: today's member (if any) and its most confused rival, else the two weakest.
      const fm = focusMembers(cur, c, focus).filter((x) => acq.includes(x))
      const byErr = [...acq].sort((a, b) => errorRate(profiles[c.id], b) - errorRate(profiles[c.id], a) || a.localeCompare(b))
      const a = fm[0] ?? byErr[0]
      const b = byErr.find((x) => x !== a)!
      const of = (mb: string) => fresh(pool.filter((x) => skillKey(x) === sk && uncued(cur, x) && metaOf(cur, x)?.members[c.id] === mb && free(x)))
      const as = of(a)
      const bs = of(b)
      if (!as.length || !bs.length) continue
      // Matched study: the same verb / person (c.matchOn) with only this choice varying.
      const fa = metaOf(cur, as[0])!.features
      const pb = bs.find((x) => c.matchOn.every((k) => metaOf(cur, x)!.features[k] === fa[k])) ?? bs[0]
      const block = [as[0], pb]
      for (const x of block) take(x)
      const rest = fresh([...as.slice(1), ...bs.filter((x) => x !== pb)].filter(free))
      for (const x of rest) {
        if (block.length >= Math.min(4, nContrast - contrast.length)) break
        if (free(x)) (block.push(x), take(x))
      }
      for (const x of block) ctx[x.id] = 'contrast'
      contrast.push(...block)
      if (!contrastIds.includes(c.id)) contrastIds.push(c.id)
    }
  }

  // 3. Cumulative: earlier eligible prompts (due or fragile first), uncued, mixed in.
  const weak = new Set([...m.dueTargets, ...m.weaknesses.map((w) => w.targetId), ...p.reviewTargetIds])
  const focusUnits = new Set(gated.map((u) => u.id))
  const nCum = size - words.length - targeted.length - contrast.length
  const cumPool = fresh(pool.filter((x) => !focusUnits.has(x.unitId) && uncued(cur, x) && !x.targetIds.every((t) => cur.lexemes[t])))
    .sort((a, b) => Number(!a.targetIds.some((t) => weak.has(t))) - Number(!b.targetIds.some((t) => weak.has(t))))
  const cumulative: Probe[] = []
  for (const x of cumPool) if (cumulative.length < nCum && free(x)) (cumulative.push(x), take(x), (ctx[x.id] = 'mixed'))
  // Short of older prompts: more of today's (never invented ones).
  for (const x of targetedPool) if (targeted.length + contrast.length + cumulative.length < size - words.length && free(x)) (targeted.push(x), take(x), (ctx[x.id] = acquiring ? 'targeted' : 'mixed'))
  for (const w of words) ctx[w.id] = 'review'

  // Order: acquisition first (it comes before mixing), the matched pair next, then the rest
  // unpredictably, with no more than two in a row on the same alternative.
  const tail = limitStreaks(shuffled([...contrast.slice(2), ...cumulative, ...words], rand), (x) => streakKey(cur, x, contrastIds), rand)
  const probes = [...targeted, ...contrast.slice(0, 2), ...tail]
  const reason = roundReason(cur, unready.filter((u) => u.sk === 'production'), contrastIds, maintenance, acquiring)
  return { probes, ctx, contrastIds, reason }
}

const streakKey = (cur: Curriculum, x: Probe, contrastIds: string[]) => {
  const mbs = cur.practice?.[x.id]?.members ?? {}
  const c = contrastIds.find((id) => mbs[id])
  return c ? `${c}:${mbs[c]}` : x.unitId
}

/** Reorder so no key repeats more than twice in a row, where another order allows it. */
export function limitStreaks<T>(xs: T[], key: (x: T) => string, rand: () => number, max = 2): T[] {
  const out: T[] = []
  const rest = [...xs]
  while (rest.length) {
    const run = out.slice(-max).map(key)
    const blocked = run.length === max && run.every((k) => k === run[0]) ? run[0] : null
    const ok = rest.map((x, i) => [x, i] as const).filter(([x]) => key(x) !== blocked)
    if (!ok.length) {
      out.push(rest.shift()!)
      continue
    }
    // A random allowed pick, unless the most common remaining kind would then be impossible to
    // spread out (it needs a gap after every `max`): then that kind goes next.
    const counts = new Map<string, number>()
    for (const y of rest) counts.set(key(y), (counts.get(key(y)) ?? 0) + 1)
    const [top, c] = [...counts].sort((a, b) => b[1] - a[1])[0]
    const others = rest.length - c
    const urgent = top !== blocked && c > max * others
    const pool = urgent ? ok.filter(([y]) => key(y) === top) : ok
    const [x, i] = pool[Math.floor(rand() * pool.length)]
    out.push(x)
    rest.splice(i, 1)
  }
  return out
}

function roundReason(cur: Curriculum, unready: { c: ContrastSpec; mb: string }[], contrastIds: string[], maintenance: boolean, acquiring: boolean): string {
  if (maintenance) return 'A short mixed review of what you know: no new forms today.'
  if (acquiring && unready.length) {
    const u = unready[0]
    const label = u.c.members.find((x) => x.id === u.mb)?.label ?? 'new'
    return `Practise the new forms first (${label}); mixing starts once they come without help.`
  }
  if (acquiring) return "Practise today's new forms first; mixing starts once they come without help."
  if (contrastIds.length) return `Mix ${contrastIds.map((id) => cur.contrasts[id]?.label).filter(Boolean).join(', and ')}, with familiar words.`
  return 'Mixed practice with what you know.'
}

// ── The day's plan ───────────────────────────────────────────────────────────────────────

/** What mixing the day will do, pinned on the packet; minutes come out of grammar practice. */
export function planInterleave(cur: Curriculum, s: Pick<LearnerState, 'evidence'>, m: Mastery, units: Unit[], mode: Packet['mode'], grammarMinutes: number, seed: string, now: number): InterleavePlan {
  const taught = taughtSet(cur, m)
  const focus = [...new Set(units.filter((u) => u.gate).flatMap(focusTargets))]
  const attempts = attemptsOf(cur, s.evidence)
  const ranked = rankContrasts(cur, m, attempts, confusionProfiles(cur, s, now), focus, taught, now)
  const contrastIds = ranked.filter((r) => r.state.acquired.production.length >= 2 || r.state.acquired.recognition.length >= 2 || r.focus).slice(0, 2).map((r) => r.state.contrast.id)
  const newOnes = ranked.filter((r) => r.focus).flatMap((r) => focusMembers(cur, r.state.contrast, focus).filter((mb) => !r.state.acquired.production.includes(mb)).map((mb) => r.state.contrast.members.find((x) => x.id === mb)?.label))
  const minutes = mode === 'maintenance' ? Math.min(5, grammarMinutes) : Math.min(10, Math.round(grammarMinutes / 2))
  const label = (id: string) => cur.contrasts[id]?.label
  const reason =
    mode === 'maintenance' ? 'A short mixed review of familiar forms.'
    : newOnes.length ? `Practise the new forms (${[...new Set(newOnes)].slice(0, 2).join(', ')}) on their own first, then mix them with what you know.`
    : contrastIds.length ? `Mix ${contrastIds.map(label).join(', and ')}.`
    : "Short drills on today's forms."
  return { version: 1, policyRevision: POLICY_REVISION, contrastIds, focusTargetIds: focus, seed, minutes, reason }
}

/** A different eligible prompt for a missed one: a new example of the same alternative, else a matched rival. */
export function interleavedRetest(cur: Curriculum, m: Mastery, missed: Probe, used: Set<string>, usedSigs: Set<string>): Probe | null {
  const meta = cur.practice?.[missed.id]
  if (!meta) return null
  const pool = eligiblePracticeProbes(cur, m).filter((x) => x.id !== missed.id && !used.has(x.id) && !usedSigs.has(cur.practice?.[x.id]?.signature ?? '') && skillKey(x) === skillKey(missed))
  const same = Object.entries(meta.members).filter(([cid]) => cur.contrasts[cid])
  for (const [cid, mb] of same) {
    const hit = pool.find((x) => cur.practice?.[x.id]?.members[cid] === mb && x.targetIds.some((t) => missed.targetIds.includes(t)))
    if (hit) return hit
  }
  return pool.find((x) => x.targetIds.some((t) => missed.targetIds.includes(t))) ?? null
}
