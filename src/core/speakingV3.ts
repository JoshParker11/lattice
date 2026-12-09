// Muse v3, part 1: the frozen session request and the self-contained prompt.md. A request is built once per voice slot, hashed, and never changed: results are
// always judged against the contract they were made for.

import { focusTargets, probesFor } from './curriculum'
import { canonicalJson, seededRandom, sha256, shuffled } from './ids'
import type { Mastery } from './mastery'
import { cardRevision, isDue } from './srs'
import type {
  Band, Curriculum, DueReviewProbe, LearnerState, Packet, Phase, Probe, SessionKind, SessionProbe, SessionRequest, SessionResponse, SessionTarget, VoiceMode,
} from './types'

export const BAND_TEXT: Record<Band, string> = {
  B0: 'Bootstrapping: English instructions, one short Telugu clause at a time, gloss new teaching only, natural slow speed; English answers to listening questions are fine.',
  B1: 'Supported: Telugu first for familiar questions, brief English after a failed attempt or on request.',
  B2: 'Guided: mostly Telugu, 1–2 clauses, repeat or paraphrase before translating.',
  B3: 'Conversational: natural Telugu within known topics, occasional English clarification.',
  B4: 'Native bridge: natural pace, topic-specific unknowns with context, flexible code-switching.',
}

const ALL_MODES: VoiceMode[] = ['continue', 'quick-review', 'grammar-lab', 'teach', 'listening', 'guided', 'free-talk', 'check']
const BUDGET: Record<SessionKind, { minutes: number; maxTurns: number }> = {
  'daily-guided': { minutes: 25, maxTurns: 35 },
  flexible: { minutes: 15, maxTurns: 25 },
  maintenance: { minutes: 10, maxTurns: 15 },
}

export interface RequestInput {
  cur: Curriculum
  state: LearnerState
  mastery: Mastery
  packet: Packet
  kind: SessionKind
  sequence: number
  sessionId: string
  studyDate: string
  now: number
  /** Curriculum probes already used by earlier slots of this packet (never reused). */
  usedProbeRefs: Set<string>
  priorSlots: { sessionId: string; responsePath: string }[]
  snapshotRevision: string
}

const targetOf = (cur: Curriculum, id: string, role: SessionTarget['role']): SessionTarget => {
  const l = cur.lexemes[id]
  if (l) return { id, role, kind: l.kind === 'chunk' ? 'chunk' : 'lexeme', rom: l.rom, te: l.te, meaning: l.gloss, models: [] }
  const c = cur.cells[id]
  const con = c && cur.constructions[c.constructionId]
  return { id, role, kind: 'cell', rom: c?.label ?? id, te: c?.forms.map((f) => f.te).join(' / ') ?? '', meaning: con?.rule ?? '', models: c?.forms.map((f) => f.rom) ?? [] }
}

