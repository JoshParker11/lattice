// Google Sheets persistence: your progress. One spreadsheet ("Lattice — Language Hub") in your
// Drive holds what you've studied and when, so the speaking agent (or any agent you allow)
// can read it. Lessons themselves live in the repo (content/sets, docs/CONTENT.md).
//
// Sync model: pull the sheet, merge it with the local copy, write the merged result back.
// Rules (also written into the sheet's README tab):
//   items   written by the app as a read-only view; only `suspended` is read back (newest wins)
//   cards   newest `last_review` wins
//   log, history, quests  union of both (append-only)
//   agent   one row per speaking task, by id; the newer `updated` wins (the agent writes results)
//   days    the compact study log, one row a day: counts come from the log; shadowing, the shadow
//           set and "done" are merged per day (highest shadow count, done if either says so)
// Tabs from earlier versions (pages, sets, islands) are no longer read or written.

import { ensureLayout, fileUrl, folderUrl, idFromUrl } from './drive'
import { gfetch } from './google'
import { daySummaries, streakOf } from './daily'
import { applySync, getState, updateSettings } from './store'
import type { AgentTask, DayRecord, Card, CardState, Direction, Grade, HistoryEvent, Item, QuestEvent, ReviewLog } from './types'

const TITLE = 'Lattice — Language Hub'
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets'
const DRIVE = 'https://www.googleapis.com/drive/v3/files'

type Row = (string | number | boolean)[]

/** A tab: how a record is written as a row, and what is read back from a row (usually the same type). */
interface Tab<T, R = T> {
  name: string
  headers: string[]
  toRow(x: T): Row
  fromRow(r: Record<string, unknown>): R | null
}

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v))
const num = (v: unknown, d = 0) => {
  const n = typeof v === 'number' ? v : parseFloat(str(v))
  return Number.isFinite(n) ? n : d
}
const bool = (v: unknown) => v === true || str(v).toLowerCase() === 'true'

