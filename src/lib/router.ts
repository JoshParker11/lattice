import { useSyncExternalStore } from 'react'

/** Minimal hash router: "#/notebook/v11" → ["notebook", "v11"]. Hash routes need no server config on GitHub Pages. */
export function useRoute(): string[] {
  const hash = useSyncExternalStore(
    (l) => {
      window.addEventListener('hashchange', l)
      return () => window.removeEventListener('hashchange', l)
    },
    () => window.location.hash,
  )
  return hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent)
}

export const href = (...parts: string[]) => `#/${parts.map(encodeURIComponent).join('/')}`
