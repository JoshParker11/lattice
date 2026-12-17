// Builds the Lesson 1 and Lesson 2 adaptive curriculum from the tutor's corpora:   npm run content
//
// Writes content/curriculum/te/*.json, the corpus annotations sidecar, the model-sentence set and
// REVIEW.md (every draft line, for the tutor). Item IDs in the corpus never change.
// Fails on: an unverified spelling, a target used before it is taught, or a dependency cycle.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { itemIdFor, seededRandom, shuffled } from '../src/core/ids'
import type { Capability, ContentItem, InputAsset, ItemAnnotation, ModelLine, Probe, ProbePracticeMeta, TeachCard, Unit } from '../src/core/types'
import { CELLS, CONSTRUCTIONS, FORM_INDEX, LEXEMES, lexemeOfWord } from './content/catalog'
import { DIALOGUES as DIALOGUES1 } from './content/dialogues'
import { CONTRASTS, practiceMetaFor } from './content/contrasts'
import { compose } from './content/frames'
import { DIALOGUES2, UNITS2 } from './content/lesson2'
import { BASELINE_DIALOGUES, BASELINE_UNITS, BASELINE_WORD_ITEMS, BASELINE_WORDS_DIR, baselineReview, UNPLACED } from './content/baseline/units'
import { buildExitPool } from './content/baseline/exitpool'
import { analyze, BE, CORPORA, corpus, FORMS, isDraftLine, lexicon, PERSON_LABEL, PERSONS, ROOT, scriptOf, SURVIVAL, TENSES, TRANSCRIBED } from './content/lexicon'
import { generateProbes, norm, OPTION_ROMS } from './content/probes'
import { UNITS as UNITS1 } from './content/units'

const REVISIONS = ['lesson01-r1', 'lesson02-r1', 'lesson03-r1', 'lesson04-r1']
const MODEL_SETS = ['lattice-lesson-1-models', 'lattice-lesson-2-models', 'lattice-lesson-3-models', 'lattice-lesson-4-models']
const UNITS = [...UNITS1, ...UNITS2, ...BASELINE_UNITS]
const DIALOGUES = [...DIALOGUES1, ...DIALOGUES2, ...BASELINE_DIALOGUES]
/** The lesson a unit code belongs to: u01 is Lesson 1, l2u01 Lesson 2, l3u01 Lesson 3. */
const lessonOf = (code: string) => Number(code.match(/^l(\d+)u/)?.[1] ?? 1)
const bare = (code: string) => code.replace(/^l\d+(?=u)/, '')
const write = (rel: string, data: unknown) => {
  const file = path.join(ROOT, rel)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data, null, 2) + '\n', 'utf8')
}
const unitId = (code: string) => `te.l${String(lessonOf(code)).padStart(2, '0')}.${bare(code)}`
const displayCode = (code: string) => `${lessonOf(code) > 1 ? `${lessonOf(code)}.` : ''}${bare(code).slice(1).replace(/^0+(?=\d)/, '')}`
const ignorable = (id: string) => id.startsWith('te.loan.') || id.startsWith('te.morph.')

