// Imports a notebook export (the .zip, or its vocab.csv / sentences.csv /
// verb-seed-trees.json files) into Lattice items and pages.

import { unzipSync, strFromU8 } from 'fflate'
import { parseCsv } from './csv'
import { nowIso } from './store'
import type { Item, NotebookPage } from './types'

export interface ImportResult {
  items: Item[]
  pages: NotebookPage[]
  summary: string
}

const LANG = 'te' // The current export is the Telugu notebook.

function baseItem(): Omit<Item, 'id' | 'kind' | 'target' | 'rom' | 'en'> {
  return {
    lang: LANG,
    pos: '',
    gloss: '',
    notes: '',
    forms: '',
    examples: '',
    source: '',
    tags: '',
    added: '',
    status: 'new',
    suspended: false,
    updated: nowIso(),
  }
}

function vocabToItems(csv: string): Item[] {
  return parseCsv(csv)
    .filter((r) => r.id && (r.telugu || r.romanized))
    .map((r) => ({
      ...baseItem(),
      id: r.id,
      kind: 'word',
      target: r.telugu,
      rom: r.romanized,
      en: r.english,
      pos: r.part_of_speech,
      notes: r.definition,
      forms: r.forms,
      examples: r.example_sentences,
      added: r.added,
    }))
}

function sentencesToItems(csv: string): Item[] {
  return parseCsv(csv)
    .filter((r) => r.id && (r.telugu || r.romanized))
    .map((r) => ({
      ...baseItem(),
      id: r.id,
      kind: 'sentence',
      target: r.telugu,
      rom: r.romanized,
      en: r.english,
      gloss: r.gloss,
      notes: r.grammar,
      forms: r.words,
      source: [r.notebook, r.page].filter(Boolean).join(' › '),
      added: r.added,
    }))
}

function treesToPages(json: string): NotebookPage[] {
  const data = JSON.parse(json) as { pages: Omit<NotebookPage, 'lang'>[] }
  return data.pages.map((p) => ({
    ...p,
    lang: LANG,
    trees: p.trees ?? [],
    grids: p.grids ?? [],
    sets: p.sets ?? [],
    conversations: p.conversations ?? [],
  }))
}

export async function importFiles(files: File[]): Promise<ImportResult> {
  const texts = new Map<string, string>()
  for (const f of files) {
    if (f.name.endsWith('.zip')) {
      const entries = unzipSync(new Uint8Array(await f.arrayBuffer()))
      for (const [path, bytes] of Object.entries(entries)) {
        texts.set(path.split('/').pop()!, strFromU8(bytes))
      }
    } else {
      texts.set(f.name, await f.text())
    }
  }

  const items: Item[] = []
  let pages: NotebookPage[] = []
  const parts: string[] = []
  const vocab = texts.get('vocab.csv')
  const sentences = texts.get('sentences.csv')
  const trees = texts.get('verb-seed-trees.json')
  if (vocab) {
    const w = vocabToItems(vocab)
    items.push(...w)
    parts.push(`${w.length} words`)
  }
  if (sentences) {
    const s = sentencesToItems(sentences)
    items.push(...s)
    parts.push(`${s.length} sentences`)
  }
  if (trees) {
    pages = treesToPages(trees)
    parts.push(`${pages.length} notebook pages`)
  }
  if (!parts.length) {
    throw new Error('No vocab.csv, sentences.csv or verb-seed-trees.json found in what you picked.')
  }
  return { items, pages, summary: parts.join(', ') }
}
