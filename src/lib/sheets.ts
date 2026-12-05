// Google Sheets persistence. One spreadsheet ("Lattice — Language Hub") holds
// everything, one tab per record type, so any agent with access to your
// Google Sheets can read your progress and add new material.
//
// Sync model: pull the whole sheet, merge it with the local copy, write the
// merged result back. Rules (also written into the sheet's README tab):
//   items  newest `updated` wins; rows added in the sheet are picked up
//   cards  newest `last_review` wins
//   pages  the sheet wins
//   sets   union (keyed by id)
//   log, history, quests  union of both (append-only)
//   islands  newest `updated` wins

import { ensureLayout } from './drive'
import { gfetch } from './google'
import { itemIdFor } from './identity'
import { applySync, getState, nowIso, updateSettings, withDefaults } from './store'
import type { Card, CardState, Direction, Grade, HistoryEvent, IslandManifest, Item, ItemKind, ItemStatus, NotebookPage, QuestEvent, ReviewLog, StudySet } from './types'

const TITLE = 'Lattice — Language Hub'
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets'
const DRIVE = 'https://www.googleapis.com/drive/v3/files'

type Row = (string | number | boolean)[]

interface Tab<T> {
  name: string
  headers: string[]
  toRow(x: T): Row
  fromRow(r: Record<string, unknown>): T | null
}

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v))
const num = (v: unknown, d = 0) => {
  const n = typeof v === 'number' ? v : parseFloat(str(v))
  return Number.isFinite(n) ? n : d
}
const bool = (v: unknown) => v === true || str(v).toLowerCase() === 'true'

const ITEMS: Tab<Item> = {
  name: 'items',
  headers: ['id', 'kind', 'lang', 'target', 'romanized', 'english', 'hint', 'picture', 'part_of_speech', 'group', 'form', 'gloss', 'notes', 'forms', 'examples', 'source', 'tags', 'added', 'first_set', 'sets', 'status', 'suspended', 'updated'],
  toRow: (i) => [i.id, i.kind, i.lang, i.target, i.rom, i.en, i.hint, i.pic, i.pos, i.group, i.form, i.gloss, i.notes, i.forms, i.examples, i.source, i.tags, i.added, i.firstSet, i.sets, i.status, i.suspended, i.updated],
  fromRow: (r) => {
    if (!str(r.target) && !str(r.romanized)) return null
    const kind = (str(r.kind) === 'word' ? 'word' : 'sentence') as ItemKind
    const lang = str(r.lang) || 'te'
    return withDefaults({
      id: str(r.id) || itemIdFor(lang, kind, str(r.target), str(r.romanized)),
      kind,
      lang,
      target: str(r.target),
      rom: str(r.romanized),
      en: str(r.english),
      hint: str(r.hint),
      pic: str(r.picture),
      pos: str(r.part_of_speech),
      group: str(r.group),
      form: str(r.form),
      gloss: str(r.gloss),
      notes: str(r.notes),
      forms: str(r.forms),
      examples: str(r.examples),
      source: str(r.source),
      tags: str(r.tags),
      added: str(r.added) || nowIso().slice(0, 10),
      firstSet: str(r.first_set),
      sets: str(r.sets),
      status: (str(r.status) || 'new') as ItemStatus,
      suspended: bool(r.suspended),
      updated: str(r.updated),
    })
  },
}

const CARDS: Tab<Card> = {
  name: 'cards',
  headers: ['card_id', 'item_id', 'direction', 'state', 'due', 'interval_days', 'ease', 'reps', 'lapses', 'step', 'last_review'],
  toRow: (c) => [c.id, c.itemId, c.direction, c.state, c.due, c.interval, Math.round(c.ease * 100) / 100, c.reps, c.lapses, c.step, c.lastReview],
  fromRow: (r) => {
    const itemId = str(r.item_id)
    const direction = str(r.direction) as Direction
    if (!itemId || (direction !== 'recognize' && direction !== 'produce')) return null
    return {
      id: `${itemId}:${direction}`,
      itemId,
      direction,
      state: (str(r.state) || 'new') as CardState,
      due: str(r.due) || new Date(0).toISOString(),
      interval: num(r.interval_days),
      ease: num(r.ease, 2.5),
      reps: num(r.reps),
      lapses: num(r.lapses),
      step: num(r.step),
      lastReview: str(r.last_review),
    }
  },
}

