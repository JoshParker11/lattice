import { describe, expect, it } from 'vitest'
import { answerFeatures, checkAnswer, drillRound, observeContrasts } from './drills'
import { evaluateGate, withExposure } from './mastery'
import {
  attemptsOf, confusionProfiles, contrastReadiness, eligiblePracticeProbes, holdoutSigs, interleavedRetest, interleavedRound, limitStreaks,
  memberReadiness, planInterleave, taughtSet, topConfusions,
} from './interleave'
import { seededRandom } from './ids'
import { ensurePacket } from './packet'
import { HOUR } from './time'
import type { Evidence, LearnerState, Packet, Probe } from './types'
import { add, cur, ev, freshState, intro, mastery, passGate, T0, TZ } from '../test/fixtures'

const TIME = 'te.contrast.time'
const meta = (id: string) => cur.practice[id]

/** Lesson 1 through Unit `upTo` passed, the next unit taught; returns state, mastery and today's packet. */
function through(upTo: number, at = T0) {
  const s = freshState()
  const u0 = cur.units[0]
  intro(s, [...u0.introduceLexemes, ...u0.introduceTargets], at - 40 * HOUR)
  s.events['intro-u00'] = { id: 'intro-u00', at: new Date(at - 40 * HOUR).toISOString(), type: 'introduced', unitId: u0.id, source: 'app' }
  for (let i = 1; i <= upTo; i++) passGate(s, cur.units[i].id, at - (upTo - i + 2) * HOUR)
  const next = cur.units[upTo + 1]
  intro(s, [...next.introduceLexemes, ...next.introduceTargets], at - HOUR / 2)
  const m = mastery(s, at)
  const packet = ensurePacket({ cur, state: s, mastery: m, now: at, timeZone: TZ, budgetMinutes: 90 }).packet
  return { s, m, packet, unit: next }
}

/** One recorded answer to a real practice prompt, all its target rows sharing one attempt id. */
let k = 0
function answer(s: LearnerState, p: Probe, o: { ok?: boolean; at?: number; ctx?: Evidence['ctx']; assistance?: Evidence['assistance']; trust?: Evidence['trust']; diag?: Evidence['diag'] } = {}) {
  const attemptId = `t:${p.id}:${k++}`
  const at = o.at ?? T0 + k * 1000
  p.targetIds.forEach((t, i) =>
    add(s, ev(t, { promptId: p.id, sessionId: `t${k}`, ok: o.ok ?? true, at, attemptId, skill: p.options ? 'recognition' : 'production', novel: p.novel, assistance: o.assistance ?? 'none', trust: o.trust ?? 'planned', ...(o.ctx && { ctx: o.ctx }), ...(i === 0 && o.diag && { diag: o.diag }) })),
  )
  return attemptId
}

const probesOf = (pred: (p: Probe) => boolean) => Object.values(cur.probes).filter(pred)
const timeMember = (mb: string, unit?: string) =>
  probesOf((p) => p.tier === 'practice' && !!p.check && !p.options && meta(p.id)?.members[TIME] === mb && meta(p.id)?.selection === 'uncued' && (!unit || p.unitId === unit))

describe('contrast content', () => {
  it('every prompt has practice metadata, and members name real alternatives', () => {
    for (const p of Object.values(cur.probes)) expect(meta(p.id), p.id).toBeTruthy()
    for (const m of Object.values(cur.practice)) for (const [c, mb] of Object.entries(m.members)) expect(cur.contrasts[c].members.some((x) => x.id === mb)).toBe(true)
  })

  it('a future lesson activates a contrast through content alone (members list their requirements)', () => {
    for (const c of Object.values(cur.contrasts)) for (const mb of c.members) for (const t of mb.requires) expect(cur.cells[t] || cur.lexemes[t], `${c.id}.${mb.id}: ${t}`).toBeTruthy()
  })
})

