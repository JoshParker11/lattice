// Speaking sessions, inside the app: hear a cue, say your answer aloud, reveal the model answer,
// and mark yourself. Built from the day's units (including an opened bonus unit) plus a little
// review from earlier units, in four parts:
//   warm-up   hear a line from today's dialogue and say it back (not marked)
//   say it    English cue (or a sentence to change) → say it in Telugu
//   role-play one of the unit's dialogues: the app speaks one part, you speak the other
//   your turn hear a question and answer it about yourself (a sample answer is shown after)
// Answers are self-marked, so they count toward words and forms you can use, never toward a
// unit's check (that needs typed answers, which the app checks itself).

import { focusTargets } from './curriculum'
import { formInventory } from './forms'
import { seededRandom, shuffled } from './ids'
import { attemptsOf, contrastState, eligiblePracticeProbes, limitStreaks, taughtSet } from './interleave'
import type { Mastery } from './mastery'
import type { Curriculum, DialogueLine, Evidence, InputAsset, LearningEvent, LearnerState, Packet, Probe, Skill, Unit } from './types'

export type TurnKind = 'repeat' | 'say' | 'roleplay' | 'respond'
export const PART_LABEL: Record<TurnKind, string> = { repeat: 'Warm-up', say: 'Say it', roleplay: 'Role-play', respond: 'Your turn' }

export interface SpeakLine {
  rom: string
  te: string
  en: string
  speaker?: 'A' | 'B'
}

export interface SpeakTurn {
  id: string
  kind: TurnKind
  unitId: string
  /** English instruction. */
  cue: string
  /** Lines you hear first: the other speaker's lines, or the sentence to change. */
  context: SpeakLine[]
  /** The model answer, revealed after you speak. */
  answer: SpeakLine
  /** Other answers that are also right. */
  also: string[]
  targetIds: string[]
  /** The curriculum prompt (probe id, or dialogue `${inputId}#${line}`). */
  promptId: string
  skill: Skill
  novel: boolean
  /** Respond turns: your own answer is fine; the model is one example. */
  open?: boolean
  /** Role-play: the dialogue's title and setting, shown on its first turn. */
  scene?: { title: string; context: string; you: 'A' | 'B' }
}

export interface SpeakSession {
  id: string
  unitIds: string[]
  turns: SpeakTurn[]
}

export type SpeakMark = 'right' | 'close' | 'missed'

const clean = (s: string) => s.trim().replace(/\s+/g, ' ')

/** Grammar cells and words a dialogue line uses, from its words (as far as the dialogue covers them). */
function lineTargets(cur: Curriculum, line: DialogueLine, inp: InputAsset): string[] {
  const inv = formInventory(cur)
  const out = new Set<string>()
  for (const tok of line.rom.toLowerCase().replace(/[^\p{L}\s]/gu, ' ').split(/\s+/)) {
    const f = inv.get(tok)
    if (!f) continue
    if (inp.lexemeIds.includes(f.lexemeId)) out.add(f.lexemeId)
    for (const c of f.cellIds) if (inp.cellIds.includes(c)) out.add(c)
    if (f.question && inp.cellIds.includes('te.q.yesno')) out.add('te.q.yesno')
  }
  return [...out]
}

/**
 * How soon each prompt should come back: missed or close last time first (0), then never said (1),
 * then ones you got right, least-said first (1 + times right).
 */
export function speakPriority(s: LearnerState): (promptId: string) => number {
  const last = new Map<string, { at: string; ok: boolean; n: number }>()
  for (const e of Object.values(s.evidence)) {
    if (e.source !== 'speak') continue
    const x = last.get(e.promptId)
    const ok = e.outcome === 'correct'
    if (!x) last.set(e.promptId, { at: e.at, ok, n: 1 })
    else last.set(e.promptId, { at: e.at > x.at ? e.at : x.at, ok: e.at > x.at ? ok : e.at === x.at ? x.ok && ok : x.ok, n: x.n + 1 })
  }
  return (id) => {
    const x = last.get(id)
    return !x ? 1 : x.ok ? 1 + x.n : 0
  }
}

/** Speaking sessions finished on a date (from their completion events). */
export function sessionsOn(s: LearnerState, date: string, localDateOf: (iso: string) => string): LearningEvent[] {
  return Object.values(s.events).filter((e) => e.type === 'spoke' && localDateOf(e.at) === date).sort((a, b) => a.at.localeCompare(b.at))
}

export interface BuildOptions {
  cur: Curriculum
  state: LearnerState
  mastery: Mastery
  packet: Packet
  /** Varies the mix between sessions. */
  seed: string
  /** How many sessions were already done today: alternates the role you play. */
  index?: number
}

