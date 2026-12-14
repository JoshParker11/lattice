// Weekly review and tutor handoff: compact markdown from recorded
// data only. Written to the learner's private Reports/ folder; shared only if the learner chooses.

import { isCorrect, isIndependent } from './evidence'
import { confusionProfiles, topConfusions } from './interleave'
import { computeMastery, type Mastery } from './mastery'
import { isFlashcardItem } from './packet'
import { addDays, localDate } from './time'
import type { Curriculum, LearnerState } from './types'

const label = (cur: Curriculum, id: string) => cur.cells[id]?.label ?? (cur.lexemes[id] ? `${cur.lexemes[id].rom} (${cur.lexemes[id].gloss})` : id)

interface WeekFacts {
  from: string
  to: string
  start: Mastery
  end: Mastery
  inWeek: (iso: string) => boolean
}

function facts(cur: Curriculum, s: LearnerState, weekStart: string, now: number, tz: string): WeekFacts {
  const to = addDays(weekStart, 6)
  const startMs = Date.parse(`${weekStart}T00:00:00Z`) - 12 * 3_600_000
  const common = { cur, evidence: Object.values(s.evidence), events: Object.values(s.events), cards: s.cards, items: s.items, packets: s.packets, explore: s.explore, timeZone: tz }
  return {
    from: weekStart,
    to,
    start: computeMastery({ ...common, asOf: Math.min(startMs, now) }),
    end: computeMastery({ ...common, asOf: now }),
    inWeek: (iso) => {
      const d = localDate(iso, tz)
      return d >= weekStart && d <= to
    },
  }
}

const delta = (a: string[], b: string[]) => b.length - a.length

export function weeklyReport(cur: Curriculum, s: LearnerState, weekStart: string, now: number, tz: string): string {
  const f = facts(cur, s, weekStart, now, tz)
  const ev = Object.values(s.evidence).filter((e) => f.inWeek(e.at))
  const passed = cur.units.filter((u) => f.end.units[u.id]?.passedAt && f.inWeek(f.end.units[u.id].passedAt!))
  const transfer = ev.filter((e) => isIndependent(e) && isCorrect(e) && e.novel && e.quote).slice(-3)
  const listen = ev.filter((e) => e.skill === 'recognition' && e.modality === 'audio' && e.first)
  const tags: Record<string, number> = {}
  for (const e of ev) if (e.first && e.outcome === 'incorrect') for (const t of e.errorTags) tags[t] = (tags[t] ?? 0) + 1
  const topTags = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 3)
  const cardMin = Math.round(s.log.filter((l) => f.inWeek(l.ts)).reduce((a, l) => a + Math.min(l.ms, 60_000), 0) / 60_000)
  const drills = new Set(ev.filter((e) => e.source === 'drill' && e.first).map((e) => e.attemptId ?? e.id)).size
  const mixups = mixupLines(cur, s, now, 7)
  const days = Object.values(s.days).filter((d) => d.date >= f.from && d.date <= f.to)
  const listenMin = Math.round(days.reduce((a, d) => a + d.listenSeconds, 0) / 60)
  const shadow = days.reduce((a, d) => a + d.shadow, 0)
  const freeShadow = days.reduce((a, d) => a + (d.freeShadow ?? 0), 0)
  const freeShadowMin = Math.round(days.reduce((a, d) => a + (d.freeShadowSeconds ?? 0), 0) / 60)
  const spoke = Object.values(s.events).filter((e) => e.type === 'spoke' && f.inWeek(e.at)).length
  const due = Object.values(s.cards).filter((c) => c.state !== 'new' && Date.parse(c.due) <= now && isFlashcardItem(cur, s, c.itemId)).length
  const w = (k: 'met' | 'recognized' | 'productive' | 'retained') => `${f.end.words[k].length} (${delta(f.start.words[k], f.end.words[k]) >= 0 ? '+' : ''}${delta(f.start.words[k], f.end.words[k])})`
  const fragile = Object.values(f.end.targets).filter((t) => t.fragile && cur.cells[t.id])
  const adjust =
    due > 60 ? 'Review load is high: keep new material light until the due pile is under an hour.'
    : topTags[0] && topTags[0][1] >= 3 ? `Most misses were ${topTags[0][0].replace(/_/g, ' ')}: one short repair a day on it.`
    : transfer.length === 0 ? 'No new-sentence successes yet: do the independent check in Practise.'
    : 'Keep the same rhythm.'
  return [
    `# Week of ${f.from}`,
    '',
    `_Generated ${new Date(now).toISOString().slice(0, 16).replace('T', ' ')} from recorded study data._`,
    '',
    '## Words (unique headwords, not forms)',
    '',
    `- Met ${w('met')} · Recognized ${w('recognized')} · Can use ${w('productive')} · Retained ${w('retained')}`,
    `- Useful phrases met: ${f.end.phrases.met.length}`,
    '',
    '## Grammar',
    '',
    passed.length ? `- Units passed: ${passed.map((u) => u.title).join(', ')}` : '- No unit passed this week.',
    `- Usable cells: ${Object.values(f.end.targets).filter((t) => cur.cells[t.id] && (t.stage === 'usable' || t.stage === 'stable')).length} (stable ${Object.values(f.end.targets).filter((t) => cur.cells[t.id] && t.stage === 'stable').length})`,
    fragile.length ? `- Needs attention: ${fragile.map((t) => label(cur, t.id)).join(', ')}` : '- Nothing fragile.',
    '',
    '## New sentences you produced unaided',
    '',
    ...(transfer.length ? transfer.map((e) => `- “${e.quote}” (${label(cur, e.targetId)})`) : ['- none recorded yet']),
    '',
    '## Listening',
    '',
    `- ${listen.filter(isCorrect).length} of ${listen.length} audio comprehension checks right on the first try; ${listenMin} min listened; ${shadow} shadowing reps${freeShadow ? ` (plus ${freeShadow} extra, ${freeShadowMin} min)` : ''}.`,
    '',
    '## Recurring slips',
    '',
    ...(topTags.length ? topTags.map(([t, n]) => `- ${t.replace(/_/g, ' ')}: ${n}`) : ['- none']),
    '',
    ...(mixups.length ? ['## Mix-ups in mixed practice', '', ...mixups, ''] : []),
    '## Time',
    '',
    `- Flashcards ~${cardMin} min · drills ${drills} answers · listening ${listenMin} min · speaking ${spoke} session${spoke === 1 ? '' : 's'}`,
    `- Due now: ${due} cards`,
    '',
    '## One adjustment',
    '',
    `- ${adjust}`,
    '',
  ].join('\n')
}

