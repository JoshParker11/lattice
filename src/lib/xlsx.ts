// Minimal .xlsx reader: sheet name → rows of cell text. Enough for study-set
// workbooks (strings and numbers); formulas are read from their cached values.

import { strFromU8, unzipSync } from 'fflate'

const parse = (xml: string) => new DOMParser().parseFromString(xml, 'application/xml')
const byTag = (el: Document | Element, tag: string) => [...el.getElementsByTagNameNS('*', tag)]

/** "AB12" → 27 (zero-based column index). */
function colIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, '')
  let n = 0
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n - 1
}

const textOf = (el: Element) => byTag(el, 't').map((t) => t.textContent ?? '').join('')

export function readXlsx(bytes: Uint8Array): Map<string, string[][]> {
  const files = unzipSync(bytes)
  const read = (p: string) => (files[p] ? strFromU8(files[p]) : '')

  const shared = read('xl/sharedStrings.xml')
  const strings = shared ? byTag(parse(shared), 'si').map(textOf) : []

  const rels = new Map(
    byTag(parse(read('xl/_rels/workbook.xml.rels')), 'Relationship').map((r) => [
      r.getAttribute('Id') ?? '',
      (r.getAttribute('Target') ?? '').replace(/^\/?(xl\/)?/, 'xl/'),
    ]),
  )

  const out = new Map<string, string[][]>()
  for (const sheet of byTag(parse(read('xl/workbook.xml')), 'sheet')) {
    const name = sheet.getAttribute('name') ?? ''
    const rid = sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? sheet.getAttribute('r:id') ?? ''
    const path = rels.get(rid)
    if (!path || !files[path]) continue
    const rows: string[][] = []
    for (const row of byTag(parse(read(path)), 'row')) {
      const cells: string[] = []
      byTag(row, 'c').forEach((c, i) => {
        const ref = c.getAttribute('r')
        const idx = ref ? colIndex(ref) : i
        const type = c.getAttribute('t')
        const v = byTag(c, 'v')[0]?.textContent ?? ''
        cells[idx] = type === 's' ? (strings[Number(v)] ?? '') : type === 'inlineStr' ? textOf(c) : v
      })
      rows.push(Array.from(cells, (x) => (x ?? '').trim()))
    }
    out.set(name, rows)
  }
  return out
}

/** Rows → objects keyed by normalized header ("English (with hint)" → "english with hint"). */
export function rowsToRecords(rows: string[][]): Record<string, string>[] {
  const [header = [], ...body] = rows
  const keys = header.map(headerKey)
  return body
    .filter((r) => r.some(Boolean))
    .map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? ''])))
}

export const headerKey = (h: string) =>
  h
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
