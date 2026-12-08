// The Lattice folder in your Google Drive. Everything the app stores lives here:
//
//   Lattice/
//     Lattice — Language Hub   the sheet (study data)
//     Audio/                   text-to-speech clips
//     Sets/                    copies of imported study-set files
//     Game/                    game data (quests, NPCs, player state) as JSON
//     Input/                   your private reading texts (transcripts, songs, personal stories)
//     Speaking/                speaking tasks for the conversation agent (docs/SPEAKING.md)
//       RULES.md
//       tasks/<date> · <title> · open|done|cancelled/   prompt.md, response.json
//
// Folders are found by a hidden Drive tag (appProperties.latticeFolder), not by
// name, so renaming or moving them doesn't break anything. With the drive.file
// scope the app only ever sees files and folders it created itself.

import { gfetch, gtext } from './google'

const DRIVE = 'https://www.googleapis.com/drive/v3/files'
const FOLDER = 'application/vnd.google-apps.folder'
const TAG = 'latticeFolder'

export type FolderKind = 'root' | 'audio' | 'sets' | 'game' | 'input' | 'speaking' | 'speakingTasks'
const NAMES: Record<FolderKind, string> = { root: 'Lattice', audio: 'Audio', sets: 'Sets', game: 'Game', input: 'Input', speaking: 'Speaking', speakingTasks: 'tasks' }
/** Folders that live inside another of the app's folders rather than in Lattice/. */
const PARENT: Partial<Record<FolderKind, FolderKind>> = { speakingTasks: 'speaking' }
const SUBFOLDERS: FolderKind[] = ['audio', 'sets', 'game']

export type Folders = Record<FolderKind, string>