export function buildRequest(i: RequestInput): SessionRequest {
  const { cur, mastery: m, packet: p, kind } = i
  const unit = cur.units.find((u) => u.id === p.primaryUnitId)
  const maintenance = kind === 'maintenance' || p.mode === 'maintenance'
  const teachingAllowed = !maintenance && p.teachingAuthorized.length > 0
  const rand = seededRandom(i.sessionId)

  // Target keys: lexemes/chunks v1…, cells g1…
  const targets: Record<string, SessionTarget> = {}
  const keyOf = new Map<string, string>()
  let v = 0
  let g = 0
  const add = (id: string, role: SessionTarget['role']) => {
    if (keyOf.has(id) || (!cur.lexemes[id] && !cur.cells[id])) return
    const t = targetOf(cur, id, role)
    const key = t.kind === 'cell' ? `g${++g}` : `v${++v}`
    keyOf.set(id, key)
    targets[key] = t
  }
  if (teachingAllowed) for (const t of p.teachTargetIds) add(t, 'teach')
  for (const t of p.repairTargetIds) add(t, 'repair')
  for (const w of m.weaknesses.slice(0, 3)) if (cur.cells[w.targetId]) add(w.targetId, 'repair')
  for (const t of p.reviewTargetIds) add(t, 'review')
  if (unit) for (const t of focusTargets(unit)) if (m.targets[t]?.introducedAt || (teachingAllowed && p.teachTargetIds.includes(t))) add(t, 'review')
  if (unit && !maintenance) for (const t of unit.supportedLexemes) if (!cur.survivalIds.includes(t)) add(t, 'supported')

  // Planned probes: repair → practice tier; review/check → holdouts first, never reused across slots.
  const answered = new Set(Object.values(i.state.evidence).map((e) => e.promptId))
  const fresh = (xs: Probe[]) => shuffled(xs.filter((x) => !i.usedProbeRefs.has(x.id) && !answered.has(x.id) && x.targetIds.every((t) => keyOf.has(t))), rand)
  const probes: SessionProbe[] = []
  const push = (x: Probe, phase: Phase) => {
    if (probes.some((q) => q.ref === x.id)) return
    probes.push({
      id: `p${probes.length + 1}`, ref: x.id, targetKeys: x.targetIds.map((t) => keyOf.get(t)!), skill: x.shape === 'listen' ? 'recognition' : x.skill,
      prompt: x.prompt + (x.options && x.shape !== 'listen' && x.shape !== 'meaning' ? ` Options: ${x.options.join(' | ')}` : ''),
      givenRom: x.givenRom, givenTe: x.givenTe, expected: x.expected, novel: x.novel, phase, shape: x.shape,
    })
  }
  if (unit) {
    for (const t of [...new Set([...p.repairTargetIds, ...m.weaknesses.slice(0, 3).map((w) => w.targetId)])].filter((t) => keyOf.has(t)))
      fresh(probesFor(cur, unit, [t], 'practice')).slice(0, 2).forEach((x) => push(x, 'repair'))
    fresh(probesFor(cur, unit, p.reviewTargetIds, 'practice')).slice(0, 3).forEach((x) => push(x, 'review'))
    if (!maintenance) {
      const checkTargets = focusTargets(unit).filter((t) => keyOf.has(t))
      const hold = fresh(probesFor(cur, unit, checkTargets, 'holdout'))
      const listen = hold.filter((x) => x.shape === 'listen').slice(0, 1)
      const prod = hold.filter((x) => x.shape !== 'listen').slice(0, kind === 'daily-guided' ? 4 : 3)
      for (const x of [...listen, ...prod]) push(x, 'check')
      // Later slots may find the held-out checks used up: practise with ordinary prompts (not counted as transfer).
      if (probes.length < 4) fresh(probesFor(cur, unit, checkTargets, 'practice')).slice(0, 4 - probes.length).forEach((x) => push(x, 'conversation'))
    }
  }

  // Due flashcards Muse may test aloud (bound to the card's exact due revision).
  const dueReviews: DueReviewProbe[] = shuffled(
    p.dueCardIds.filter((id) => i.state.cards[id] && isDue(i.state.cards[id], i.now)),
    rand,
  )
    .slice(0, kind === 'maintenance' ? 8 : 6)
    .map((cardId, n) => {
      const c = i.state.cards[cardId]
      const item = i.state.items[c.itemId]
      const a = cur.annotations[c.itemId]
      const targetIds = a ? (a.role === 'sentence' ? a.cellIds : a.lexemeIds) : []
      return {
        objectiveId: `review-card:${cardId}:${cardRevision(c)}`, cardId, cardRevision: cardRevision(c), dueAt: c.due, direction: c.direction, probeId: `r${n + 1}`,
        prompt: c.direction === 'recognize' ? `What does “${item.target}” (${item.rom}) mean?` : `How do you say “${item.en}”${item.hint ? ` (${item.hint})` : ''} in Telugu?`,
        expected: c.direction === 'recognize' ? [item.en] : [item.rom], targetIds,
      }
    })

  // Allowed language: everything introduced so far plus today's authorized teaching (bounded).
  const known = (id: string) => !!m.targets[id]?.introducedAt || (teachingAllowed && p.teachingAuthorized.includes(id))
  const lex = Object.values(cur.lexemes).filter((l) => (l.kind === 'lexeme' || l.kind === 'chunk') && !l.loanword && !cur.survivalIds.includes(l.id) && (known(l.id) || unit?.supportedLexemes.includes(l.id)))
  const words = lex.slice(0, 60).map((l, n) => ({ key: keyOf.get(l.id) ?? `w${n + 1}`, rom: l.rom, te: l.te, meaning: l.gloss }))
  const grammar = Object.values(cur.cells).filter((c) => known(c.id)).map((c) => `${c.label}: ${c.forms.map((f) => `${f.rom} (${f.te})`).join(' / ')}`)
  const input = p.inputIds.map((id) => cur.inputs[id]).find(Boolean)
  const teachUnit = p.unitIds.map((id) => cur.units.find((u) => u.id === id)).filter((u) => u?.teach && [...u.introduceLexemes, ...u.introduceTargets].some((t) => p.teachTargetIds.includes(t))).at(-1)
  const teaching =
    teachingAllowed && teachUnit?.teach
      ? { rule: teachUnit.teach.rule, points: teachUnit.teach.points, examples: teachUnit.teach.exampleIds.map((id) => cur.models[id]).filter(Boolean).map((e) => ({ te: e.te, rom: e.rom, en: e.en })) }
      : null

  return {
    lattice: 'speaking-request/3',
    sessionId: i.sessionId,
    packetId: p.packetId,
    attempt: 1,
    sequence: i.sequence,
    studyDate: i.studyDate,
    createdAt: new Date(i.now).toISOString(),
    rulesVersion: 3,
    contentRevision: cur.revision,
    kind,
    budget: { ...BUDGET[kind], band: m.band },
    mission: maintenance ? 'Keep Telugu warm with familiar language: quick review and easy conversation.' : (unit?.mission ?? 'Review and conversation'),
    scenario: maintenance ? 'Easy everyday conversation using only established language. No new teaching.' : (unit?.scenario ?? 'Everyday conversation.'),
    language: { target: 'te-IN', register: 'colloquial Hyderabad / Telangana', respectfulDefault: true },
    targets,
    allowed: {
      words,
      survival: cur.survivalIds.map((id) => ({ rom: cur.lexemes[id].rom, te: cur.lexemes[id].te, meaning: cur.lexemes[id].gloss })),
      loanwords: Object.values(cur.lexemes).filter((l) => l.loanword).map((l) => l.rom),
      grammar,
    },
    phases: (maintenance ? ['warmup', 'review', 'conversation', 'wrap'] : (['warmup', 'review', 'repair', 'teach', 'input', 'conversation', 'check', 'wrap'] as Phase[]))
      .filter((ph) => ph !== 'teach' || Object.values(targets).some((t) => t.role === 'teach'))
      .filter((ph) => ph !== 'repair' || probes.some((x) => x.phase === 'repair'))
      .filter((ph) => ph !== 'review' || probes.some((x) => x.phase === 'review') || dueReviews.length > 0 || Object.values(targets).some((t) => t.role === 'review'))
      .filter((ph) => ph !== 'input' || !!input) as Phase[],
    teaching,
    probes,
    input: input && !maintenance ? { id: input.id, title: input.title, context: input.context, lines: input.lines.map((l) => ({ speaker: l.speaker, rom: l.rom, te: l.te, en: l.en })) } : null,
    priorWeaknesses: m.weaknesses
      .filter((w) => keyOf.has(w.targetId))
      .slice(0, 3)
      .map((w) => ({ targetKey: keyOf.get(w.targetId)!, note: `${cur.cells[w.targetId]?.label ?? w.targetId}: ${w.errorTags.join(', ') || 'slipped'}${w.fragile ? ' (was solid before)' : ''}`, quote: w.quote })),
    assessment: { rubric: ['task', 'targets', 'accuracy', 'independence'], milestone: unit?.code === '14' },
    automation: {
      version: 1,
      slotSequence: i.sequence,
      snapshotRevision: i.snapshotRevision,
      allowedModes: maintenance ? ['continue', 'quick-review', 'listening', 'free-talk'] : ALL_MODES,
      teachingAllowed,
      dueReviews,
      authorizedTeachTargetIds: teachingAllowed ? p.teachingAuthorized : [],
      priorSlots: i.priorSlots,
    },
  }
}

