/**
 * Barrel re-exports for the service layer.
 *
 * Consumers import from `@/services` rather than reaching into individual files:
 *
 * ```ts
 * import { useServices, type IQKDService, type ServiceEvent } from '@/services'
 * ```
 */

/* --- Interfaces ----------------------------------------------------------- */
export type { IQKDService, ExperimentFilter } from './IQKDService'
export type { ILabService } from './ILabService'
export type { ISocket, SocketMessageHandler, SocketStateHandler } from './ISocket'

/* --- Event types ---------------------------------------------------------- */
export type {
  ServiceEvent,
  ServiceEventType,
  ServiceEventListener,
  SessionCreatedEvent,
  BitsGeneratedEvent,
  BasisGeneratedEvent,
  PhotonSentEvent,
  QberUpdatedEvent,
  AttackStartedEvent,
  SimulationCompletedEvent,
} from './events'
export { makeBaseEvent, resetEventSeq } from './events'

/* --- Implementations ------------------------------------------------------ */
export { MockQKDService } from './MockQKDService'
export { ApiQKDService } from './ApiQKDService'
export { ApiLabService } from './ApiLabService'
export { MockSocket } from './MockSocket'

/* --- Session management --------------------------------------------------- */
export { SessionManager, type SessionInfo } from './SessionManager'

/* --- Registry & Provider -------------------------------------------------- */
export type { ServiceRegistry } from './registry'
export { createServices } from './registry'
export { ServiceProvider, useServices } from './ServiceProvider'
