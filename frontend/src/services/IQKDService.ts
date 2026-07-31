/**
 * IQKDService — the single contract for all backend interactions.
 *
 * Every HTTP call the application makes flows through an implementation of this
 * interface. React components and hooks never import `axios`, `fetch`, or `api`
 * directly; they call these methods via the service registry.
 *
 * Two implementations exist:
 *  - `MockQKDService`  — deterministic, in-memory, no network.
 *  - `ApiQKDService`   — thin wrapper over the existing `lib/api.ts` endpoints.
 *
 * When the FastAPI backend is ready, you replace `MockQKDService` with
 * `ApiQKDService` (or a new implementation) and nothing else changes.
 */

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

/* -------------------------------------------------------------------------- */
/*  Filter type for experiment listing                                        */
/* -------------------------------------------------------------------------- */

export interface ExperimentFilter {
  limit?: number
  attack?: string
  secure?: boolean
}

/* -------------------------------------------------------------------------- */
/*  Interface                                                                 */
/* -------------------------------------------------------------------------- */

export interface IQKDService {
  /* --- Auth --------------------------------------------------------------- */

  /** Authenticate as a given role and return token + user info. */
  login(role: Role, callsign: string): Promise<LoginResponse>

  /** Validate the current token and return the authenticated user. */
  me(): Promise<SessionUser>

  /* --- Simulation --------------------------------------------------------- */

  /** List available attack profiles. */
  getAttacks(): Promise<AttackProfile[]>

  /** Run a BB84 simulation with the given parameters. */
  runSimulation(params: SimulationParams): Promise<SimulationResponse>

  /** Retrieve a previously-run simulation by session ID. */
  getSession(sessionId: string): Promise<SimulationResponse>

  /** Attempt to decrypt the OTP message for the given session. */
  decrypt(sessionId: string): Promise<DecryptResponse>

  /* --- Experiment history ------------------------------------------------- */

  /** List past experiments, optionally filtered. */
  listExperiments(filter?: ExperimentFilter): Promise<Experiment[]>

  /** Fetch full detail (photons, events) for a single experiment. */
  getExperiment(sessionId: string): Promise<ExperimentDetail>

  /** Permanently remove an experiment record. */
  deleteExperiment(sessionId: string): Promise<void>

  /** Aggregate statistics across all experiments. */
  getStats(): Promise<Stats>

  /* --- Reports ------------------------------------------------------------ */

  /** Download a session report in the given format. */
  downloadReport(sessionId: string, format: 'pdf' | 'csv' | 'pdf-enhanced'): Promise<void>

  /* --- Research Engines (Hackathon Upgrade) -------------------------------- */

  /** Run full analysis (optimization + classification + AI advisor) for a session. */
  fullAnalysis(sessionId?: string, summary?: Record<string, unknown>): Promise<import('@/types').FullAnalysisResult>

  /** Run the performance benchmark suite. */
  runBenchmark(photonCounts?: number[]): Promise<import('@/types').BenchmarkSuite>

  /** Fetch all research dashboard chart data in one call. */
  getResearchDashboard(limit?: number): Promise<import('@/types').ResearchDashboardData>

  /** List available quantum noise models. */
  getNoiseModels(): Promise<import('@/types').NoiseModelDescriptor[]>

  /** Simulate noise impact on a session. */
  simulateNoise(sessionId: string, model: string, probability: number): Promise<import('@/types').NoiseSimulationResult>

  /* --- Health ------------------------------------------------------------- */

  /** Lightweight liveness probe. */
  health(): Promise<{ status: string; version: string }>
}

