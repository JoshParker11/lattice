// Builds the Lesson 1 adaptive curriculum from the tutor's corpus:   npm run content
//
// Writes content/curriculum/te/*.json, the corpus annotations sidecar, the model-sentence set and
// REVIEW.md (every draft line, for the tutor). Item IDs in the corpus never change.
// Fails on: an unverified spelling, a target used before it is taught, or a dependency cycle.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { itemIdFor, seededRandom, shuffled } from '../src/core/ids'
import type { Capability, ContentItem, InputAsset, ItemAnnotation, ModelLine, Probe, TeachCard, Unit } from '../src/core/types'
import { CELLS, CONSTRUCTIONS, FORM_INDEX, LEXEMES, lexemeOfWord } from './content/catalog'
import { DIALOGUES } from './content/dialogues'
import { compose } from './content/frames'
import { analyze, corpus, CORPUS_DIR, FORMS, isDraftLine, lexicon, ROOT, scriptOf, SURVIVAL } from './content/lexicon'
import { generateProbes, norm } from './content/probes'
import { UNITS } from './content/units'

const REVISION = 'lesson01-r1'
const MODEL_SET = 'lattice-lesson-1-models'
const write = (rel: string, data: unknown) => {
  const file = path.join(ROOT, rel)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n', 'utf8')
}
const unitId = (code: string) => `te.l01.${code}`
const ignorable = (id: string) => id.startsWith('te.loan.') || id.startsWith('te.morph.')

