/**
 * ApiLabService — `ILabService` over the FastAPI laboratory endpoints.
 *
 * A thin pass-through by design. All the protocol's rules live in the engine,
 * so there is nothing for this layer to decide; adding validation here would
 * only create a second, weaker copy of the state machine that could disagree
 * with the real one.
 */

import { api } from '@/lib/api'
import type { ILabService } from './ILabService'
import type {
  EveDecision,
  LabCreateOptions,
  LabStepResult,
  LabView,
} from '@/types'

export class ApiLabService implements ILabService {
  create(options: LabCreateOptions): Promise<LabView> {
    return api.lab.create(options)
  }

  read(sessionId: string): Promise<LabView> {
    return api.lab.read(sessionId)
  }

  restart(sessionId: string, keepMessage = true): Promise<LabStepResult> {
    return api.lab.restart(sessionId, keepMessage)
  }

  message(sessionId: string, text: string): Promise<LabStepResult> {
    return api.lab.message(sessionId, text)
  }

  bits(sessionId: string, bits: number[] | null): Promise<LabStepResult> {
    return api.lab.bits(sessionId, bits)
  }

  bases(sessionId: string, bases: number[] | null): Promise<LabStepResult> {
    return api.lab.bases(sessionId, bases)
  }

  encode(sessionId: string): Promise<LabStepResult> {
    return api.lab.encode(sessionId)
  }

  transmit(sessionId: string): Promise<LabStepResult> {
    return api.lab.transmit(sessionId)
  }

  encrypt(sessionId: string): Promise<LabStepResult> {
    return api.lab.encrypt(sessionId)
  }

  eve(sessionId: string, decisions: EveDecision[]): Promise<LabStepResult> {
    return api.lab.eve(sessionId, decisions)
  }

  respond(sessionId: string, accept: boolean): Promise<LabStepResult> {
    return api.lab.respond(sessionId, accept)
  }

  measure(sessionId: string, bases: number[] | null): Promise<LabStepResult> {
    return api.lab.measure(sessionId, bases)
  }

  decrypt(sessionId: string): Promise<LabStepResult> {
    return api.lab.decrypt(sessionId)
  }

  compare(sessionId: string): Promise<LabStepResult> {
    return api.lab.compare(sessionId)
  }

  sample(sessionId: string, fraction: number | null): Promise<LabStepResult> {
    return api.lab.sample(sessionId, fraction)
  }

  amplify(sessionId: string): Promise<LabStepResult> {
    return api.lab.amplify(sessionId)
  }
}
