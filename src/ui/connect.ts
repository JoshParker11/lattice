// Connecting to Google Drive from anywhere in the app: sign in (Google's popup; must run from a
// tap), then run the daily loop so the hub syncs and Muse sessions publish straight away.

import { getDrive, reconcile } from '../io/orchestrator'
import { isSignedIn, signIn, signOut } from '../io/google'

export const usesGoogle = () => getDrive().kind === 'google'

export async function connectGoogle() {
  await signIn()
  if (isSignedIn()) await reconcile('signin')
}

export function disconnectGoogle() {
  signOut()
  void reconcile('signout')
}
