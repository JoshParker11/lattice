// Turns files into one study set: its items and notebook pages.
//
// Two formats are understood (see docs/IMPORT_FORMAT.md):
//   • Study-set workbook (.xlsx) with "Words" and "Sentences" sheets, and an
//     optional "About" sheet. This is the format to use for new material.
//   • The original notebook export (.zip, or its vocab.csv / sentences.csv /
//     verb-seed-trees.json).

import { unzipSync, strFromU8 } from 'fflate'
import { parseCsv } from './csv'
import { itemIdFor, slugify, today } from './identity'
import { nowIso, withDefaults } from './store'
import type { Item, ItemKind, NotebookPage, StudySet } from './types'
import { readXlsx, rowsToRecords, headerKey } from './xlsx'

export interface ImportResult {
  set: StudySet
  items: Item[]
  pages: NotebookPage[]
  summary: string
}

/** Script column names Lattice recognizes, and the language each implies. */
const LANGUAGES: Record<string, string> = {
  telugu: 'te',
  hindi: 'hi',
  tamil: 'ta',
  kannada: 'kn',
  malayalam: 'ml',
  marathi: 'mr',
  bengali: 'bn',
  gujarati: 'gu',
  punjabi: 'pa',
  urdu: 'ur',
  spanish: 'es',
  french: 'fr',
  german: 'de',
  italian: 'it',
  portuguese: 'pt',
  japanese: 'ja',
  korean: 'ko',
  chinese: 'zh',
  mandarin: 'zh',
  arabic: 'ar',
}
const SCRIPT_COLUMNS = ['target', 'script', 'native', ...Object.keys(LANGUAGES)]

const FORMS: Record<string, string> = {
  statement: 'statement',
  positive: 'statement',
  negative: 'negative',
  question: 'question',
  'yes no question': 'question',
  'open question': 'open-question',
  'wh question': 'open-question',
  'negative question': 'negative-question',
}

function makeItem(kind: ItemKind, lang: string, f: Partial<Item> & { target: string; rom: string }): Item {
  return withDefaults({
    ...f,
    id: itemIdFor(lang, kind, f.target, f.rom),
    kind,
    lang,
    added: f.added || today(),
    updated: nowIso(),
  })
}

/** "Did you go? [you – informal]" → ["Did you go?", "you – informal"] */
function splitHint(en: string): [string, string] {
  const m = en.match(/^(.*?)\s*\[([^\]]+)\]\s*$/)
  return m ? [m[1].trim(), m[2].trim()] : [en.trim(), '']
}

const pick = (r: Record<string, string>, ...keys: string[]) => {
  for (const k of keys) if (r[k]) return r[k]
  return ''
}

// ── Study-set workbook ──────────────────────────────────────────────────────

export function fromWorkbook(fileName: string, sheets: Map<string, string[][]>): ImportResult {
  const find = (...names: string[]) => {
    for (const [n, rows] of sheets) if (names.includes(headerKey(n))) return rows
    return undefined
  }
  const words = find('words', 'vocab', 'vocabulary')
  const sentences = find('sentences', 'sentence')
  if (!words && !sentences) throw new Error(`${fileName} has no "Words" or "Sentences" sheet.`)

  // Optional About sheet: two columns, key | value.
  const about: Record<string, string> = {}
  for (const [k, v] of find('about', 'set', 'info') ?? []) if (k) about[headerKey(k)] = v ?? ''

  // Language: About sheet, else the name of the script column (e.g. "Telugu").
  const headers = [...(words?.[0] ?? []), ...(sentences?.[0] ?? [])].map(headerKey)
  const scriptCol = headers.find((h) => SCRIPT_COLUMNS.includes(h)) ?? 'target'
  const lang = (about.language && (LANGUAGES[headerKey(about.language)] ?? about.language)) || LANGUAGES[scriptCol] || 'te'
  const added = about.date || about.added || ''

  const title = about.title || fileName.replace(/\.xlsx$/i, '').trim()
  const set: StudySet = {
    id: about.id || slugify(title),
    title,
    lang,
    imported: nowIso(),
    file: fileName,
    words: 0,
    sentences: 0,
    newItems: 0,
    notes: about.notes || about.description || '',
  }

  const items: Item[] = []
  for (const r of rowsToRecords(words ?? [])) {
    const target = pick(r, scriptCol)
    const rom = pick(r, 'romanized', 'romanization', 'roman')
    if (!target && !rom) continue
    const [en, hint] = splitHint(pick(r, 'meaning', 'english', 'english with hint'))
    items.push(
      makeItem('word', lang, {
        target,
        rom,
        en,
        hint: pick(r, 'hint') || hint,
        pic: pick(r, 'picture', 'pic', 'emoji'),
        group: pick(r, 'group', 'category'),
        pos: pick(r, 'part of speech', 'pos'),
        notes: pick(r, 'note', 'notes'),
        forms: pick(r, 'forms'),
        examples: pick(r, 'examples', 'example sentences'),
        tags: pick(r, 'tags'),
        source: title,
        added: pick(r, 'added') || added,
      }),
    )
  }
  set.words = items.length

  for (const r of rowsToRecords(sentences ?? [])) {
    const target = pick(r, scriptCol)
    const rom = pick(r, 'romanized', 'romanization', 'roman')
    if (!target && !rom) continue
    const [en, hint] = splitHint(pick(r, 'english with hint', 'english', 'meaning'))
    const kindCol = headerKey(pick(r, 'kind', 'form', 'type'))
    items.push(
      makeItem('sentence', lang, {
        target,
        rom,
        en,
        hint: pick(r, 'hint') || hint,
        pic: pick(r, 'picture', 'pic', 'emoji'),
        group: pick(r, 'set', 'group'),
        form: FORMS[kindCol] ?? kindCol.replace(/ /g, '-'),
        gloss: pick(r, 'gloss'),
        notes: pick(r, 'note', 'notes', 'grammar'),
        forms: pick(r, 'words'),
        tags: pick(r, 'tags'),
        source: title,
        added: pick(r, 'added') || added,
      }),
    )
  }
  set.sentences = items.length - set.words

  return { set, items, pages: [], summary: `${set.words} words and ${set.sentences} sentences from “${title}”` }
}

