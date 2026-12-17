// Builds every surface form of a baseline verb from its stems: the Lesson 1 tenses (now, past,
// future, won't, not now, didn't) for all seven persons, plus the forms the Lesson 3 structures need.

import type { Person } from '../../../src/core/types'
import type { ExtraForms, Pair, VerbEntry } from './types'

export const PERSONS7: Person[] = ['1sg', '1pl', '2sg', '2resp', '3m', '3f', '3pl']

/** Long endings (past, future, now) and short ones (won't, can, can't), in PERSONS7 order. */
const LONG: Pair[] = [['aanu', 'ాను'], ['aamu', 'ాము'], ['aavu', 'ావు'], ['aaru', 'ారు'], ['aadu', 'ాడు'], ['', ''], ['aaru', 'ారు']]
const SHORT: Pair[] = [['nu', 'ను'], ['mu', 'ము'], ['vu', 'వు'], ['ru', 'రు'], ['du', 'డు'], ['dhu', 'దు'], ['ru', 'రు']]

const join = (a: Pair, b: Pair): Pair => [a[0] + b[0], a[1] + b[1]]

export interface SurfaceForm {
  rom: string
  te: string
  /** Grammar cells the form realises (te.form.past.3m, te.must, …). */
  cellIds: string[]
  persons: Person[]
  tense?: 'progressive' | 'past' | 'future'
  neg: boolean
  /** Which kind of form, for teaching tables. */
  kind: string
}

const cellFor = (tense: 'progressive' | 'past' | 'future', p: Person) => `te.form.${tense}.${p}`

/** Every form of a baseline verb. */
export function verbForms(v: VerbEntry): SurfaceForm[] {
  const out: SurfaceForm[] = []
  const add = (pair: Pair, kind: string, cell: string, persons: Person[], extra: Partial<SurfaceForm> = {}) => {
    const rom = pair[0].toLowerCase()
    const had = out.find((f) => f.rom === rom)
    if (had) {
      for (const p of persons) if (!had.persons.includes(p)) had.persons.push(p)
      if (!had.cellIds.includes(cell)) had.cellIds.push(cell)
      return
    }
    out.push({ rom, te: pair[1], cellIds: [cell], persons: [...persons], neg: false, kind, ...extra })
  }
  PERSONS7.forEach((p, i) => {
    const past = p === '3f' ? (v.past3f ?? join(v.past, ['indi', 'ింది'])) : join(v.past, LONG[i])
    const fut = p === '3f' ? (v.future3f ?? join(v.future, ['undi', 'ుంది'])) : join(v.future, LONG[i])
    const prog = p === '3f' ? (v.progressive3f ?? join(v.future, ['ondi', 'ోంది'])) : join(v.progressive, LONG[i])
    add(prog, 'now', cellFor('progressive', p), [p], { tense: 'progressive' })
    add(past, 'past', cellFor('past', p), [p], { tense: 'past' })
    add(fut, 'future', cellFor('future', p), [p], { tense: 'future' })
    add(join(v.negative, SHORT[i]), "won't", `te.neg.future.${p}`, [p], { tense: 'future', neg: true })
    add(join(v.can, SHORT[i]), 'can', 'te.can', [p], { tense: 'future' })
    // Can't for he / she reads the same as "didn't" (cheyaledu): only the other persons get a can't form.
    if (p !== '3m' && p !== '3f') add(join(v.cannot, SHORT[i]), "can't", 'te.cannot', [p], { tense: 'future', neg: true })
  })
  add(v.negNow, 'not now', 'te.neg.progressive', [...PERSONS7], { tense: 'progressive', neg: true })
  add(v.negPast, "didn't", 'te.neg.past', [...PERSONS7], { tense: 'past', neg: true })
  for (const [k, cell] of EXTRA_CELLS) {
    const pair = v[k]
    if (pair) add(pair, k, cell, [])
  }
  return out
}

/** The structure forms every verb has, and the cell each realises. */
export const EXTRA_CELLS: [keyof ExtraForms, string][] = [
  ['participle', 'te.chain'],
  ['must', 'te.must'],
  ['imperative', 'te.imp'],
  ['polite', 'te.imp.polite'],
  ['dont', 'te.imp.dont'],
  ['letUs', 'te.lets'],
  ['relPast', 'te.rel.past'],
  ['relNonPast', 'te.rel.nonpast'],
  ['conditional', 'te.cond'],
  ['when', 'te.when'],
  ['wantTo', 'te.wantto'],
  ['may', 'te.may'],
]

/** The structure forms of the Lesson 1–2 verbs (go, do, watch, eat) and be. */
export function extraForms(x: ExtraForms): SurfaceForm[] {
  const out: SurfaceForm[] = []
  for (const [k, cell] of EXTRA_CELLS) {
    const pair = x[k]
    if (pair) out.push({ rom: pair[0].toLowerCase(), te: pair[1], cellIds: [cell], persons: [], neg: false, kind: k })
  }
  PERSONS7.forEach((p, i) => {
    out.push({ rom: (x.can[0] + SHORT[i][0]).toLowerCase(), te: x.can[1] + SHORT[i][1], cellIds: ['te.can'], persons: [p], neg: false, kind: 'can', tense: 'future' })
    if (p !== '3m' && p !== '3f') out.push({ rom: (x.cannot[0] + SHORT[i][0]).toLowerCase(), te: x.cannot[1] + SHORT[i][1], cellIds: ['te.cannot'], persons: [p], neg: true, kind: "can't", tense: 'future' })
  })
  return out
}
