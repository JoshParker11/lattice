// Checks the baseline word data before it reaches the build:   npx tsx scripts/content/baseline/check-data.ts
// Every pair aligned word for word, Telugu script present, ids unique, one spelling per romanized
// word (across the new data and the existing lexicon), and the fields each frame needs.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { GRAMMAR_WORDS } from './grammarWords'
import { extraForms, verbForms } from './paradigm'
import type { Pair } from './types'
import { EXTRA_FORMS, VERBS3 } from './verbs'
import { VOCAB } from './vocab'

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..')
const existing = JSON.parse(readFileSync(path.join(ROOT, 'content/curriculum/te/lexicon.json'), 'utf8')).lexicon as Record<string, { te: string }>
const problems: string[] = []
const TELUGU = /[\u0C00-\u0C7F]/
const words = (s: string) => s.replace(/[.,!?]/g, ' ').trim().split(/\s+/).filter(Boolean)
const spelled = new Map<string, { te: string; where: string }>()

function pair(p: Pair | undefined, where: string) {
  if (!p) return
  const [rom, te] = p
  const r = words(rom.toLowerCase())
  const t = words(te)
  if (r.length !== t.length) problems.push(`${where}: "${rom}" has ${r.length} words but "${te}" has ${t.length}`)
  r.forEach((w, i) => {
    if (!/^[a-z]+$/.test(w)) problems.push(`${where}: "${w}" isn't plain a-z romanization`)
    const s = t[i]
    if (!s) return
    if (!TELUGU.test(s)) problems.push(`${where}: "${s}" has no Telugu script`)
    const old = existing[w]
    if (old && old.te !== s) problems.push(`${where}: "${w}" is already spelled ${old.te} in the lexicon, not ${s}`)
    const had = spelled.get(w)
    if (had && had.te !== s) problems.push(`${where}: "${w}" spelled ${s}, but ${had.te} in ${had.where}`)
    else if (!had) spelled.set(w, { te: s, where })
  })
}

const ids = new Set<string>()
const id = (x: string, where: string) => {
  if (!/^te\.(lex|loan|chunk)\.[a-z0-9_]+$/.test(x)) problems.push(`${where}: bad id ${x}`)
  if (ids.has(x)) problems.push(`duplicate id ${x}`)
  ids.add(x)
}

for (const v of VOCAB) {
  const w = `vocab ${v.id}`
  id(v.id, w)
  pair([v.rom, v.te], w)
  for (const k of ['to', 'in', 'pred', 'oblique'] as const) pair(v[k], `${w}.${k}`)
  if (v.frame === 'place' && (!v.to || !v.in)) problems.push(`${w}: a place needs "to" and "in"`)
  if ((v.frame === 'adjective' || v.frame === 'body') && !v.pred) problems.push(`${w}: needs "pred"`)
  if (v.loanword && !v.id.startsWith('te.loan.')) problems.push(`${w}: loanwords use te.loan.*`)
}
for (const v of VERBS3) {
  const w = `verb ${v.id}`
  id(v.id, w)
  pair([v.rom, v.te], w)
  for (const f of verbForms(v)) pair([f.rom, f.te], `${w} (${f.kind})`)
  for (const [rom, te] of v.objects) pair([rom, te], `${w} object`)
}
for (const [k, x] of Object.entries(EXTRA_FORMS)) for (const f of extraForms(x)) pair([f.rom, f.te], `extra ${k} (${f.kind})`)
for (const g of GRAMMAR_WORDS) {
  pair([g.rom, g.te], `grammar ${g.rom}`)
  if (g.role === 'postposition' && !g.cell?.startsWith('te.pp.')) problems.push(`grammar ${g.rom}: a postposition needs a te.pp.* cell`)
}

const by = <T,>(xs: T[], f: (x: T) => string) => Object.entries(xs.reduce((m, x) => ((m[f(x)] = (m[f(x)] ?? 0) + 1), m), {} as Record<string, number>)).map(([k, n]) => `${k} ${n}`).join(', ')
console.log(`${VOCAB.length} words · ${VERBS3.length} verbs · ${GRAMMAR_WORDS.length} grammar words · ${spelled.size} new spellings`)
console.log(`topics: ${by(VOCAB, (v) => v.topic)}`)
console.log(`frames: ${by(VOCAB, (v) => v.frame)}`)
console.log(`priority: ${by([...VOCAB, ...VERBS3], (v) => String(v.priority))}`)
if (problems.length) {
  console.error(`\n${problems.length} problems:\n${problems.join('\n')}`)
  process.exit(1)
}
console.log('Data OK')