// ── Corpus annotations ──────────────────────────────────────────────────────────────────
const annotations: Record<string, ItemAnnotation> = {}
for (const it of corpus.items) {
  if (it.kind === 'word') {
    const lex = lexemeOfWord(it.rom, it.group ?? '')!
    const r = it.rom.replace(/\s*\(.*\)$/, '').toLowerCase()
    const f = FORMS.get(r)
    const L = LEXEMES[lex]
    const isDative = L.kind === 'lexeme' && L.pos === 'pronoun' && r !== L.rom.toLowerCase()
    const cellIds = f ? f.cellIds : isDative ? ['te.case.recipient'] : lex === 'te.morph.aa' ? ['te.q.yesno'] : lex === 'te.morph.ki' ? ['te.case.destination', 'te.case.recipient'] : []
    const role = L.kind === 'morpheme' ? 'morpheme' : L.kind === 'chunk' ? 'chunk' : f || isDative ? 'surface-form' : 'vocab'
    annotations[it.id] = { itemId: it.id, lexemeIds: [lex], cellIds, role, ...(f?.persons.length === 1 && { person: f.persons[0] }), ...(f && { tense: f.tense, polarity: f.neg ? 'neg' : 'pos' }) }
  } else {
    const a = analyze(it.rom)
    annotations[it.id] = {
      itemId: it.id, lexemeIds: a.lexemeIds, cellIds: a.cellIds, role: 'sentence', person: a.person, tense: a.tense, polarity: a.neg ? 'neg' : 'pos',
      speechAct: (it.form || 'statement') as ItemAnnotation['speechAct'],
    }
  }
}
const corpusSentences = corpus.items.filter((i) => i.kind === 'sentence')
const corpusRoms = new Set(corpusSentences.map((s) => norm(s.rom)))
const corpusByRom = new Map(corpus.items.map((i) => [norm(i.rom.replace(/\s*\(.*\)$/, '')), i]))
// Lines the tutor has checked (one romanized line per row in approved.txt) count as tutor-approved.
const APPROVED_FILE = path.join(ROOT, 'content', 'curriculum', 'te', 'approved.txt')
const approved = new Set(
  existsSync(APPROVED_FILE)
    ? readFileSync(APPROVED_FILE, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map(norm)
    : [],
)
const checkedRoms = new Set([...corpusRoms, ...approved])

// ── Units ───────────────────────────────────────────────────────────────────────────────
const introducedBy = new Map<string, number>()
UNITS.forEach((u, i) => {
  for (const t of [...u.lex, ...u.targets]) if (!introducedBy.has(t)) introducedBy.set(t, i)
})
for (const s of SURVIVAL) introducedBy.set(s.id, 0)

const models: Record<string, ModelLine> = {}
const modelItems: ContentItem[] = []
const probes: Record<string, Probe> = {}
const inputs: Record<string, InputAsset> = {}
const capabilities: Record<string, Capability> = {}
const units: Unit[] = []
const seen = new Set<string>()
const draftLines: { where: string; rom: string; te: string; en: string }[] = []
const lexemesSoFar: string[] = []

function modelFor(rom: string, en: string, where: string): ModelLine {
  const a = analyze(rom)
  const corpusItem = corpusByRom.get(norm(rom))
  let itemId = corpusItem?.id
  const te = corpusItem?.target ?? scriptOf(rom)
  if (!itemId) {
    itemId = itemIdFor('te', 'sentence', te, rom)
    const ok = approved.has(norm(rom))
    if (!modelItems.some((m) => m.id === itemId)) modelItems.push({ id: itemId, kind: 'sentence', lang: 'te', target: te, rom, en, source: `Lesson 1 models${ok ? '' : ' (draft)'}`, group: where, validation: ok ? 'tutor' : 'draft' })
    if (!ok) draftLines.push({ where, rom, te, en })
  }
  const id = `m.${itemId}`
  models[id] = { id, te, rom, en: corpusItem?.en ?? en, lexemeIds: a.lexemeIds, cellIds: a.cellIds, itemId, validation: corpusItem || approved.has(norm(rom)) ? 'tutor' : 'draft' }
  seen.add(norm(rom))
  return models[id]
}

const usedBy = new Map<number, Set<string>>()
const use = (i: number, ids: string[]) => {
  const s = usedBy.get(i) ?? usedBy.set(i, new Set()).get(i)!
  ids.forEach((x) => s.add(x))
}

const supportedAt = (i: number) => new Set([...UNITS.slice(0, i + 1).flatMap((u) => u.supported), ...SURVIVAL.map((s) => s.id)])

UNITS.forEach((u, i) => {
  const id = unitId(u.code)
  const supported = supportedAt(i)
  const known = (t: string) => ignorable(t) || supported.has(t) || (introducedBy.has(t) && introducedBy.get(t)! <= i)
  lexemesSoFar.push(...u.lex)

  const modelIds: string[] = []
  for (const f of u.models) {
    const c = compose(f)
    const m = modelFor(c.rom, c.en, `${u.code} model`)
    modelIds.push(m.id)
    use(i, [...m.lexemeIds, ...m.cellIds])
  }
  const newItemIds: string[] = []
  for (const card of u.cards) {
    const hit = corpusByRom.get(norm(card))
    if (hit?.kind === 'word') {
      newItemIds.push(hit.id)
      use(i, annotations[hit.id].lexemeIds)
      continue
    }
    const existing = Object.values(models).find((m) => norm(m.rom) === norm(card))
    const m = existing ?? modelFor(card, hit?.en ?? '', `${u.code} card`)
    if (!hit && !existing) throw new Error(`${u.code}: card "${card}" is neither a corpus item nor a model`)
    newItemIds.push(m.itemId)
    if (!modelIds.includes(m.id)) modelIds.push(m.id)
    use(i, [...m.lexemeIds, ...m.cellIds])
  }

  const inputIds: string[] = []
  for (const d of DIALOGUES.filter((x) => x.unit === u.code)) {
    const aid = `te.l01.${d.id}`
    const lines = d.lines.map(([speaker, rom, en]) => {
      seen.add(norm(rom))
      if (isDraftLine(rom) || !checkedRoms.has(norm(rom))) draftLines.push({ where: `dialogue ${d.id}`, rom, te: scriptOf(rom), en })
      return { speaker, rom, te: scriptOf(rom), en }
    })
    const as = lines.map((l) => analyze(l.rom))
    for (const q of d.questions) for (const o of q.options) if (/^[A-Z][a-z]+ .*[.?]$/.test(o) && lexicon.has(o.split(' ')[0].toLowerCase())) analyze(o)
    inputs[aid] = {
      id: aid, unitId: id, kind: d.kind, title: d.title, context: d.context, lines,
      lexemeIds: [...new Set(as.flatMap((a) => a.lexemeIds))], cellIds: [...new Set(as.flatMap((a) => a.cellIds))],
      questions: d.questions.map((q, n) => {
        // Shuffle options deterministically so the right answer isn't always first.
        const order = shuffled(q.options.map((_, k) => k), seededRandom(`${aid}.q${n + 1}`))
        return { id: `${aid}.q${n + 1}`, prompt: q.prompt, options: order.map((k) => q.options[k]), answer: order.indexOf(q.answer), kind: q.kind, targetIds: q.targets }
      }),
      validation: lines.every((l) => checkedRoms.has(norm(l.rom))) ? 'tutor' : 'draft', revision: 1,
    }
    use(i, [...inputs[aid].lexemeIds, ...inputs[aid].cellIds, ...d.questions.flatMap((q) => q.targets)])
    inputIds.push(aid)
  }

  const gen = generateProbes({
    unit: u, unitId: id, known, seen, corpusRoms: checkedRoms,
    gloss: (lid) => (LEXEMES[lid] ? { rom: LEXEMES[lid].rom, gloss: LEXEMES[lid].gloss } : undefined),
    lexemesSoFar: [...lexemesSoFar],
  })
  for (const p of gen) {
    probes[p.id] = p
    use(i, p.targetIds)
    if (p.check || p.givenTe)
      for (const line of [p.givenRom, p.check ? p.expected[0] : undefined]) if (line) {
        const a = analyze(line)
        use(i, [...a.lexemeIds, ...a.cellIds])
      }
    if (p.validation === 'draft' && p.check) draftLines.push({ where: `probe ${p.id}`, rom: p.expected[0], te: p.expectedTe ?? '', en: p.en ?? '' })
  }

  for (const c of u.capabilities) capabilities[c.id] = c

  const verbCells = u.targets.filter((t) => /^te\.(form|neg)\./.test(t))
  const cons = [...new Set(verbCells.map((c) => CELLS[c].constructionId))]
  let table: TeachCard['table']
  if (cons.length) {
    const rows = cons.flatMap((con) => CONSTRUCTIONS[con].cellIds.filter((c) => known(c)).map((c) => ({ label: CELLS[c].label, cells: CELLS[c].forms.map((f) => f.rom) })))
    table = { columns: ['', 'go', 'do'], rows }
  } else if (u.code.startsWith('u12') || u.code.startsWith('u13')) {
    const pron = Object.values(LEXEMES).filter((l) => l.pos === 'pronoun' && known(l.id))
    table = { columns: ['', 'who', 'to whom'], rows: pron.map((l) => ({ label: l.gloss, cells: [l.rom, l.forms.find((f) => f.rom.toLowerCase() !== l.rom.toLowerCase())?.rom ?? ''] })) }
  }
  const teach: TeachCard | null = u.rule ? { rule: u.rule, points: u.points, table, exampleIds: modelIds.slice(0, 2), contrast: u.contrast } : null

  units.push({
    id, order: i, code: u.code.slice(1).replace(/^0(?=\d)/, ''), title: u.title, mission: u.mission, goal: u.goal, prerequisites: [],
    introduceLexemes: u.lex, supportedLexemes: [...u.supported], introduceTargets: u.targets, reviewTargets: [],
    teach, modelIds, newItemIds, practicePool: [], inputIds, scenario: u.scenario,
    gate: u.gate ? { cellIds: u.gate, recognition: { window: 5, correct: 4 }, production: { window: 5, correct: 4, shapes: 2 }, transfer: { window: 3, correct: 2 } } : null,
    probeIds: gen.map((p) => p.id), capabilityIds: u.capabilities.map((c) => c.id), optional: !!u.optional,
  })
})

// ── Prerequisites from actual use, and scope-leak checks ────────────────────────────────
const problems: string[] = []
units.forEach((unit, i) => {
  const supported = supportedAt(i)
  unit.supportedLexemes = [...supported].filter((t) => !introducedBy.has(t) || introducedBy.get(t)! > i || SURVIVAL.some((s) => s.id === t))
  const deps = new Set<number>(i > 0 ? [0] : [])
  for (const t of usedBy.get(i) ?? []) {
    if (ignorable(t) || supported.has(t)) continue
    const at = introducedBy.get(t)
    if (at === undefined) problems.push(`${unit.id} uses ${t}, which no unit teaches`)
    else if (at > i) problems.push(`${unit.id} uses ${t} before ${units[at].id} teaches it`)
    else if (at < i) deps.add(at)
  }
  for (const c of unit.gate?.cellIds ?? []) if ((introducedBy.get(c) ?? 99) > i) problems.push(`${unit.id} gates on ${c} before it is taught`)
  // Transitive reduction: drop a dependency already implied by another.
  const anc = (k: number): Set<number> => new Set(units[k].prerequisites.flatMap((p) => [units.findIndex((x) => x.id === p), ...anc(units.findIndex((x) => x.id === p))]))
  const direct = [...deps].filter((d) => ![...deps].some((o) => o !== d && anc(o).has(d)))
  unit.reviewTargets = [...(usedBy.get(i) ?? [])].filter((t) => !ignorable(t) && !supported.has(t) && (introducedBy.get(t) ?? 99) < i).sort()
  unit.prerequisites = direct.sort((a, b) => a - b).map((d) => units[d].id)
})

// Each corpus sentence joins the practice pool of the first unit after which everything in it is taught.
const unplaced: string[] = []
for (const s of corpusSentences) {
  const a = annotations[s.id]
  const need = [...a.lexemeIds, ...a.cellIds].filter((t) => !ignorable(t))
  const at = Math.max(0, ...need.map((t) => introducedBy.get(t) ?? 99))
  if (at >= units.length) unplaced.push(s.rom)
  else units[at].practicePool.push(s.id)
}
if (unplaced.length) problems.push(`Corpus sentences no unit unlocks: ${unplaced.join(' | ')}`)
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}

