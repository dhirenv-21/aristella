/**
 * Runtime-configurable endpoints.
 *
 * Settings are persisted to localStorage so an operator can repoint the console
 * at a different backend from the Settings page without a rebuild.
 */

const STORAGE_KEY = 'quantumsolve.settings.v1'

export interface AppSettings {
  apiBaseUrl: string
  wsBaseUrl: string
  animationSpeed: number
  theme: 'dark' | 'light'
  reduceMotion: boolean
  soundCues: boolean
  defaultPhotonCount: number
  defaultNoise: number
  defaultThreshold: number
  autoScrollLog: boolean
}

const inferredHost = (): string => {
  if (typeof window === 'undefined') return 'http://127.0.0.1:8000'
  const env = import.meta.env['VITE_API_BASE_URL'] as string | undefined
  if (env) return env
  return 'http://127.0.0.1:8000'
}

export const DEFAULT_SETTINGS: AppSettings = {
  apiBaseUrl: inferredHost(),
  wsBaseUrl: inferredHost().replace(/^http/, 'ws'),
  animationSpeed: 1,
  theme: 'dark',
  reduceMotion: false,
  soundCues: false,
  defaultPhotonCount: 256,
  defaultNoise: 0.02,
  defaultThreshold: 0.11,
  autoScrollLog: true,
}

export function loadSettings(): AppSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_SETTINGS
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    /* storage unavailable (private mode) — settings stay in memory only */
  }
}

/** Mutable snapshot read by the axios instance and the socket factory. */
export const runtime = { settings: loadSettings() }
