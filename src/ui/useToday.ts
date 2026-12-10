import { useEffect, useMemo } from 'react'
import { CURRICULUM } from '../core/content'
import { activePacket, recommend, workState } from '../core/packet'
import { addDays, localDate } from '../core/time'
import type { Unit } from '../core/types'
import { requestToday } from '../io/orchestrator'
import { timeZone, today, useMastery, useStore, type AppState } from '../state/store'

export function useToday() {
  const s = useStore((x) => x)
  const m = useMastery()
  const date = today()
  const packet = activePacket(s, date)
  useEffect(() => {
    if (!packet) requestToday()
  }, [packet])
  return useMemo(() => {
    if (!packet) return null
    const now = Date.now()
    const work = workState(packet, s, m, CURRICULUM, now, timeZone(s), s.days[date]?.shadow ?? 0)
    const rec = recommend(work, packet, m, CURRICULUM, s, now)
    const units = packet.unitIds.map((id) => CURRICULUM.units.find((u) => u.id === id)).filter((u): u is Unit => !!u)
    return { s, m, packet, work, rec, units, date }
  }, [s, m, packet, date])
}

export interface DaySummary {
  date: string
  reviews: number
  drills: number
  /** Speaking sessions (the app's, and earlier Muse sessions). */
  speak: number
  minutes: number
  studied: boolean
}

export function daySummaries(s: AppState): Map<string, DaySummary> {
  const tz = timeZone(s)
  const out = new Map<string, DaySummary>()
  const row = (d: string) => out.get(d) ?? out.set(d, { date: d, reviews: 0, drills: 0, speak: 0, minutes: 0, studied: false }).get(d)!
  for (const l of s.log) {
    const r = row(localDate(l.ts, tz))
    r.reviews++
    r.minutes += Math.min(l.ms, 60_000) / 60_000
  }
  for (const e of Object.values(s.evidence)) if (e.source === 'drill' && e.first) row(localDate(e.at, tz)).drills++
  for (const x of Object.values(s.slots)) if (x.status === 'imported' && x.importedAt) {
    const r = row(localDate(x.importedAt, tz))
    r.speak++
    r.minutes += x.response?.minutes ?? 10
  }
  for (const e of Object.values(s.events)) if (e.type === 'spoke') {
    const r = row(localDate(e.at, tz))
    r.speak++
    r.minutes += 10
  }
  for (const d of Object.values(s.days)) row(d.date).minutes += d.listenSeconds / 60 + d.shadow * 0.15 + (d.freeShadowSeconds ?? 0) / 60
  for (const r of out.values()) r.studied = r.reviews + r.drills + r.speak > 0 || r.minutes >= 2
  return out
}

export function streakOf(days: Map<string, DaySummary>, todayDate: string) {
  const studied = new Set([...days.values()].filter((d) => d.studied).map((d) => d.date))
  let d = studied.has(todayDate) ? todayDate : addDays(todayDate, -1)
  let current = 0
  while (studied.has(d)) {
    current++
    d = addDays(d, -1)
  }
  let longest = 0
  let run = 0
  const all = [...studied].sort()
  all.forEach((x, i) => {
    run = i > 0 && addDays(all[i - 1], 1) === x ? run + 1 : 1
    longest = Math.max(longest, run)
  })
  return { current, longest, total: studied.size }
}

/** 12 weeks of cells, Monday-first columns, for the study heatmap. */
export function calendar(days: Map<string, DaySummary>, todayDate: string, weeks = 12) {
  const [y, mo, d] = todayDate.split('-').map(Number)
  const dow = (new Date(Date.UTC(y, mo - 1, d)).getUTCDay() + 6) % 7
  const start = addDays(todayDate, -(weeks - 1) * 7 - dow)
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const date = addDays(start, i)
    const s = days.get(date)
    const level = !s?.studied ? 0 : s.minutes >= 45 ? 3 : s.minutes >= 15 ? 2 : 1
    return { date, level, future: date > todayDate, summary: s }
  })
}