const PAGES: Tab<NotebookPage> = {
  name: 'pages',
  headers: ['id', 'lang', 'notebook', 'title', 'added', 'json'],
  toRow: (p) => [p.id, p.lang, p.notebook, p.title, p.added, JSON.stringify(p)],
  fromRow: (r) => {
    try {
      const p = JSON.parse(str(r.json)) as NotebookPage
      return { ...p, id: str(r.id) || p.id, title: str(r.title) || p.title, notebook: str(r.notebook) || p.notebook }
    } catch {
      return null
    }
  },
}

const LOG: Tab<ReviewLog> = {
  name: 'log',
  headers: ['timestamp', 'card_id', 'item_id', 'direction', 'grade', 'grade_label', 'state_before', 'interval_before', 'interval_after', 'ms', 'mode'],
  toRow: (l) => [l.ts, l.cardId, l.itemId, l.direction, l.grade, ['', 'again', 'hard', 'good', 'easy'][l.grade], l.stateBefore, l.intervalBefore, l.intervalAfter, l.ms, l.mode ?? 'srs'],
  fromRow: (r) =>
    str(r.timestamp) && str(r.card_id)
      ? {
          ts: str(r.timestamp),
          cardId: str(r.card_id),
          itemId: str(r.item_id),
          direction: str(r.direction) as Direction,
          grade: num(r.grade, 3) as Grade,
          stateBefore: str(r.state_before) as CardState,
          intervalBefore: num(r.interval_before),
          intervalAfter: num(r.interval_after),
          ms: num(r.ms),
          mode: str(r.mode) === 'drill' ? 'drill' : 'srs',
        }
      : null,
}

const SETS: Tab<StudySet> = {
  name: 'sets',
  headers: ['id', 'title', 'lang', 'imported', 'file', 'words', 'sentences', 'new_items', 'notes'],
  toRow: (x) => [x.id, x.title, x.lang, x.imported, x.file, x.words, x.sentences, x.newItems, x.notes],
  fromRow: (r) =>
    str(r.id)
      ? {
          id: str(r.id),
          title: str(r.title),
          lang: str(r.lang),
          imported: str(r.imported),
          file: str(r.file),
          words: num(r.words),
          sentences: num(r.sentences),
          newItems: num(r.new_items),
          notes: str(r.notes),
        }
      : null,
}

const HISTORY: Tab<HistoryEvent> = {
  name: 'history',
  headers: ['timestamp', 'item_id', 'event', 'detail', 'set_id', 'label'],
  toRow: (h) => [h.ts, h.itemId, h.event, h.detail, h.setId, h.label],
  fromRow: (r) =>
    str(r.timestamp) && str(r.item_id)
      ? {
          ts: str(r.timestamp),
          itemId: str(r.item_id),
          event: str(r.event) as HistoryEvent['event'],
          detail: str(r.detail),
          setId: str(r.set_id),
          label: str(r.label),
        }
      : null,
}

const QUESTS: Tab<QuestEvent> = {
  name: 'quests',
  headers: ['timestamp', 'island_id', 'quest_id', 'event', 'detail'],
  toRow: (q) => [q.ts, q.islandId, q.questId, q.event, q.detail],
  fromRow: (r) =>
    str(r.timestamp) && str(r.quest_id)
      ? {
          ts: str(r.timestamp),
          islandId: str(r.island_id),
          questId: str(r.quest_id),
          event: (str(r.event) === 'started' ? 'started' : 'done') as QuestEvent['event'],
          detail: str(r.detail),
        }
      : null,
}

const ISLANDS: Tab<IslandManifest> = {
  name: 'islands',
  headers: ['set_id', 'title', 'updated', 'json'],
  toRow: (m) => [m.setId, m.title ?? '', m.updated ?? '', JSON.stringify(m)],
  fromRow: (r) => {
    try {
      const m = JSON.parse(str(r.json)) as IslandManifest
      return { ...m, setId: str(r.set_id) || m.setId, updated: str(r.updated) || m.updated }
    } catch {
      return null
    }
  },
}

