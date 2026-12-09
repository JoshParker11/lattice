// Identity and hashing. Item IDs use the same hash as Lattice, so existing cards keep their IDs.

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

/** 32-bit FNV-1a, twice with different seeds → ~12 base-36 chars. */
export function shortHash(s: string): string {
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
  return (kind === 'word' ? 'w' : 's') + shortHash(itemKey(lang, kind, target, rom))
}

/** JSON with sorted keys, so the same object always hashes the same. */
export function canonicalJson(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v)
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`
  const o = v as Record<string, unknown>
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
    .join(',')}}`
}

export async function sha256(text: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export const uuid = () => globalThis.crypto.randomUUID()

/** Deterministic PRNG (mulberry32), seeded from a string, so a packet's picks never change. */
export function seededRandom(seed: string): () => number {
  let a = parseInt(shortHash(seed).slice(0, 7), 36) >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffled<T>(xs: readonly T[], rand: () => number): T[] {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
