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