const FORMAT_DOC = 'https://github.com/joshparker11/lattice/blob/main/docs/IMPORT_FORMAT.md'

const README_ROWS: Row[] = [
  ['Lattice — Language Hub'],
  ['This spreadsheet is the shared store for the Lattice study app (https://joshparker11.github.io/lattice/). Agents may read every tab and add or edit rows in items and pages.'],
  [''],
  ['Tab', 'What it holds', 'Agent rules'],
  ['items', 'One row per word or sentence. target = native script, romanized, english, hint = disambiguation shown with the English. added = date first met; first_set / sets = the study sets it came from (see sets tab). status is computed by the app (new / learning / review / mature / suspended).', 'Prefer adding material as a study-set workbook imported in the app (format: ' + FORMAT_DOC + '). If you add rows here, leave id blank. When editing a row set `updated` to the current ISO time, or the app may overwrite it. Set suspended = TRUE to retire an item. Do not edit status, added, first_set or sets.'],
  ['sets', 'One row per imported study set (a lesson, a week, a notebook export), with the time it was imported and how many of its items were new.', 'Read-only. Order by imported to see the learning path.'],
  ['history', 'The learning path, append-only: added (first time an item appeared), revisited (it came back in a later set), status (e.g. learning → review, review → mature). mature = interval of 21+ days, i.e. known.', 'Read-only.'],
  ['cards', 'SRS state, two cards per item: recognize (target → English) and produce (English → target). due is an ISO time; interval_days, ease, reps, lapses follow an SM-2 scheduler.', 'Read-only for agents. The app creates cards for new items automatically.'],
  ['pages', 'Notebook pages: verb seed trees, pronoun grids, line sets and conversations. json holds the full page.', 'Add or replace whole rows. json must follow the same shape as existing rows.'],
  ['log', 'Every review, append-only. grade 1–4 = again / hard / good / easy. ms = time to answer. mode = srs (a scheduled review) or drill (free practice that did not change the schedule).', 'Read-only. Use it to see what is hard (many agains / lapses) and how practice is going.'],
  ['islands', 'Island files: the lesson book, quest line, tree species and pictures for a study set (format: https://github.com/joshparker11/lattice/blob/main/docs/ISLAND_FORMAT.md).', 'Add or replace whole rows; set `updated` to the current ISO time. json must follow the format guide.'],
  ['quests', 'The game quest log, append-only: when each quest on each island (island_id = study set id, or home) was started and done.', 'Read-only. With history and log it retraces the whole journey.'],
  [''],
  ['Sync happens when the app opens, after review sessions and every minute while there are unsynced changes. Avoid editing while a practice session is running. Do not rename tabs or headers.'],
]

const TABS = [ITEMS, CARDS, PAGES, LOG, SETS, HISTORY, QUESTS, ISLANDS] as const

export const sheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`

// ── Spreadsheet lifecycle ───────────────────────────────────────────────────

async function writeValues(id: string, data: { range: string; values: Row[] }[]) {
  await gfetch(`${SHEETS}/${id}/values:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({ valueInputOption: 'RAW', data }),
  })
}

// The app tags its sheet with a hidden Drive property, so every browser you
// sign in from finds the same sheet, even if you rename it.
const MARKER_KEY = 'latticeHub'
const MARKER_VALUE = '1'

export class NoSheetError extends Error {
  constructor() {
    super('No Lattice sheet in your Drive yet.')
  }
}

async function tagSpreadsheet(id: string) {
  await gfetch(`${DRIVE}/${id}?fields=id`, {
    method: 'PATCH',
    body: JSON.stringify({ appProperties: { [MARKER_KEY]: MARKER_VALUE } }),
  })
}

async function remember(id: string) {
  const meta = await gfetch<{ properties: { title: string } }>(`${SHEETS}/${id}?fields=properties.title`)
  updateSettings({ spreadsheetId: id, spreadsheetTitle: meta.properties.title })
  await organize(id)
  return id
}

/** Files the sheet into the Lattice folder. A Drive hiccup here never blocks syncing. */
async function organize(id: string) {
  try {
    const folders = await ensureLayout(id)
    updateSettings({ driveFolderId: folders.root })
  } catch (e) {
    console.warn('Could not set up the Lattice folder in Drive:', e)
  }
}