export function buildSession(o: BuildOptions): SpeakSession {
  const { cur, state: s, mastery: m, packet: p } = o
  const rand = seededRandom(o.seed)
  const due = speakPriority(s)
  const fresh = <T extends { id: string }>(xs: T[], key: (x: T) => string = (x) => x.id) => shuffled(xs, rand).sort((a, b) => due(key(a)) - due(key(b)))
  const order = (id: string) => cur.units.find((u) => u.id === id)?.order ?? 0
  const today = p.unitIds.map((id) => cur.units.find((u) => u.id === id)).filter((u): u is Unit => !!u)
  const top = Math.max(0, ...today.map((u) => u.order))
  const todayIds = new Set(today.map((u) => u.id))
  // Earlier units you've been through: their content is fair game for review.
  const reached = new Set(Object.values(s.packets).flatMap((x) => x.unitIds))
  const earlier = cur.units.filter((u) => u.order < top && reached.has(u.id) && !todayIds.has(u.id))
  const turns: SpeakTurn[] = []

  const dialogues = (units: Set<string>) => Object.values(cur.inputs).filter((x) => units.has(x.unitId) && x.lines.length >= 2)
  const todays = dialogues(todayIds)
  const pastDialogues = dialogues(new Set([...earlier.map((u) => u.id), ...todayIds]))

  // 1. Warm-up: two short lines from today's dialogues.
  const warm = shuffled(todays.flatMap((d) => d.lines.map((l, i) => ({ d, l, i }))), rand)
    .sort((a, b) => a.l.rom.length - b.l.rom.length)
    .slice(0, 2)
  for (const { d, l, i } of warm)
    turns.push({
      id: `repeat:${d.id}#${i}`, kind: 'repeat', unitId: d.unitId, cue: 'Listen, then say it back at the same pace.', context: [],
      answer: { rom: l.rom, te: l.te, en: l.en }, also: [], targetIds: [], promptId: `${d.id}#${i}`, skill: 'production', novel: false,
    })

  // 2. Say it: today's sentences first, then a couple from earlier units (weak spots first).
  const sayable = (x: Probe) => x.tier === 'practice' && !!x.check && x.skill !== 'recognition'
  const todayTargets = new Set(today.flatMap(focusTargets))
  const mine = fresh(Object.values(cur.probes).filter((x) => sayable(x) && todayIds.has(x.unitId) && x.targetIds.some((t) => todayTargets.has(t))))
  const weak = new Set(m.weaknesses.map((w) => w.targetId))
  const older = fresh(Object.values(cur.probes).filter((x) => sayable(x) && earlier.some((u) => u.id === x.unitId)))
    .sort((a, b) => Number(!a.targetIds.some((t) => weak.has(t))) - Number(!b.targetIds.some((t) => weak.has(t))))
  const reviewN = Math.min(2, older.length)
  // Mixed: once two alternatives of today's contrast come without help, a pair of them joins (one
  // of each, uncued), and the say-it turns come in an unpredictable order rather than in blocks.
  const mixed: Probe[] = []
  const cid = p.interleave?.contrastIds[0]
  const c = cid ? cur.contrasts[cid] : undefined
  if (c) {
    const st = contrastState(c, taughtSet(cur, m), attemptsOf(cur, s.evidence))
    const pool = fresh(eligiblePracticeProbes(cur, m).filter((x) => sayable(x) && cur.practice?.[x.id]?.selection !== 'cued'))
    for (const mb of st.acquired.production.slice(0, 3)) {
      const x = pool.find((y) => cur.practice?.[y.id]?.members[c.id] === mb && !mixed.includes(y))
      if (x && mixed.length < 2) mixed.push(x)
    }
    if (mixed.length < 2) mixed.length = 0
  }
  const picks = [...mine.filter((x) => !mixed.includes(x)).slice(0, 6 - reviewN - mixed.length), ...older.filter((x) => !mixed.includes(x)).slice(0, reviewN), ...mixed]
  const sayOrder = mixed.length ? limitStreaks(shuffled(picks, rand), (x) => (c && cur.practice?.[x.id]?.members[c.id]) || x.unitId, rand) : picks
  for (const x of sayOrder) {
    const given = x.givenRom ? [{ rom: x.givenRom, te: x.givenTe ?? '', en: '' }] : []
    turns.push({
      id: `say:${x.id}`, kind: 'say', unitId: x.unitId, cue: x.prompt, context: given,
      answer: { rom: clean(x.expected[0]), te: x.expectedTe ?? '', en: x.en ?? '' }, also: x.expected.slice(1).map(clean),
      targetIds: x.targetIds, promptId: x.id, skill: x.skill === 'interaction' ? 'interaction' : 'production', novel: x.novel,
    })
  }

  // 3. Role-play: one of today's dialogues; you take a different part each session.
  const play = shuffled(todays.length ? todays : pastDialogues, rand)
    .map((d) => ({ d, k: Math.min(...d.lines.map((_, i) => due(`${d.id}#${i}`))) }))
    .sort((a, b) => a.k - b.k)[0]?.d
  if (play) {
    const you: 'A' | 'B' = (o.index ?? 0) % 2 === 0 ? 'B' : 'A'
    let heard: SpeakLine[] = []
    let first = true
    play.lines.forEach((l, i) => {
      const line = { rom: l.rom, te: l.te, en: l.en, speaker: l.speaker }
      if (l.speaker !== you) return void heard.push(line)
      turns.push({
        id: `roleplay:${play.id}#${i}`, kind: 'roleplay', unitId: play.unitId, cue: `Say: “${l.en}”`, context: heard,
        answer: line, also: [], targetIds: lineTargets(cur, l, play), promptId: `${play.id}#${i}`, skill: 'interaction', novel: false,
        ...(first ? { scene: { title: play.title, context: play.context, you } } : {}),
      })
      heard = []
      first = false
    })
  }

  // 4. Your turn: questions from the dialogues, answered about yourself.
  const questions = pastDialogues
    .filter((d) => d.id !== play?.id)
    .flatMap((d) => d.lines.map((l, i) => ({ d, l, i, next: d.lines[i + 1] })))
    .filter((x) => x.l.rom.trim().endsWith('?') && x.next && x.next.speaker !== x.l.speaker)
  const toYou = (rom: string) => /\b(meeru|nuvvu|meeku|neeku)\b/i.test(rom) || /(aaru|aavu|aaraa|aavaa)\?$/i.test(rom.trim())
  const byPrompt = fresh(questions.map((q) => ({ ...q, id: `${q.d.id}#${q.i}` })), (q) => `${q.id}:answer`)
    .sort((a, b) => Number(!toYou(a.l.rom)) - Number(!toYou(b.l.rom)) || order(b.d.unitId) - order(a.d.unitId))
  const asked = new Set<string>()
  for (const q of byPrompt) {
    if (turns.filter((t) => t.kind === 'respond').length >= 2) break
    if (asked.has(q.l.rom)) continue
    asked.add(q.l.rom)
    turns.push({
      id: `respond:${q.id}`, kind: 'respond', unitId: q.d.unitId,
      cue: toYou(q.l.rom) ? 'Answer it in Telugu, about yourself.' : 'Answer it in Telugu: any answer that fits is fine.',
      context: [{ rom: q.l.rom, te: q.l.te, en: q.l.en, speaker: q.l.speaker }],
      answer: { rom: q.next.rom, te: q.next.te, en: q.next.en }, also: [], targetIds: lineTargets(cur, q.next, q.d),
      promptId: `${q.id}:answer`, skill: 'interaction', novel: true, open: true,
    })
  }

  return { id: `speak:${o.seed}`, unitIds: [...todayIds].sort((a, b) => order(a) - order(b)), turns }
}

