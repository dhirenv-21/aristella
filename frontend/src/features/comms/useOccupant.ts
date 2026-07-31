import { useAuth } from '@/store/AuthContext'
import type { Participant, Role } from '@/types'

/**
 * Who is sitting at a given station right now.
 *
 * Panels represent *stations*, not the viewer. Reading the signed-in user's
 * name into every panel is the easy mistake — it makes Alice's window claim she
 * is also Bob, which is precisely the thing this application exists to say is
 * impossible.
 *
 * Returns `null` when the seat is empty, so callers can say "nobody yet" rather
 * than inventing a placeholder occupant.
 */
export function useOccupant(role: Role): Participant | null {
  const { session } = useAuth()
  return session?.participants.find((p) => p.role === role) ?? null
}
