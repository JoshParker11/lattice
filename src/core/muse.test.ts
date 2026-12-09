import { describe, expect, it } from 'vitest'
import { checkAnswer } from './drills'
import { planImport, parseResponseText, validateResponse } from './museImport'
import { ensurePacket } from './packet'
import { compilePrompt, emptyResponse } from './speakingV3'
import { cardRevision, schedule } from './srs'
import { DAY, HOUR } from './time'
import type { LearnerState, Observation, SessionResponse, VoiceSlot } from './types'
import { makeSlot, manifest, slotsToCreate } from './voiceSlots'
import { cur, freshState, mastery, start, T0, TZ } from '../test/fixtures'

async function setup(s: LearnerState = freshState(), now = T0) {
  const m = mastery(s, now)
  const { packet } = ensurePacket({ cur, state: s, mastery: m, now, timeZone: TZ, budgetMinutes: 90 })
  s.packets[packet.packetId] = packet
  const specs = slotsToCreate(s, packet, { slotsPerDay: 3, maintenanceSlot: true })
  const slots: VoiceSlot[] = []
  for (const [i, spec] of specs.entries()) {
    const slot = await makeSlot({ cur, state: s, mastery: m, packet, spec, sessionId: `00000000-0000-4000-8000-00000000000${i}`, now, snapshotRevision: 'rev-1' })
    slot.status = 'ready'
    slot.published = { prompt: true, response: true }
    s.slots[slot.sessionId] = slot
    slots.push(slot)
  }
  return { s, m, packet, slots }
}

const obs = (o: Partial<Observation>): Observation => ({
  id: 'o1', turn: 1, probeId: 'p1', targetKey: 'g1', skill: 'production', modality: 'speech', outcome: 'correct', assistance: 'none', novel: false,
  confidence: 'high', prompt: 'x', quote: 'Nenu intiki velthunnaanu', expected: '', errorTags: [], ...o,
})

function finalOf(slot: VoiceSlot, observations: Observation[], patch: Partial<SessionResponse> = {}): SessionResponse {
  return { ...emptyResponse(slot.request, slot.contractHash), status: 'final', completion: 'complete', endedAt: new Date(T0 + HOUR).toISOString(), minutes: 20, observations, ...patch }
}

describe('voice slots and contracts', () => {
  it('prepares three slots for today plus tomorrow\'s maintenance slot, with distinct probes', async () => {
    const { slots } = await setup()
    expect(slots.map((x) => x.kind)).toEqual(['daily-guided', 'flexible', 'flexible', 'maintenance'])
    const refs = slots.flatMap((x) => x.request.probes.map((p) => p.ref))
    expect(new Set(refs).size).toBe(refs.length)
    expect(slots[3].request.automation.teachingAllowed).toBe(false)
    expect(slots[0].request.automation.teachingAllowed).toBe(true)
    expect(slots[1].request.automation.priorSlots.map((p) => p.sessionId)).toEqual([slots[0].sessionId])
  })

  it('the prompt is self-contained: pinned rules, identity, targets and the result format', async () => {
    const { slots } = await setup()
    const md = compilePrompt(slots[0].request, slots[0].contractHash, '---\nx: 1\n---\n**Role.** You are Muse.')
    expect(md).toContain(slots[0].contractHash)
    expect(md).toContain('**Role.** You are Muse.')
    expect(md).toContain('వెళ్తున్నాను')
    expect(md).toContain('`status`: "final" when ready to import')
    expect(md).not.toMatch(/thinu/i)
  })

  it('lists only published slots in CURRENT.json', async () => {
    const { s, packet, slots } = await setup()
    slots[2].published.response = false
    const mf = manifest(s, packet, TZ, 1, T0, 'rev-1')
    expect(mf.slots.map((x) => x.sessionId)).not.toContain(slots[2].sessionId)
    expect(mf.slots[0].responsePath).toMatch(/response\.json$/)
  })
})

