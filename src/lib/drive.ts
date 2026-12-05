// The Lattice folder in your Google Drive. Everything the app stores lives here:
//
//   Lattice/
//     Lattice — Language Hub   the sheet (study data)
//     Audio/                   text-to-speech clips
//     Sets/                    copies of imported study-set files
//     Game/                    game data (quests, NPCs, player state) as JSON
//
// Folders are found by a hidden Drive tag (appProperties.latticeFolder), not by
// name, so renaming or moving them doesn't break anything. With the drive.file
// scope the app only ever sees files and folders it created itself.

import { gfetch } from './google'

const DRIVE = 'https://www.googleapis.com/drive/v3/files'
const FOLDER = 'application/vnd.google-apps.folder'
const TAG = 'latticeFolder'

export type FolderKind = 'root' | 'audio' | 'sets' | 'game'
const NAMES: Record<FolderKind, string> = { root: 'Lattice', audio: 'Audio', sets: 'Sets', game: 'Game' }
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
  const root = (await findFolder('root')) ?? (await createFolder('root'))
  return kind === 'root' ? root : createFolder(kind, root)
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
