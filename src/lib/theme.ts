export const THEMES = ['light', 'dark', 'high-contrast'] as const
export type Theme = (typeof THEMES)[number]

export const THEME_STORAGE_KEY = 'song-analysis-theme'

export const THEME_COLOR_SCHEME: Record<Theme, 'light' | 'dark'> = {
  light: 'light',
  dark: 'dark',
  'high-contrast': 'light',
}
