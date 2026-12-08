// Builds the reader files (the whole text, word by word) for the video and the song:
//
//   npx tsx scripts/reader.ts
//
// Reads local-data/isle-sources (gitignored) and writes local-data/readers/<set id>.reader.json,
// which you import in the app on the Read page (it then keeps a copy in your Drive). The text never
// goes in the repo. The song needs its lyrics saved first as
// local-data/isle-sources/sources/song-nela-raaju/lyrics.txt (one lyric line per line).
//
// Prints only counts: never the text itself.

import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { patternsOf, type ReaderSentence, type ReaderText, type ReaderToken, type ReaderWord } from '../src/lib/reader'
import { SONG_TE } from './media-sets'

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'local-data/isle-sources')
const OUT = path.join(ROOT, 'local-data/readers')

const hasLetters = (t: string) => /\p{L}/u.test(t)

function write(r: ReaderText) {
  fs.mkdirSync(OUT, { recursive: true })
  const file = path.join(OUT, `${r.id}.reader.json`)
  fs.writeFileSync(file, JSON.stringify(r))
  const toks = r.sentences.reduce((a, s) => a + s.toks.length, 0)
  const glossed = r.sentences.reduce((a, s) => a + s.toks.filter((t) => t.w !== undefined).length, 0)
  console.log(`${r.id}: ${r.sentences.length} lines, ${toks} words (${glossed} linked to the word list), ${r.words.length} entries → ${path.relative(ROOT, file)}`)
}

// ── The video ───────────────────────────────────────────────────────────────

type VideoModule = {
  title: string
  kind: 'video'
  // [key, count, surface ro, te, en, isName, note]
  words: [string, number, string, string, string | null, number, string][]
  sentences: { te: string; ro: string; en: string; k: number[] }[]
  chambers: { title: string; titleRo: string; summary: string; from: number; to: number }[]
  phrases: { ro: string; en: string | null }[]
}

async function video() {
  const id = 'vidya-telugu-history'
  const d = ((await import(pathToFileURL(path.join(SRC, 'src/game/sources', `${id}.js`)).href)) as { default: VideoModule }).default
  const words: ReaderWord[] = d.words.map(([, n, ro, te, en, isName]) => ({ ro, te, en, n, ...(isName ? { name: true } : {}) }))
  const phrases = d.phrases.filter((p) => p.en)
  let misaligned = 0
  const sentences: ReaderSentence[] = d.sentences.map((s) => {
    const ro = s.ro.split(/\s+/).filter(Boolean)
    const te = s.te.split(/\s+/).filter(Boolean)
    // k links each Telugu word (not numbers or Latin letters) to the word list, in order.
    let ki = 0
    const toks: ReaderToken[] = ro.map((t, i) => {
      const tok: ReaderToken = { t }
      if (te.length === ro.length) tok.te = te[i]
      if (hasLetters(t) && /[ఀ-౿]/.test(te[i] ?? 'అ')) {
        const w = s.k[ki++]
        if (w !== undefined) tok.w = w
      }
      const p = patternsOf(t)
      if (p.length) tok.p = p
      return tok
    })
    if (ki !== s.k.length || te.length !== ro.length) misaligned++
    const lower = ` ${s.ro.toLowerCase().replace(/[^a-z ]/g, '')} `
    const here = phrases.filter((p) => lower.includes(` ${p.ro} `)).map((p) => ({ ro: p.ro, en: p.en! }))
    return { ro: s.ro, te: s.te, en: s.en, toks, ...(here.length ? { phrases: here } : {}) }
  })
  if (misaligned) console.warn(`video: ${misaligned} sentences didn't line up word for word; their glosses may be off by one.`)
  write({
    lattice: 'reader/1',
    id,
    title: d.title,
    kind: 'video',
    sections: d.chambers.map(({ title, titleRo, summary, from, to }) => ({ title, titleRo, summary, from, to })),
    sentences,
    words,
  })
}

// ── The song ────────────────────────────────────────────────────────────────

/** Loose romanisation, as dungeon/tools/ingest/song.mjs does it: th/t, dh/d, ii/ee and doubled letters meet. */
function makeNorm(romanize: ((s: string) => string) | null) {
  return (w: string) => {
    let s = String(w).normalize('NFC')
    if (romanize && /[ఀ-౿]/.test(s)) s = romanize(s)
    return s.toLowerCase().replace(/[^a-z]/g, '').replace(/ii/g, 'ee').replace(/th/g, 't').replace(/dh/g, 'd').replace(/(.)\1+/g, '$1')
  }
}

async function song() {
  const id = 'song-nela-raaju'
  const dir = path.join(SRC, 'sources', id)
  const lyricsFile = path.join(dir, 'lyrics.txt')
  if (!fs.existsSync(lyricsFile)) {
    console.log(`${id}: skipped. Save the lyrics as ${path.relative(ROOT, lyricsFile)} (one line per lyric line) and run this again.`)
    return
  }
  const ann = JSON.parse(fs.readFileSync(path.join(dir, 'annotations.json'), 'utf8')) as {
    title: string
    split?: Record<string, string>
    sections: { id: string; title: string; lines: [number, number][] }[]
    lexicon: [string, string, string, number[], string][]
  }
  const lyrics = fs.readFileSync(lyricsFile, 'utf8')
  const script = /[ఀ-౿]/.test(lyrics)
  const romanize = script ? ((await import(pathToFileURL(path.join(ROOT, 'src/proto/game/telugu.js')).href)) as { romanize: (s: string) => string }).romanize : null
  const norm = makeNorm(romanize)

  // One dictionary entry per lexicon key; every listed form points at it.
  const words: ReaderWord[] = []
  const byForm = new Map<string, number>()
  for (const [key, forms, gloss, counts, tag] of ann.lexicon) {
    const [te, ro] = SONG_TE[key] ?? ['', key]
    const i = words.push({ ro, te, en: tag === 'n' ? null : gloss, n: counts.reduce((a, c) => a + c, 0), ...(tag === 'n' ? { name: true } : {}) }) - 1
    for (const f of [key, ...forms.split(',')].map((f) => norm(f.trim())).filter(Boolean)) if (!byForm.has(f)) byForm.set(f, i)
  }
  const splits = new Map(Object.entries(ann.split ?? {}).map(([a, b]) => [norm(a), b.split(/\s+/)]))

  const lines = lyrics.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  let unknown = 0
  const sentences: ReaderSentence[] = lines.map((line) => {
    const ro = romanize ? romanize(line) : line
    const toks: ReaderToken[] = ro
      .split(/\s+/)
      .filter(Boolean)
      .flatMap((t) => splits.get(norm(t)) ?? [t])
      .map((t) => {
        const tok: ReaderToken = { t }
        const w = byForm.get(norm(t))
        if (w !== undefined) tok.w = w
        else if (hasLetters(t)) unknown++
        const p = patternsOf(t)
        if (p.length) tok.p = p
        return tok
      })
    return { ro, ...(script ? { te: line } : {}), toks }
  })
  if (unknown) console.warn(`song: ${unknown} words in the lyrics aren't in the lexicon (no gloss shown for them).`)

  // Sections by line number (1-based); a section that comes round again (the refrain) gets a heading each time.
  const sections = ann.sections
    .flatMap((s) => s.lines.map(([a, b]) => ({ title: s.title, from: a - 1, to: Math.min(b, lines.length) - 1 })))
    .filter((s) => s.from < lines.length)
    .sort((a, b) => a.from - b.from)
  write({ lattice: 'reader/1', id, title: ann.title, kind: 'song', sections, sentences, words })
}

await video()
await song()