export const contractHash = (r: SessionRequest) => sha256(canonicalJson(r)).then((h) => `sha256-${h}`)

export function emptyResponse(r: SessionRequest, hash: string): SessionResponse {
  return {
    lattice: 'speaking-response/3',
    sessionId: r.sessionId,
    packetId: r.packetId,
    attempt: r.attempt,
    contractHash: hash,
    rulesVersion: 3,
    status: 'empty',
    completion: null,
    endedAt: null,
    minutes: null,
    phasesCompleted: [],
    observations: [],
    introducedKeys: [],
    candidateWords: [],
    untestedKeys: [],
    rubric: { task: { score: null, evidence: '' }, targets: { score: null, evidence: '' }, accuracy: { score: null, evidence: '' }, independence: { score: null, evidence: '' } },
    summary: '',
    nextTime: '',
    issues: [],
    automation: { modeUsed: null, objectiveIdsAttempted: [], teachTargetIds: [], priorSessionIdsRead: [] },
  }
}

const cell = (x: string) => String(x ?? '').replace(/\|/g, '/').replace(/\n/g, ' ')
const PHASE_TEXT: Record<Phase, string> = {
  warmup: 'Easy, familiar question or greeting; build from earlier strengths.',
  review: 'Sample the review probes and due reviews below; English or Telugu cue as the probe says. Log the first independent answer.',
  repair: 'One repeated error: one-line rule, then the repair probes with new examples. Retest later in a different context.',
  teach: 'Teach the targets marked "teach": the rule in English, two examples, a meaning check. Exposure only until an independent check.',
  input: 'Read the dialogue naturally (Telugu script), slowly. Ask who / what / where / when; then one personal transfer question.',
  conversation: 'Stay in the scenario with a genuine information gap. The learner asks as well as answers. Recast once and carry on.',
  check: 'The check probes below, unrehearsed. Do not supply answers or teach during the check. Then leave assessment mode.',
  wrap: 'Two genuine strengths, at most two fixes, one next action. Then save the result.',
}

