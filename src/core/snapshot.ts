// A learner snapshot: one file describing where you are in the language right now, built from
// the same evidence the app uses (nothing is stored twice). Meant to be read by people and by
// other tools (a tutor, an AI writing material at your level), so every entry carries its
// romanization, script and English, and every level is explained in `about`.

import { isCorrect, isIndependent } from './evidence'
import { formInventory } from './forms'
import { confusionProfiles, signatureOf, topConfusions } from './interleave'
import type { Mastery, SkillState, TargetState } from './mastery'
import type { Card, Curriculum, Evidence, LearnerState, Unit } from './types'

export const SNAPSHOT_VERSION = 1

export type SentenceFamiliarity = 'seen' | 'practised' | 'got-right' | 'solid'

export interface SnapshotSentence {
  rom: string
  te: string
  en: string
  familiarity: SentenceFamiliarity
  /** Where you met it: learn (shown on a unit page), listening, shadowing, flashcard, practice, check, speaking. */
  seenIn: string[]
  /** First unit it belongs to, when known. */
  unit: string | null
  answers: { total: number; rightUnaided: number; sessionsRightUnaided: number; lastRight: boolean | null; lastAt: string | null }
  shadowed: number
  /** Words (headwords) and grammar it uses, by label. */
  words: string[]
  grammar: string[]
}

export interface Snapshot {
  about: Record<string, unknown>
  summary: Record<string, unknown>
  units: Record<string, unknown>[]
  words: Record<string, unknown>[]
  grammar: Record<string, unknown>[]
  wordForms: Record<string, unknown>[]
  sentences: SnapshotSentence[]
  weakSpots: Record<string, unknown>[]
  mixUps: Record<string, unknown>[]
  activity: Record<string, unknown>
}

const skill = (x: SkillState) => ({ level: x.level, answers: x.trials, right: x.correct, sessions: x.sessions, firstRightAt: x.firstSuccessAt })

const cardOf = (c: Card | undefined) =>
  !c || c.state === 'new'
    ? null
    : { state: c.state, intervalDays: c.interval, due: c.due, reviews: c.reps, lapses: c.lapses, lastReview: c.lastReview || null }

function target(t: TargetState | undefined) {
  if (!t) return { stage: 'unseen', introducedAt: null }
  return {
    stage: t.stage,
    introducedAt: t.introducedAt,
    recognition: skill(t.rec),
    production: skill(t.prod),
    newSentences: t.transfer,
    listening: t.listening,
    spoken: t.spoken,
    fragile: t.fragile,
    lastTryMissed: t.unresolved,
    mistakes: t.errorTags,
    nextCheckDue: t.schedule.due,
  }
}

const unitCode = (cur: Curriculum, id: string | undefined) => (id ? cur.units.find((u) => u.id === id)?.code ?? null : null)

