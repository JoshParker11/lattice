import { describe, expect, it } from 'vitest'
import { CONTENT_SETS } from './content'
import { checkCurriculum } from './contentCheck'
import { currentUnit, freshEligible, heldBack, isPassed } from './curriculum'
import { activePacket, dueCardIds, ensurePacket, shadowLibrary, workState } from './packet'
import { drillSet } from './drills'
import { evaluateGate, gateSupply } from './mastery'
import { weeklyReport } from './reports'
import { DAY, HOUR, localDate } from './time'
import { _setState, addFreeShadowRep, addShadowRep, emptyState, getState } from '../state/store'
import { add, cur, ev, freshState, intro, mastery, passGate, start, T0, TZ } from '../test/fixtures'

const plan = (s = freshState(), now = T0, budget = 90) => {
  const m = mastery(s, now)
  const r = ensurePacket({ cur, state: s, mastery: m, now, timeZone: TZ, budgetMinutes: budget })
  if (r.created) {
    for (const p of Object.values(s.packets)) if (p.localDate === r.packet.localDate) p.status = 'superseded'
    s.packets[r.packet.packetId] = r.packet
  }
  return { s, m, ...r }
}

describe('content', () => {
  it('passes the curriculum check and keeps the tutor corpus IDs', () => {
    const r = checkCurriculum(cur, CONTENT_SETS)
    expect(r.errors).toEqual([])
    expect(cur.annotations['w0ffams40phbk'].lexemeIds).toEqual(['te.lex.nenu'])
    expect(cur.annotations['s0yaurtm02mc9'].cellIds).toContain('te.form.past.1sg')
  })

  it('counts a verb and all its forms as one headword', () => {
    const go = cur.lexemes['te.lex.go']
    expect(go.forms.length).toBeGreaterThan(25)
    expect(go.countable).toBe(true)
    expect(Object.values(cur.lexemes).filter((l) => l.kind === 'morpheme' || l.loanword).every((l) => !l.countable)).toBe(true)
  })
})

describe('unit gates', () => {
  it('every gated unit can be passed with the prompts the content actually has', () => {
    const stuck: string[] = []
    for (const u of cur.units.filter((x) => x.gate)) {
      const cells = new Set(u.gate!.cellIds)
      // Only the prompts this unit can be asked (its own and earlier units'), each answered once:
      // the gate must not wait on one question coming round again and again. Kinds of prompt alternate.
      const reachable = (p: (typeof cur.probes)[string]) => (cur.units.find((x) => x.id === p.unitId)?.order ?? Infinity) <= u.order
      const pool = Object.values(cur.probes).filter((p) => p.targetIds.some((t) => cells.has(t)) && reachable(p))
      const byShape = new Map<string, typeof pool>()
      for (const p of pool) byShape.set(p.shape, [...(byShape.get(p.shape) ?? []), p])
      const asked: typeof pool = []
      while ([...byShape.values()].some((xs) => xs.length)) for (const xs of byShape.values()) if (xs.length) asked.push(xs.shift()!)
      const rows = asked.flatMap((p, k) =>
        p.targetIds.filter((t) => cells.has(t)).map((t) =>
          ev(t, { promptId: p.id, sessionId: `s${k}`, attemptId: `s${k}:${p.id}`, skill: p.skill, shape: p.shape, novel: p.novel, at: T0 + k * HOUR }),
        ),
      )
      // Passing is permanent, so the gate only has to be met at some point along the way.
      const met = rows.some((_, i) => evaluateGate(u, rows.slice(0, i + 1), cur).met)
      if (!met) stuck.push(`${u.code} ${u.title}: ${evaluateGate(u, rows, cur).missing.join('; ')}`)
    }
    expect(stuck).toEqual([])
  })

  it('the baseline continues after Lesson 2: passing each unit opens the next, through Lessons 3 and 4', () => {
    const s = freshState()
    s.events['orient'] = { id: 'orient', at: new Date(T0).toISOString(), type: 'introduced', unitId: 'te.l01.u00', source: 'app' }
    const gated = cur.units.filter((x) => x.gate)
    let now = T0
    const order: string[] = []
    for (let k = 0; k < gated.length; k++) {
      const next = currentUnit(cur, mastery(s, now))
      if (!next) break
      order.push(next.id)
      passGate(s, next.id, now)
      now += HOUR
    }
    expect(order).toEqual([...order].sort((a, b) => gated.findIndex((u) => u.id === a) - gated.findIndex((u) => u.id === b)))
    // Review units (14, 2.12, 3.20) re-check earlier grammar, so they pass on the way; every unit ends passed.
    const m = mastery(s, now)
    expect(gated.filter((u) => !isPassed(m.units[u.id])).map((u) => u.id)).toEqual([])
    // Structures and words are interleaved, and the baseline starts with words the next structure needs.
    const firstL3 = order.findIndex((id) => id.startsWith('te.l03.'))
    expect(order[firstL3 - 1]).toMatch(/^te\.l04\./)
    expect(order.filter((id) => id.startsWith('te.l03.')).length).toBeGreaterThanOrEqual(19)
  }, 30_000) // Walks every unit of the curriculum: slow on CI machines.

  it('a unit with one meaning question needs it right once, not five times', () => {
    const u = cur.units.find((x) => x.code === '12a')!
    const q = Object.values(cur.probes).filter((p) => p.skill === 'recognition' && p.targetIds.includes(u.gate!.cellIds[0]) && p.unitId === u.id)
    expect(q).toHaveLength(1)
    const g = evaluateGate(u, [ev(u.gate!.cellIds[0], { promptId: q[0].id, attemptId: 'a', skill: 'recognition', shape: q[0].shape })], cur)
    expect(g.recognition.ok).toBe(true)
  })

  it('a unit with only translate prompts and few typed ones asks for no more than it has', () => {
    const u = cur.units.find((x) => x.gate && gateSupply(x, cur).shapes === 1)!
    expect(u).toBeTruthy()
    const t = u.gate!.cellIds[0]
    const rows = Array.from({ length: 5 }, (_, k) => ev(t, { promptId: `p${k}`, attemptId: `a${k}`, at: T0 + k * HOUR }))
    expect(evaluateGate(u, rows, cur).production.ok).toBe(true)
  })
})