export function tutorHandoff(cur: Curriculum, s: LearnerState, now: number, tz: string): string {
  const since = addDays(localDate(now, tz), -7)
  const f = facts(cur, s, since, now, tz)
  const ev = Object.values(s.evidence).filter((e) => f.inWeek(e.at) || localDate(e.at, tz) > f.to)
  const done = cur.units.filter((u) => f.end.units[u.id]?.passedAt && localDate(f.end.units[u.id].passedAt!, tz) >= since)
  const errs = ev.filter((e) => e.first && e.outcome === 'incorrect' && e.confidence === 'high')
  const byTarget = new Map<string, typeof errs>()
  for (const e of errs) byTarget.set(e.targetId, [...(byTarget.get(e.targetId) ?? []), e])
  const persistent = [...byTarget].filter(([, xs]) => new Set(xs.map((x) => x.sessionId)).size >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 3)
  const caps = Object.entries(f.end.capabilities).filter(([, c]) => c.demonstratedAt).slice(-3)
  const issues = Object.values(s.slots).flatMap((x) => (x.response?.issues ?? []).map((i) => `${i} _(Muse, ${x.studyDate})_`)).slice(-5)
  const usedDraft = new Set(ev.map((e) => e.promptId).filter((id) => cur.probes[id]?.validation === 'draft'))
  const draftLines = [...usedDraft].map((id) => cur.probes[id]).filter((p) => p.check).slice(0, 8)
  const next = cur.units.filter((u) => !f.end.units[u.id]?.passedAt && f.end.units[u.id]?.available).slice(0, 2)
  const handoffMix = mixupLines(cur, s, now, 14)
  return [
    '# Tutor handoff',
    '',
    `Last 7 days (${since} → ${localDate(now, tz)}). Prepared from recorded practice; examples are the learner's own words.`,
    '',
    '## Completed',
    '',
    ...(done.length ? done.map((u) => `- ${u.title}: ${u.goal}`) : ['- No unit completed this week.']),
    '',
    '## Persistent error patterns',
    '',
    ...(persistent.length
      ? persistent.map(([t, xs]) => `- **${label(cur, t)}** (${xs.length} misses, ${new Set(xs.map((x) => x.sessionId)).size} sessions): ${xs.filter((x) => x.quote).slice(-2).map((x) => `“${x.quote}”`).join(', ') || 'no quotes'}${xs[0].errorTags.length ? `; ${xs[0].errorTags.join(', ')}` : ''}`)
      : ['- none repeated across sessions']),
    '',
    ...(handoffMix.length ? ['## Forms the learner mixes up', '', ...handoffMix, '', 'Mixing these in conversation (by meaning, not by naming the form) is the most useful practice.', ''] : []),
    '## Please check these draft forms',
    '',
    ...(draftLines.length ? draftLines.map((p) => `- ${p.expectedTe ?? ''} (${p.expected[0]}): ${p.en ?? ''}`) : ['- none used this week']),
    ...issues.map((i) => `- ${i}`),
    '- Thinu / Thinaki: spelling, meaning, and whether it is natural here (not taught yet).',
    '',
    '## Can do',
    '',
    ...(caps.length ? caps.map(([id, c]) => `- ${cur.capabilities[id].text} (first shown ${c.demonstratedAt!.slice(0, 10)}${c.solid ? '' : ', still shaky'})`) : ['- nothing demonstrated unaided yet']),
    '',
    '## Proposed next',
    '',
    ...(next.length ? next.map((u) => `- ${u.title}: ${u.goal}`) : ['- Every lesson so far is complete: ready for the next block of new material.']),
    '',
  ].join('\n')
}

/** Which alternative was said instead of which, from first unaided answers only (never ambiguous ones). */
function mixupLines(cur: Curriculum, s: LearnerState, now: number, days: number): string[] {
  return topConfusions(cur, confusionProfiles(cur, s, now, days), 3)
    .filter((x) => x.count >= 2)
    .map((x) => `- ${x.contrast.label}: said ${x.observed.label} for ${x.expected.label} ${x.count} of ${x.of} times`)
}
