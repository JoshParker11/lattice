import { describe, expect, it } from 'vitest'
import { checkAnswer } from './drills'
import { cur } from '../test/fixtures'

describe('answer checking', () => {
  const probe = Object.values(cur.probes).find((p) => p.check?.verb === 'velthunnaanu' && p.check.required.includes('intiki'))!

  it('accepts the answer with or without the subject, and in Telugu script', () => {
    expect(checkAnswer(probe, probe.expected[0], cur).outcome).toBe('correct')
    expect(checkAnswer(probe, probe.expected[0].replace(/^Nenu /i, ''), cur).outcome).toBe('correct')
    expect(checkAnswer(probe, probe.expectedTe!, cur).outcome).toBe('correct')
  })

  it('diagnoses person, tense and polarity', () => {
    const base = probe.expected[0].toLowerCase().replace(/[.?]/g, '')
    expect(checkAnswer(probe, base.replace('velthunnaanu', 'velthunnaaru'), cur).errorTags).toContain('person_agreement')
    expect(checkAnswer(probe, base.replace('velthunnaanu', 'vellaanu'), cur).errorTags).toContain('tense_aspect')
    expect(checkAnswer(probe, base.replace('velthunnaanu', 'vellatledu'), cur).errorTags).toContain('polarity')
  })

  it("doesn't fail an answer for romanization spelling, and says how it read it", () => {
    const base = probe.expected[0].toLowerCase().replace(/[.?]/g, '')
    for (const typo of ['velthunnanu', 'velthunanu', 'veltunnaanu', 'velthunnaanuu']) {
      const r = checkAnswer(probe, base.replace('velthunnaanu', typo), cur)
      expect(r.outcome, typo).toBe('correct')
      expect(r.note, typo).toMatch(new RegExp(`“${typo}” as velthunnaanu`))
    }
    // Misspelt nouns are read the same way.
    expect(checkAnswer(probe, base.replace('intiki', 'intik'), cur).outcome).toBe('correct')
  })

  it('still marks a different real form as a mistake (long and short vowels change the meaning)', () => {
    const went = Object.values(cur.probes).find((p) => p.check?.verb === 'vellaanu')!
    const r = checkAnswer(went, went.expected[0].toLowerCase().replace(/[.?]/g, '').replace('vellaanu', 'vellanu'), cur)
    expect(r.outcome).toBe('incorrect')
    expect(r.errorTags.some((t) => ['tense_aspect', 'polarity'].includes(t))).toBe(true)
  })

  it('keeps grammar credit when only a noun is missing, but the whole message is partial', () => {
    const r = checkAnswer(probe, 'Nenu velthunnaanu', cur)
    expect(r.outcome).toBe('partial')
    expect(r.errorTags).toContain('lexeme_recall')
    for (const t of probe.targetIds) if (cur.cells[t]) expect(r.targets?.[t]).toBe('correct')
  })
})

describe('Lesson 2 answer checking', () => {
  const l2 = Object.values(cur.probes).filter((p) => p.unitId.startsWith('te.l02.') && p.check)
  const find = (rom: string) => l2.find((p) => p.expected[0] === rom)!

  it('accepts every typed Lesson 2 answer as written, and in Telugu script', () => {
    for (const p of l2) {
      for (const e of p.expected) expect(checkAnswer(p, e, cur).outcome, `${p.id}: ${e}`).toBe('correct')
      expect(checkAnswer(p, p.expectedTe!, cur).outcome, `${p.id}: ${p.expectedTe}`).toBe('correct')
    }
  })

  it('marks a meaning-flipping extra word as wrong', () => {
    const p = find('Neeku pizza ishtam.')
    expect(checkAnswer(p, 'Neeku pizza ishtam ledu', cur).errorTags).toContain('polarity')
  })

  it('marks -ki for -lo as a case error, but takes d for dh and joined suffixes', () => {
    const p = find('Athanu office lo unnaadu.')
    expect(checkAnswer(p, 'Athanu office ki unnaadu', cur).errorTags).toContain('case_marker')
    expect(checkAnswer(p, 'athanu officelo unnaadu', cur).outcome).toBe('correct')
    const q = find('Aame mall lo ledu.')
    expect(checkAnswer(q, 'Aame mall lo ledhu', cur).outcome).toBe('correct')
  })
})

describe('Lesson 2 in the curriculum', () => {
  it('comes after Lesson 1, with its own unit codes and no shared probe ids', () => {
    const i14 = cur.units.findIndex((u) => u.id === 'te.l01.u14')
    const l2 = cur.units.filter((u) => u.id.startsWith('te.l02.'))
    expect(l2).toHaveLength(12)
    expect(l2.every((u) => cur.units.indexOf(u) > i14)).toBe(true)
    expect(l2.map((u) => u.code)).toEqual(Array.from({ length: 12 }, (_, k) => `2.${k + 1}`))
    // Gates must be on Lesson 2's own cells, or the gate would pass from Lesson 1 evidence.
    const l1Cells = new Set(cur.units.filter((u) => u.id.startsWith('te.l01.')).flatMap((u) => u.introduceTargets))
    for (const u of l2) for (const c of u.gate?.cellIds ?? []) expect(l1Cells.has(c), `${u.id} gates on ${c}`).toBe(false)
  })
})