describe('mastery', () => {
  it('a modeled answer the learner repeats is practice, not independence', () => {
    const s = freshState()
    add(s, ev('te.form.progressive.1sg', { assistance: 'model' }), ev('te.form.progressive.1sg', { assistance: 'cue' }))
    const t = mastery(s).targets['te.form.progressive.1sg']
    expect(t.prod.level).toBe('introduced')
    expect(t.prod.correct).toBe(0)
  })

  it('keeps the first error after a cued correction; a later fresh success counts separately', () => {
    const s = freshState()
    add(s, ev('te.form.progressive.1sg', { ok: false, promptId: 'p1' }), ev('te.form.progressive.1sg', { promptId: 'p1', first: false, assistance: 'cue', at: T0 + 1000 }))
    let t = mastery(s).targets['te.form.progressive.1sg']
    expect(t.unresolved).toBe(true)
    expect(t.lastError?.errorTags).toContain('person_agreement')
    add(s, ev('te.form.progressive.1sg', { promptId: 'p2', at: T0 + 60_000, novel: true }))
    t = mastery(s, T0 + 120_000).targets['te.form.progressive.1sg']
    expect(t.unresolved).toBe(false)
    expect(t.prod.correct).toBe(1)
  })

  it('listening credit is recognition only', () => {
    const s = add(freshState(), ev('te.form.progressive.3f', { skill: 'recognition', modality: 'audio' }))
    const t = mastery(s).targets['te.form.progressive.3f']
    expect(t.listening.correct).toBe(1)
    expect(t.prod.correct).toBe(0)
  })

  it('unclear audio is neither credit nor penalty', () => {
    const s = add(freshState(), ev('te.form.progressive.3m', { outcome: 'unknown', confidence: 'low', errorTags: ['asr_uncertain'] }))
    const t = mastery(s).targets['te.form.progressive.3m']
    expect(t.prod.trials).toBe(0)
    expect(t.unresolved).toBe(false)
  })

  it('does not let a good average hide a weak cell (partial mastery)', () => {
    const s = freshState()
    const u = cur.units.find((x) => x.id === 'te.l01.u03')!
    passGate(s, 'te.l01.u03')
    // he keeps failing on the latest attempts
    add(s, ev('te.form.progressive.3m', { ok: false, at: T0 + 100_000 }), ev('te.form.progressive.3m', { ok: false, at: T0 + 200_000, sessionId: 'drill-b' }))
    const m = mastery(s, T0 + 300_000)
    expect(m.units[u.id].repairCells).toContain('te.form.progressive.3m')
  })

  it('gives the same projection whatever order evidence was imported in', () => {
    const es = [ev('te.form.past.1sg', { at: T0 }), ev('te.form.past.1sg', { ok: false, at: T0 + DAY }), ev('te.form.past.1sg', { at: T0 + 2 * DAY, novel: true })]
    const a = add(freshState(), ...es)
    const b = add(freshState(), ...[...es].reverse())
    expect(mastery(a, T0 + 3 * DAY).targets['te.form.past.1sg']).toEqual(mastery(b, T0 + 3 * DAY).targets['te.form.past.1sg'])
  })

  it('stable needs delayed successes; a later lapse makes it fragile but the unit stays passed', () => {
    const s = freshState()
    passGate(s, 'te.l01.u01')
    const c = 'te.form.progressive.1sg'
    add(s, ev(c, { at: T0 + 2 * DAY, novel: true, sessionId: 'd2' }), ev(c, { at: T0 + 8 * DAY, novel: true, sessionId: 'd8' }), ev(c, { skill: 'recognition', at: T0 + 2 * DAY + HOUR, sessionId: 'd2' }), ev(c, { skill: 'recognition', at: T0 + 8 * DAY + HOUR, sessionId: 'd8' }))
    let m = mastery(s, T0 + 9 * DAY)
    expect(m.targets[c].stage).toBe('stable')
    add(s, ev(c, { ok: false, at: T0 + 10 * DAY, sessionId: 'd10' }))
    m = mastery(s, T0 + 11 * DAY)
    expect(m.targets[c].fragile).toBe(true)
    expect(m.units['te.l01.u01'].passedAt).not.toBeNull()
  })

  it('schedules constructions on the 1/3/7 ladder and resets to tomorrow on a miss', () => {
    const s = intro(freshState(), ['te.form.progressive.1sg'])
    add(s, ev('te.form.progressive.1sg', { at: T0, sessionId: 's1' }))
    let t = mastery(s).targets['te.form.progressive.1sg']
    expect(t.schedule.step).toBe(1)
    expect(Date.parse(t.schedule.due!) - T0).toBe(DAY)
    add(s, ev('te.form.progressive.1sg', { at: T0 + DAY, sessionId: 's2' }))
    t = mastery(s, T0 + DAY).targets['te.form.progressive.1sg']
    expect(t.schedule.step).toBe(2)
    add(s, ev('te.form.progressive.1sg', { ok: false, at: T0 + 4 * DAY, sessionId: 's3' }))
    t = mastery(s, T0 + 4 * DAY).targets['te.form.progressive.1sg']
    expect(t.schedule.step).toBe(1)
    expect(Date.parse(t.schedule.due!) - (T0 + 4 * DAY)).toBe(DAY)
  })

  it('counts words honestly: met, recognized (2 sessions), can use, retained (7 days)', () => {
    const s = intro(freshState(), ['te.lex.nenu'])
    add(s, ev('te.lex.nenu', { skill: 'recognition', sessionId: 'a' }))
    expect(mastery(s).words.recognized).toEqual([])
    add(s, ev('te.lex.nenu', { skill: 'recognition', sessionId: 'b', at: T0 + DAY }), ev('te.lex.nenu', { sessionId: 'b', at: T0 + DAY }), ev('te.lex.nenu', { sessionId: 'c', at: T0 + 2 * DAY }))
    let m = mastery(s, T0 + 2 * DAY)
    expect(m.words.met).toContain('te.lex.nenu')
    expect(m.words.recognized).toContain('te.lex.nenu')
    expect(m.words.productive).toContain('te.lex.nenu')
    expect(m.words.retained).toEqual([])
    add(s, ev('te.lex.nenu', { sessionId: 'd', at: T0 + 8 * DAY }))
    m = mastery(s, T0 + 8 * DAY)
    expect(m.words.retained).toContain('te.lex.nenu')
  })
})

