// Which report files to write: this week so far, last week's final report, and the tutor handoff.

import { tutorHandoff, weeklyReport } from '../core/reports'
import { addDays, localDate, weekStart } from '../core/time'
import type { Curriculum, LearnerState } from '../core/types'

export function reportsFor(cur: Curriculum, s: LearnerState, now: number, tz: string): [string, string][] {
  const hasData = Object.keys(s.evidence).length > 0 || s.log.length > 0
  if (!hasData) return []
  const week = weekStart(localDate(now, tz))
  const last = addDays(week, -7)
  const out: [string, string][] = [
    ['Reports/this-week.md', weeklyReport(cur, s, week, now, tz)],
    ['Reports/tutor-handoff.md', tutorHandoff(cur, s, now, tz)],
  ]
  const lastHad = Object.values(s.evidence).some((e) => localDate(e.at, tz) >= last && localDate(e.at, tz) < week)
  if (lastHad) out.push([`Reports/week-${last}.md`, weeklyReport(cur, s, last, Date.parse(`${week}T00:00:00Z`) - 1, tz)])
  return out
}
