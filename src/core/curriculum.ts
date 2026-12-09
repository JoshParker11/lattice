// Curriculum selectors: which unit is current, what may be taught, and which
// probes serve a unit. Pure functions of curriculum + mastery.

import type { Mastery, UnitStatus } from './mastery'
import type { Curriculum, Packet, Probe, Unit } from './types'

export const isPassed = (s: UnitStatus | undefined) => !!s && (s.state === 'passed' || s.state === 'confirmed')

/**
 * The unit to work on: the lowest-order available unit not yet passed. A blocked unit (failed in
 * 3+ sessions) is skipped in favour of an independent branch when one exists.
 */
export function currentUnit(cur: Curriculum, m: Mastery): Unit | null {
  const open = cur.units.filter((u) => !isPassed(m.units[u.id]) && m.units[u.id]?.available)
  return open.find((u) => !m.units[u.id].blocked) ?? open[0] ?? null
}

/** Units after `u` that would become available once it passes (for "Next: …"). */
export function nextAfter(cur: Curriculum, m: Mastery, u: Unit): Unit | null {
  return cur.units.find((x) => x.order > u.order && !isPassed(m.units[x.id]) && x.prerequisites.every((p) => p === u.id || isPassed(m.units[p]))) ?? null
}

export const unitNumber = (cur: Curriculum, u: Unit) => `${cur.units.filter((x) => x.gate).findIndex((x) => x.id === u.id) + 1}`

/** Everything taught by units up to and including `u` (plus supported words). */
export function scopeUpTo(cur: Curriculum, u: Unit): Set<string> {
  const out = new Set<string>(u.supportedLexemes)
  for (const x of cur.units) if (x.order <= u.order) [...x.introduceLexemes, ...x.introduceTargets].forEach((t) => out.add(t))
  return out
}

/** The single fresh-card rule every entry path uses: only items the pinned packet authorizes. */
export function freshEligible(itemId: string, packet: Packet | null | undefined, explore: string[] = []): boolean {
  return !!packet?.newItemIds.includes(itemId) || explore.includes(itemId)
}

/** Probes that exercise `targets`, from units up to `u` (practice tier, or holdouts for checks). */
export function probesFor(cur: Curriculum, u: Unit, targets: string[], tier: Probe['tier']): Probe[] {
  const want = new Set(targets)
  return Object.values(cur.probes).filter((p) => {
    const pu = cur.units.find((x) => x.id === p.unitId)
    return p.tier === tier && !!pu && pu.order <= u.order && p.targetIds.some((t) => want.has(t))
  })
}

/** Targets a unit's practice and checks focus on: its gate cells and introduced grammar. */
export const focusTargets = (u: Unit) => [...new Set([...(u.gate?.cellIds ?? []), ...u.introduceTargets.filter((t) => !t.startsWith('te.discourse') && !t.startsWith('te.case.destination'))])]
