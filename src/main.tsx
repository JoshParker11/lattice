import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { initGameSave } from './game/save'
import { initStore } from './lib/store'
import './styles.css'

// Load the saved study state (IndexedDB, or the old localStorage copy) and the game save before the first render.
void Promise.all([initStore(), initGameSave()]).finally(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
)