describe('reading Muse results', () => {
  it('the empty stub is not ready, and malformed or mismatched results are rejected', async () => {
    const { slots } = await setup()
    const slot = slots[0]
    expect(validateResponse(slot, emptyResponse(slot.request, slot.contractHash))).toMatchObject({ ready: false, empty: true })
    expect(parseResponseText('not json').error).toBeTruthy()
    const bad = validateResponse(slot, { ...finalOf(slot, [obs({ outcome: 'great' as never })]), contractHash: 'sha256-other' })
    expect(bad.ready).toBe(false)
    expect(bad.problems.join(' ')).toMatch(/contractHash/)
    expect(bad.problems.join(' ')).toMatch(/bad outcome/)
    const score = validateResponse(slot, finalOf(slot, [], { rubric: { ...emptyResponse(slot.request, slot.contractHash).rubric, task: { score: 5, evidence: '' } } }))
    expect(score.problems.join(' ')).toMatch(/rubric.task/)
  })

  it('accepts a pasted reply wrapped in a code fence', async () => {
    const { slots } = await setup()
    const slot = slots[0]
    const text = 'Here you go:\n```json\n' + JSON.stringify(finalOf(slot, [])) + '\n```'
    expect(validateResponse(slot, parseResponseText(text).value).ready).toBe(true)
  })

  it('novelty comes from the frozen plan, and only the first attempt per probe is scored', async () => {
    const { s, slots } = await setup()
    const slot = slots[0]
    const p = slot.request.probes.find((x) => !x.novel && x.targetKeys.length)!
    const key = p.targetKeys[0]
    const r = finalOf(slot, [obs({ id: 'o1', probeId: p.id, targetKey: key, novel: true, outcome: 'incorrect', errorTags: ['person_agreement'] }), obs({ id: 'o2', turn: 2, probeId: p.id, targetKey: key, assistance: 'cue' })])
    expect(validateResponse(slot, r).problems).toEqual([])
    const plan = await planImport(slot, r, { cards: s.cards, now: T0 + 2 * HOUR, timeZone: TZ, creditMode: 'confirm' })
    expect(plan.evidence.every((e) => e.novel === false)).toBe(true)
    expect(plan.evidence.map((e) => e.first)).toEqual([true, false])
    expect(plan.evidence[0].trust).toBe('planned')
  })

  it("Muse's own prompts are dynamic (lower trust)", async () => {
    const { s, slots } = await setup()
    const slot = slots[0]
    const r = finalOf(slot, [obs({ probeId: 'd1', targetKey: 'g1', prompt: 'Tell me where you are going.', novel: true })])
    const plan = await planImport(slot, r, { cards: s.cards, now: T0 + 2 * HOUR, timeZone: TZ, creditMode: 'confirm' })
    expect(plan.evidence[0]).toMatchObject({ trust: 'dynamic', novel: true, shape: 'conversation' })
  })

  it('spoken review credit: only an unaided, clear first answer on the same due revision', async () => {
    const s = freshState()
    start(s, 'w0ffams40phbk', T0 - 3 * DAY)
    const { slots } = await setup(s)
    const slot = slots[0]
    const review = slot.request.automation.dueReviews.find((d) => d.cardId.startsWith('w0ffams40phbk'))!
    expect(review).toBeTruthy()
    const good = finalOf(slot, [obs({ probeId: review.probeId, targetKey: review.probeId })])
    let plan = await planImport(slot, good, { cards: s.cards, now: T0 + HOUR, timeZone: TZ, creditMode: 'confirm' })
    expect(plan.credits[0]).toMatchObject({ status: 'pending', cardId: review.cardId })
    const helped = finalOf(slot, [obs({ probeId: review.probeId, targetKey: review.probeId, assistance: 'cue' })])
    plan = await planImport(slot, helped, { cards: s.cards, now: T0 + HOUR, timeZone: TZ, creditMode: 'auto' })
    expect(plan.credits[0].status).toBe('skipped')
    // The card was reviewed in the app first: the voice trial can't advance it again.
    s.cards[review.cardId] = schedule(s.cards[review.cardId], 3, T0 + 30 * 60_000)
    expect(cardRevision(s.cards[review.cardId])).not.toBe(review.cardRevision)
    plan = await planImport(slot, good, { cards: s.cards, now: T0 + HOUR, timeZone: TZ, creditMode: 'auto' })
    expect(plan.credits[0]).toMatchObject({ status: 'skipped', reason: expect.stringMatching(/elsewhere/) })
  })

  it('a stale slot imports evidence but no teaching and no review credit', async () => {
    const s = freshState()
    start(s, 'w0ffams40phbk', T0 - 3 * DAY)
    const { slots } = await setup(s)
    const slot = slots[0]
    const review = slot.request.automation.dueReviews[0]
    const teachKey = Object.entries(slot.request.targets).find(([, t]) => t.role === 'teach')![0]
    const r = finalOf(slot, [obs({ probeId: review.probeId, targetKey: review.probeId })], { introducedKeys: [teachKey] })
    const plan = await planImport(slot, r, { cards: s.cards, now: T0 + 2 * DAY, timeZone: TZ, creditMode: 'auto' })
    expect(plan.stale).toBe(true)
    expect(plan.events).toEqual([])
    expect(plan.credits[0].status).toBe('skipped')
    expect(plan.evidence.length).toBeGreaterThan(0)
  })

  it('the same response always has the same digest (idempotent import key)', async () => {
    const { s, slots } = await setup()
    const r = finalOf(slots[0], [])
    const a = await planImport(slots[0], r, { cards: s.cards, now: T0 + HOUR, timeZone: TZ, creditMode: 'off' })
    const b = await planImport(slots[0], JSON.parse(JSON.stringify(r)), { cards: s.cards, now: T0 + HOUR, timeZone: TZ, creditMode: 'off' })
    expect(a.digest).toBe(b.digest)
    expect(a.evidence.map((e) => e.id)).toEqual(b.evidence.map((e) => e.id))
  })
})

describe('answer checking', () => {
  const probe = Object.values(cur.probes).find((p) => p.check?.verb === 'velthunnaanu' && p.check.required.includes('intiki'))!

  it('accepts the answer with or without the subject, and in Telugu script', () => {
    expect(checkAnswer(probe, probe.expected[0], cur).outcome).toBe('correct')
    expect(checkAnswer(probe, probe.expected[0].replace(/^Nenu /i, ''), cur).outcome).toBe('correct')
    expect(checkAnswer(probe, probe.expectedTe!, cur).outcome).toBe('correct')
  })

  it('diagnoses person, tense, polarity and vowel length', () => {
    const base = probe.expected[0].toLowerCase().replace(/[.?]/g, '')
    expect(checkAnswer(probe, base.replace('velthunnaanu', 'velthunnaaru'), cur).errorTags).toContain('person_agreement')
    expect(checkAnswer(probe, base.replace('velthunnaanu', 'vellaanu'), cur).errorTags).toContain('tense_aspect')
    expect(checkAnswer(probe, base.replace('velthunnaanu', 'vellatledu'), cur).errorTags).toContain('polarity')
    expect(checkAnswer(probe, base.replace('velthunnaanu', 'velthunnanu'), cur).note).toMatch(/Vowel length/)
  })

  it('keeps grammar credit when only a noun is missing (vocabulary gap)', () => {
    const r = checkAnswer(probe, 'Nenu velthunnaanu', cur)
    expect(r.outcome).toBe('correct')
    expect(r.errorTags).toContain('lexeme_recall')
  })
})