/** What you're studying, for agents to read. The app rewrites it each sync; only `suspended` comes back. */
type Suspension = { id: string; suspended: boolean; updated: string }
const ITEMS: Tab<Item, Suspension> = {
  name: 'items',
  headers: ['id', 'kind', 'target', 'romanized', 'english', 'sets', 'added', 'status', 'suspended', 'updated'],
  toRow: (i) => [i.id, i.kind, i.target, i.rom, i.en, i.sets, i.added, i.status, i.suspended, i.updated],
  fromRow: (r) => (str(r.id) ? { id: str(r.id), suspended: bool(r.suspended), updated: str(r.updated) } : null),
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

const AGENT: Tab<AgentTask> = {
  name: 'agent',
  headers: ['id', 'created', 'island_id', 'quest_id', 'status', 'request', 'result', 'updated', 'folder', 'prompt_file', 'response_file'],
  toRow: (t) => [
    t.id,
    t.created,
    t.islandId,
    t.questId,
    t.status,
    t.request,
    t.result,
    t.updated,
    t.folder ? folderUrl(t.folder) : '',
    t.promptFile ? fileUrl(t.promptFile) : '',
    t.responseFile ? fileUrl(t.responseFile) : '',
  ],
  fromRow: (r) =>
    str(r.id)
      ? {
          id: str(r.id),
          created: str(r.created),
          islandId: str(r.island_id),
          questId: str(r.quest_id),
          status: (['open', 'done', 'cancelled'].includes(str(r.status)) ? str(r.status) : 'open') as AgentTask['status'],
          request: str(r.request),
          result: str(r.result),
          updated: str(r.updated),
          ...(str(r.folder) && { folder: idFromUrl(str(r.folder)) }),
          ...(str(r.prompt_file) && { promptFile: idFromUrl(str(r.prompt_file)) }),
          ...(str(r.response_file) && { responseFile: idFromUrl(str(r.response_file)) }),
        }
      : null,
}

/** One row a day. Written in full from the log each sync; only the stored DayRecord fields are read back. */
type DayRow = ReturnType<typeof daySummaries>[number] & { streak: number; record?: DayRecord }
const DAYS: Tab<DayRow, DayRecord> = {
  name: 'days',
  headers: ['date', 'done', 'reviews', 'words', 'sentences', 'new', 'again', 'accuracy', 'drills', 'shadow', 'minutes', 'known_words', 'streak', 'shadow_set', 'extra_new', 'updated'],
  toRow: (d) => [
    d.date,
    d.done,
    d.reviews,
    d.words,
    d.sentences,
    d.fresh,
    d.again,
    d.reviews ? Math.round((100 * (d.reviews - d.again)) / d.reviews) : '',
    d.drills,
    d.shadow,
    d.minutes,
    d.known,
    d.streak,
    d.record?.shadowSet ?? '',
    d.record?.extraNew ?? 0,
    d.record?.updated ?? '',
  ],
  fromRow: (r) =>
    /^\d{4}-\d{2}-\d{2}$/.test(str(r.date))
      ? { date: str(r.date), shadow: num(r.shadow), shadowSet: str(r.shadow_set), extraNew: num(r.extra_new), done: bool(r.done), updated: str(r.updated) }
      : null,
}

/** Two copies of a day merged: shadowing only goes up, done sticks, the newer shadow set wins. */
export function mergeDay(a: DayRecord | undefined, b: DayRecord): DayRecord {
  if (!a) return b
  const newer = b.updated > a.updated ? b : a
  return {
    date: a.date,
    shadow: Math.max(a.shadow, b.shadow),
    shadowSet: newer.shadowSet || a.shadowSet || b.shadowSet,
    extraNew: Math.max(a.extraNew, b.extraNew),
    done: a.done || b.done,
    updated: newer.updated,
  }
}

const PROTOCOL_DOC = 'https://github.com/joshparker11/lattice/blob/main/docs/AGENT_PROTOCOL.md'
const RULES_DOC = 'Lattice/Speaking/RULES.md in Drive'

const README_ROWS: Row[] = [
  ['Lattice — Language Hub'],
  ['Your progress in Lattice (https://joshparker11.github.io/lattice/): what you have studied, when, and how it is going. The lessons themselves live in the app\'s repository (content/sets).'],
  [''],
  ['Tab', 'What it holds', 'Agent rules'],
  ['items', 'Every word and sentence in your lessons, with its status (new / learning / review / mature = known / suspended), the lessons it is in, and the date you first met it.', 'Read-only, rewritten by the app. To retire an item set suspended = TRUE and updated to the current ISO time.'],
  ['cards', 'SRS state, two cards per item: recognize (Telugu → English) and produce (English → Telugu). due is an ISO time; interval_days, ease, reps, lapses follow an SM-2 scheduler.', 'Read-only.'],
  ['log', 'Every review, append-only. grade 1–4 = again / hard / good / easy. ms = time to answer. mode = srs (a scheduled review) or drill (free practice that did not change the schedule).', 'Read-only. Use it to see what is hard and how practice is going.'],
  ['history', 'The learning path, append-only: added (first time an item appeared, by lesson), revisited (it came back in a later lesson), status changes (e.g. learning → review, new → mature (marked known)).', 'Read-only.'],
  ['quests', 'The game quest log, append-only: when each quest on each island (island_id = lesson id, or home) was started and done.', 'Read-only.'],
  ['days', 'The study log, one row a day: done (all required work finished), scheduled reviews (split into words and sentences), new cards, again (lapses), accuracy %, drills (extra practice), shadowing reps, minutes, known words at the end of the day, and the streak.', 'Read-only, rewritten by the app each sync.'],
  ['agent', 'Speaking tasks for the conversation agent, one row per attempt. folder, prompt_file and response_file link to the attempt in Lattice/Speaking/tasks. result is the app\'s copy of response.json once read.', 'Follow ' + RULES_DOC + ' (see ' + PROTOCOL_DOC + '). Read prompt_file, fill in response_file. You may set status = done and updated = now on rows with status = open; edit nothing else.'],
  [''],
  ['Sync happens when the app opens, after study sessions and every minute while there are unsynced changes. Do not rename tabs or headers. The pages, sets and islands tabs (if present) are from an earlier version and are no longer used.'],
]

const TABS = [ITEMS, CARDS, LOG, HISTORY, QUESTS, AGENT, DAYS] as const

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

function parseTab<T, R>(tab: Tab<T, R>, values: unknown[][] | undefined): R[] {
  if (!values?.length) return []
  const [header, ...rows] = values
  const keys = header.map((h) => str(h).trim())
  return rows
    .map((r) => tab.fromRow(Object.fromEntries(keys.map((k, i) => [k, r[i]]))))
    .filter((x): x is R => x !== null)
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
  const [rItems, rCards, rLog, rHistory, rQuests, rAgent, rDays] = [
    parseTab(ITEMS, res.valueRanges[0].values),
    parseTab(CARDS, res.valueRanges[1].values),
    parseTab(LOG, res.valueRanges[2].values),
    parseTab(HISTORY, res.valueRanges[3].values),
    parseTab(QUESTS, res.valueRanges[4].values),
    parseTab(AGENT, res.valueRanges[5].values),
    parseTab(DAYS, res.valueRanges[6].values),
  ]

  const local = getState()

  const cards: Record<string, Card> = { ...local.cards }
  for (const r of rCards) {
    const l = cards[r.id]
    if (!l || r.lastReview > l.lastReview) cards[r.id] = r
  }

  const logKey = (l: ReviewLog) => `${l.ts}|${l.cardId}`
  const log = new Map(rLog.map((l) => [logKey(l), l]))
  for (const l of local.log) log.set(logKey(l), l)
  const mergedLog = [...log.values()].sort((a, b) => a.ts.localeCompare(b.ts))

  const hKey = (h: HistoryEvent) => `${h.ts}|${h.itemId}|${h.event}|${h.setId}`
  const history = new Map(rHistory.map((h) => [hKey(h), h]))
  for (const h of local.history) history.set(hKey(h), h)
  const mergedHistory = [...history.values()].sort((a, b) => a.ts.localeCompare(b.ts))

  const qKey = (q: QuestEvent) => `${q.ts}|${q.islandId}|${q.questId}|${q.event}`
  const quests = new Map(rQuests.map((q) => [qKey(q), q]))
  for (const q of local.quests) quests.set(qKey(q), q)
  const mergedQuests = [...quests.values()].sort((a, b) => a.ts.localeCompare(b.ts))

  const agent = new Map(local.agent.map((t) => [t.id, t]))
  for (const r of rAgent) {
    const l = agent.get(r.id)
    if (!l || r.updated > l.updated) agent.set(r.id, r)
  }

  const days: Record<string, DayRecord> = { ...local.days }
  for (const r of rDays) days[r.date] = mergeDay(days[r.date], r)

  const suspended = Object.fromEntries(rItems.map((r) => [r.id, r]))
  applySync({ cards, log: mergedLog, history: mergedHistory, quests: mergedQuests, agent: [...agent.values()], days, suspended })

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
    log: s.log.map(LOG.toRow),
    history: s.history.map(HISTORY.toRow),
    quests: s.quests.map(QUESTS.toRow),
    agent: s.agent.map(AGENT.toRow),
    days: dayRows(s).map(DAYS.toRow),
  }
  await writeValues(
    id,
    [
      { range: 'README!A1', values: README_ROWS },
      ...TABS.map((t) => ({ range: `${t.name}!A1`, values: [t.headers, ...rowsFor[t.name]] })),
    ],
  )
}

/** The days tab's rows: every day with study or a record, with the streak as it stood that day. */
function dayRows(s: ReturnType<typeof getState>): DayRow[] {
  const all = daySummaries(s)
  return all.map((d, i) => ({ ...d, streak: d.studied ? streakOf(all.slice(0, i + 1), Date.parse(`${d.date}T12:00:00`)).current : 0, record: s.days[d.date] }))
}
