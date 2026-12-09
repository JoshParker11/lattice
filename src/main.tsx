import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { setPreferredVoice } from './io/audio'
import { importLegacyProgress } from './io/legacy'
import { ensureToday, setDrive } from './io/orchestrator'
import { pickDrive } from './io/pickDrive'
import { getState, initStore } from './state/store'
import './styles.css'

// Load saved progress and the shipped lessons, carry over the earlier version's cards once, choose
// where the shared files live (local folder or Google Drive), pin today's plan locally (works
// offline), then render. The daily loop (sync, Muse results, voice slots) runs in the background.
void initStore()
  .catch((e) => console.error('Could not load saved progress:', e))
  .then(() => importLegacyProgress().catch((e) => console.warn('Earlier progress not carried over:', e)))
  .then(async () => setDrive(await pickDrive()))
  .finally(() => {
    setPreferredVoice(getState().settings.voice)
    ensureToday()
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
  })