describe('eligibility', () => {
  it('zero learner: nothing mixed and nothing graded on untaught forms', () => {
    const s = freshState()
    const m = mastery(s)
    const taught = taughtSet(cur, m)
    for (const p of eligiblePracticeProbes(cur, m, taught)) expect(meta(p.id).requires.every((t) => taught.has(t))).toBe(true)
  })

  it('Unit 6 just started: only taught past forms; no future, no untaught past third person', () => {
    const { m } = through(5)
    const pool = eligiblePracticeProbes(cur, m)
    expect(pool.length).toBeGreaterThan(0)
    const targets = new Set(pool.flatMap((p) => meta(p.id).requires))
    expect([...targets].some((t) => t.startsWith('te.form.past.1sg'))).toBe(true)
    for (const bad of ['te.form.future.1sg', 'te.form.past.3m', 'te.form.past.3pl']) expect(targets.has(bad)).toBe(false)
  })

  it('a word in the prompt that is not scored still has to be taught', () => {
    const { m } = through(5)
    const taught = taughtSet(cur, m)
    for (const p of eligiblePracticeProbes(cur, m)) for (const t of meta(p.id).requires) expect(taught.has(t), `${p.id}: ${t}`).toBe(true)
  })

  it('held-out sentences never appear in practice', () => {
    const holds = holdoutSigs(cur)
    const { m } = through(13)
    for (const p of eligiblePracticeProbes(cur, m)) if (p.check) expect(holds.has(meta(p.id).signature), p.id).toBe(false)
  })
})

describe('readiness', () => {
  const pasts = timeMember('past', 'te.l01.u06')

  it('one success, four on the same sentence, or answers with hints are not acquisition', () => {
    const s = freshState()
    answer(s, pasts[0])
    expect(memberReadiness(attemptsOf(cur, s.evidence), TIME, 'past', 'production').ready).toBe(false)
    for (let i = 0; i < 4; i++) answer(s, pasts[0])
    expect(memberReadiness(attemptsOf(cur, s.evidence), TIME, 'past', 'production').ready).toBe(false)
    const s2 = freshState()
    for (const p of pasts.slice(0, 5)) answer(s2, p, { assistance: 'cue' })
    expect(memberReadiness(attemptsOf(cur, s2.evidence), TIME, 'past', 'production').ready).toBe(false)
  })

  it('four of the last five different sentences right, unaided, is acquisition', () => {
    const s = freshState()
    const distinct = pasts.filter((p, i) => pasts.findIndex((x) => meta(x.id).signature === meta(p.id).signature) === i)
    expect(distinct.length).toBeGreaterThanOrEqual(5)
    distinct.slice(0, 5).forEach((p, i) => answer(s, p, { ok: i !== 2 }))
    expect(memberReadiness(attemptsOf(cur, s.evidence), TIME, 'past', 'production').ready).toBe(true)
  })

  it('self-marked speaking never counts', () => {
    const s = freshState()
    for (const p of pasts.slice(0, 5)) answer(s, p, { trust: 'self' })
    expect(attemptsOf(cur, s.evidence)).toHaveLength(0)
  })

  it('choosing between two needs balance and 80%, from mixed rounds only', () => {
    const c = cur.contrasts[TIME]
    const prog = timeMember('progressive')
    const s = freshState()
    // Plenty right, but all on one side: not ready.
    for (const p of pasts.slice(0, 8)) answer(s, p, { ctx: 'contrast' })
    expect(contrastReadiness(attemptsOf(cur, s.evidence), c, ['past', 'progressive'], 'production').ready).toBe(false)
    for (const p of prog.slice(0, 3)) answer(s, p, { ctx: 'contrast' })
    expect(contrastReadiness(attemptsOf(cur, s.evidence), c, ['past', 'progressive'], 'production').ready).toBe(true)
    // The same answers outside a mixed round don't show choosing.
    const s2 = freshState()
    for (const p of [...pasts.slice(0, 8), ...prog.slice(0, 3)]) answer(s2, p, { ctx: 'targeted' })
    expect(contrastReadiness(attemptsOf(cur, s2.evidence), c, ['past', 'progressive'], 'production').ready).toBe(false)
  })
})