// ── Write ───────────────────────────────────────────────────────────────────────────────
const survivalIds = SURVIVAL.map((s) => s.id)
const lex = Object.fromEntries([...lexicon].sort(([a], [b]) => a.localeCompare(b)))
write('content/curriculum/te/lexemes.json', { revision: REVISION, lexemes: Object.values(LEXEMES), survivalIds })
write('content/curriculum/te/constructions.json', { revision: REVISION, constructions: Object.values(CONSTRUCTIONS), cells: Object.values(CELLS) })
write('content/curriculum/te/lesson-01.json', { revision: REVISION, units, models: Object.values(models), probes: Object.values(probes), capabilities: Object.values(capabilities) })
write('content/curriculum/te/input.json', { revision: REVISION, inputs: Object.values(inputs) })
write('content/curriculum/te/lexicon.json', { revision: REVISION, lexicon: lex, forms: FORM_INDEX })
write(`${CORPUS_DIR}/annotations.json`, { revision: REVISION, annotations: Object.values(annotations) })
write(`content/sets/${MODEL_SET}/set.json`, {
  set: { id: MODEL_SET, title: 'Lesson 1 — model sentences (draft, built from the tutor\'s words)', lang: 'te', date: '2026-12-08T00:00:00.000Z', notes: 'Authored from verified Lesson 1 spellings. Needs a tutor check before it counts as approved.' },
  items: modelItems,
})