// ── Corpus annotations ──────────────────────────────────────────────────────────────────
const annotations: Record<string, ItemAnnotation> = {}
const BE_CELLS = (rom: string) => (BE[rom] ? [BE[rom].neg ? 'te.be.neg' : 'te.be.loc'] : [])
for (const it of corpus.items) {
  if (it.kind === 'word') {
    const lex = lexemeOfWord(it.rom, it.group ?? '')!
    const r = it.rom.replace(/\s*\(.*\)$/, '').toLowerCase()
    const f = FORMS.get(r)
    const L = LEXEMES[lex]
    const isDative = L.kind === 'lexeme' && L.pos === 'pronoun' && r !== L.rom.toLowerCase()
    const cellIds = f ? f.cellIds : BE[r] ? BE_CELLS(r) : isDative ? ['te.case.recipient'] : lex === 'te.morph.aa' ? ['te.q.yesno'] : lex === 'te.morph.ki' ? ['te.case.destination', 'te.case.recipient'] : []
    const role = L.kind === 'morpheme' ? 'morpheme' : L.kind === 'chunk' ? 'chunk' : f || BE[r] || isDative ? 'surface-form' : 'vocab'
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
/** Baseline word cards (draft): one item per new headword, in their own set. */
const baselineWordByRom = new Map(BASELINE_WORD_ITEMS.map((w) => [norm(w.item.rom), { id: w.item.id, lexemeIds: w.annotation.lexemeIds }]))

// ── Units ───────────────────────────────────────────────────────────────────────────────
const introducedBy = new Map<string, number>()
UNITS.forEach((u, i) => {
  for (const t of [...u.lex, ...u.targets]) if (!introducedBy.has(t)) introducedBy.set(t, i)
})
for (const s of SURVIVAL) introducedBy.set(s.id, 0)

const models: Record<string, ModelLine> = {}
const modelItems: ContentItem[] = []
const probes: Record<string, Probe> = {}
const practice: Record<string, ProbePracticeMeta> = {}
const inputs: Record<string, InputAsset> = {}
const capabilities: Record<string, Capability> = {}
const units: Unit[] = []
const seen = new Set<string>()
const draftLines: { where: string; rom: string; te: string; en: string }[] = []
const lexemesSoFar: string[] = []

const modelLesson = new Map<string, number>()
function modelFor(rom: string, en: string, where: string, lesson: number): ModelLine {
  const a = analyze(rom)
  const corpusItem = corpusByRom.get(norm(rom))
  let itemId = corpusItem?.id
  const te = corpusItem?.target ?? scriptOf(rom)
  if (!itemId) {
    itemId = itemIdFor('te', 'sentence', te, rom)
    const ok = approved.has(norm(rom))
    if (!modelItems.some((m) => m.id === itemId)) modelItems.push({ id: itemId, kind: 'sentence', lang: 'te', target: te, rom, en, source: `Lesson ${lesson} models${ok ? '' : ' (draft)'}`, group: where, validation: ok ? 'tutor' : 'draft' })
    if (!ok) draftLines.push({ where, rom, te, en })
  }
  const id = `m.${itemId}`
  if (!modelLesson.has(id)) modelLesson.set(id, lesson)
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

  const lesson = lessonOf(u.code)
  const modelIds: string[] = []
  for (const f of u.models) {
    const c = 'rom' in f ? f : compose(f)
    const m = modelFor(c.rom, c.en, `${u.code} model`, lesson)
    modelIds.push(m.id)
    use(i, [...m.lexemeIds, ...m.cellIds])
  }
  const newItemIds: string[] = []
  for (const card of u.cards) {
    const word = baselineWordByRom.get(norm(card))
    if (word) {
      newItemIds.push(word.id)
      use(i, word.lexemeIds)
      continue
    }
    const hit = corpusByRom.get(norm(card))
    if (hit?.kind === 'word') {
      newItemIds.push(hit.id)
      use(i, annotations[hit.id].lexemeIds)
      continue
    }
    const existing = Object.values(models).find((m) => norm(m.rom) === norm(card))
    const m = existing ?? modelFor(card, hit?.en ?? '', `${u.code} card`, lesson)
    if (!hit && !existing) throw new Error(`${u.code}: card "${card}" is neither a corpus item nor a model`)
    newItemIds.push(m.itemId)
    if (!modelIds.includes(m.id)) modelIds.push(m.id)
    use(i, [...m.lexemeIds, ...m.cellIds])
  }

  const inputIds: string[] = []
  for (const d of DIALOGUES.filter((x) => x.unit === u.code)) {
    const aid = `te.l0${lesson}.${bare(d.id)}`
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
    practice[p.id] = practiceMetaFor(p, OPTION_ROMS.get(p.id), ignorable, (t) => supported.has(t) && !((introducedBy.get(t) ?? 99) <= i))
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
  const verbs = ['go', 'do', 'watch', 'eat'].filter((v) => known(`te.lex.${v}`))
  if (cons.length) {
    const rows = cons.flatMap((con) =>
      CONSTRUCTIONS[con].cellIds.filter((c) => known(c)).map((c) => ({ label: CELLS[c].label, cells: CELLS[c].forms.filter((f) => verbs.includes(f.verb)).map((f) => f.rom) })),
    )
    table = { columns: ['', ...verbs], rows }
  } else if (u.targets.includes('te.verb.watch')) {
    const people = ['1sg', '3m', '3f'] as const
    const rows = TENSES.flatMap((t) => people.map((p) => ({ label: CELLS[`te.form.${t}.${p}`].label, cells: CELLS[`te.form.${t}.${p}`].forms.filter((f) => f.verb === 'watch' || f.verb === 'eat').map((f) => f.rom) })))
    rows.push({ label: CELLS['te.neg.past'].label, cells: CELLS['te.neg.past'].forms.filter((f) => f.verb === 'watch' || f.verb === 'eat').map((f) => f.rom) })
    table = { columns: ['', 'watch', 'eat'], rows }
  } else if (u.targets.includes('te.be.loc') || u.targets.includes('te.be.neg')) {
    const neg = u.targets.includes('te.be.neg')
    const of = (p: string, n: boolean) => (p === '3m' || p === '3f') && n ? 'ledu' : Object.keys(BE).find((k) => !BE[k].question && BE[k].neg === n && BE[k].person.includes(p as never)) ?? ''
    table = { columns: neg ? ['', 'is there', "isn't"] : ['', 'is there'], rows: PERSONS.map((p) => ({ label: PERSON_LABEL[p], cells: neg ? [of(p, false), of(p, true)] : [of(p, false)] })) }
  } else if (u.code.startsWith('u12') || u.code.startsWith('u13')) {
    const pron = Object.values(LEXEMES).filter((l) => l.pos === 'pronoun' && known(l.id))
    table = { columns: ['', 'who', 'to whom'], rows: pron.map((l) => ({ label: l.gloss, cells: [l.rom, l.forms.find((f) => f.rom.toLowerCase() !== l.rom.toLowerCase())?.rom ?? ''] })) }
  }
  const teach: TeachCard | null = u.rule ? { rule: u.rule, points: u.points, table, exampleIds: modelIds.slice(0, 2), contrast: u.contrast } : null

  units.push({
    id, order: i, code: displayCode(u.code), title: u.title, mission: u.mission, goal: u.goal, prerequisites: [],
    introduceLexemes: u.lex, supportedLexemes: [...u.supported], introduceTargets: u.targets, reviewTargets: [],
    teach, modelIds, newItemIds, practicePool: [], inputIds, scenario: u.scenario,
    gate: u.gate ? { cellIds: u.gate, recognition: { window: 5, correct: 4 }, production: { window: 5, correct: 4, shapes: 2 }, transfer: { window: 3, correct: 2 }, ...u.gateWindows } : null,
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
  // A sentence from a later lesson's notes waits for that lesson (Lesson 3's for the baseline, which starts with a word unit).
  const k = CORPORA.findIndex((c) => c.set.items.includes(s))
  const lessonStart = k > 0 ? UNITS.findIndex((u) => lessonOf(u.code) >= k + 1) : 0
  const at = Math.max(lessonStart, ...need.map((t) => introducedBy.get(t) ?? 99))
  if (at >= units.length) unplaced.push(s.rom)
  else units[at].practicePool.push(s.id)
}
if (unplaced.length) problems.push(`Corpus sentences no unit unlocks: ${unplaced.join(' | ')}`)
if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}

// ── Write ───────────────────────────────────────────────────────────────────────────────
const REVISION = REVISIONS.at(-1)!
const survivalIds = SURVIVAL.map((s) => s.id)
const lex = Object.fromEntries([...lexicon].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, { te: v.te, validation: v.validation }]))
write('content/curriculum/te/lexemes.json', { revision: REVISION, lexemes: Object.values(LEXEMES), survivalIds })
write('content/curriculum/te/contrasts.json', { revision: REVISION, contrasts: CONTRASTS })
write('content/curriculum/te/practice.json', { revision: REVISION, practice })
write('content/curriculum/te/constructions.json', { revision: REVISION, constructions: Object.values(CONSTRUCTIONS), cells: Object.values(CELLS) })
write('content/curriculum/te/input.json', { revision: REVISION, inputs: Object.values(inputs) })
write('content/curriculum/te/lexicon.json', { revision: REVISION, lexicon: lex, forms: FORM_INDEX })
const lessonOfUnit = (id: string) => Number(id.split('.')[1].slice(1))
const LESSON_DATES = ['2026-12-08T00:00:00.000Z', '2026-12-10T00:00:00.000Z', '2026-12-15T00:00:00.000Z', '2026-12-15T00:00:00.000Z']
REVISIONS.forEach((revision, k) => {
  const n = k + 1
  const us = units.filter((u) => lessonOfUnit(u.id) === n)
  write(`content/curriculum/te/lesson-0${n}.json`, {
    revision, units: us, models: Object.values(models).filter((m) => modelLesson.get(m.id) === n),
    probes: us.flatMap((u) => u.probeIds.map((id) => probes[id])), capabilities: [...new Set(us.flatMap((u) => u.capabilityIds))].map((id) => capabilities[id]),
  })
  const c = CORPORA[k]
  if (c) write(`${c.dir}/annotations.json`, { revision, annotations: c.set.items.map((it) => annotations[it.id]) })
  write(`content/sets/${MODEL_SETS[k]}/set.json`, {
    set: { id: MODEL_SETS[k], title: `Lesson ${n} — model sentences (draft, built from the tutor's words)`, lang: 'te', date: LESSON_DATES[k], notes: `Authored from verified Lesson ${n} spellings. Needs a tutor check before it counts as approved.` },
    items: modelItems.filter((m) => m.source?.startsWith(`Lesson ${n} `)),
  })
})
write(`${BASELINE_WORDS_DIR}/set.json`, {
  set: { id: 'lattice-baseline-words', title: 'Baseline words (draft)', lang: 'te', date: LESSON_DATES[2], notes: 'Core everyday words and phrases for Lessons 3–4. Authored, not from the tutor: draft until checked.' },
  items: BASELINE_WORD_ITEMS.map((w) => w.item),
})
write(`${BASELINE_WORDS_DIR}/annotations.json`, { revision: REVISIONS[3], annotations: BASELINE_WORD_ITEMS.map((w) => w.annotation) })
// The exit test draws from sentences no unit uses.
const usedLines = new Set([
  ...Object.values(models).map((m) => norm(m.rom)),
  ...Object.values(probes).flatMap((p) => [p.givenRom, ...(p.check ? p.expected : [])].filter((x): x is string => !!x).map(norm)),
  ...Object.values(inputs).flatMap((a) => a.lines.map((l) => norm(l.rom))),
])
const exitPool = buildExitPool(REVISIONS.at(-1)!, usedLines)
write('content/curriculum/te/exit-test.json', exitPool)
if (UNPLACED.length) console.warn(`Words never placed (no usable sentences): ${UNPLACED.join(', ')}`)

const uniq = new Map(draftLines.map((d) => [norm(d.rom), d]))
const draftWords = [...lexicon].filter(([, v]) => v.validation === 'draft' && !v.baseline)
const lessonOfWhere = (where: string) => Number(where.match(/\bl(\d+)u\d/)?.[1] ?? where.match(/te\.l0?(\d+)\./)?.[1] ?? 1)
const sentenceLines = (xs: typeof draftLines) => xs.map((d) => `- [ ] ${d.rom} — ${d.te} — ${d.en} _(${d.where})_`)
const l1 = [...uniq.values()].filter((d) => lessonOfWhere(d.where) === 1)
const l2 = [...uniq.values()].filter((d) => lessonOfWhere(d.where) === 2)
const later = [...uniq.values()].filter((d) => lessonOfWhere(d.where) >= 3)
write(
  'content/curriculum/te/REVIEW.md',
  [
    '# Lessons 1 and 2: lines for the tutor to check',
    '',
    `Revisions ${REVISIONS.join(', ')}. Generated by \`npm run content\`. Every line below was composed from the tutor's own`,
    'spellings, but the sentence itself is new, so it stays **draft** until checked. Tick a line when it sounds natural in',
    'everyday Hyderabad Telugu; note a better version next to any that doesn\'t.',
    '',
    '## Forms made by rule (not in the tutor\'s material)',
    '',
    ...draftWords.map(([rom, v]) => `- [ ] ${rom} — ${v.te}`),
    '',
    '## Lessons 2–3: Telugu script transcribed from romanized notes',
    '',
    'The Lesson 2 and 3 notes were romanized only; this script was written to match. Check spelling, vowel length and d / dh.',
    '',
    ...[...TRANSCRIBED].sort().map((w) => `- [ ] ${w} — ${lexicon.get(w)?.te ?? ''}`),
    '',
    '## Survival phrases',
    '',
    ...SURVIVAL.map((s) => `- [ ] ${s.rom} — ${s.te} — ${s.en}`),
    '',
    '## Open questions',
    '',
    '- [ ] Thinu / Thinaki: spelling, meaning and whether it is natural in the target dialect (not taught until confirmed).',
    '- [ ] Question vowel length, the she-forms (velthondi / velthundi / velladhu) and the d / dh contrast.',
    '- [ ] Lesson 2: is "Naaku aakali ga undhi" written as one word (ఆకలిగా) or apart, and is "Aame … velthaaru" the usual respectful form?',
    '- [ ] Lesson 2: Thanu with -aadu vs -undi / -ondi, and whether velthondi is natural for a planned trip.',
    '- [ ] Lesson 3: vesthondhi / vesthundhi (happening / will happen): which verb is it, and how is it spelled? Held back until confirmed.',
    '- [ ] Lesson 3: -achu forms beyond cheyyachu (vellachu, raavachu, thinachu, chudachu, undachu…): natural, or -ochu (vellochu)?',
    '',
    `## Lesson 1 sentences (${l1.length})`,
    '',
    ...sentenceLines(l1),
    '',
    `## Lesson 2 sentences (${l2.length})`,
    '',
    ...sentenceLines(l2),
    '',
    ...baselineReview(sentenceLines(later)),
  ].join('\n'),
)

const counts = units.map((u) => `${u.code.padEnd(5)} pre=[${u.prerequisites.map((p) => p.replace(/^te\.l0(\d)\.u0?/, (_, l) => (l === '1' ? '' : `${l}.`))).join(',')}] cards=${u.newItemIds.length} probes=${u.probeIds.length} pool=${u.practicePool.length} input=${u.inputIds.length}`)
console.log(counts.join('\n'))
console.log(`\n${Object.keys(LEXEMES).length} headwords, ${Object.keys(CELLS).length} cells, ${Object.keys(models).length} models (${modelItems.length} new), ${Object.keys(probes).length} probes, ${Object.keys(inputs).length} dialogues, ${uniq.size} draft lines for review.`)
