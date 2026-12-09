// Sentence frames: subject, time, recipient, place, object, verb, tense, polarity, question.
// A frame composes into romanization (Lesson 1 word order: subject, time, recipient, place,
// object, verb), verified script, and natural English.

import type { Tense } from '../../src/core/types'
import { analyze, cellId, OBJECTS, PLACES, questionForm, scriptOf, SUBJECTS, TIMES, verbForm, type Analysis, type Verb, VERBS } from './lexicon'

export interface Frame {
  s: string
  t?: 'ippudu' | 'ninna' | 'repu' | 'eppudu'
  r?: string
  p?: 'intiki' | 'office' | 'park' | 'gym' | 'dallas' | 'ekkadiki'
  o?: 'vanta' | 'phone' | 'help' | 'message' | 'emi'
  v: Verb
  tense: Tense
  neg?: boolean
  q?: boolean
}

export interface Composed extends Analysis {
  rom: string
  te: string
  en: string
  tokens: string[]
  verb: string
  frame: Frame
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function tokensFor(f: Frame): { tokens: string[]; verb: string } {
  const person = SUBJECTS[f.s].person
  let verb = verbForm(f.v, f.tense, person, f.neg)
  if (f.q) verb = questionForm(verb)
  const tokens = [f.s]
  if (f.t) tokens.push(f.t)
  if (f.r) tokens.push(f.r)
  if (f.p) tokens.push(...(f.p === 'ekkadiki' ? ['ekkadiki'] : PLACES[f.p].tokens))
  if (f.o) tokens.push(f.o)
  tokens.push(verb)
  return { tokens, verb }
}

export function englishOf(f: Frame): string {
  const S = SUBJECTS[f.s]
  const p = S.person
  const be = p === '1sg' ? 'am' : p === '3m' || p === '3f' ? 'is' : 'are'
  const subj = S.en
  const objWord = f.o && f.o !== 'emi' ? OBJECTS[f.o] : undefined
  const ve = f.v === 'go' ? VERBS.go.en : !objWord ? VERBS.do.en : !f.r && objWord.bare ? objWord.bare : objWord.en
  const recipient = f.r ? (objWord?.forRecipient ? ` for ${SUBJECTS[DATIVE_BASE(f.r)].obj}` : ` ${SUBJECTS[DATIVE_BASE(f.r)].obj}`) : ''
  const place = f.p && f.p !== 'ekkadiki' ? PLACES[f.p].en : ''
  const time = f.t ? TIMES[f.t].en : ''
  const tail = `${recipient}${place}${time}`
  const wh = f.p === 'ekkadiki' ? 'Where' : f.o === 'emi' ? 'What' : f.t === 'eppudu' ? 'When' : ''
  if (wh) {
    if (f.tense === 'progressive') return `${wh} ${be} ${subj} ${ve.ing}${tail}?`
    if (f.tense === 'past') return `${wh} did ${subj} ${ve.base}${tail}?`
    return `${wh} will ${subj} ${ve.base}${tail}?`
  }
  if (f.q) {
    if (f.tense === 'progressive') return `${cap(be)} ${subj} ${ve.ing}${tail}?`
    if (f.tense === 'past') return `Did ${subj} ${ve.base}${tail}?`
    return `Will ${subj} ${ve.base}${tail}?`
  }
  const Subj = cap(subj)
  if (f.neg) {
    if (f.tense === 'progressive') return `${p === '1sg' ? "I'm not" : `${Subj} ${be === 'is' ? "isn't" : "aren't"}`} ${ve.ing}${tail}.`
    if (f.tense === 'past') return `${Subj} didn't ${ve.base}${tail}.`
    return `${Subj} won't ${ve.base}${tail}.`
  }
  if (f.tense === 'progressive') return `${Subj} ${be} ${ve.ing}${tail}.`
  if (f.tense === 'past') return `${Subj} ${ve.past}${tail}.`
  return `${Subj} will ${ve.base}${tail}.`
}

function DATIVE_BASE(dative: string): string {
  const hit = Object.entries(SUBJECTS).find(([, s]) => s.dative === dative)
  if (!hit) throw new Error(`Unknown dative ${dative}`)
  return hit[0]
}

export function compose(f: Frame): Composed {
  if (f.o === 'help' || f.o === 'message') {
    if (!f.r) throw new Error(`${f.o} needs a recipient`)
  }
  const { tokens, verb } = tokensFor(f)
  const question = f.q || f.p === 'ekkadiki' || f.o === 'emi' || f.t === 'eppudu'
  const rom = cap(tokens.join(' ')) + (question ? '?' : '.')
  const a = analyze(rom)
  const expectCell = cellId(f.tense, SUBJECTS[f.s].person, f.neg)
  if (!a.cellIds.includes(expectCell)) throw new Error(`"${rom}" should realise ${expectCell}`)
  return { ...a, rom, te: scriptOf(rom), en: englishOf(f), tokens, verb, frame: f }
}

/** A short pronoun gloss for prompts, so "you" or "we" is never ambiguous. */
export function subjectHint(s: string): string {
  return SUBJECTS[s].hint
}