const uniq = new Map(draftLines.map((d) => [norm(d.rom), d]))
const draftWords = [...lexicon].filter(([, v]) => v.validation === 'draft')
write(
  'content/curriculum/te/REVIEW.md',
  [
    '# Lesson 1: lines for the tutor to check',
    '',
    `Revision ${REVISION}. Generated by \`npm run content\`. Every line below was composed from the tutor's own Lesson 1`,
    'spellings, but the sentence itself is new, so it stays **draft** until checked. Tick a line when it sounds natural in',
    'everyday Hyderabad Telugu; note a better version next to any that doesn\'t.',
    '',
    '## Forms made by rule (not in the tutor\'s material)',
    '',
    ...draftWords.map(([rom, v]) => `- [ ] ${rom} — ${v.te}`),
    '',
    '## Survival phrases',
    '',
    ...SURVIVAL.map((s) => `- [ ] ${s.rom} — ${s.te} — ${s.en}`),
    '',
    '## Open questions',
    '',
    '- [ ] Thinu / Thinaki: spelling, meaning and whether it is natural in the target dialect (not taught until confirmed).',
    '- [ ] Question vowel length, the she-forms (velthondi / velthundi / velladhu) and the d / dh contrast.',
    '',
    `## Sentences (${uniq.size})`,
    '',
    ...[...uniq.values()].map((d) => `- [ ] ${d.rom} — ${d.te} — ${d.en} _(${d.where})_`),
    '',
  ].join('\n'),
)

const counts = units.map((u) => `${u.code.padEnd(4)} pre=[${u.prerequisites.map((p) => p.replace('te.l01.u', '')).join(',')}] cards=${u.newItemIds.length} probes=${u.probeIds.length} pool=${u.practicePool.length} input=${u.inputIds.length}`)
console.log(counts.join('\n'))
console.log(`\n${Object.keys(LEXEMES).length} headwords, ${Object.keys(CELLS).length} cells, ${Object.keys(models).length} models (${modelItems.length} new), ${Object.keys(probes).length} probes, ${Object.keys(inputs).length} dialogues, ${uniq.size} draft lines for review.`)