/** Creates the shared sheet. Only called when you click "Create my Lattice sheet". */
export async function createSpreadsheet(): Promise<string> {
  const res = await gfetch<{ spreadsheetId: string }>(SHEETS, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: TITLE },
      sheets: ['README', ...TABS.map((t) => t.name)].map((title) => ({
        properties: { title, gridProperties: { frozenRowCount: title === 'README' ? 0 : 1 } },
      })),
    }),
  })
  await writeValues(res.spreadsheetId, [
    { range: 'README!A1', values: README_ROWS },
    ...TABS.map((t) => ({ range: `${t.name}!A1`, values: [t.headers] })),
  ])
  await tagSpreadsheet(res.spreadsheetId)
  return remember(res.spreadsheetId)
}

/** Adds tabs introduced after the sheet was created. */
async function ensureTabs(id: string) {
  const meta = await gfetch<{ sheets: { properties: { title: string } }[] }>(`${SHEETS}/${id}?fields=sheets.properties.title`)
  const have = new Set(meta.sheets.map((s) => s.properties.title))
  const missing = ['README', ...TABS.map((t) => t.name)].filter((n) => !have.has(n))
  if (!missing.length) return
  await gfetch(`${SHEETS}/${id}:batchUpdate`, {
    method: 'POST',
    body: JSON.stringify({
      requests: missing.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: title === 'README' ? 0 : 1 } } } })),
    }),
  })
}

async function driveSearch(q: string): Promise<string | undefined> {
  const found = await gfetch<{ files: { id: string }[] }>(
    `${DRIVE}?q=${encodeURIComponent(`${q} and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`)}&fields=files(id)&orderBy=createdTime`,
  )
  // Oldest first: if there were ever two, the original wins.
  return found.files[0]?.id
}

/**
 * Finds the shared sheet: the one this browser used last, else the tagged
 * sheet in your Drive. Never creates one; throws NoSheetError instead.
 */
export async function findSpreadsheet(): Promise<string> {
  const saved = getState().settings.spreadsheetId
  if (saved) {
    try {
      await gfetch(`${SHEETS}/${saved}?fields=spreadsheetId`)
      if (!getState().settings.driveFolderId) await organize(saved)
      return saved
    } catch {
      /* deleted or trashed: look it up again */
    }
  }
  let id = await driveSearch(`appProperties has { key='${MARKER_KEY}' and value='${MARKER_VALUE}' }`)
  if (!id) {
    // Sheets made by the first version of the app weren't tagged yet.
    id = await driveSearch(`name='${TITLE}'`)
    if (id) await tagSpreadsheet(id)
  }
  if (!id) {
    updateSettings({ spreadsheetId: '', spreadsheetTitle: '', driveFolderId: '' })
    throw new NoSheetError()
  }
  return remember(id)
}

// ── Sync ────────────────────────────────────────────────────────────────────

function parseTab<T>(tab: Tab<T>, values: unknown[][] | undefined): T[] {
  if (!values?.length) return []
  const [header, ...rows] = values
  const keys = header.map((h) => str(h).trim())
  return rows
    .map((r) => tab.fromRow(Object.fromEntries(keys.map((k, i) => [k, r[i]]))))
    .filter((x): x is T => x !== null)
}

let syncing: Promise<void> | null = null

/** Pull, merge, push. Concurrent calls share one run. */
export function sync(): Promise<void> {
  syncing ??= doSync().finally(() => (syncing = null))
  return syncing
}

