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

// ── Holding back cards the curriculum hasn't reached ─────────────────────────────────────────
// Cards can exist before their unit opens: progress carried over from an earlier version of
// Lattice. Until a day's plan has included the item's unit, such a card is neither due for review
// nor counted as introducing its words; it picks up where it left off once the unit opens. Cards
// the plan itself started, and cards you chose to practise ahead (explore), are never held.

const itemOrders = new WeakMap<Curriculum, Map<string, number>>()

function orders(cur: Curriculum): Map<string, number> {
  let out = itemOrders.get(cur)
  if (out) return out
  out = new Map()
  const min = (m: Map<string, number>, id: string, order: number) => m.set(id, Math.min(m.get(id) ?? Infinity, order))
  // Where a target (word, form) is first introduced.
  const introduced = new Map<string, number>()
  for (const u of cur.units) for (const t of [...u.introduceLexemes, ...u.introduceTargets, ...(u.gate?.cellIds ?? [])]) min(introduced, t, u.order)
  // Items a unit lists itself.
  for (const u of cur.units) for (const id of [...u.newItemIds, ...u.practicePool]) min(out, id, u.order)
  // Other items: the unit that introduces the last of their words and forms.
  for (const [id, a] of Object.entries(cur.annotations)) {
    if (out.has(id)) continue
    const os = [...a.lexemeIds, ...a.cellIds].map((t) => introduced.get(t)).filter((o): o is number => o !== undefined)
    if (os.length) out.set(id, Math.max(...os))
  }
  itemOrders.set(cur, out)
  return out
}

/** The order of the unit that teaches an item, or null when no unit does. */
export const itemUnitOrder = (cur: Curriculum, itemId: string): number | null => orders(cur).get(itemId) ?? null

/**
 * A predicate: is this item's card held back? True when the item's unit comes after every unit
 * any day's plan has included (plus `extraUnitIds`, for a plan being made now), and neither a plan
 * nor you (explore) started it.
 */
export function heldBack(
  cur: Curriculum,
  packets: Iterable<Pick<Packet, 'unitIds' | 'newItemIds'>>,
  explore: string[] = [],
  extraUnitIds: string[] = [],
): (itemId: string) => boolean {
  let reached = -Infinity
  const planned = new Set(explore)
  const consider = (id: string) => {
    const u = cur.units.find((x) => x.id === id)
    if (u && u.order > reached) reached = u.order
  }
  for (const p of packets) {
    p.unitIds.forEach(consider)
    p.newItemIds.forEach((id) => planned.add(id))
  }
  extraUnitIds.forEach(consider)
  return (itemId) => {
    if (planned.has(itemId)) return false
    const o = itemUnitOrder(cur, itemId)
    return o !== null && o > reached
  }
}