export function buildSnapshot(cur: Curriculum, s: LearnerState, m: Mastery, o: { now: number; timeZone: string; shadowTotals?: Record<string, number> }): Snapshot {
  const evidence = Object.values(s.evidence).sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id))
  const events = Object.values(s.events)
  const unitOfTarget = new Map<string, Unit>()
  for (const u of cur.units) for (const t of [...u.introduceLexemes, ...u.introduceTargets]) if (!unitOfTarget.has(t)) unitOfTarget.set(t, u)
  const label = (id: string) => cur.cells[id]?.label ?? cur.lexemes[id]?.rom ?? id
  const used = (id: string) => !!m.targets[id]?.introducedAt || (m.targets[id]?.rec.trials ?? 0) + (m.targets[id]?.prod.trials ?? 0) > 0
  const counted = new Map<string, string>()
  for (const k of ['met', 'recognized', 'productive', 'retained'] as const) for (const id of m.words[k]) counted.set(id, k)
  for (const k of ['met', 'recognized', 'productive', 'retained'] as const) for (const id of m.phrases[k]) counted.set(id, k)

  // ── Units ──
  const units = cur.units.map((u) => {
    const st = m.units[u.id]
    return {
      code: u.code, title: u.title, goal: u.goal, state: st?.state ?? 'locked', taught: !!st?.taught, hasCheck: !!u.gate,
      passedAt: st?.passedAt ?? null, confirmedAt: st?.confirmedAt ?? null,
      ...(st?.available && u.gate && !st.passedAt && { stillNeeded: st.gate?.missing ?? [] }),
      ...(st?.repairCells.length && { needsRepair: st.repairCells.map(label) }),
    }
  })
  const reached = cur.units.filter((u) => m.units[u.id]?.taught)

  // ── Words: headwords and phrases you've met or answered ──
  const words = Object.values(cur.lexemes)
    .filter((l) => l.kind !== 'morpheme' && used(l.id))
    .map((l) => {
      const t = m.targets[l.id]
      const card = (d: 'recognize' | 'produce') => cardOf(l.itemIds.map((id) => s.cards[`${id}:${d}`]).find((c) => c && c.state !== 'new'))
      const teToEn = card('recognize')
      const enToTe = card('produce')
      return {
        rom: l.rom, te: l.te, en: l.gloss, kind: l.kind === 'chunk' ? 'phrase' : 'word', partOfSpeech: l.pos, topic: l.topic,
        ...(l.loanword && { loanword: true }),
        unit: unitCode(cur, unitOfTarget.get(l.id)?.id), counted: counted.get(l.id) ?? 'not yet',
        ...target(t),
        flashcards: teToEn || enToTe ? { teToEn, enToTe } : null,
        id: l.id,
      }
    })
    .sort((a, b) => (a.introducedAt ?? '~').localeCompare(b.introducedAt ?? '~'))

  // ── Grammar: the forms you've been taught (I · now, you · yesterday…) ──
  const grammar = Object.values(cur.cells)
    .filter((c) => used(c.id))
    .map((c) => ({
      label: c.label, rule: cur.constructions[c.constructionId]?.rule ?? '', unit: unitCode(cur, unitOfTarget.get(c.id)?.id),
      examples: [...new Set(c.forms.map((f) => f.rom))].slice(0, 6), ...target(m.targets[c.id]), id: c.id,
    }))
    .sort((a, b) => (a.introducedAt ?? '~').localeCompare(b.introducedAt ?? '~'))

  // ── Word forms (velthunnaanu, velthunnaavu…) ──
  const inv = formInventory(cur)
  const wordForms = Object.entries(m.forms.stages).map(([key, stage]) => {
    const f = inv.get(key)
    return { rom: f?.rom ?? key, te: f?.te ?? '', headword: f ? cur.lexemes[f.lexemeId]?.rom ?? '' : '', grammar: (f?.cellIds ?? []).map(label), stage, usableSince: m.forms.usableSince[key] ?? null }
  })

  // ── Sentences: everything you've seen, merged by wording ──
  const sentences = new Map<string, SnapshotSentence & { sessions: Set<string> }>()
  const meta = new Map<string, { te: string; en: string; words: string[]; grammar: string[]; unit: string | null }>()
  const know = (rom: string, x: { te?: string; en?: string; ids?: string[]; unit?: string | null }) => {
    const k = signatureOf(rom)
    const had = meta.get(k)
    const ids = x.ids ?? []
    meta.set(k, {
      te: had?.te || x.te || '', en: had?.en || x.en || '', unit: had?.unit ?? x.unit ?? null,
      words: had?.words.length ? had.words : ids.filter((id) => cur.lexemes[id] && cur.lexemes[id].kind !== 'morpheme').map(label),
      grammar: had?.grammar.length ? had.grammar : ids.filter((id) => cur.cells[id]).map(label),
    })
  }
  for (const u of cur.units) {
    for (const id of u.modelIds) { const x = cur.models[id]; if (x) know(x.rom, { te: x.te, en: x.en, ids: [...x.lexemeIds, ...x.cellIds], unit: u.code }) }
    for (const id of u.probeIds) { const p = cur.probes[id]; if (p && !p.options) know(p.expected[0], { te: p.expectedTe, en: p.en, ids: p.targetIds, unit: u.code }) }
    for (const id of [...u.newItemIds, ...u.practicePool]) {
      const it = s.items[id]
      const a = cur.annotations[id]
      if (it?.kind === 'sentence') know(it.rom, { te: it.target, en: it.en, ids: [...(a?.lexemeIds ?? []), ...(a?.cellIds ?? [])], unit: u.code })
    }
  }
  for (const x of Object.values(cur.inputs)) for (const l of x.lines) know(l.rom, { te: l.te, en: l.en, unit: unitCode(cur, x.unitId) })
  const isSentence = (rom: string) => signatureOf(rom).split(' ').length >= 2
  const see = (rom: string, where: string) => {
    if (!rom || !isSentence(rom)) return null
    const k = signatureOf(rom)
    let e = sentences.get(k)
    if (!e) {
      const x = meta.get(k)
      e = { rom: rom.trim(), te: x?.te ?? '', en: x?.en ?? '', familiarity: 'seen', seenIn: [], unit: x?.unit ?? null, answers: { total: 0, rightUnaided: 0, sessionsRightUnaided: 0, lastRight: null, lastAt: null }, shadowed: 0, words: x?.words ?? [], grammar: x?.grammar ?? [], sessions: new Set() }
      sentences.set(k, e)
    }
    if (!e.seenIn.includes(where)) e.seenIn.push(where)
    return e
  }
  // Shown on the Learn page of every unit you've been taught.
  for (const u of reached) {
    for (const id of u.modelIds) if (cur.models[id]) see(cur.models[id].rom, 'learn')
    for (const id of u.newItemIds) if (s.items[id]?.kind === 'sentence') see(s.items[id].rom, 'learn')
  }
  // Dialogues you've listened to.
  const listened = new Set(events.filter((e) => e.type === 'listened').map((e) => e.targetId))
  for (const x of Object.values(cur.inputs)) if (listened.has(x.id)) for (const l of x.lines) see(l.rom, 'listening')
  // Shadowing and (older) sentence flashcards.
  for (const [id, n] of Object.entries(o.shadowTotals ?? {})) { const e = s.items[id] && see(s.items[id].rom, 'shadowing'); if (e) e.shadowed += n }
  for (const c of Object.values(s.cards)) if (c.state !== 'new' && s.items[c.itemId]?.kind === 'sentence') see(s.items[c.itemId].rom, 'flashcard')
  // Answers: one per attempt, right only if every part was right.
  const attempts = new Map<string, Evidence[]>()
  for (const e of evidence) {
    if (e.source !== 'drill' && e.source !== 'speak') continue
    const k = e.attemptId ?? `${e.sessionId}:${e.promptId}:${e.at}`
    attempts.set(k, [...(attempts.get(k) ?? []), e])
  }
  for (const rows of attempts.values()) {
    const e = rows[0]
    const p = cur.probes[e.promptId]
    const rom = e.source === 'speak' ? e.quote ?? p?.expected[0] ?? '' : p && !p.options ? p.expected[0] : ''
    const where = e.source === 'speak' ? 'speaking' : p?.tier === 'holdout' ? 'check' : 'practice'
    const x = see(rom, where)
    if (!x) continue
    const right = rows.every(isCorrect)
    const unaided = right && rows.every(isIndependent) && e.trust !== 'self'
    x.answers.total++
    if (unaided) { x.answers.rightUnaided++; x.sessions.add(e.sessionId) }
    x.answers.lastRight = right
    x.answers.lastAt = e.at
  }
  const sentenceList = [...sentences.values()].map(({ sessions, ...x }) => {
    x.answers.sessionsRightUnaided = sessions.size
    x.familiarity = sessions.size >= 2 && x.answers.lastRight ? 'solid' : x.answers.rightUnaided > 0 ? 'got-right' : x.answers.total > 0 ? 'practised' : 'seen'
    return x
  })
  const famRank: Record<SentenceFamiliarity, number> = { solid: 0, 'got-right': 1, practised: 2, seen: 3 }
  sentenceList.sort((a, b) => famRank[a.familiarity] - famRank[b.familiarity] || (b.answers.lastAt ?? '').localeCompare(a.answers.lastAt ?? ''))

  // ── Weak spots and mix-ups ──
  const weakSpots = m.weaknesses.slice(0, 20).map((w) => ({ what: label(w.targetId), at: w.at, youSaid: w.quote ?? null, mistakes: w.errorTags, fragile: w.fragile }))
  const mixUps = topConfusions(cur, confusionProfiles(cur, s, o.now), 10).map((x) => ({ choice: x.contrast.label, meant: x.expected.label, said: x.observed.label, times: x.count, of: x.of }))

  // ── Activity ──
  const days = new Set<string>()
  const local = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: o.timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
  for (const e of evidence) days.add(local(e.at))
  for (const l of s.log) days.add(local(l.ts))
  const sortedDays = [...days].sort()
  const spoke = events.filter((e) => e.type === 'spoke')
  const activity = {
    firstStudyDay: sortedDays[0] ?? null, lastStudyDay: sortedDays.at(-1) ?? null, daysStudied: sortedDays.length,
    flashcardReviews: s.log.filter((l) => l.mode === 'srs').length,
    practiceAnswers: [...attempts.values()].filter((r) => r[0].source === 'drill').length,
    speakingSessions: spoke.length,
    dialoguesListened: listened.size,
    listeningMinutes: Math.round(Object.values(s.days).reduce((n, d) => n + (d.listenSeconds ?? 0), 0) / 60),
    shadowingReps: Object.values(o.shadowTotals ?? {}).reduce((n, x) => n + x, 0),
  }

  const current = cur.units.find((u) => u.gate && m.units[u.id]?.available && !m.units[u.id]?.passedAt)
  const count = (xs: SnapshotSentence[], f: SentenceFamiliarity) => xs.filter((x) => x.familiarity === f).length
  return {
    about: {
      app: 'Lattice', snapshotVersion: SNAPSHOT_VERSION, language: cur.lang === 'te' ? 'Telugu' : cur.lang, romanization: 'Lattice romanization (long vowels doubled: aa, ee, oo)',
      generatedAt: new Date(o.now).toISOString(), timeZone: o.timeZone, curriculumRevision: cur.revision,
      levels: {
        unseen: 'not met yet', introduced: 'taught, not yet answered right', developing: 'answered right, not yet reliably',
        usable: 'right without help in two separate sessions, latest answer right', stable: 'usable and still right a week or more later',
      },
      counted: { met: 'introduced', recognized: 'understood unaided in two sessions', productive: 'also produced unaided in two sessions', retained: 'productive and still right 7+ days later' },
      sentenceFamiliarity: {
        seen: 'shown to you (unit page, listening, shadowing or a flashcard), never answered',
        practised: 'answered, but not yet right without help',
        'got-right': 'right without help at least once',
        solid: 'right without help in two or more sessions, and the latest answer was right',
      },
      notes: 'Self-marked answers (speaking, "I said it aloud") count as answers but never as right without help. Mistake tags are counts of how a wrong answer went wrong.',
    },
    summary: {
      currentUnit: current ? `${current.code}: ${current.title}` : null,
      unitsPassed: cur.units.filter((u) => u.gate && m.units[u.id]?.passedAt).length,
      unitsWithChecks: cur.units.filter((u) => u.gate).length,
      words: { met: m.words.met.length, recognized: m.words.recognized.length, productive: m.words.productive.length, retained: m.words.retained.length },
      phrases: { met: m.phrases.met.length, recognized: m.phrases.recognized.length, productive: m.phrases.productive.length, retained: m.phrases.retained.length },
      wordForms: { met: m.forms.met.length, recognized: m.forms.recognized.length, usable: m.forms.productive.length },
      grammarUsable: grammar.filter((g) => g.stage === 'usable' || g.stage === 'stable').length,
      grammarTaught: grammar.length,
      sentences: { total: sentenceList.length, solid: count(sentenceList, 'solid'), gotRight: count(sentenceList, 'got-right'), practised: count(sentenceList, 'practised'), seen: count(sentenceList, 'seen') },
      band: m.band,
      canDo: Object.values(cur.capabilities).filter((c) => m.capabilities[c.id]?.demonstratedAt).map((c) => c.text),
    },
    units, words, grammar, wordForms, sentences: sentenceList, weakSpots, mixUps, activity,
  }
}
