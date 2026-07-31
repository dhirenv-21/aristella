/**
 * ApiQKDService — production implementation that delegates to `lib/api.ts`.
 *
 * Every method is a thin pass-through to the existing `api` object. When the
 * FastAPI backend evolves, you update the method bodies here (or in `api.ts`)
 * and nothing upstream changes.
 */

import { api } from '@/lib/api'
import type {
  AttackProfile,
  DecryptResponse,
  Experiment,
  ExperimentDetail,
  LoginResponse,
  Role,
  SessionUser,
  SimulationParams,
  SimulationResponse,
  Stats,
} from '@/types'
import type { ExperimentFilter, IQKDService } from './IQKDService'

export class ApiQKDService implements IQKDService {
  async login(role: Role, callsign: string): Promise<LoginResponse> {
    return api.login(role, callsign)
  }

  async me(): Promise<SessionUser> {
    return api.me()
  }

  async getAttacks(): Promise<AttackProfile[]> {
    return api.attacks()
  }

  async runSimulation(params: SimulationParams): Promise<SimulationResponse> {
    return api.runSimulation(params as unknown as Record<string, unknown>)
  }

  async getSession(sessionId: string): Promise<SimulationResponse> {
    return api.getSession(sessionId)
  }

  async decrypt(sessionId: string): Promise<DecryptResponse> {
    return api.decrypt(sessionId)
  }

  async listExperiments(filter?: ExperimentFilter): Promise<Experiment[]> {
    return api.experiments(filter)
  }

  async getExperiment(sessionId: string): Promise<ExperimentDetail> {
    return api.experiment(sessionId)
  }

  async deleteExperiment(sessionId: string): Promise<void> {
    return api.deleteExperiment(sessionId)
  }

  async getStats(): Promise<Stats> {
    return api.stats()
  }

  async downloadReport(sessionId: string, format: 'pdf' | 'csv' | 'pdf-enhanced'): Promise<void> {
    return api.downloadReport(sessionId, format)
  }

  async fullAnalysis(sessionId?: string, summary?: Record<string, unknown>) {
    return api.fullAnalysis(sessionId, summary)
  }

  async runBenchmark(photonCounts?: number[]) {
    return api.runBenchmark(photonCounts)
  }

  async getResearchDashboard(limit?: number) {
    return api.getResearchDashboard(limit)
  }

  async getNoiseModels() {
    return api.getNoiseModels()
  }

  async simulateNoise(sessionId: string, model: string, probability: number) {
    return api.simulateNoise(sessionId, model, probability)
  }

  async health(): Promise<{ status: string; version: string }> {
    return api.health()
  }
}