/** Evidence for one marked turn (warm-up turns record nothing). */
export function turnEvidence(session: SpeakSession, turn: SpeakTurn, mark: SpeakMark, at: string, first: boolean): Evidence[] {
  if (turn.kind === 'repeat') return []
  const outcome = mark === 'right' ? 'correct' : mark === 'close' ? 'partial' : 'incorrect'
  return turn.targetIds.map((t) => ({
    id: `${session.id}:${turn.id}:${t}`, sessionId: session.id, promptId: turn.promptId, targetId: t, skill: turn.skill, modality: 'speech',
    outcome, assistance: 'none', novel: turn.novel, errorTags: mark === 'right' ? [] : ['self_marked'], confidence: 'high', at,
    source: 'speak', trust: 'self', first, shape: turn.kind, quote: turn.answer.rom,
  }))
}

export interface SessionResult {
  right: number
  close: number
  missed: number
}

/** The event that marks a session finished (what the day's speaking task looks for). */
export function sessionEvent(session: SpeakSession, r: SessionResult, at: string): LearningEvent {
  return {
    id: `spoke:${session.id}`, at, type: 'spoke', unitId: session.unitIds.at(-1), sessionId: session.id, source: 'speak',
    detail: JSON.stringify({ units: session.unitIds, ...r }),
  }
}

export const sessionUnits = (e: LearningEvent): string[] => {
  try {
    return (JSON.parse(e.detail ?? '{}') as { units?: string[] }).units ?? []
  } catch {
    return []
  }
}