describe('planning', () => {
  it('zero state: orientation + unit 1 only, no past/future cards', () => {
    const { packet } = plan()
    expect(packet.unitIds).toEqual(['te.l01.u00', 'te.l01.u01'])
    for (const id of packet.newItemIds) {
      const a = cur.annotations[id]
      expect(a.cellIds.some((c) => /past|future|neg/.test(c))).toBe(false)
    }
    expect(packet.newItemIds.length).toBeLessThanOrEqual(10)
    expect(packet.teachTargetIds).toContain('te.form.progressive.1sg')
  })

  it('reopening the same day reuses the pinned packet', () => {
    const r1 = plan()
    const r2 = plan(r1.s, T0 + 2 * HOUR)
    expect(r2.created).toBe(false)
    expect(r2.packet.packetId).toBe(r1.packet.packetId)
  })

  it('fresh cards are only the packet\'s; words you practise ahead stay reviewable', () => {
    const { s, packet } = plan()
    // "Nuvvu" (Unit 2), not in day one's plan.
    const nuvvu = 'w0ysb5x51s1vj'
    expect(freshEligible(nuvvu, packet)).toBe(false)
    start(s, nuvvu, T0 - 3 * DAY)
    s.explore = [nuvvu]
    const next = plan(s, T0 + 2 * DAY)
    expect(next.packet.dueCardIds).toContain(`${nuvvu}:recognize`)
  })

  it('flashcards are words only: no sentence cards are planned, and old sentence cards are no longer due', () => {
    const { s, packet } = plan()
    expect(packet.newItemIds.length).toBeGreaterThan(0)
    expect(packet.newItemIds.every((id) => s.items[id]?.kind === 'word' || cur.annotations[id]?.role === 'chunk')).toBe(true)
    // A sentence card started in an earlier version (from a reached unit) keeps its history but isn't scheduled.
    const sentence = cur.units.find((u) => u.id === 'te.l01.u01')!.newItemIds.find((id) => s.items[id]?.kind === 'sentence' && cur.annotations[id]?.role !== 'chunk')!
    start(s, sentence, T0 - 3 * DAY)
    expect(s.cards[`${sentence}:recognize`].state).not.toBe('new')
    expect(dueCardIds(s, T0 + DAY, cur)).not.toContain(`${sentence}:recognize`)
    // The weekly report's due count leaves them out too, so it doesn't grow with cards that never come back.
    expect(weeklyReport(cur, s, localDate(new Date(T0).toISOString(), TZ), T0 + DAY, TZ)).toMatch(/Due now: 0 cards/)
    const w = workState(packet, s, mastery(s), cur, T0, TZ)
    expect(w.objectives.find((o) => o.kind === 'cards')?.title).toBe("Today's new words")
  })

  it('carried-over cards from units not reached yet are held back, then resume when the unit opens', () => {
    const { s, packet } = plan()
    // "Nenu ninna gym ki vellaanu" (Unit 6) and "Nuvvu" (Unit 2), reviewed in an earlier version of Lattice.
    const pastSentence = 's0yaurtm02mc9'
    const nuvvu = 'w0ysb5x51s1vj'
    start(s, pastSentence, T0 - 3 * DAY)
    start(s, nuvvu, T0 - 3 * DAY)
    const now = T0 + 2 * DAY
    const due = dueCardIds(s, now, cur)
    expect(due).not.toContain(`${pastSentence}:recognize`)
    expect(due).not.toContain(`${nuvvu}:recognize`)
    expect(workState(packet, s, mastery(s, now), cur, now, TZ).objectives.find((o) => o.kind === 'review')?.detail).not.toMatch(/[1-9]\d* due/)
    // Held cards don't count as introducing their words.
    expect(mastery(s, now).targets['te.lex.nuvvu']?.introducedAt ?? null).toBeNull()
    expect(heldBack(cur, Object.values(s.packets))(pastSentence)).toBe(true)
    // Once a plan includes Unit 2, its carried-over card is due again; Unit 6's still waits.
    passGate(s, 'te.l01.u01', T0 + HOUR)
    const later = plan(s, now)
    expect(later.packet.unitIds).toContain('te.l01.u02')
    expect(later.packet.dueCardIds).toContain(`${nuvvu}:recognize`)
    expect(later.packet.dueCardIds).not.toContain(`${pastSentence}:recognize`)
  })

  it('missed days are not caught up: one unit, not four', () => {
    const { s } = plan()
    const later = plan(s, T0 + 5 * DAY)
    expect(later.packet.unitIds.filter((u) => u !== 'te.l01.u00').length).toBe(1)
    expect(later.packet.localDate).toBe('2026-12-13')
  })

  it('a heavy review load suspends new cards but keeps conversation (backlog)', () => {
    const s = freshState()
    const ids = Object.keys(s.items).slice(0, 120)
    for (const id of ids) start(s, id, T0 - 10 * DAY)
    s.explore = ids
    const { packet } = plan(s, T0, 60)
    expect(packet.mode).toBe('maintenance')
    expect(packet.newItemIds).toEqual([])
    expect(packet.teachTargetIds).toEqual([])
    expect(packet.allocation.muse).toBeGreaterThan(0)
  })

  it('a gate passed early opens the next unit as an optional bonus; the day\'s own work stays as it was', () => {
    const r1 = plan()
    const s = r1.s
    s.events['orient'] = { id: 'orient', at: new Date(T0).toISOString(), type: 'introduced', unitId: 'te.l01.u00', source: 'app' }
    passGate(s, 'te.l01.u01', T0 + HOUR)
    const now = T0 + 2 * HOUR
    const before = workState(r1.packet, s, mastery(s, now), cur, now, TZ)
    const r2 = plan(s, now)
    expect(r2.created).toBe(true)
    expect(r2.packet.revision).toBe(2)
    expect(r2.packet.bonus?.unitIds).toEqual(['te.l01.u02'])
    expect(activePacket(s, r2.packet.localDate)?.packetId).toBe(r2.packet.packetId)

    const after = workState(r2.packet, s, mastery(s, now), cur, now, TZ)
    expect(after.objectives.filter((o) => !o.bonus).map((o) => [o.id, o.done])).toEqual(before.objectives.map((o) => [o.id, o.done]))
    expect(after.remainingMinutes).toBe(before.remainingMinutes)
    const bonus = after.objectives.filter((o) => o.bonus)
    expect(bonus.map((o) => o.kind)).toEqual(expect.arrayContaining(['teach', 'cards']))
    expect(bonus.every((o) => !o.required && !o.done)).toBe(true)

    // Changing the day's time keeps Unit 1 as the day's unit; the bonus stays a bonus.
    const r3 = ensurePacket({ cur, state: s, mastery: mastery(s, now), now, timeZone: TZ, budgetMinutes: 60, replan: true })
    expect(r3.packet.unitIds).toEqual(['te.l01.u00', 'te.l01.u01', 'te.l01.u02'])
    expect(r3.packet.bonus?.unitIds).toEqual(['te.l01.u02'])
  })

  it('every unit passed early opens the next one, with no daily limit', () => {
    const r1 = plan()
    const s = r1.s
    s.events['orient'] = { id: 'orient', at: new Date(T0).toISOString(), type: 'introduced', unitId: 'te.l01.u00', source: 'app' }
    passGate(s, 'te.l01.u01', T0 + HOUR)
    expect(plan(s, T0 + 2 * HOUR).packet.bonus?.unitIds).toEqual(['te.l01.u02'])
    expect(plan(s, T0 + 2 * HOUR).packet.bonus?.reason).not.toMatch(/new units today/)
    passGate(s, 'te.l01.u02', T0 + 3 * HOUR)
    expect(plan(s, T0 + 3.5 * HOUR).packet.bonus?.unitIds).toEqual(['te.l01.u02', 'te.l01.u03'])
    // A third new unit in a day comes with a nudge to spread new patterns over days (never a limit).
    expect(plan(s, T0 + 3.5 * HOUR).packet.bonus?.reason).toMatch(/3 new units today/)
    passGate(s, 'te.l01.u03', T0 + 4 * HOUR)
    const now = T0 + 5 * HOUR
    const r = plan(s, now)
    expect(r.packet.bonus?.unitIds).toEqual(['te.l01.u02', 'te.l01.u03', 'te.l01.u04'])
    expect(r.packet.primaryUnitId).toBe('te.l01.u04')
    // The bonus card shows the newest unit's work only.
    const w = workState(r.packet, s, mastery(s, now), cur, now, TZ)
    const check = w.objectives.find((o) => o.id === 'bonus-check')!
    expect(check.done).toBe(false)
    expect(check.progress).toEqual([0, 1])
  })

  it('a blocked cell (3 failing sessions) opens an independent branch instead of stalling', () => {
    const s = freshState()
    s.events['orient'] = { id: 'orient', at: new Date(T0).toISOString(), type: 'introduced', unitId: 'te.l01.u00', source: 'app' }
    for (const u of ['te.l01.u01', 'te.l01.u02', 'te.l01.u03', 'te.l01.u04']) passGate(s, u)
    for (const sess of ['x1', 'x2', 'x3']) add(s, ev('te.neg.progressive', { ok: false, sessionId: sess, at: T0 + DAY }))
    const m = mastery(s, T0 + 2 * DAY)
    expect(m.units['te.l01.u05'].blocked).toBe(true)
    expect(currentUnit(cur, m)?.id).toBe('te.l01.u06')
  })

  it('work objectives are satisfied by evidence from any activity', () => {
    const { s, packet, m } = plan()
    const w = workState(packet, s, m, cur, T0, TZ)
    expect(w.objectives.find((o) => o.kind === 'teach')?.done).toBe(false)
    intro(s, packet.teachTargetIds)
    const w2 = workState(packet, s, mastery(s), cur, T0, TZ)
    expect(w2.objectives.find((o) => o.kind === 'teach')?.done).toBe(true)
  })
})