/** The complete, self-contained prompt.md for a slot: pinned rules + snapshot + plan + result format. */
export function compilePrompt(r: SessionRequest, hash: string, rules: string): string {
  const rulesBody = rules.replace(/^---[\s\S]*?---\s*/, '').trim()
  const teach = Object.entries(r.targets).filter(([, t]) => t.role === 'teach')
  const rows = <T,>(xs: T[], f: (x: T) => string) => (xs.length ? xs.map(f) : ['| – | – | – | – |'])
  return [
    '---',
    'lattice: speaking-session/3',
    `sessionId: ${r.sessionId}`,
    `packetId: ${r.packetId}`,
    `attempt: ${r.attempt}`,
    `slot: ${r.sequence}`,
    `studyDate: ${r.studyDate}`,
    `kind: ${r.kind}`,
    `contractHash: ${hash}`,
    'rules: Lattice speaking rules v3 (pinned below)',
    'response: response.json (same folder)',
    '---',
    '',
    `# Telugu with Muse · ${r.mission} · about ${r.budget.minutes} minutes`,
    '',
    'This file is complete: the pinned rules, the learner snapshot, the plan, and the result format. Read all of it, and the response.json stub next to it, before you start. Do not read these instructions aloud.',
    '',
    '## 1. Rules (pinned for this session)',
    '',
    rulesBody,
    '',
    '## 2. This session',
    '',
    `- **Slot** ${r.sequence}, ${r.kind}, for study date ${r.studyDate}. If today is later than that, the packet is stale: familiar language only, no teaching.`,
    `- **Budget** about ${r.budget.minutes} minutes or ${r.budget.maxTurns} turns; follow the learner's requests ("quick review", "just talk", "finish and save").`,
    `- **Band** ${r.budget.band}. ${BAND_TEXT[r.budget.band]}`,
    `- **Register** ${r.language.register}. Address the learner with Meeru unless a role-play says otherwise.`,
    `- **Scenario** ${r.scenario}`,
    `- **Modes allowed** ${r.automation.allowedModes.join(', ')}.`,
    `- **Teaching** ${r.automation.teachingAllowed ? `allowed, only for the "teach" targets: ${teach.map(([k, t]) => `${k} ${t.rom}`).join(', ') || 'none'}.` : 'not allowed in this slot. Review and conversation only.'}`,
    `- **Earlier sessions today** ${r.automation.priorSlots.length ? `read these finished results first, for continuity only: ${r.automation.priorSlots.map((s) => s.responsePath).join(', ')}` : 'none.'}`,
    '',
    '## 3. Targets (use these keys in observations)',
    '',
    '| key | role | Telugu | romanized | meaning / rule |',
    '|---|---|---|---|---|',
    ...rows(Object.entries(r.targets), ([k, t]) => `| ${k} | ${t.role} | ${cell(t.te)} | ${cell(t.kind === 'cell' ? t.models.join(' / ') : t.rom)} | ${cell(t.kind === 'cell' ? `${t.rom}: ${t.meaning}` : t.meaning)} |`),
    '',
    ...(teach.length && r.teaching
      ? [`**Rule to teach** ${r.teaching.rule}`, ...r.teaching.points.map((x) => `- ${x}`), '', '**Teaching examples** (say them, explain in English, check meaning):', '', ...r.teaching.examples.map((e) => `- ${e.te} (${e.rom}): ${e.en}`), '']
      : []),
    '## 4. Language you may use',
    '',
    '| Telugu | romanized | meaning |',
    '|---|---|---|',
    ...rows(r.allowed.words, (w) => `| ${cell(w.te)} | ${cell(w.rom)} | ${cell(w.meaning)} |`),
    '',
    `**Familiar loanwords** (with -ki for "to"): ${r.allowed.loanwords.join(', ')}.`,
    '',
    `**Survival phrases** (always fine, for both of you): ${r.allowed.survival.map((s) => `${s.te} (${s.rom}, "${s.meaning}")`).join('; ')}.`,
    '',
    '**Grammar you may use** (nothing beyond this):',
    '',
    ...(r.allowed.grammar.length ? r.allowed.grammar.map((x) => `- ${x}`) : ['- none yet: stay with single words and the teaching examples']),
    '',
    '## 5. Plan',
    '',
    '| phase | what to do |',
    '|---|---|',
    ...r.phases.map((ph) => `| ${ph} | ${PHASE_TEXT[ph]} |`),
    '',
    ...(r.input
      ? [`## 6. Input: ${r.input.title}`, '', `Context to give in English first: ${r.input.context}`, '', ...r.input.lines.map((l) => `- ${l.speaker}: ${l.te} (${l.rom}): ${l.en}`), '', 'Read it, ask the meaning questions without translating first, then replay if needed and log comprehension as recognition / audio.', '']
      : []),
    '## 7. Planned probes (assessor key: never read the expected answers aloud)',
    '',
    '| id | phase | target keys | skill | ask | Telugu given | accept |',
    '|---|---|---|---|---|---|---|',
    ...rows(r.probes, (x) => `| ${x.id} | ${x.phase} | ${x.targetKeys.join(' ')} | ${x.skill} | ${cell(x.prompt)} | ${cell(x.givenTe ? `${x.givenTe} (${x.givenRom})` : '')} | ${cell(x.expected.join(' · '))} |`),
    '',
    'Accept omitted subjects when the verb ending makes the person clear, and natural equivalents with the same target form.',
    '',
    '## 8. Due reviews (flashcards that are due; ask aloud, log the first unaided answer)',
    '',
    '| id | direction | ask | accept |',
    '|---|---|---|---|',
    ...rows(r.automation.dueReviews, (d) => `| ${d.probeId} | ${d.direction} | ${cell(d.prompt)} | ${cell(d.expected.join(' · '))} |`),
    '',
    'For due reviews use the review id (r1…) as both probeId and targetKey.',
    '',
    '## 9. Weak spots from earlier sessions',
    '',
    ...(r.priorWeaknesses.length ? r.priorWeaknesses.map((w) => `- ${w.targetKey}: ${w.note}${w.quote ? `; last said “${w.quote}”` : ''}. Retest in a new context after a few exchanges.`) : ['- none recorded']),
    '',
    '## 10. Saving the result',
    '',
    'Fill in response.json in this folder (it already exists; do not create files). Keep sessionId, packetId, attempt, contractHash and rulesVersion exactly as they are. Add no keys.',
    '',
    '- `status`: "final" when ready to import (leave "empty" until then). `completion`: complete | partial | interrupted.',
    '- `endedAt`: ISO time, or null if unknown. `minutes`: a number, or null if unknown.',
    `- \`phasesCompleted\`: from ${r.phases.join(', ')}; only phases that actually happened.`,
    '- `observations`: one per assessed attempt: `{ "id": "o1", "turn": 4, "probeId": "p1", "targetKey": "g1", "skill": "production", "modality": "speech", "outcome": "incorrect", "assistance": "none", "novel": false, "confidence": "high", "prompt": "…", "quote": "exact learner words, romanized", "expected": "…", "errorTags": ["person_agreement"] }`',
    '  - skill: recognition | production | transfer | interaction · modality: audio | speech | text · outcome: correct | partial | incorrect | unknown',
    '  - assistance (highest support used): none | repeat | rephrase | choice | cue | model · confidence: high | low',
    '  - errorTags: lexeme_recall, meaning, person_agreement, tense_aspect, stem, polarity, case_marker, question_formation, perspective_shift, register, word_order_meaning, pronunciation_uncertain, asr_uncertain, out_of_scope, other',
    '  - Use listening = recognition + audio. Your own new prompts: probeId d1, d2… with the exact prompt text.',
    '  - Unclear audio: outcome "unknown", confidence "low". Never invent a quote. One utterance can only be evidence for targets you actually assessed.',
    '- `introducedKeys`: teach targets you actually taught. `untestedKeys`: target keys you never assessed. `candidateWords`: extra words the learner asked for (max 2).',
    '- `rubric`: task, targets, accuracy, independence: 0–3 or null, each with short evidence.',
    '- `summary`, `nextTime`, `issues` (forms you were unsure of, for the tutor).',
    `- \`automation\`: modeUsed (one of ${ALL_MODES.join(', ')}), objectiveIdsAttempted (e.g. the review-card ids you asked), teachTargetIds, priorSessionIdsRead.`,
    '',
    'If you cannot write the file, reply with the complete JSON so the learner can paste it into Lattice (Speak → Paste result). Tell the learner whether saving worked.',
    '',
  ].join('\n')
}
