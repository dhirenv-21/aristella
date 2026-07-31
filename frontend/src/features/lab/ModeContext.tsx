/**
 * The four modes, and what they change.
 *
 * They are not four codebases — the protocol underneath is identical, and that
 * is the point. What varies is how much the interface says while you drive it:
 *
 *   Learning    every explanation open, nothing hidden
 *   Laboratory  explanations available on request (the default)
 *   Automatic   the run drives itself; used by the Communication screen
 *   Challenge   explanations withheld entirely, and the run is scored
 *
 * Challenge deliberately hides the same text Learning force-opens, so a person
 * can do the tutorial and then immediately test whether they actually retained
 * it, on the same screens.
 */

import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { useAuth } from '@/store/AuthContext'
import type { SessionMode } from '@/types'

interface ModeValue {
  mode: SessionMode
  /** Explanations start expanded rather than collapsed. */
  explainByDefault: boolean
  /** Explanations are available at all. */
  explanationsAvailable: boolean
  /** The run is graded when it finishes. */
  scored: boolean
}

const ModeContext = createContext<ModeValue | null>(null)

export function ModeProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const mode: SessionMode = session?.mode ?? 'laboratory'

  const value = useMemo<ModeValue>(
    () => ({
      mode,
      explainByDefault: mode === 'learning',
      explanationsAvailable: mode !== 'challenge',
      scored: mode === 'challenge',
    }),
    [mode],
  )

  return <ModeContext.Provider value={value}>{children}</ModeContext.Provider>
}

export function useMode(): ModeValue {
  // Falling back rather than throwing: a panel rendered outside a session (the
  // automatic console, a report preview) should still work, and "laboratory"
  // is the honest description of a screen with no mode attached.
  return (
    useContext(ModeContext) ?? {
      mode: 'laboratory',
      explainByDefault: false,
      explanationsAvailable: true,
      scored: false,
    }
  )
}
