// The Input library: every text you read in the Input tab, and where each one lives.
//
//   Stories in the repo   content/input/<id>.story.json, bundled with the app (public).
//   Private texts         imported or pasted in the app: kept in this browser (IndexedDB) and, when
//                         you're signed in, in Drive (Lattice/Input/<id>.json) for your other devices.
//                         Transcripts, songs and anything personal go here, never in the repo.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { listInputFiles, readJsonFile, saveInputFile, trashInputFile } from './drive'
import { isSignedIn, useAuth } from './google'
import { idbDel, idbGet, idbSet } from './idb'
import { parseText, storyToReader, type ReaderText, type StoryFile, type TextKind, type WordStatus } from './reader'
import { useStore } from './store'
import type { Item } from './types'

const repoFiles = import.meta.glob<StoryFile>('/content/input/*.story.json', { eager: true, import: 'default' })

/** Stories that ship with the app, by id. */
export const REPO_STORIES: Record<string, StoryFile> = Object.fromEntries(Object.values(repoFiles).map((f) => [f.id, f]))

export interface InputEntry {
  id: string
  title: string
  titleEn?: string
  kind: TextKind
  level?: number
  sentences: number
  where: 'repo' | 'device' | 'drive'
}

const entryOf = (r: ReaderText, where: InputEntry['where']): InputEntry => ({
  id: r.id,
  title: r.title,
  titleEn: r.titleEn,
  kind: r.kind,
  level: r.level,
  sentences: r.sentences.length,
  where,
})

// ── Private texts on this device ────────────────────────────────────────────

const INDEX = 'input:index'
const textKey = (id: string) => `input:text:${id}`

let index: InputEntry[] = []
let driveOnly: InputEntry[] = []
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
let loaded: Promise<void> | null = null

function loadIndex() {
  loaded ??= idbGet<InputEntry[]>(INDEX)
    .then((x) => {
      index = x ?? []
      emit()
    })
    .catch(() => undefined)
  return loaded
}

async function putIndex(next: InputEntry[]) {
  index = next
  emit()
  await idbSet(INDEX, next)
}

/** Saves a private text on this device and, when signed in, in Drive. Returns false if the Drive copy failed. */
export async function saveText(r: ReaderText): Promise<boolean> {
  await loadIndex()
  await idbSet(textKey(r.id), r)
  await putIndex([...index.filter((e) => e.id !== r.id), entryOf(r, 'device')])
  driveOnly = driveOnly.filter((e) => e.id !== r.id)
  emit()
  if (!isSignedIn()) return true
  try {
    await saveInputFile(r.id, r.title, JSON.stringify(r))
    return true
  } catch {
    return false
  }
}

/** Removes a private text from this device, and from Drive (to its trash) when `drive` is set. */
export async function removeText(id: string, drive: boolean) {
  await loadIndex()
  await idbDel(textKey(id))
  await putIndex(index.filter((e) => e.id !== id))
  if (drive && isSignedIn()) await trashInputFile(id)
}

/** Imports a file or pasted text (story/1 or reader/1). Throws a readable error. */
export async function importText(raw: string): Promise<{ text: ReaderText; drive: boolean }> {
  const text = parseText(raw)
  if (REPO_STORIES[text.id]) throw new Error(`"${text.id}" is already a story in the app. Give the new one a different id.`)
  return { text, drive: await saveText(text) }
}

/** A text by id: a repo story, then this device, then Drive. */
export async function loadText(id: string): Promise<ReaderText | undefined> {
  if (REPO_STORIES[id]) return storyToReader(REPO_STORIES[id])
  const local = await idbGet<ReaderText>(textKey(id))
  if (local) return local
  if (!isSignedIn()) return undefined
  const data = await readJsonFile<unknown>(`input:${id}`)
  if (!data) return undefined
  const r = parseText(JSON.stringify(data))
  await idbSet(textKey(r.id), r)
  await loadIndex()
  await putIndex([...index.filter((e) => e.id !== r.id), entryOf(r, 'device')])
  return r
}

/** Everything in the library: repo stories, texts on this device, and (signed in) ones only in Drive. */
export function useLibrary(): InputEntry[] {
  const signedIn = useAuth().status === 'signed-in'
  const snap = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => index,
  )
  useEffect(() => void loadIndex(), [])
  useEffect(() => {
    if (!signedIn) return
    listInputFiles()
      .then((files) => {
        driveOnly = files
          .filter((f) => !index.some((e) => e.id === f.id))
          .map((f) => ({ id: f.id, title: f.title, kind: 'story' as TextKind, sentences: 0, where: 'drive' as const }))
        emit()
      })
      .catch(() => undefined)
  }, [signedIn])
  const repo = useMemo(() => Object.values(REPO_STORIES).map((f) => entryOf(storyToReader(f), 'repo')), [])
  return [...repo, ...snap, ...(signedIn ? driveOnly.filter((d) => !snap.some((e) => e.id === d.id)) : [])]
}

/** A text by id, loading it as needed. */
export function useText(id: string): { text?: ReaderText; state: 'loading' | 'ready' | 'missing'; error?: string; reload: () => void } {
  const signedIn = useAuth().status === 'signed-in'
  const [st, setSt] = useState<{ text?: ReaderText; state: 'loading' | 'ready' | 'missing'; error?: string }>({ state: 'loading' })
  const [n, setN] = useState(0)
  useEffect(() => {
    let live = true
    setSt({ state: 'loading' })
    loadText(id)
      .then((text) => live && setSt(text ? { text, state: 'ready' } : { state: 'missing' }))
      .catch((e) => live && setSt({ state: 'missing', error: (e as Error).message }))
    return () => {
      live = false
    }
  }, [id, signedIn, n])
  return { ...st, reload: () => setN((x) => x + 1) }
}

// ── What you know ───────────────────────────────────────────────────────────

const statusFrom = (it: Item | undefined): WordStatus =>
  !it ? 'new' : it.status === 'review' || it.status === 'mature' ? 'known' : it.status === 'learning' ? 'learning' : 'new'

/** Looks up a word's status in your study items, by Telugu spelling, then romanization. */
export function useWordStatus(): { statusOf: (te: string, ro: string) => WordStatus; itemOf: (te: string, ro: string) => Item | undefined } {
  const items = useStore((s) => s.items)
  return useMemo(() => {
    const m = new Map<string, Item>()
    for (const it of Object.values(items)) {
      if (it.lang !== 'te' || it.kind !== 'word') continue
      if (it.target) m.set(it.target, it)
      if (it.rom) m.set(romKey(it.rom), it)
    }
    const itemOf = (te: string, ro: string) => (te && m.get(te)) || (ro ? m.get(romKey(ro)) : undefined)
    return { itemOf, statusOf: (te, ro) => statusFrom(itemOf(te, ro)) }
  }, [items])
}

/** Romanizations differ (th/t, ee/ii, doubled letters), so compare them loosely. */
export const romKey = (ro: string) =>
  ro
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/ii/g, 'ee')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/(.)\1+/g, '$1')