describe('unit gate progress', () => {
  // Unit 2 as one learner left it: understanding and new sentences done, four typed answers
  // (one miss), and several answers only "said aloud".
  const unit2 = () => {
    const s = freshState()
    passGate(s, 'te.l01.u01', T0 - DAY)
    const u = cur.units.find((x) => x.id === 'te.l01.u02')!
    intro(s, [...u.introduceLexemes, ...u.introduceTargets], T0 - HOUR)
    const [sg, yn] = u.gate!.cellIds
    let k = 0
    const t = () => T0 + (k++) * 1000
    for (let i = 0; i < 5; i++) add(s, ev(i % 2 ? yn : sg, { skill: 'recognition', shape: 'meaning', at: t() }))
    for (let i = 0; i < 3; i++) add(s, ev(sg, { skill: 'production', trust: 'self', at: t() }))
    add(s, ev(sg, { skill: 'transfer', novel: true, ok: false, at: t() }))
    add(s, ev(sg, { skill: 'transfer', novel: true, at: t() }))
    add(s, ev(sg, { skill: 'transfer', novel: true, shape: 'transform', at: t() }))
    add(s, ev(yn, { skill: 'transfer', novel: true, at: t() }))
    return { s, u, now: t() }
  }

  it('shows each requirement, its recent answers, and exactly how many right answers are left', () => {
    const { s, u, now } = unit2()
    const g = mastery(s, now).units[u.id].gate!
    expect(g.met).toBe(false)
    expect(g.recognition.ok).toBe(true)
    expect(g.transfer.ok).toBe(true)
    // "Said aloud" answers don't count: four typed answers, one miss.
    expect(g.production.recent).toEqual([false, true, true, true])
    expect(g.production.toGo).toBe(1)
    expect(g.nextPart).toBe('production')
    expect(g.missing[0]).toBe('Get 1 more Telugu answer right, without hints')
    // One more typed answer passes it.
    add(s, ev(u.gate!.cellIds[0], { skill: 'production', at: now + 1000 }))
    expect(mastery(s, now + 2000).units[u.id].gate!.met).toBe(true)
  })

  it('a full window that is short of right answers asks for right answers, not just more', () => {
    const { s, u, now } = unit2()
    add(s, ev(u.gate!.cellIds[0], { skill: 'production', ok: false, at: now + 1000 }))
    const g = mastery(s, now + 2000).units[u.id].gate!
    expect(g.production.recent).toEqual([false, true, true, true, false])
    // One right answer pushes the oldest miss out of the last five: 4 of 5.
    expect(g.production.toGo).toBe(1)
    add(s, ev(u.gate!.cellIds[0], { skill: 'production', ok: false, at: now + 1500 }))
    const g2 = mastery(s, now + 2000).units[u.id].gate!
    expect(g2.production.recent).toEqual([true, true, true, false, false])
    // Both misses have to leave the last five: four right answers in a row.
    expect(g2.production.toGo).toBe(4)
    expect(g2.missing[0]).toBe('Get 4 more Telugu answers right, without hints')
  })

  it('"what\'s left" practice picks typed prompts on the unit\'s new forms when saying it is what\'s missing', () => {
    const { s, u, now } = unit2()
    const r = plan(s, now)
    const set = drillSet({ cur, units: [u], packet: r.packet, mastery: mastery(s, now), answered: new Set(), mode: 'gate', seed: 'x' })
    expect(set.length).toBeGreaterThan(0)
    for (const p of set) {
      expect(p.options).toBeUndefined()
      expect(p.targetIds.some((t) => u.gate!.cellIds.includes(t))).toBe(true)
    }
  })

  it('reveal-and-grade answers count toward passing, and can be the planned new sentence', () => {
    const { s, u, now } = unit2()
    // Two recall-graded answers: the first fills the window, the second pushes the old miss out.
    add(s, ev(u.gate!.cellIds[0], { skill: 'production', trust: 'recall', modality: 'speech', at: now + 1000 }))
    expect(mastery(s, now + 2000).units[u.id].gate!.met).toBe(true)
    // Self-marked word cards and speaking still never count.
    const { s: s2, u: u2, now: n2 } = unit2()
    add(s2, ev(u2.gate!.cellIds[0], { skill: 'production', trust: 'self', at: n2 + 1000 }))
    expect(mastery(s2, n2 + 2000).units[u2.id].gate!.met).toBe(false)
  })

  it('"what\'s left" rounds bring in held-out sentences not yet answered, never answered ones', () => {
    const { s, u, now } = unit2()
    const r = plan(s, now)
    const cells = u.gate!.cellIds
    const holds = Object.values(cur.probes).filter((p) => p.tier === 'holdout' && p.targetIds.some((t) => cells.includes(t)) && (cur.units.find((x) => x.id === p.unitId)?.order ?? Infinity) <= u.order)
    expect(holds.length).toBeGreaterThan(0)
    const pick = (answered: Set<string>) => new Set(Array.from({ length: 30 }, (_, k) => drillSet({ cur, units: [u], packet: r.packet, mastery: mastery(s, now), answered, mode: 'gate', seed: `s${k}` })).flat().map((p) => p.id))
    expect(holds.some((h) => pick(new Set()).has(h.id))).toBe(true)
    const all = new Set(holds.map((h) => h.id))
    expect([...pick(all)].some((id) => all.has(id))).toBe(false)
  })
})

