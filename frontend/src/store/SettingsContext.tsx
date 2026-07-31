import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  DEFAULT_SETTINGS,
  loadSettings,
  runtime,
  saveSettings,
  type AppSettings,
} from '@/lib/config'

interface SettingsValue {
  settings: AppSettings
  update: (patch: Partial<AppSettings>) => void
  reset: () => void
}

const SettingsContext = createContext<SettingsValue | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings())

  // Keep the module-level snapshot in sync — axios and the socket factory read
  // it directly rather than threading React context through non-React code.
  useEffect(() => {
    runtime.settings = settings
    saveSettings(settings)
    document.documentElement.dataset['theme'] = settings.theme
    // Drives the CSS damping rule, so the toggle reaches ambient animations
    // that are not React-driven (the wave field, glow pulses, shimmer).
    document.documentElement.dataset['motion'] = settings.reduceMotion
      ? 'reduced'
      : 'full'
  }, [settings])

  const update = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      // Keep the socket origin locked to the API origin unless it was set
      // explicitly, so changing one field does not silently split them.
      if (patch.apiBaseUrl && !patch.wsBaseUrl) {
        next.wsBaseUrl = patch.apiBaseUrl.replace(/^http/, 'ws')
      }
      return next
    })
  }, [])

  const reset = useCallback(() => setSettings(DEFAULT_SETTINGS), [])

  const value = useMemo<SettingsValue>(
    () => ({ settings, update, reset }),
    [settings, update, reset],
  )

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings(): SettingsValue {
  const context = useContext(SettingsContext)
  if (!context) throw new Error('useSettings must be used inside <SettingsProvider>')
  return context
}
