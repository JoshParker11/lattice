// Which DriveAdapter this copy of Lattice uses, chosen once at startup:
//   - the local data folder when its file server answers (npm run dev / npm start on your computer);
//   - Google Drive otherwise (the hosted site).
// VITE_DRIVE=google or VITE_DRIVE=local forces one (e.g. to try Google Drive from the dev server).

import { LocalDrive, type DriveAdapter } from './drive'
import { GoogleDrive } from './googleDrive'

export async function pickDrive(): Promise<DriveAdapter> {
  const forced = import.meta.env.VITE_DRIVE as string | undefined
  if (forced === 'google') return new GoogleDrive()
  const local = new LocalDrive()
  if (forced === 'local') return local
  return (await local.available()) ? local : new GoogleDrive()
}
