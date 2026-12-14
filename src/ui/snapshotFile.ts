import { CURRICULUM } from '../core/content'
import type { Mastery } from '../core/mastery'
import { buildSnapshot } from '../core/snapshot'
import { getState, timeZone, today } from '../state/store'

/** Builds the learner snapshot from this device's data and downloads it as JSON. */
export function downloadSnapshot(m: Mastery, now = Date.now()) {
  const s = getState()
  const snap = buildSnapshot(CURRICULUM, s, m, { now, timeZone: timeZone(s), shadowTotals: s.shadowTotals })
  const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `lattice-snapshot-${today(now)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
