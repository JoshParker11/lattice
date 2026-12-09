// Word forms: the individual words you can recognize and use, counted form by form
// (velthunnaanu and velthunnaavu are two forms of one headword, "go"). Uses the same rule as
// headwords: recognized once understood unaided in two sessions (latest answer right), usable
// once also produced unaided in two sessions. Producing a form correctly also shows you recognize it.

import { isCorrect, isIndependent, productionLike } from './evidence'
import type { Curriculum, Evidence, Item } from './types'

export interface FormEntry {
  /** Normalized key (lowercase romanization). */
  key: string
  rom: string
  te: string
  lexemeId: string
  /** Grammar cells it can realise (alternatives: velthunnaaru is you-respectful or they); empty for base words. */
  cellIds: string[]
  /** A yes/no question form (…aa). */
  question: boolean
  /** Taught along with its headword (the dictionary form, or a verb form once its grammar is taught). */
  withHeadword: boolean
}

export type FormStage = 'met' | 'recognized' | 'usable'

export interface FormCounts {
  met: string[]
  recognized: string[]
  productive: string[]
  /** Every form you've met, with its stage. */
  stages: Record<string, FormStage>
  /** When each usable form first became usable (its second session of unaided production). */
  usableSince: Record<string, string>
}

const norm = (s: string) => s.toLowerCase().replace(/\s*\(.*?\)\s*/g, '').replace(/[^\p{L}\p{M}\s'-]/gu, ' ').trim()
const tokens = (s: string) => norm(s).split(/\s+/).filter(Boolean)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const inventories = new WeakMap<Curriculum, Map<string, FormEntry>>()

/** Every countable word form the curriculum knows, keyed by normalized romanization. */
export function formInventory(cur: Curriculum): Map<string, FormEntry> {
  let out = inventories.get(cur)
  if (out) return out
  out = new Map()
  const te = (key: string, fallback = '') => cur.lexicon[key]?.te ?? fallback
  // Verb forms, with the grammar each one carries.
  for (const [rom, f] of Object.entries(cur.forms)) {
    const key = norm(rom)
    if (!key || out.has(key)) continue
    const lex = cur.lexemes[f.lexemeId]
    if (!lex?.countable || lex.kind !== 'lexeme' || lex.loanword) continue
    out.set(key, { key, rom: cap(key), te: te(key), lexemeId: f.lexemeId, cellIds: f.cellIds, question: !!f.question, withHeadword: true })
  }
  // Headwords and their other forms (Nenu, Naaku, Ippudu…).
  for (const l of Object.values(cur.lexemes)) {
    if (!l.countable || l.kind !== 'lexeme' || l.loanword) continue
    // Other forms (Naaku "to me") arrive with their own unit: met once you've answered with them.
    ;[{ rom: l.rom, te: l.te }, ...l.forms].forEach((f, k) => {
      const key = norm(f.rom)
      if (!key || key.includes(' ') || out!.has(key)) return
      out!.set(key, { key, rom: cap(key), te: f.te || te(key), lexemeId: l.id, cellIds: [], question: false, withHeadword: k === 0 })
    })
  }
  inventories.set(cur, out)
  return out
}

/** The forms an answer used, and whether it was a recognition or a production. */
function formsIn(e: Evidence, cur: Curriculum, items: Record<string, Item>, inv: Map<string, FormEntry>): { keys: string[]; production: boolean } {
  const probe = cur.probes[e.promptId]
  const production = productionLike(e.skill)
  let text = ''
  if (probe) text = production ? (probe.check ? probe.expected[0] : '') : (probe.givenRom ?? '')
  else if (e.source === 'card') text = items[e.promptId.split(':')[0]]?.rom ?? ''
  else if (e.quote && isCorrect(e)) text = e.quote
  let keys = [...new Set(tokens(text).filter((t) => inv.has(t)))]
  // A word-meaning question or a listening question about one word: that word's base form.
  if (!keys.length && cur.lexemes[e.targetId]) {
    const base = norm(cur.lexemes[e.targetId].rom)
    if (inv.has(base)) keys = [base]
  }
  // A miss only counts against the forms it was testing.
  if (!isCorrect(e)) keys = keys.filter((k) => testedBy(inv.get(k)!, e.targetId))
  return { keys, production }
}

const testedBy = (f: FormEntry, t: string) => f.lexemeId === t || f.cellIds.includes(t) || (f.question && t === 'te.q.yesno')

interface Trial {
  ok: boolean
  sessionId: string
  at: string
}

/** When a list of trials first had right answers in two sessions. */
function secondSession(ts: Trial[]): string | undefined {
  const s = new Set<string>()
  for (const t of ts) if (t.ok && (s.add(t.sessionId), s.size >= 2)) return t.at
}

const metricsOk = (ts: Trial[]) => new Set(ts.filter((t) => t.ok).map((t) => t.sessionId)).size >= 2 && ts.at(-1)?.ok !== false

/**
 * Form counts from the evidence (oldest first). `introduced` says whether a target (headword or
 * grammar cell) has been taught: a form is met once its headword and grammar are taught, or once
 * you've answered something that used it.
 */
export function formCounts(cur: Curriculum, ev: Evidence[], items: Record<string, Item>, introduced: (targetId: string) => boolean): FormCounts {
  const inv = formInventory(cur)
  const rec = new Map<string, Trial[]>()
  const prod = new Map<string, Trial[]>()
  const seen = new Set<string>()
  const push = (m: Map<string, Trial[]>, k: string, t: Trial) => (m.get(k) ?? m.set(k, []).get(k)!).push(t)
  for (const e of ev) {
    if (!e.first || !isIndependent(e)) continue
    const { keys, production } = formsIn(e, cur, items, inv)
    for (const k of keys) {
      // One answer can carry several targets: count it once per form.
      const id = `${e.sessionId}|${e.promptId}|${k}|${production}`
      if (seen.has(id)) continue
      seen.add(id)
      const t = { ok: isCorrect(e), sessionId: e.sessionId, at: e.at }
      // Producing a form correctly shows you recognize it; a production miss says nothing about recognizing it.
      if (!production || t.ok) push(rec, k, t)
      if (production) push(prod, k, t)
    }
  }
  const out: FormCounts = { met: [], recognized: [], productive: [], stages: {}, usableSince: {} }
  for (const f of inv.values()) {
    const taught = f.withHeadword && introduced(f.lexemeId) && (!f.cellIds.length || f.cellIds.some(introduced)) && (!f.question || introduced('te.q.yesno'))
    if (!taught && !rec.has(f.key)) continue
    out.met.push(f.key)
    out.stages[f.key] = 'met'
    if (!metricsOk(rec.get(f.key) ?? [])) continue
    out.recognized.push(f.key)
    out.stages[f.key] = 'recognized'
    if (!metricsOk(prod.get(f.key) ?? [])) continue
    out.productive.push(f.key)
    out.stages[f.key] = 'usable'
    out.usableSince[f.key] = secondSession(prod.get(f.key)!) ?? ''
  }
  return out
}
