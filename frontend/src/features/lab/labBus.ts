/**
 * A separate delivery path for laboratory events.
 *
 * Laboratory and automatic runs share one socket, but they do not share a
 * sequence space: `simulationStore` treats `payload.seq` as a monotonic
 * high-water mark and drops anything at or below it, while a lab session
 * restarts its own counter at zero for every run. Feeding lab events into that
 * store would poison the mark — a twelve-step lab session would silently
 * swallow the first twelve photons of the next automatic transmission.
 *
 * So the socket splits the stream by prefix and lab events arrive here instead.
 * This bus does no de-duplication of its own and does not need to: subscribers
 * treat an event as a hint to re-read the session, and re-reading twice is
 * harmless.
 */

import type { WsMessage } from '@/types'

export interface LabBusEvent {
  type: string
  /** Which laboratory session the event belongs to. */
  sessionId: string
  /** The station that drove the step, so a window can ignore its own echo. */
  actor: string
  payload: Record<string, unknown>
}

type Listener = (event: LabBusEvent) => void

class LabBus {
  private listeners = new Set<Listener>()

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Called by the socket for every `lab_*` message. */
  dispatch(message: WsMessage): void {
    const payload = message.payload ?? {}
    const event: LabBusEvent = {
      type: message.type,
      sessionId: String(payload['lab_session_id'] ?? ''),
      actor: String(payload['actor'] ?? ''),
      payload,
    }
    for (const listener of this.listeners) listener(event)
  }
}

export const labBus = new LabBus()

/** True for messages this bus owns rather than the simulation store. */
export const isLabEvent = (type: string): boolean => type.startsWith('lab_')
