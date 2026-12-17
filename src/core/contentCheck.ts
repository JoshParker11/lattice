// Structural checks for the curriculum: references, the unit graph,
// dependency/scope leaks in models, input and probes, and stable item IDs. Pure, for CLI and tests.

import type { ContentSet, Curriculum } from './types'

export interface CheckResult {
  errors: string[]
  warnings: string[]
  stats: Record<string, number>
}

export function checkCurriculum(cur: Curriculum, sets: ContentSet[]): CheckResult {
  const errors: string[] = []
  const warnings: string[] = []
  const items = new Map(sets.flatMap((s) => s.items.map((i) => [i.id, i] as const)))
  const targetExists = (id: string) => !!cur.lexemes[id] || !!cur.cells[id]
  const unitIndex = new Map(cur.units.map((u, i) => [u.id, i]))

  // IDs unique, items stable.
  const allIds = [...sets.flatMap((s) => s.items.map((i) => i.id))]
  const dup = allIds.filter((id, i) => allIds.indexOf(id) !== i)
  if (dup.length) errors.push(`Duplicate item ids: ${[...new Set(dup)].join(', ')}`)

  // Where each target is first taught.
  const taughtAt = new Map<string, number>()
  cur.units.forEach((u, i) => {
    for (const t of [...u.introduceLexemes, ...u.introduceTargets]) {
      if (!targetExists(t)) errors.push(`${u.id} introduces unknown target ${t}`)
      if (!taughtAt.has(t)) taughtAt.set(t, i)
    }
  })
  for (const id of cur.survivalIds) taughtAt.set(id, 0)

  // Graph: prerequisites exist, come earlier, no cycles.
  cur.units.forEach((u, i) => {
    if (u.order !== i) errors.push(`${u.id} has order ${u.order}, expected ${i}`)
    for (const p of u.prerequisites) {
      const j = unitIndex.get(p)
      if (j === undefined) errors.push(`${u.id} requires missing unit ${p}`)
      else if (j >= i) errors.push(`${u.id} requires ${p}, which is not earlier`)
    }
  })
  const visiting = new Set<string>()
  const done = new Set<string>()
  const visit = (id: string, path: string[]) => {
    if (done.has(id)) return
    if (visiting.has(id)) {
      errors.push(`Cycle: ${[...path, id].join(' → ')}`)
      return
    }
    visiting.add(id)
    for (const p of cur.units.find((u) => u.id === id)?.prerequisites ?? []) visit(p, [...path, id])
    visiting.delete(id)
    done.add(id)
  }
  cur.units.forEach((u) => visit(u.id, []))

  const ancestors = (i: number): Set<number> => {
    const out = new Set<number>([i])
    const stack = [...cur.units[i].prerequisites]
    while (stack.length) {
      const j = unitIndex.get(stack.pop()!)
      if (j === undefined || out.has(j)) continue
      out.add(j)
      stack.push(...cur.units[j].prerequisites)
    }
    return out
  }
  const ignorable = (t: string) => t.startsWith('te.loan.') || t.startsWith('te.morph.') || cur.survivalIds.includes(t)

  // Scope: everything a unit uses must be taught by the unit, an ancestor, or be supported here.
  cur.units.forEach((u, i) => {
    const anc = ancestors(i)
    const supported = new Set(u.supportedLexemes)
    const allowed = (t: string) => ignorable(t) || supported.has(t) || (taughtAt.has(t) && anc.has(taughtAt.get(t)!))
    const leak = (where: string, ids: string[]) => {
      for (const t of ids) if (!allowed(t)) errors.push(`Scope leak in ${u.id} ${where}: ${t}`)
    }
    for (const m of u.modelIds) {
      const model = cur.models[m]
      if (!model) errors.push(`${u.id} model ${m} missing`)
      else {
        leak(`model "${model.rom}"`, [...model.lexemeIds, ...model.cellIds])
        if (!items.has(model.itemId)) errors.push(`Model ${m} points at missing item ${model.itemId}`)
      }
    }
    for (const id of u.newItemIds) {
      if (!items.has(id)) errors.push(`${u.id} starts missing item ${id}`)
      const a = cur.annotations[id]
      if (a) leak(`card ${items.get(id)?.rom}`, [...a.lexemeIds, ...a.cellIds].filter((t) => !(a.role !== 'sentence' && cur.lexemes[t])))
    }
    for (const aid of u.inputIds) {
      const a = cur.inputs[aid]
      if (!a) errors.push(`${u.id} input ${aid} missing`)
      else {
        leak(`input ${aid}`, [...a.lexemeIds, ...a.cellIds])
        for (const q of a.questions) if (q.answer < 0 || q.answer >= q.options.length) errors.push(`${q.id} answer out of range`)
      }
    }
    for (const pid of u.probeIds) {
      const p = cur.probes[pid]
      if (!p) {
        errors.push(`${u.id} probe ${pid} missing`)
        continue
      }
      for (const t of p.targetIds) if (!targetExists(t)) errors.push(`Probe ${pid} targets unknown ${t}`)
      leak(`probe ${pid}`, p.targetIds)
      if (p.options && (p.answer === undefined || p.answer < 0 || p.answer >= p.options.length)) errors.push(`Probe ${pid} answer out of range`)
      if (!p.options && !p.check) errors.push(`Probe ${pid} has neither options nor an answer check`)
      if (p.tier === 'holdout' && p.check && !p.novel && p.skill === 'transfer') errors.push(`Holdout ${pid} is marked transfer but repeats teaching material`)
    }
    for (const c of u.gate?.cellIds ?? []) if (!cur.cells[c] && !cur.lexemes[c]) errors.push(`${u.id} gate cell ${c} missing`)
      else if (!allowed(c)) errors.push(`${u.id} gates on ${c} before it is taught`)
    for (const c of u.capabilityIds) if (!cur.capabilities[c]) errors.push(`${u.id} capability ${c} missing`)
    if (u.gate && !u.probeIds.some((p) => cur.probes[p]?.tier === 'holdout'))
      warnings.push(`${u.id} has no holdout probes of its own (it relies on earlier units' probes for checks)`)
  })

  for (const c of Object.values(cur.capabilities)) for (const t of c.requires) if (!targetExists(t)) errors.push(`Capability ${c.id} requires unknown ${t}`)

  // Lexical counting: inflected forms belong to a headword; morphemes and loanwords never count.
  for (const l of Object.values(cur.lexemes)) {
    if (l.kind === 'morpheme' && l.countable) errors.push(`Morpheme ${l.id} must not be countable`)
    if (l.loanword && l.countable) errors.push(`Loanword ${l.id} must not count as Telugu vocabulary`)
    for (const id of l.itemIds) if (!items.has(id)) errors.push(`${l.id} lists missing item ${id}`)
  }
  if (Object.values(cur.lexicon).some((x) => /thinu|thinaki/i.test(JSON.stringify(x))) || cur.lexicon.thinu) errors.push('Thinu/Thinaki must not be taught until the tutor confirms it')

  // Contrasts and practice metadata: references exist, options line up, holdouts stay out of practice.
  for (const c of Object.values(cur.contrasts ?? {})) {
    if (c.members.length < 2) errors.push(`Contrast ${c.id} needs two or more members`)
    for (const mb of c.members) for (const t of mb.requires) if (!targetExists(t)) errors.push(`Contrast ${c.id}.${mb.id} requires unknown ${t}`)
  }
  const holdoutSigs = new Set(Object.entries(cur.practice ?? {}).filter(([id]) => cur.probes[id]?.tier === 'holdout').map(([, m]) => m.signature))
  for (const [id, meta] of Object.entries(cur.practice ?? {})) {
    const p = cur.probes[id]
    if (!p) {
      errors.push(`Practice metadata for missing probe ${id}`)
      continue
    }
    for (const t of meta.requires) if (!targetExists(t)) errors.push(`Probe ${id} requires unknown ${t}`)
    for (const [cid, mid] of Object.entries(meta.members)) if (!cur.contrasts[cid]?.members.some((x) => x.id === mid)) errors.push(`Probe ${id} names unknown member ${cid}.${mid}`)
    if (meta.optionMembers && meta.optionMembers.length !== (p.options?.length ?? 0)) errors.push(`Probe ${id} option metadata doesn't line up with its options`)
    if (p.tier === 'practice' && p.check && holdoutSigs.has(meta.signature)) warnings.push(`Practice probe ${id} repeats a held-out sentence (${meta.signature}); mixed practice skips it`)
  }
  for (const p of Object.values(cur.probes)) if (cur.practice && !cur.practice[p.id]) warnings.push(`Probe ${p.id} has no practice metadata (ordinary practice only)`)

  const sentences = sets.flatMap((s) => s.items).filter((i) => i.kind === 'sentence')
  const placed = new Set(cur.units.flatMap((u) => u.practicePool))
  for (const s of sentences) if (s.validation !== 'draft' && !placed.has(s.id)) warnings.push(`Corpus sentence not in any unit's pool: ${s.rom}`)

  const probes = Object.values(cur.probes)
  return {
    errors,
    warnings,
    stats: {
      units: cur.units.length,
      headwords: Object.values(cur.lexemes).filter((l) => l.kind === 'lexeme' && l.countable).length,
      phrases: Object.values(cur.lexemes).filter((l) => l.kind === 'chunk').length,
      cells: Object.keys(cur.cells).length,
      probes: probes.length,
      holdouts: probes.filter((p) => p.tier === 'holdout').length,
      dialogues: Object.keys(cur.inputs).length,
      draftProbes: probes.filter((p) => p.validation === 'draft').length,
      contrasts: Object.keys(cur.contrasts ?? {}).length,
    },
  }
}
