import { describe, expect, it } from 'vitest'
import { buildSnapshot } from './snapshot'
import { HOUR } from './time'
import { add, cur, ev, freshState, mastery, passGate, start, T0, TZ } from '../test/fixtures'

describe('learner snapshot', () => {
  const setup = () => {
    const s = freshState()
    passGate(s, 'te.l01.u01', T0)
    const u1 = cur.units.find((u) => u.id === 'te.l01.u01')!
    s.events['intro-unit:u01'] = { id: 'intro-unit:u01', at: new Date(T0).toISOString(), type: 'introduced', unitId: u1.id, source: 'app' }
    // One practice sentence answered right in two sessions, another missed.
    const [a, b] = u1.probeIds.map((id) => cur.probes[id]).filter((p) => !p.options && p.tier === 'practice')
    for (const [k, sess] of ['s1', 's2'].entries())
      for (const t of a.targetIds) add(s, ev(t, { promptId: a.id, sessionId: sess, attemptId: `${sess}:${a.id}`, at: T0 + (k + 1) * 24 * HOUR }))
    for (const t of b.targetIds) add(s, ev(t, { promptId: b.id, sessionId: 's3', attemptId: `s3:${b.id}`, ok: false, at: T0 + 3 * 24 * HOUR }))
    const word = cur.lexemes['te.lex.nenu']
    start(s, word.itemIds[0], T0)
    const now = T0 + 4 * 24 * HOUR
    return { s, now, a, b, snap: buildSnapshot(cur, s, mastery(s, now), { now, timeZone: TZ, shadowTotals: {} }) }
  }

  it('lists the words you have met, with their levels and flashcards', () => {
    const { snap } = setup()
    const nenu = snap.words.find((w) => w.id === 'te.lex.nenu')!
    expect(nenu.rom).toBe('Nenu')
    expect(nenu.te).toBeTruthy()
    expect(nenu.en).toBeTruthy()
    expect((nenu.flashcards as { teToEn: unknown }).teToEn).not.toBeNull()
    // Nothing from units you haven't reached.
    expect(snap.words.some((w) => w.id === 'te.lex.repu')).toBe(false)
  })

  it('rates each sentence you have seen by how well you know it', () => {
    const { snap, a, b } = setup()
    const sig = (r: string) => r.toLowerCase().replace(/[.,!?]/g, '').trim()
    const find = (rom: string) => snap.sentences.find((x) => sig(x.rom) === sig(rom))!
    expect(find(a.expected[0]).familiarity).toBe('solid')
    expect(find(a.expected[0]).answers.sessionsRightUnaided).toBe(2)
    expect(find(b.expected[0]).familiarity).toBe('practised')
    // Unit pages you've been taught count as seen, with Telugu script and English.
    const shown = snap.sentences.filter((x) => x.seenIn.includes('learn'))
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.every((x) => x.te && x.en)).toBe(true)
    expect(snap.summary.sentences).toMatchObject({ total: snap.sentences.length })
  })

  it('reports units, grammar and activity', () => {
    const { snap } = setup()
    expect(snap.units.find((u) => u.code === '1')?.passedAt).toBeTruthy()
    expect(snap.grammar.length).toBeGreaterThan(0)
    expect(snap.activity.daysStudied).toBeGreaterThan(0)
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap)
  })
})
