// The curriculum and study sets that ship with the app (content/), bundled at build time.
// Pure data: no learner state here.

import constructionsJson from '../../content/curriculum/te/constructions.json'
import contrastsJson from '../../content/curriculum/te/contrasts.json'
import inputJson from '../../content/curriculum/te/input.json'
import lesson1Json from '../../content/curriculum/te/lesson-01.json'
import lesson2Json from '../../content/curriculum/te/lesson-02.json'
import lesson3Json from '../../content/curriculum/te/lesson-03.json'
import lesson4Json from '../../content/curriculum/te/lesson-04.json'
import lexemesJson from '../../content/curriculum/te/lexemes.json'
import lexiconJson from '../../content/curriculum/te/lexicon.json'
import practiceJson from '../../content/curriculum/te/practice.json'
import annotations1Json from '../../content/sets/telugu-lesson-1-week-1-study-set/annotations.json'
import corpus1Json from '../../content/sets/telugu-lesson-1-week-1-study-set/set.json'
import annotations2Json from '../../content/sets/telugu-lesson-2-study-set/annotations.json'
import corpus2Json from '../../content/sets/telugu-lesson-2-study-set/set.json'
import annotations3Json from '../../content/sets/telugu-lesson-3-study-set/annotations.json'
import corpus3Json from '../../content/sets/telugu-lesson-3-study-set/set.json'
import baselineAnnotationsJson from '../../content/sets/lattice-baseline-words/annotations.json'
import baselineWordsJson from '../../content/sets/lattice-baseline-words/set.json'
import models1Json from '../../content/sets/lattice-lesson-1-models/set.json'
import models2Json from '../../content/sets/lattice-lesson-2-models/set.json'
import models3Json from '../../content/sets/lattice-lesson-3-models/set.json'
import models4Json from '../../content/sets/lattice-lesson-4-models/set.json'
import type { Capability, Cell, Construction, ContentSet, ContrastSpec, Curriculum, InputAsset, Item, ItemAnnotation, Lexeme, ModelLine, Probe, ProbePracticeMeta, Unit } from './types'

const byId = <T extends { id: string }>(xs: T[]) => Object.fromEntries(xs.map((x) => [x.id, x]))

export function buildCurriculum(): Curriculum {
  type Lesson = { revision: string; units: Unit[]; models: ModelLine[]; probes: Probe[]; capabilities: Capability[] }
  const lessons = [lesson1Json, lesson2Json, lesson3Json, lesson4Json] as unknown as Lesson[]
  const lesson = {
    revision: lessons.map((l) => l.revision).join('+'),
    units: lessons.flatMap((l) => l.units),
    models: lessons.flatMap((l) => l.models),
    probes: lessons.flatMap((l) => l.probes),
    capabilities: lessons.flatMap((l) => l.capabilities),
  }
  const lex = lexiconJson as unknown as { lexicon: Curriculum['lexicon']; forms: Curriculum['forms'] }
  const annotations: Record<string, ItemAnnotation> = Object.fromEntries(
    ([annotations1Json, annotations2Json, annotations3Json, baselineAnnotationsJson] as unknown as { annotations: ItemAnnotation[] }[]).flatMap((x) => x.annotations).map((a) => [a.itemId, a]),
  )
  // Authored model sentences carry their own analysis.
  for (const m of lesson.models) annotations[m.itemId] ??= { itemId: m.itemId, lexemeIds: m.lexemeIds, cellIds: m.cellIds, role: 'sentence' }
  return {
    version: 1,
    revision: lesson.revision,
    lang: 'te',
    lexemes: byId((lexemesJson as unknown as { lexemes: Lexeme[] }).lexemes),
    constructions: byId((constructionsJson as unknown as { constructions: Construction[] }).constructions),
    cells: byId((constructionsJson as unknown as { cells: Cell[] }).cells),
    units: [...lesson.units].sort((a, b) => a.order - b.order),
    models: byId(lesson.models),
    probes: byId(lesson.probes),
    inputs: byId((inputJson as unknown as { inputs: InputAsset[] }).inputs),
    capabilities: byId(lesson.capabilities),
    survivalIds: (lexemesJson as unknown as { survivalIds: string[] }).survivalIds,
    annotations,
    lexicon: lex.lexicon,
    forms: lex.forms,
    contrasts: byId((contrastsJson as unknown as { contrasts: ContrastSpec[] }).contrasts),
    practice: (practiceJson as unknown as { practice: Record<string, ProbePracticeMeta> }).practice,
  }
}

export const CURRICULUM: Curriculum = buildCurriculum()
export const CONTENT_SETS: ContentSet[] = [corpus1Json, models1Json, corpus2Json, models2Json, corpus3Json, baselineWordsJson, models3Json, models4Json] as unknown as ContentSet[]

/** Study items from the shipped sets (content fields only; status is derived from cards). */
export function contentItems(sets: ContentSet[] = CONTENT_SETS): Record<string, Item> {
  const out: Record<string, Item> = {}
  for (const s of sets)
    for (const c of s.items) {
      if (out[c.id]) continue
      out[c.id] = {
        id: c.id, kind: c.kind, lang: c.lang, target: c.target, rom: c.rom, en: c.en,
        pos: c.pos ?? '', gloss: c.gloss ?? '', notes: c.notes ?? '', hint: c.hint ?? '', group: c.group ?? '', form: c.form ?? '',
        source: c.source ?? s.set.title, setId: s.set.id, validation: c.validation ?? 'tutor', status: 'new', suspended: false,
      }
    }
  return out
}

/** Telugu script for a romanized line, from the verified lexicon (unknown words stay romanized). */
export function scriptFor(rom: string, cur: Curriculum = CURRICULUM): string {
  return rom
    .split(/(\s+)/)
    .map((part) => {
      const m = part.match(/^([A-Za-z]+)([.,!?]*)$/)
      return m ? (cur.lexicon[m[1].toLowerCase()]?.te ?? m[1]) + m[2] : part
    })
    .join('')
}

export const unitById = (id: string, cur: Curriculum = CURRICULUM) => cur.units.find((u) => u.id === id)

/** What a target is called, for any lexeme, chunk or grammar cell. */
export function targetLabel(id: string, cur: Curriculum = CURRICULUM): string {
  const l = cur.lexemes[id]
  if (l) return `${l.rom} (${l.gloss})`
  const c = cur.cells[id]
  if (c) return c.label
  return id
}