describe('diagnostics', () => {
  const gym = Object.values(cur.probes).find((p) => p.expected[0] === 'Nenu ninna gym ki vellaanu.' && p.check && !p.options)!

  it('right place, wrong tense: the tense mix-up is recorded both ways round', () => {
    const a = 'Nenu ninna gym ki velthunnaanu'
    const r = checkAnswer(gym, a, cur)
    expect(r.outcome).toBe('incorrect')
    const o = observeContrasts(cur, gym, a, r, [TIME]).find((x) => x.contrastId === TIME)!
    expect(o).toMatchObject({ expectedMemberId: 'past', observedMemberId: 'progressive', result: 'confused' })
  })

  it('right tense, wrong place: the whole message misses, but the tense choice was right', () => {
    const a = 'Nenu ninna gym lo vellaanu'
    const r = checkAnswer(gym, a, cur)
    expect(r.outcome).toBe('incorrect')
    const obs = observeContrasts(cur, gym, a, r, Object.keys(meta(gym.id).members))
    expect(obs.find((x) => x.contrastId === TIME)?.result).toBe('correct')
    expect(obs.find((x) => x.contrastId === 'te.contrast.place.direction')).toMatchObject({ observedMemberId: 'at', result: 'confused' })
  })

  it('an ambiguous ending (you-respectful or they) is not counted as either', () => {
    expect(answerFeatures('ekkadiki velthunnaaru', cur).person).toBeUndefined()
    const p = Object.values(cur.probes).find((x) => x.check && !x.options && meta(x.id)?.members['te.contrast.person'] === '3pl')!
    const r = checkAnswer(p, 'velthunnaaru', cur)
    const o = observeContrasts(cur, p, 'velthunnaaru', r, ['te.contrast.person'])[0]
    if (r.outcome !== 'correct') expect(o.result).toBe('unknown')
  })

  it('missing metadata: no observation, no invented matrix entry', () => {
    const p = { ...gym, id: 'no-meta' }
    expect(observeContrasts(cur, p, 'x', { outcome: 'incorrect', errorTags: [], note: '' }, [TIME])).toEqual([])
  })

  it('one answer that scores several targets is one count in the profile, in any import order', () => {
    const s = freshState()
    const diag = [{ contrastId: TIME, expectedMemberId: 'past', observedMemberId: 'progressive', result: 'confused' as const, cue: 'uncued' as const }]
    const multi = Object.values(cur.probes).find((p) => p.targetIds.length > 1 && meta(p.id)?.members[TIME] === 'past')!
    answer(s, multi, { ok: false, diag, ctx: 'contrast' })
    expect(multi.targetIds.length).toBeGreaterThan(1)
    expect(Object.values(s.evidence).filter((e) => e.promptId === multi.id)).toHaveLength(multi.targetIds.length)
    const p1 = confusionProfiles(cur, s, T0 + HOUR)
    expect(p1[TIME].n.past).toBe(1)
    const reversed = { evidence: Object.fromEntries(Object.entries(s.evidence).reverse()) }
    expect(confusionProfiles(cur, reversed, T0 + HOUR)).toEqual(p1)
    expect(topConfusions(cur, p1)[0]).toMatchObject({ count: 1 })
  })

  it('answers with a hint stay out of the profile', () => {
    const s = freshState()
    const diag = [{ contrastId: TIME, expectedMemberId: 'past', observedMemberId: 'progressive', result: 'confused' as const, cue: 'uncued' as const }]
    answer(s, gym, { ok: false, diag, assistance: 'cue' })
    expect(confusionProfiles(cur, s, T0 + HOUR)[TIME]).toBeUndefined()
  })
})

