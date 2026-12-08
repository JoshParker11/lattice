// Content tool: turns lesson files into the repo's content (content/sets/<id>/), and checks it.
//
//   npm run content -- add <lesson.xlsx | notebook-export.zip> [--date 2026-12-03] [--id some-set-id]
//   npm run content -- island <file.island.json>
//   npm run content -- check
//
// Item ids are kept stable: re-adding a corrected workbook keeps the id of every item it can
// match (same script, else same romanization, else same English + group + form), so fixing a
// typo never loses progress. See docs/CONTENT.md.

import { DOMParser } from '@xmldom/xmldom'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'

;(globalThis as { DOMParser?: unknown }).DOMParser = DOMParser

const ROOT = join(import.meta.dirname, '..', 'content', 'sets')
const CONTENT_FIELDS = ['pos', 'gloss', 'notes', 'forms', 'examples', 'source', 'tags', 'hint', 'pic', 'group', 'form'] as const

async function main() {
  const { fromWorkbook, fromExport } = await import('../src/lib/importer')
  const { readXlsx } = await import('../src/lib/xlsx')
  const { itemKey, normalizeText } = await import('../src/lib/identity')
  type ContentSet = import('../src/lib/types').ContentSet
  type ContentItem = import('../src/lib/types').ContentItem

  const [cmd, file, ...rest] = process.argv.slice(2)
  const opt = (name: string) => {
    const i = rest.indexOf(`--${name}`)
    return i >= 0 ? rest[i + 1] : undefined
  }
  const readSet = (id: string): ContentSet | undefined => {
    const p = join(ROOT, id, 'set.json')
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : undefined
  }
  const write = (p: string, data: unknown) => {
    mkdirSync(join(p, '..'), { recursive: true })
    writeFileSync(p, JSON.stringify(data, null, 2) + '\n')
  }

  if (cmd === 'add') {
    if (!file) throw new Error('add needs a .xlsx or .zip file')
    const bytes = new Uint8Array(readFileSync(file))
    let r
    if (/\.xlsx$/i.test(file)) r = fromWorkbook(basename(file), readXlsx(bytes))
    else {
      const texts = new Map<string, string>()
      for (const [path, b] of Object.entries(unzipSync(bytes))) texts.set(path.split('/').pop()!, strFromU8(b))
      r = fromExport(basename(file), texts)
    }
    const id = opt('id') ?? r.set.id
    const prev = readSet(id)
    // Keep existing ids where an item can be matched.
    const byKey = new Map<string, string>(), byRom = new Map<string, string>(), byMeaning = new Map<string, string>()
    for (const it of prev?.items ?? []) {
      byKey.set(itemKey(it.lang, it.kind, it.target, it.rom), it.id)
      byRom.set(`${it.kind}|${normalizeText(it.rom)}`, it.id)
      byMeaning.set(`${it.kind}|${normalizeText(it.en)}|${it.group ?? ''}|${it.form ?? ''}`, it.id)
    }
    const date = opt('date') ?? prev?.set.date ?? new Date().toISOString()
    const items: ContentItem[] = r.items.map((it) => {
      const keep =
        byKey.get(itemKey(it.lang, it.kind, it.target, it.rom)) ??
        byRom.get(`${it.kind}|${normalizeText(it.rom)}`) ??
        byMeaning.get(`${it.kind}|${normalizeText(it.en)}|${it.group}|${it.form}`)
      const out: ContentItem = { id: keep ?? it.id, kind: it.kind, lang: it.lang, target: it.target, rom: it.rom, en: it.en }
      for (const f of CONTENT_FIELDS) if (it[f]) (out as Record<string, string>)[f] = it[f]
      return out
    })
    const ids = new Set<string>()
    for (const it of items) {
      if (ids.has(it.id)) throw new Error(`Two items share the id ${it.id} (${it.rom}). Make their Telugu different.`)
      ids.add(it.id)
    }
    const out: ContentSet = { set: { id, title: r.set.title, lang: r.set.lang, date, file: basename(file), notes: r.set.notes || undefined }, items, pages: r.pages.length ? r.pages : undefined }
    write(join(ROOT, id, 'set.json'), out)
    const kept = items.filter((it) => prev?.items.some((p) => p.id === it.id)).length
    console.log(`content/sets/${id}/set.json: ${items.length} items (${kept} kept their id), ${r.pages.length} pages`)
  } else if (cmd === 'island') {
    if (!file) throw new Error('island needs a .json file')
    const m = JSON.parse(readFileSync(file, 'utf8'))
    if (!m.setId) throw new Error('The island file has no setId.')
    if (!readSet(m.setId)) throw new Error(`No content/sets/${m.setId}/set.json yet: add the lesson first.`)
    delete m.updated
    write(join(ROOT, m.setId, 'island.json'), m)
    console.log(`content/sets/${m.setId}/island.json: ${m.book?.length ?? 0} book pages, ${m.quests?.length ?? 0} quests`)
  } else if (cmd === 'check') {
    const { checkContent, checkSpeaking, checkStories } = await import('../src/lib/content-check')
    const sets = readdirSync(ROOT).filter((d) => existsSync(join(ROOT, d, 'set.json')))
    const problems = checkContent(
      sets.map((d) => ({
        dir: d,
        set: JSON.parse(readFileSync(join(ROOT, d, 'set.json'), 'utf8')),
        island: existsSync(join(ROOT, d, 'island.json')) ? JSON.parse(readFileSync(join(ROOT, d, 'island.json'), 'utf8')) : undefined,
      })),
    )
    const readJson = (d: string, f: string) => (existsSync(join(ROOT, d, f)) ? JSON.parse(readFileSync(join(ROOT, d, f), 'utf8')) : undefined)
    problems.push(...checkSpeaking(sets.map((d) => ({ dir: d, quests: readJson(d, 'quests.json'), speaking: readJson(d, 'speaking.json') }))))
    const INPUT = join(ROOT, '..', 'input')
    const stories = existsSync(INPUT) ? readdirSync(INPUT).filter((f) => f.endsWith('.story.json')) : []
    problems.push(...checkStories(stories.map((f) => ({ file: f, story: JSON.parse(readFileSync(join(INPUT, f), 'utf8')) }))))
    if (problems.length) {
      console.error(problems.join('\n'))
      process.exit(1)
    }
    console.log(`${sets.length} sets and ${stories.length} stories OK`)
  } else {
    console.log('usage: npm run content -- add <file.xlsx|.zip> [--date ISO] [--id id] | island <file.json> | check')
  }
}

main().catch((e) => {
  console.error(e.message ?? e)
  process.exit(1)
})
