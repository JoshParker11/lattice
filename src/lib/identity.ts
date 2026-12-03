// How Lattice decides that two rows are the same word or sentence.
//
// Items are matched on their native-script text (falling back to the
// romanization when there is no script yet), ignoring case, spacing and end
// punctuation. Romanization spellings drift between sources ("velladam" /
// "vellatam"); the script doesn't. The id is a hash of that key, so the same
// word imported on two devices gets the same id.

import type { ItemKind } from './types'

export function normalizeText(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[.,!?;:"'“”‘’।॥()[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function itemKey(lang: string, kind: ItemKind, target: string, rom: string): string {
  const text = normalizeText(target) || `rom:${normalizeText(rom)}`
  return `${lang}|${kind}|${text}`
}

/** 32-bit FNV-1a, twice with different seeds → ~11 base-36 chars. */
function hash(s: string): string {
  const fnv = (seed: number) => {
    let h = seed >>> 0
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 0x01000193) >>> 0
    }
    return h.toString(36).padStart(7, '0')
  }
  return (fnv(0x811c9dc5) + fnv(0x9747b28c)).slice(0, 12)
}

export function itemIdFor(lang: string, kind: ItemKind, target: string, rom: string): string {
  return (kind === 'word' ? 'w' : 's') + hash(itemKey(lang, kind, target, rom))
}

export function slugify(s: string): string {
  return (
    s
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'set'
  )
}

/** Local calendar date, YYYY-MM-DD. */
export function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