describe('gate counting', () => {
  it('one answer scoring two cells fills one slot, not two', () => {
    const u = cur.units.find((x) => x.id === 'te.l01.u01')!
    const [a, b] = u.gate!.cellIds
    const rows = [0, 1, 2].flatMap((i) => [
      ev(a, { skill: 'recognition', attemptId: `x${i}`, promptId: `p${i}`, at: T0 + i }),
      ev(b, { skill: 'recognition', attemptId: `x${i}`, promptId: `p${i}`, at: T0 + i }),
    ])
    const legacy = rows.map(({ attemptId: _, ...e }) => e)
    expect(evaluateGate(u, rows, cur).recognition.toGo).toBeGreaterThan(evaluateGate(u, legacy, cur).recognition.toGo)
  })

  it('a sentence seen before is not new: no transfer credit from the static flag alone', () => {
    const { s } = through(5)
    const p = probesOf((x) => x.novel && x.tier === 'practice' && !!x.check)[0]
    const first = answer(s, p, { at: T0 + 1000 })
    const second = answer(s, p, { at: T0 + 2000 })
    const legacy = ev(p.targetIds[0], { promptId: p.id, novel: true, at: T0 + 3000 })
    const rows = withExposure(cur, [...Object.values(s.evidence).filter((e) => e.promptId === p.id), legacy].sort((a, b) => a.at.localeCompare(b.at)), s.cards, s.items, new Date(T0 + 4000).toISOString())
    for (const e of rows) {
      if (e.attemptId === first) expect(e.novel).toBe(p.novel)
      if (e.attemptId === second) expect(e.novel).toBe(false)
    }
    // Rows from before attempt ids keep their recorded flag, so earned passes stay earned.
    expect(rows.find((e) => e.id === legacy.id)?.novel).toBe(true)
    expect(mastery(s, T0 + 4000).units[cur.units[5].id].passedAt).toBeTruthy()
  })
})

describe('rounds', () => {
  it('Unit 6 just started: today’s forms on their own, no mixing yet', () => {
    const { s, m, packet, unit } = through(5)
    const r = interleavedRound({ cur, units: [unit], packet, mastery: m, state: s, answered: new Set(), seed: 'a', now: T0 })
    expect(r.probes.length).toBeGreaterThan(0)
    expect(Object.values(r.ctx)).not.toContain('contrast')
    expect(r.probes.some((p) => r.ctx[p.id] === 'targeted' && p.unitId === unit.id)).toBe(true)
    expect(r.reason).toMatch(/new forms/)
  })

  it('once past and present are acquired, a matched two-way contrast leads the mixed part', () => {
    const { s, packet, unit } = through(5)
    const distinct = (xs: Probe[]) => xs.filter((p, i) => xs.findIndex((x) => meta(x.id).signature === meta(p.id).signature) === i)
    for (const p of distinct(timeMember('past', unit.id)).slice(0, 5)) answer(s, p, { ctx: 'targeted', at: T0 - 600_000 + k })
    for (const p of distinct(timeMember('progressive')).filter((x) => eligiblePracticeProbes(cur, mastery(s, T0)).includes(x)).slice(0, 5)) answer(s, p, { ctx: 'targeted', at: T0 - 500_000 + k })
    const m = mastery(s, T0)
    const r = interleavedRound({ cur, units: [unit], packet, mastery: m, state: s, answered: new Set(), seed: 'b', now: T0 })
    const mixed = r.probes.filter((p) => r.ctx[p.id] === 'contrast')
    expect(mixed.length).toBeGreaterThanOrEqual(2)
    expect(r.contrastIds.length).toBeLessThanOrEqual(2)
    const members = new Set(mixed.map((p) => meta(p.id).members[r.contrastIds[0]]))
    expect(members.size).toBeGreaterThanOrEqual(2)
    for (const p of mixed) expect(meta(p.id).selection).not.toBe('cued')
  })

  it('never fabricates: every prompt is an eligible practice prompt, no sentence twice', () => {
    const { s, m, packet, unit } = through(3)
    const r = interleavedRound({ cur, units: [unit], packet, mastery: m, state: s, answered: new Set(), seed: 'c', now: T0, size: 40 })
    const ok = new Set(eligiblePracticeProbes(cur, m).map((p) => p.id))
    for (const p of r.probes) expect(ok.has(p.id)).toBe(true)
    const sigs = r.probes.map((p) => meta(p.id).signature)
    expect(new Set(sigs).size).toBe(sigs.length)
  })

  it('maintenance days add no new forms', () => {
    const { s, m, packet, unit } = through(5)
    const maint: Packet = { ...packet, mode: 'maintenance' }
    const r = interleavedRound({ cur, units: [unit], packet: maint, mastery: m, state: s, answered: new Set(), seed: 'd', now: T0 })
    expect(Object.values(r.ctx)).not.toContain('targeted')
    expect(planInterleave(cur, s, m, [unit], 'maintenance', 10, 'x', T0).reason).toMatch(/no new|familiar/i)
  })

  it('no fixed pattern: never more than two in a row of the same kind when avoidable', () => {
    const xs = ['a', 'a', 'a', 'a', 'b', 'b', 'b', 'c', 'c', 'c']
    for (const seed of ['1', '2', '3']) {
      const out = limitStreaks(xs, (x) => x, seededRandom(seed))
      expect(out.slice().sort()).toEqual(xs.slice().sort())
      for (let i = 2; i < out.length; i++) expect(out[i] === out[i - 1] && out[i] === out[i - 2]).toBe(false)
    }
  })

  it('retest: a different eligible sentence, never the one missed', () => {
    const { m, unit } = through(5)
    const missed = timeMember('past', unit.id)[0]
    const again = interleavedRetest(cur, m, missed, new Set([missed.id]), new Set([meta(missed.id).signature]))
    expect(again).toBeTruthy()
    expect(again!.id).not.toBe(missed.id)
    expect(meta(again!.id).signature).not.toBe(meta(missed.id).signature)
  })

  it('the setting off, or no evidence passed in, keeps the old practice round', () => {
    const { s, m, packet, unit } = through(5)
    const base = { cur, units: [unit], packet, mastery: m, answered: new Set<string>(), mode: 'practice' as const, seed: 'e' }
    expect(drillRound({ ...base, state: s, interleave: false }).reason).toBe('')
    expect(drillRound({ ...base, state: s }).reason).not.toBe('')
  })

  it('the day plan is pinned on the packet and old packets without it still work', () => {
    const { s, m, packet, unit } = through(5)
    expect(packet.interleave?.policyRevision).toBeTruthy()
    const old: Packet = { ...packet, interleave: undefined }
    const r = interleavedRound({ cur, units: [unit], packet: old, mastery: m, state: s, answered: new Set(), seed: 'f', now: T0 })
    expect(r.probes.length).toBeGreaterThan(0)
  })
})