describe('word-meaning questions in practice', () => {
  it('a practice round asks about taught words, and two right rounds make a word recognized', () => {
    const r = plan()
    const s = r.s
    const u = cur.units.find((x) => x.id === 'te.l01.u01')!
    intro(s, [...u.introduceLexemes, ...u.introduceTargets], T0)
    const m = mastery(s, T0 + HOUR)
    const set = drillSet({ cur, units: [u], packet: r.packet, mastery: m, answered: new Set(), mode: 'practice', seed: 'w' })
    const words = set.filter((p) => p.targetIds.every((t) => t.startsWith('te.lex.')))
    expect(words.length).toBe(3)
    expect(words.every((p) => p.options && p.targetIds.every((t) => m.targets[t]?.introducedAt))).toBe(true)
    // Untaught words (Unit 2's) are never asked.
    expect(words.some((p) => p.unitId === 'te.l01.u02')).toBe(false)

    const word = words[0].targetIds[0]
    expect(m.words.recognized).not.toContain(word)
    add(s, ev(word, { skill: 'recognition', shape: 'meaning', sessionId: 'drill:practice:a', at: T0 + HOUR }))
    add(s, ev(word, { skill: 'recognition', shape: 'meaning', sessionId: 'drill:practice:b', at: T0 + 2 * HOUR }))
    expect(mastery(s, T0 + 3 * HOUR).words.recognized).toContain(word)
  })
})

