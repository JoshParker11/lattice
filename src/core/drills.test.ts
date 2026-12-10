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