describe('sync and speaking', () => {
  it('attempt id, practice context and diagnostics survive the Drive CSV round trip', async () => {
    const { serialize, parse } = await import('../io/hub')
    const s = freshState()
    const p = timeMember('past', 'te.l01.u06')[0]
    const diag = [{ contrastId: TIME, expectedMemberId: 'past', observedMemberId: 'progressive', result: 'confused' as const, cue: 'uncued' as const }]
    answer(s, p, { ok: false, ctx: 'contrast', diag })
    const back = parse(serialize(s)).evidence
    const orig = Object.values(s.evidence)
    expect(back).toHaveLength(orig.length)
    for (const e of orig) expect(back.find((x) => x.id === e.id)).toEqual(e)
  })

  it('speaking adds a mixed pair once two alternatives come without help, still self-marked', async () => {
    const { buildSession } = await import('./speaking')
    const { s, packet, unit } = through(5)
    const distinct = (xs: Probe[]) => xs.filter((p, i) => xs.findIndex((x) => meta(x.id).signature === meta(p.id).signature) === i)
    for (const p of distinct(timeMember('past', unit.id)).slice(0, 5)) answer(s, p, { at: T0 - 600_000 + k })
    for (const p of distinct(timeMember('progressive', 'te.l01.u01')).slice(0, 5)) answer(s, p, { at: T0 - 500_000 + k })
    const m = mastery(s, T0)
    const pk = { ...packet, interleave: planInterleave(cur, s, m, [unit], 'full', 20, 'x', T0) }
    expect(pk.interleave.contrastIds).toContain(TIME)
    const ses = buildSession({ cur, state: s, mastery: m, packet: { ...pk, interleave: { ...pk.interleave, contrastIds: [TIME] } }, seed: 'a' })
    const says = ses.turns.filter((t) => t.kind === 'say')
    const members = new Set(says.map((t) => meta(t.promptId)?.members[TIME]).filter(Boolean))
    expect(members.has('past') && members.has('progressive')).toBe(true)
  })
})