describe('word forms', () => {
  const u1 = () => cur.units.find((x) => x.id === 'te.l01.u01')!
  const taught = () => intro(plan().s, [...u1().introduceLexemes, ...u1().introduceTargets], T0)

  it("counts each form of a taught headword and taught ending as met, and nothing from later units", () => {
    const f = mastery(taught(), T0 + HOUR).forms
    expect(f.met).toEqual(expect.arrayContaining(['velthunnaanu', 'chesthunnaanu', 'velthunnaaru', 'chesthunnaaru', 'nenu', 'meeru']))
    // You (informal) is Unit 2; Naaku arrives with its own unit; questions need the -aa unit.
    for (const k of ['velthunnaavu', 'naaku', 'velthunnaanaa']) expect(f.met).not.toContain(k)
    expect(f.productive).toEqual([])
  })

  it('a form you type right in two sessions is one you can use; other forms of the verb are not', () => {
    const s = taught()
    add(s, ev('te.form.progressive.1sg', { promptId: 'u01.p01', sessionId: 'drill:practice:a', at: T0 + HOUR }))
    add(s, ev('te.form.progressive.1sg', { promptId: 'u01.p01', sessionId: 'drill:practice:b', at: T0 + 2 * HOUR }))
    const f = mastery(s, T0 + 3 * HOUR).forms
    // "Nenu intiki velthunnaanu": every form in the answer counts.
    expect(f.productive).toEqual(expect.arrayContaining(['velthunnaanu', 'nenu', 'intiki']))
    expect(f.stages.chesthunnaanu).toBe('met')
    expect(f.usableSince.velthunnaanu).toBe(new Date(T0 + 2 * HOUR).toISOString())
  })

  it('a miss counts only against the form it tested, and does not undo recognizing it', () => {
    const s = taught()
    for (const [i, id] of ['a', 'b'].entries()) add(s, ev('te.form.progressive.2resp', { promptId: 'u01.p10', sessionId: `drill:practice:${id}`, at: T0 + (i + 1) * HOUR }))
    add(s, ev('te.form.progressive.2resp', { promptId: 'u01.p10', sessionId: 'drill:practice:c', ok: false, at: T0 + 3 * HOUR }))
    const f = mastery(s, T0 + 4 * HOUR).forms
    expect(f.stages.velthunnaaru).toBe('recognized')
    // Meeru, ippudu and gym ki weren't what the miss was about.
    expect(f.stages.meeru).toBe('usable')
    expect(f.stages.ippudu).toBe('usable')
  })
})

