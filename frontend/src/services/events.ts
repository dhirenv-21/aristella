/**
 * Service-layer event types.
 *
 * These are the **canonical** events that flow between the service layer and the
 * UI/store. They decouple React components from any wire protocol (WebSocket
 * frames, HTTP polling, etc.) and make it trivial to swap a mock service for a
 * real FastAPI backend.
 *
 * Each event is a member of a discriminated union keyed on `type`.
 */

import type { AttackKey, SimulationSummary } from '@/types'

/* -------------------------------------------------------------------------- */
/*  Base                                                                      */
/* -------------------------------------------------------------------------- */

interface BaseEvent {
  /** Monotonically increasing sequence number. */
  seq: number
  /** ISO-8601 timestamp of when the event was created. */
  timestamp: string
  /** The session this event belongs to. */
  sessionId: string
}

/* -------------------------------------------------------------------------- */
/*  Event variants                                                            */
/* -------------------------------------------------------------------------- */

export interface SessionCreatedEvent extends BaseEvent {
  type: 'session_created'
  role: string
  params: Record<string, unknown>
}

export interface BitsGeneratedEvent extends BaseEvent {
  type: 'bits_generated'
  bits: number[]
  owner: 'alice' | 'bob'
}

export interface BasisGeneratedEvent extends BaseEvent {
  type: 'basis_generated'
  bases: number[]
  owner: 'alice' | 'bob'
}

export interface PhotonSentEvent extends BaseEvent {
  type: 'photon_sent'
  index: number
  bit: number
  basis: number
  state: string
}

export interface QberUpdatedEvent extends BaseEvent {
  type: 'qber_updated'
  qber: number
  threshold: number
  sampleSize: number
  errors: number
  isFinal: boolean
}

export interface AttackStartedEvent extends BaseEvent {
  type: 'attack_started'
  strategy: AttackKey
  label: string
  strength: number
  summary: string
}

export interface SimulationCompletedEvent extends BaseEvent {
  type: 'simulation_completed'
  summary: SimulationSummary
}

/* -------------------------------------------------------------------------- */
/*  Union                                                                     */
/* -------------------------------------------------------------------------- */

export type ServiceEvent =
  | SessionCreatedEvent
  | BitsGeneratedEvent
  | BasisGeneratedEvent
  | PhotonSentEvent
  | QberUpdatedEvent
  | AttackStartedEvent
  | SimulationCompletedEvent

/** All possible event type strings, useful for exhaustiveness checks. */
export type ServiceEventType = ServiceEvent['type']

/* -------------------------------------------------------------------------- */
/*  Listener                                                                  */
/* -------------------------------------------------------------------------- */

export type ServiceEventListener = (event: ServiceEvent) => void

/* -------------------------------------------------------------------------- */
/*  Factory helper                                                            */
/* -------------------------------------------------------------------------- */

let _seq = 0

/** Create a base event payload. Callers spread this into a concrete variant. */
export function makeBaseEvent(sessionId: string): BaseEvent {
  return {
    seq: ++_seq,
    timestamp: new Date().toISOString(),
    sessionId,
  }
}

/** Reset the sequence counter (useful for tests). */
export function resetEventSeq(): void {
  _seq = 0
}