async function doSync() {
  const id = await findSpreadsheet()
  await ensureTabs(id)
  const ranges = TABS.map((t) => `ranges=${encodeURIComponent(`${t.name}!A1:Z`)}`).join('&')
  const res = await gfetch<{ valueRanges: { values?: unknown[][] }[] }>(
    `${SHEETS}/${id}/values:batchGet?${ranges}&valueRenderOption=UNFORMATTED_VALUE`,
  )
  const [rItems, rCards, rPages, rLog, rSets, rHistory, rQuests, rIslands] = [
    parseTab(ITEMS, res.valueRanges[0].values),
    parseTab(CARDS, res.valueRanges[1].values),
    parseTab(PAGES, res.valueRanges[2].values),
    parseTab(LOG, res.valueRanges[3].values),
    parseTab(SETS, res.valueRanges[4].values),
    parseTab(HISTORY, res.valueRanges[5].values),
    parseTab(QUESTS, res.valueRanges[6].values),
    parseTab(ISLANDS, res.valueRanges[7].values),
  ]

  const local = getState()
  const lastSync = local.lastSync

  // Items: newest `updated` wins. A remote edit without a fresh `updated`
  // still wins if the local copy hasn't changed since the last sync.
  const items: Record<string, Item> = {}
  const remoteIds = new Set(rItems.map((i) => i.id))
  for (const r of rItems) {
    const l = local.items[r.id]
    const localChanged = l && (!lastSync || l.updated > lastSync)
    items[r.id] = l && localChanged && l.updated > r.updated ? l : r
  }
  for (const l of Object.values(local.items)) {
    // Keep local-only items unless they were deleted from the sheet since the last sync.
    if (!remoteIds.has(l.id) && (!lastSync || l.updated > lastSync)) items[l.id] = l
  }

  const cards: Record<string, Card> = { ...local.cards }
  for (const r of rCards) {
    const l = cards[r.id]
    if (!l || r.lastReview > l.lastReview) cards[r.id] = r
  }

  const pages = new Map(local.pages.map((p) => [p.id, p]))
  for (const p of rPages) pages.set(p.id, p)

  const logKey = (l: ReviewLog) => `${l.ts}|${l.cardId}`
  const log = new Map(rLog.map((l) => [logKey(l), l]))
  for (const l of local.log) log.set(logKey(l), l)
  const mergedLog = [...log.values()].sort((a, b) => a.ts.localeCompare(b.ts))

  const sets = { ...local.sets }
  for (const r of rSets) sets[r.id] = sets[r.id] && sets[r.id].imported < r.imported ? sets[r.id] : r

  const hKey = (h: HistoryEvent) => `${h.ts}|${h.itemId}|${h.event}|${h.setId}`
  const history = new Map(rHistory.map((h) => [hKey(h), h]))
  for (const h of local.history) history.set(hKey(h), h)
  const mergedHistory = [...history.values()].sort((a, b) => a.ts.localeCompare(b.ts))

  const qKey = (q: QuestEvent) => `${q.ts}|${q.islandId}|${q.questId}|${q.event}`
  const quests = new Map(rQuests.map((q) => [qKey(q), q]))
  for (const q of local.quests) quests.set(qKey(q), q)
  const mergedQuests = [...quests.values()].sort((a, b) => a.ts.localeCompare(b.ts))

  const islands = { ...local.islands }
  for (const r of rIslands) if (!islands[r.setId] || (r.updated ?? '') > (islands[r.setId].updated ?? '')) islands[r.setId] = r

  applySync({ items, cards, pages: [...pages.values()], log: mergedLog, sets, history: mergedHistory, quests: mergedQuests, islands })

  // Write the merged state back (statuses and new cards are now filled in).
  const s = getState()
  await gfetch(`${SHEETS}/${id}/values:batchClear`, {
    method: 'POST',
    body: JSON.stringify({ ranges: ['README!A1:Z', ...TABS.map((t) => `${t.name}!A1:Z`)] }),
  })
  const sortedItems = Object.values(s.items).sort((a, b) => a.kind.localeCompare(b.kind) || a.added.localeCompare(b.added) || a.rom.localeCompare(b.rom))
  const rowsFor: Record<string, Row[]> = {
    items: sortedItems.map(ITEMS.toRow),
    cards: Object.values(s.cards).sort((a, b) => a.id.localeCompare(b.id)).map(CARDS.toRow),
    pages: s.pages.map(PAGES.toRow),
    log: s.log.map(LOG.toRow),
    sets: Object.values(s.sets).sort((a, b) => a.imported.localeCompare(b.imported)).map(SETS.toRow),
    history: s.history.map(HISTORY.toRow),
    quests: s.quests.map(QUESTS.toRow),
    islands: Object.values(s.islands).map(ISLANDS.toRow),
  }
  await writeValues(
    id,
    [
      { range: 'README!A1', values: README_ROWS },
      ...TABS.map((t) => ({ range: `${t.name}!A1`, values: [t.headers, ...rowsFor[t.name]] })),
    ],
  )
}
