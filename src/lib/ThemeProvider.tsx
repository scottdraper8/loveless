import { createContext, type ReactNode, useContext, useEffect, useState } from 'react'
import { THEME_COLOR_SCHEME, THEME_STORAGE_KEY, THEMES, type Theme } from './theme'

interface ThemeContextValue {
  theme: Theme
  setTheme: (theme: Theme) => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function resolveTheme(): Theme {
  const stored = localStorage.getItem(THEME_STORAGE_KEY)
  if (stored && THEMES.includes(stored as Theme)) return stored as Theme
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function applyTheme(theme: Theme, animate = false) {
  const root = document.documentElement
  if (animate) root.classList.add('theme-transitioning')
  root.setAttribute('data-theme', theme)
  root.style.colorScheme = THEME_COLOR_SCHEME[theme]
  if (animate) setTimeout(() => root.classList.remove('theme-transitioning'), 300)
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>('light')

  const setTheme = (next: Theme) => {
    setThemeState(next)
    localStorage.setItem(THEME_STORAGE_KEY, next)
    applyTheme(next, true)
  }

  useEffect(() => {
    const actual = resolveTheme()
    setThemeState(actual)
    applyTheme(actual)
  }, [])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = (e: MediaQueryListEvent) => {
      const stored = localStorage.getItem(THEME_STORAGE_KEY)
      if (!stored || stored === 'light' || stored === 'dark') {
        const next = e.matches ? 'dark' : 'light'
        setThemeState(next)
        localStorage.setItem(THEME_STORAGE_KEY, next)
        applyTheme(next)
      }
    }
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  return <ThemeContext value={{ theme, setTheme }}>{children}</ThemeContext>
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider')
  return ctx
}
