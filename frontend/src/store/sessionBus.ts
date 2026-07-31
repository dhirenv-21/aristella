/**
 * Session-roster events, delivered outside the simulation store.
 *
 * Like `labBus`, this exists because `simulationStore.ingest` treats
 * `payload.seq` as a replay guard and these events have no sequence at all.
 * They also belong to a different concern: who is in the room, not what the
 * photons did.
 *
 * The roster is what makes Alice's window notice Bob arriving, so it has to
 * arrive by push — polling would show an empty bench for however long the
 * interval happened to be.
 */

import type { CommsSession, WsMessage } from '@/types'

type Listener = (session: CommsSession) => void

class SessionBus {
  private listeners = new Set<Listener>()

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  dispatch(message: WsMessage): void {
    const session = message.payload?.['session'] as CommsSession | undefined
    if (!session?.session_id) return
    for (const listener of this.listeners) listener(session)
  }
}

export const sessionBus = new SessionBus()

/** True for messages this bus owns rather than the simulation store. */
export const isSessionEvent = (type: string): boolean =>
  type === 'session_created' ||
  type === 'session_joined' ||
  type === 'session_left' ||
  type === 'session_presence'
