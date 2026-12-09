import { useSyncExternalStore } from 'react'

/** Hash router: "#/practice/check" → ["practice", "check"]. Works on any static host. */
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

export const href = (...parts: string[]) => `#/${parts.filter(Boolean).map(encodeURIComponent).join('/')}`
export const go = (...parts: string[]) => {
  window.location.hash = href(...parts)
}