describe('free shadowing', () => {
  const sentences = (unitId: string, s: ReturnType<typeof freshState>) => {
    const u = cur.units.find((x) => x.id === unitId)!
    return [...u.newItemIds, ...u.practicePool].filter((id) => s.items[id]?.kind === 'sentence')
  }

  it('offers the sentences of units you have reached, least shadowed first, with no flashcards needed', () => {
    const { s } = plan()
    const [a, b] = sentences('te.l01.u01', s)
    const [later] = sentences('te.l01.u02', s)
    const lib = shadowLibrary(cur, s, { [a]: 5 }).map((x) => x.id)
    // Unit 2 hasn't been reached by any day plan; Unit 1's sentences are there without starting any card.
    expect(lib).not.toContain(later)
    expect(lib).toContain(b)
    expect(lib.at(-1)).toBe(a)
    expect(new Set(lib)).toEqual(new Set([...sentences('te.l01.u00', s), ...sentences('te.l01.u01', s)]))
  })

  it("free reps are effort only: they don't tick off the daily shadow task", () => {
    _setState(emptyState())
    addFreeShadowRep('x', T0)
    addFreeShadowRep('x', T0)
    addShadowRep('y', T0)
    const d = Object.values(getState().days)[0]
    expect(d.shadow).toBe(1)
    expect(d.freeShadow).toBe(2)
    expect(getState().shadowTotals).toEqual({ x: 2, y: 1 })
  })
})