async function findFolder(kind: FolderKind): Promise<string | undefined> {
  const q = `mimeType='${FOLDER}' and trashed=false and appProperties has { key='${TAG}' and value='${kind}' }`
  const res = await gfetch<{ files: { id: string }[] }>(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&orderBy=createdTime`)
  return res.files[0]?.id
}

async function createFolder(kind: FolderKind, parent?: string): Promise<string> {
  const res = await gfetch<{ id: string }>(`${DRIVE}?fields=id`, {
    method: 'POST',
    body: JSON.stringify({ name: NAMES[kind], mimeType: FOLDER, appProperties: { [TAG]: kind }, ...(parent && { parents: [parent] }) }),
  })
  return res.id
}

/** Puts a file in `folder` (and only there). */
async function moveInto(fileId: string, folder: string) {
  const { parents = [] } = await gfetch<{ parents?: string[] }>(`${DRIVE}/${fileId}?fields=parents`)
  if (parents.length === 1 && parents[0] === folder) return
  const remove = parents.filter((p) => p !== folder).join(',')
  await gfetch(`${DRIVE}/${fileId}?addParents=${folder}${remove ? `&removeParents=${remove}` : ''}&fields=id`, {
    method: 'PATCH',
    body: '{}',
  })
}

/** Makes sure the Lattice folder and its subfolders exist and the sheet sits inside. Safe to call repeatedly. */
export async function ensureLayout(sheetId: string): Promise<Folders> {
  const root = (await findFolder('root')) ?? (await createFolder('root'))
  const folders = { root } as Folders
  for (const kind of SUBFOLDERS) folders[kind] = (await findFolder(kind)) ?? (await createFolder(kind, root))
  await moveInto(sheetId, root)
  return folders
}

export const folderUrl = (id: string) => `https://drive.google.com/drive/folders/${id}`

// ── JSON files the app keeps in its folders (e.g. Game/save.json) ───────────
// Found by a hidden tag (appProperties.latticeFile), like the folders.

const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FILE_TAG = 'latticeFile'

/** The id of one of the app's folders, creating the layout if needed. */
export async function folderId(kind: FolderKind): Promise<string> {
  const found = await findFolder(kind)
  if (found) return found
  if (kind === 'root') return createFolder('root')
  return createFolder(kind, await folderId(PARENT[kind] ?? 'root'))
}

async function findFile(tag: string): Promise<string | undefined> {
  const q = `trashed=false and appProperties has { key='${FILE_TAG}' and value='${tag}' }`
  const res = await gfetch<{ files: { id: string }[] }>(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&orderBy=createdTime`)
  return res.files[0]?.id
}

/** Reads a tagged JSON file; undefined when it doesn't exist yet. */
export async function readJsonFile<T>(tag: string): Promise<T | undefined> {
  const id = await findFile(tag)
  return id ? gfetch<T>(`${DRIVE}/${id}?alt=media`) : undefined
}

/** Creates or replaces a tagged JSON file in one of the app's folders. */
export async function writeJsonFile(kind: FolderKind, name: string, tag: string, data: unknown): Promise<void> {
  let id = await findFile(tag)
  if (!id) {
    const parent = await folderId(kind)
    const created = await gfetch<{ id: string }>(`${DRIVE}?fields=id`, {
      method: 'POST',
      body: JSON.stringify({ name, mimeType: 'application/json', parents: [parent], appProperties: { [FILE_TAG]: tag } }),
    })
    id = created.id
  }
  await gfetch(`${UPLOAD}/${id}?uploadType=media&fields=id`, { method: 'PATCH', body: JSON.stringify(data) })
}

// ── Text files (speaking tasks) ─────────────────────────────────────────────

export const fileUrl = (id: string) => `https://drive.google.com/file/d/${id}/view`
/** The id in a Drive file or folder link (or the id itself). */
export const idFromUrl = (url: string) => url.match(/\/(?:d|folders)\/([\w-]+)/)?.[1] ?? url

/** Creates a folder inside `parent` (not one of the tagged app folders). */
export async function createSubfolder(parent: string, name: string): Promise<string> {
  const res = await gfetch<{ id: string }>(`${DRIVE}?fields=id`, { method: 'POST', body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }) })
  return res.id
}

/** Creates a text file (markdown, JSON…) in `parent`; `tag` lets the app find it again. */
export async function createTextFile(parent: string, name: string, mime: string, content: string, tag?: string): Promise<string> {
  const res = await gfetch<{ id: string }>(`${DRIVE}?fields=id`, {
    method: 'POST',
    body: JSON.stringify({ name, mimeType: mime, parents: [parent], ...(tag && { appProperties: { [FILE_TAG]: tag } }) }),
  })
  await writeText(res.id, mime, content)
  return res.id
}

export async function writeText(id: string, mime: string, content: string) {
  await gfetch(`${UPLOAD}/${id}?uploadType=media&fields=id`, { method: 'PATCH', body: content, headers: { 'Content-Type': mime } })
}

export const readText = (id: string) => gtext(`${DRIVE}/${id}?alt=media`)

export async function renameFile(id: string, name: string) {
  await gfetch(`${DRIVE}/${id}?fields=id`, { method: 'PATCH', body: JSON.stringify({ name }) })
}

/** Creates or updates a tagged text file in one of the app's folders; returns its id. */
export async function upsertText(kind: FolderKind, name: string, tag: string, mime: string, content: string): Promise<string> {
  const id = await findFile(tag)
  if (!id) return createTextFile(await folderId(kind), name, mime, content, tag)
  if ((await readText(id)) !== content) await writeText(id, mime, content)
  return id
}

// ── Input texts ─────────────────────────────────────────────────────────────
// Tagged latticeFile=input:<id>, plus latticeInput=1 and a short title so a device can list them.

const INPUT_TAG = 'latticeInput'

export interface DriveInput {
  fileId: string
  id: string
  title: string
}

/** Every input text the app has saved in Drive. */
export async function listInputFiles(): Promise<DriveInput[]> {
  const q = `trashed=false and appProperties has { key='${INPUT_TAG}' and value='1' }`
  const res = await gfetch<{ files: { id: string; name: string; appProperties?: Record<string, string> }[] }>(
    `${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id,name,appProperties)&pageSize=200`,
  )
  return res.files.map((f) => ({
    fileId: f.id,
    id: f.appProperties?.[FILE_TAG]?.replace(/^input:/, '') ?? f.name.replace(/\.json$/, ''),
    title: f.appProperties?.title ?? f.name,
  }))
}

/** Creates or replaces an input text in Lattice/Input. */
export async function saveInputFile(id: string, title: string, content: string): Promise<void> {
  const tag = `input:${id}`
  // appProperties allow 124 bytes per key and value together.
  let short = title
  while (new TextEncoder().encode(short).length > 100) short = short.slice(0, -1)
  const props = { [FILE_TAG]: tag, [INPUT_TAG]: '1', title: short }
  const existing = await findFile(tag)
  if (existing) {
    await gfetch(`${DRIVE}/${existing}?fields=id`, { method: 'PATCH', body: JSON.stringify({ appProperties: props }) })
    await writeText(existing, 'application/json', content)
    return
  }
  const res = await gfetch<{ id: string }>(`${DRIVE}?fields=id`, {
    method: 'POST',
    body: JSON.stringify({ name: `${id}.json`, mimeType: 'application/json', parents: [await folderId('input')], appProperties: props }),
  })
  await writeText(res.id, 'application/json', content)
}

/** Moves an input text to the Drive trash (it can be restored from there). */
export async function trashInputFile(id: string): Promise<void> {
  const found = await findFile(`input:${id}`)
  if (found) await gfetch(`${DRIVE}/${found}?fields=id`, { method: 'PATCH', body: JSON.stringify({ trashed: true }) })
}
