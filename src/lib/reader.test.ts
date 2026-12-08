import { describe, expect, it } from 'vitest'
import { bare, coverage, parseText, patternsOf, sentencePatterns, storyProblems, storyToReader, type ReaderText, type StoryFile } from './reader'

describe('reader', () => {
  it('strips punctuation but keeps Telugu vowel signs', () => {
    expect(bare('బయటపడ్డారు?')).toBe('బయటపడ్డారు')
    expect(bare('"telugu,"')).toBe('telugu')
  })

  it('spots grammar patterns from word endings', () => {
    expect(patternsOf('vachchaaru.')).toEqual(['past-they'])
    expect(patternsOf('jarigindi')).toEqual(['past-it'])
    expect(patternsOf('Bhaaratadeshamlo')).toEqual(['loc'])
    expect(patternsOf('kaanee')).toEqual(['link'])
    expect(patternsOf('74000')).toEqual([])
  })

  it('lists a sentence\'s patterns with the words that show them', () => {
    const s = { ro: '', toks: [{ t: 'oorlo', p: ['loc'] }, { t: 'unnaaru.', p: ['past-they'] }, { t: 'intlo', p: ['loc'] }] }
    expect(sentencePatterns(s).map((g) => [g.pattern.id, g.tokens])).toEqual([
      ['past-they', ['unnaaru']],
      ['loc', ['oorlo', 'intlo']],
    ])
  })

  it('checks an import', () => {
    const ok: ReaderText = {
      lattice: 'reader/1',
      id: 'x',
      title: 'X',
      kind: 'video',
      sections: [],
      sentences: [{ ro: 'a', toks: [{ t: 'a', w: 0 }] }],
      words: [{ ro: 'a', te: 'అ', en: 'a', n: 1 }],
    }
    expect(parseText(JSON.stringify(ok)).id).toBe('x')
    expect(() => parseText("nope")).toThrow(/isn.t JSON/)
    expect(() => parseText('{"lattice":"other"}')).toThrow(/Lattice text/)
    expect(() => parseText(JSON.stringify({ ...ok, sentences: [{ ro: 'a', toks: [{ t: 'a', w: 5 }] }] }))).toThrow(/isn't in the list/)
  })

  const story: StoryFile = {
    lattice: 'story/1',
    id: 'l1-test',
    title: 'Test',
    titleEn: 'Test',
    level: 1,
    date: '2026-12-08',
    sentences: [
      {
        te: 'రవి ఇంటికి వెళ్ళాడు.',
        ro: 'Ravi intiki vellaadu.',
        en: 'Ravi went home.',
        words: [
          { en: 'Ravi', name: true },
          { en: '(to) home', base: 'illu', baseTe: 'ఇల్లు', baseEn: 'house, home', g: 'to: -ki' },
          { en: 'he went', base: 'vellatam', baseTe: 'వెళ్ళటం', baseEn: 'to go', g: 'past, he: -aadu' },
        ],
      },
      {
        te: 'నేను వెళ్ళాను.',
        ro: 'Nenu vellaanu.',
        en: 'I went.',
        words: [{ en: 'I' }, { en: 'I went', base: 'vellatam', baseTe: 'వెళ్ళటం', baseEn: 'to go', g: 'past, I: -aanu' }],
      },
    ],
  }

  it('checks a story: words line up across te, ro and the glosses', () => {
    expect(storyProblems(story)).toEqual([])
    const bad = { ...story, sentences: [{ ...story.sentences[0], ro: 'Ravi intiki' }] }
    expect(storyProblems(bad)).toEqual(['sentence 1: 3 words in te but 2 in ro'])
    expect(() => parseText(JSON.stringify(bad))).toThrow(/3 words in te but 2 in ro/)
  })

  it('turns a story into a text with one dictionary entry per base form', () => {
    const r = storyToReader(story)
    expect(r.kind).toBe('story')
    expect(r.words.map((w) => w.ro)).toEqual(['Ravi', 'illu', 'vellatam', 'nenu'])
    const went = r.sentences[0].toks[2]
    expect(went).toMatchObject({ t: 'vellaadu.', te: 'వెళ్ళాడు.', en: 'he went', g: 'past, he: -aadu' })
    expect(r.words[went.w!]).toMatchObject({ en: 'to go', n: 2 })
    expect(r.sentences[0].toks[0].en).toBeUndefined()
    expect(r.sections).toEqual([{ title: '', from: 0, to: 1 }])
  })

  it('counts how much of a text is familiar, by form first, then by dictionary form', () => {
    const r = storyToReader(story)
    const status = (te: string) => (te === 'వెళ్ళాను' ? 'known' : te === 'ఇల్లు' ? 'learning' : 'new') as 'known' | 'learning' | 'new'
    // Names don't count: intiki (via illu) learning, vellaadu new, nenu new, vellaanu known.
    expect(coverage(r, status)).toEqual({ tokens: 4, known: 1, learning: 1, newWords: 2 })
  })
})