describe('a day planned before syncing', () => {
  it('is replaced when its unit turns out to have been passed on an earlier day', () => {
    // A device that hadn't synced plans day two as Unit 1 (it never saw the pass)...
    const stale = plan(freshState(), T0 + DAY).packet
    expect(stale.primaryUnitId).toBe('te.l01.u01')
    // ...while the shared data shows Unit 1 was passed on day one.
    const s = passGate(freshState(), 'te.l01.u01', T0)
    s.packets[stale.packetId] = stale
    const r = ensurePacket({ cur, state: s, mastery: mastery(s, T0 + DAY + HOUR), now: T0 + DAY + HOUR, timeZone: TZ, budgetMinutes: 90 })
    expect(r.created).toBe(true)
    expect(r.packet.primaryUnitId).toBe('te.l01.u02')
    expect(r.packet.revision).toBe(stale.revision + 1)
    expect(r.packet.reasons[0]).toMatch(/Unit 1 was already passed/)
  })

  it("is kept when its unit was passed today, during the day's own work", () => {
    const r1 = plan(freshState(), T0)
    passGate(r1.s, 'te.l01.u01', T0 + HOUR)
    const r = ensurePacket({ cur, state: r1.s, mastery: mastery(r1.s, T0 + 2 * HOUR), now: T0 + 2 * HOUR, timeZone: TZ, budgetMinutes: 90 })
    // The usual path: the same plan, with the next unit opened as a bonus.
    expect(r.packet.unitIds).toContain('te.l01.u01')
    expect(r.packet.bonus?.unitIds).toEqual(['te.l01.u02'])
    expect(r.packet.reasons.join(' ')).not.toMatch(/already passed/)
  })
})
