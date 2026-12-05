import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { initGameSave } from './game/save'
import { CONTENT } from './lib/content'
import { applyContent, initStore } from './lib/store'
import './styles.css'

// Load your saved progress (IndexedDB, or the old localStorage copy) and the game save, then the
// lessons that ship with the app (content/sets in the repo) on top of it, before the first render.
void Promise.all([initStore(), initGameSave()]).finally(() => {
  applyContent(CONTENT)
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
