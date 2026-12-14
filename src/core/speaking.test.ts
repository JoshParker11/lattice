import { describe, expect, it } from 'vitest'
import { ensurePacket, workState } from './packet'
import { buildSession, sessionEvent, turnEvidence } from './speaking'
import { DAY, HOUR } from './time'
import { add, cur, freshState, mastery, passGate, T0, TZ } from '../test/fixtures'
import type { LearnerState } from './types'

/** Units 1 and 2 passed on earlier days; today is Unit 3. */
function unit3Day() {
  const s = passGate(passGate(freshState(), 'te.l01.u01', T0 - 2 * DAY), 'te.l01.u02', T0 - DAY)
  for (const at of [T0 - 2 * DAY + HOUR, T0 - DAY + HOUR, T0 + HOUR]) {
    const r = ensurePacket({ cur, state: s, mastery: mastery(s, at), now: at, timeZone: TZ, budgetMinutes: 90 })
    if (r.created) s.packets[r.packet.packetId] = r.packet
  }
  const packet = Object.values(s.packets).filter((p) => p.status === 'active').sort((a, b) => b.localDate.localeCompare(a.localDate))[0]
  expect(packet.unitIds).toContain('te.l01.u03')
  return { s, packet, m: mastery(s, T0 + HOUR) }
}

const order = (id: string) => cur.units.find((u) => u.id === id)!.order

describe('speaking sessions', () => {
  it("are built from today's unit, with a little review, in four parts", () => {
    const { s, packet, m } = unit3Day()
    const ses = buildSession({ cur, state: s, mastery: m, packet, seed: 'a' })
    const kinds = new Set(ses.turns.map((t) => t.kind))
    expect([...kinds]).toEqual(['repeat', 'say', 'roleplay', 'respond'])
    const say = ses.turns.filter((t) => t.kind === 'say')
    expect(say.filter((t) => t.unitId === 'te.l01.u03').length).toBeGreaterThanOrEqual(3)
    // Nothing from units you haven't reached.
    expect(ses.turns.every((t) => order(t.unitId) <= order('te.l01.u03'))).toBe(true)
    expect(ses.turns.find((t) => t.kind === 'roleplay')!.scene?.you).toBe('B')
  })

  it('the next session switches your role-play part and favours sentences not yet said', () => {
    const { s, packet, m } = unit3Day()
    const first = buildSession({ cur, state: s, mastery: m, packet, seed: 'a' })
    for (const t of first.turns) add(s, ...turnEvidence(first, t, 'right', new Date(T0 + 2 * HOUR).toISOString(), true))
    const second = buildSession({ cur, state: s, mastery: mastery(s, T0 + 3 * HOUR), packet, seed: 'b', index: 1 })
    expect(second.turns.find((t) => t.kind === 'roleplay')!.scene?.you).toBe('A')
    const said = new Set(first.turns.filter((t) => t.kind === 'say').map((t) => t.promptId))
    const again = second.turns.filter((t) => t.kind === 'say' && t.unitId === 'te.l01.u03' && said.has(t.promptId))
    expect(again.length).toBeLessThan(first.turns.filter((t) => t.kind === 'say' && t.unitId === 'te.l01.u03').length)
  })

  it('a sentence you missed comes back in the next session', () => {
    const { s, packet, m } = unit3Day()
    const first = buildSession({ cur, state: s, mastery: m, packet, seed: 'a' })
    const say = first.turns.filter((t) => t.kind === 'say')
    const missed = say[0]
    for (const t of first.turns) add(s, ...turnEvidence(first, t, t === missed ? 'missed' : 'right', new Date(T0 + 2 * HOUR).toISOString(), true))
    for (const seed of ['b', 'c', 'd']) {
      const next = buildSession({ cur, state: s, mastery: mastery(s, T0 + 3 * HOUR), packet, seed, index: 1 })
      expect(next.turns.some((t) => t.promptId === missed.promptId)).toBe(true)
    }
  })

  it("self-marked answers count toward forms you can use, never toward a unit's check", () => {
    const { s, packet, m } = unit3Day()
    const before = m.units['te.l01.u03'].gate!
    for (const k of ['a', 'b']) {
      const ses = buildSession({ cur, state: s, mastery: m, packet, seed: k })
      for (const t of ses.turns) add(s, ...turnEvidence(ses, t, 'right', new Date(T0 + 2 * HOUR).toISOString(), true))
    }
    const after = mastery(s, T0 + 3 * HOUR)
    expect(after.units['te.l01.u03'].gate!.production.n).toBe(before.production.n)
    expect(after.units['te.l01.u03'].passedAt).toBeNull()
    expect(after.forms.productive.length).toBeGreaterThan(m.forms.productive.length)
  })

  it("finishing a session ticks off the day's speaking task", () => {
    const { s, packet, m } = unit3Day()
    const speak = (st: LearnerState) => workState(packet, st, mastery(st, T0 + 2 * HOUR), cur, T0 + 2 * HOUR, TZ).objectives.find((o) => o.id === 'speak')!
    expect(speak(s).done).toBe(false)
    const ses = buildSession({ cur, state: s, mastery: m, packet, seed: 'a' })
    const e = sessionEvent(ses, { right: 5, close: 2, missed: 1 }, new Date(T0 + HOUR + 30 * 60_000).toISOString())
    s.events[e.id] = e
    expect(speak(s).done).toBe(true)
  })

  it('an opened bonus unit is part of the next session; the day\'s one speaking task covers it', () => {
    const r1 = ensurePacket({ cur, state: freshState(), mastery: mastery(freshState(), T0), now: T0, timeZone: TZ, budgetMinutes: 90 })
    const s = freshState()
    s.packets[r1.packet.packetId] = r1.packet
    passGate(s, 'te.l01.u01', T0 + HOUR)
    const r2 = ensurePacket({ cur, state: s, mastery: mastery(s, T0 + 2 * HOUR), now: T0 + 2 * HOUR, timeZone: TZ, budgetMinutes: 90 })
    expect(r2.packet.bonus?.unitIds).toEqual(['te.l01.u02'])
    s.packets[r2.packet.packetId] = r2.packet
    const ses = buildSession({ cur, state: s, mastery: mastery(s, T0 + 2 * HOUR), packet: r2.packet, seed: 'x' })
    expect(ses.unitIds).toContain('te.l01.u02')
    expect(ses.turns.some((t) => t.unitId === 'te.l01.u02')).toBe(true)
    const e = sessionEvent(ses, { right: 1, close: 0, missed: 0 }, new Date(T0 + 3 * HOUR).toISOString())
    s.events[e.id] = e
    const w = workState(r2.packet, s, mastery(s, T0 + 3 * HOUR), cur, T0 + 3 * HOUR, TZ)
    expect(w.objectives.find((o) => o.id === 'speak')?.done).toBe(true)
    expect(w.objectives.some((o) => o.bonus && (o.kind === 'speak' || o.kind === 'practice'))).toBe(false)
  })
})