// ── Original notebook export ────────────────────────────────────────────────

const EXPORT_LANG = 'te'

function vocabToItems(csv: string): Item[] {
  return parseCsv(csv)
    .filter((r) => r.id && (r.telugu || r.romanized))
    .map((r) =>
      withDefaults({
        id: r.id,
        kind: 'word',
        lang: EXPORT_LANG,
        target: r.telugu,
        rom: r.romanized,
        en: r.english,
        pos: r.part_of_speech,
        notes: r.definition,
        forms: r.forms,
        examples: r.example_sentences,
        added: r.added || today(),
        updated: nowIso(),
      }),
    )
}

function sentencesToItems(csv: string): Item[] {
  return parseCsv(csv)
    .filter((r) => r.id && (r.telugu || r.romanized))
    .map((r) =>
      withDefaults({
        id: r.id,
        kind: 'sentence',
        lang: EXPORT_LANG,
        target: r.telugu,
        rom: r.romanized,
        en: r.english,
        gloss: r.gloss,
        notes: r.grammar,
        forms: r.words,
        source: [r.notebook, r.page].filter(Boolean).join(' › '),
        added: r.added || today(),
        updated: nowIso(),
      }),
    )
}

function treesToPages(json: string): NotebookPage[] {
  const data = JSON.parse(json) as { pages: Omit<NotebookPage, 'lang'>[] }
  return data.pages.map((p) => ({
    ...p,
    lang: EXPORT_LANG,
    trees: p.trees ?? [],
    grids: p.grids ?? [],
    sets: p.sets ?? [],
    conversations: p.conversations ?? [],
  }))
}

export function fromExport(fileName: string, texts: Map<string, string>): ImportResult {
  const items: Item[] = []
  let pages: NotebookPage[] = []
  const parts: string[] = []
  const vocab = texts.get('vocab.csv')
  const sentences = texts.get('sentences.csv')
  const trees = texts.get('verb-seed-trees.json')
  let words = 0
  if (vocab) {
    const w = vocabToItems(vocab)
    items.push(...w)
    words = w.length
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
    throw new Error('Nothing to import: expected a study-set .xlsx, or vocab.csv / sentences.csv / verb-seed-trees.json.')
  }
  const base = fileName.replace(/\.zip$/i, '').replace(/[-_]+/g, ' ').trim() || 'Notebook export'
  const title = base[0].toUpperCase() + base.slice(1)
  const set: StudySet = {
    id: slugify(title),
    title,
    lang: EXPORT_LANG,
    imported: nowIso(),
    file: fileName,
    words,
    sentences: items.length - words,
    newItems: 0,
    notes: 'Notebook export (vocab.csv, sentences.csv, verb-seed-trees.json).',
  }
  for (const it of items) it.source ||= title
  return { set, items, pages, summary: parts.join(', ') }
}

/** One call = one study set. Pick a single .xlsx, or the export .zip / its files. */
export async function importFiles(files: File[]): Promise<ImportResult> {
  const xlsx = files.find((f) => /\.xlsx$/i.test(f.name))
  if (xlsx) {
    if (files.length > 1) throw new Error('Import one study-set workbook at a time, so each gets its own date.')
    return fromWorkbook(xlsx.name, readXlsx(new Uint8Array(await xlsx.arrayBuffer())))
  }
  const texts = new Map<string, string>()
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const entries = unzipSync(new Uint8Array(await f.arrayBuffer()))
      for (const [path, bytes] of Object.entries(entries)) texts.set(path.split('/').pop()!, strFromU8(bytes))
    } else {
      texts.set(f.name, await f.text())
    }
  }
  const zip = files.find((f) => /\.zip$/i.test(f.name))
  return fromExport(zip?.name ?? 'Notebook export', texts)
}
