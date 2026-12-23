export type ThemeChoice = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'nightklass:theme'
const CHANGE_EVENT = 'nightklass:theme-change'

/**
 * Runs in <head> before the first paint, so a dark screen never flashes white.
 * Exposed as window.__nkTheme so later changes go through exactly the same rule.
 */
export const THEME_SCRIPT = `(function(){var q=matchMedia('(prefers-color-scheme: dark)');function a(){var c=null;try{c=localStorage.getItem('${STORAGE_KEY}')}catch(e){}document.documentElement.dataset.theme=c==='dark'||c==='light'?c:q.matches?'dark':'light';dispatchEvent(new Event('${CHANGE_EVENT}'))}window.__nkTheme=a;q.addEventListener('change',a);addEventListener('storage',a);a()})()`

declare global {
  interface Window {
    __nkTheme?: () => void
  }
}

export function getThemeChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}

export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, choice)
    window.__nkTheme?.()
  } catch {
    // Storage is blocked: still honour the choice for this visit.
    if (choice !== 'system') document.documentElement.dataset.theme = choice
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }
}

export function isDark() {
  return document.documentElement.dataset.theme === 'dark'
}

export function subscribeToTheme(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener)
  return () => window.removeEventListener(CHANGE_EVENT, listener)
}
