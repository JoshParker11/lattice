// The curriculum and study sets that ship with the app (content/), bundled at build time.
// Pure data: no learner state here.

import constructionsJson from '../../content/curriculum/te/constructions.json'
import inputJson from '../../content/curriculum/te/input.json'
import lessonJson from '../../content/curriculum/te/lesson-01.json'
import lexemesJson from '../../content/curriculum/te/lexemes.json'
import lexiconJson from '../../content/curriculum/te/lexicon.json'
import annotationsJson from '../../content/sets/telugu-lesson-1-week-1-study-set/annotations.json'
import corpusJson from '../../content/sets/telugu-lesson-1-week-1-study-set/set.json'
import modelsJson from '../../content/sets/lattice-lesson-1-models/set.json'
import type { Capability, Cell, Construction, ContentSet, Curriculum, InputAsset, Item, ItemAnnotation, Lexeme, ModelLine, Probe, Unit } from './types'

const byId = <T extends { id: string }>(xs: T[]) => Object.fromEntries(xs.map((x) => [x.id, x]))

export function buildCurriculum(): Curriculum {
  const lesson = lessonJson as unknown as { revision: string; units: Unit[]; models: ModelLine[]; probes: Probe[]; capabilities: Capability[] }
  const lex = lexiconJson as unknown as { lexicon: Curriculum['lexicon']; forms: Curriculum['forms'] }
  const annotations: Record<string, ItemAnnotation> = Object.fromEntries((annotationsJson as unknown as { annotations: ItemAnnotation[] }).annotations.map((a) => [a.itemId, a]))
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
  }
}

export const CURRICULUM: Curriculum = buildCurriculum()
export const CONTENT_SETS: ContentSet[] = [corpusJson as unknown as ContentSet, modelsJson as unknown as ContentSet]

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
