import axios, { AxiosError, type AxiosInstance } from 'axios'
import { runtime } from './config'
import type {
  AttackProfile,
  CommsSession,
  DecryptResponse,
  EveDecision,
  SessionJoinResponse,
  SessionMode,
  Experiment,
  ExperimentDetail,
  LabCreateOptions,
  LabStepResult,
  LabView,
  LoginResponse,
  Role,
  SessionUser,
  SimulationResponse,
  Stats,
} from '@/types'

const TOKEN_KEY = 'quantumsolve.token'

/**
 * Per-window identity.
 *
 * `sessionStorage`, not `localStorage`, and the distinction is the entire
 * multi-window demo. Two tabs in one browser share `localStorage`, so signing
 * in as Bob in the second tab would silently reassign the first one — you could
 * never have Alice and Bob open side by side. `sessionStorage` is scoped to the
 * tab, so four windows hold four independent participants in one browser
 * profile, and each still survives a reload.
 */
export const tokenStore = {
  get: (): string | null => {
    try {
      return window.sessionStorage.getItem(TOKEN_KEY)
    } catch {
      return null
    }
  },
  set: (token: string): void => {
    try {
      window.sessionStorage.setItem(TOKEN_KEY, token)
    } catch {
      /* private mode — the station simply will not survive a reload */
    }
  },
  clear: (): void => {
    try {
      window.sessionStorage.removeItem(TOKEN_KEY)
      // A token written by an older build lived in localStorage; clear it too so
      // signing out cannot leave a stale identity behind.
      window.localStorage.removeItem(TOKEN_KEY)
    } catch {
      /* ignore */
    }
  },
}

/** Thrown for every failed call so UI code has one shape to handle. */
export class ApiError extends Error {
  readonly status: number
  readonly detail: unknown

  constructor(message: string, status: number, detail?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

/** A refused protocol step, as the laboratory endpoints report it. */
type StepRefusal = { code: string; message: string }

const isRefusal = (value: unknown): value is StepRefusal =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as StepRefusal).message === 'string' &&
  typeof (value as StepRefusal).code === 'string'

function normaliseError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError<{
      detail?: string | { msg: string }[] | StepRefusal
    }>
    const status = axiosError.response?.status ?? 0
    const detail = axiosError.response?.data?.detail

    if (status === 0) {
      return new ApiError(
        'Cannot reach the Aristella backend. Check the endpoint in Settings.',
        0,
      )
    }
    if (typeof detail === 'string') return new ApiError(detail, status, detail)
    if (Array.isArray(detail)) {
      return new ApiError(detail.map((d) => d.msg).join(', '), status, detail)
    }
    // The laboratory refuses out-of-order steps with a reason worth showing —
    // surfacing "Request failed with status code 409" instead would throw away
    // the one part of the response the operator actually needs.
    if (isRefusal(detail)) return new ApiError(detail.message, status, detail)
    return new ApiError(axiosError.message, status)
  }
  return new ApiError(error instanceof Error ? error.message : 'Unknown error', 0)
}

export const http: AxiosInstance = axios.create({ timeout: 30_000 })

http.interceptors.request.use((config) => {
  config.baseURL = runtime.settings.apiBaseUrl
  const token = tokenStore.get()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

http.interceptors.response.use(
  (response) => response,
  (error) => {
    const apiError = normaliseError(error)
    // An expired or tampered token should drop the operator back to the login
    // gate rather than leaving a half-authenticated console on screen.
    if (apiError.status === 401) {
      tokenStore.clear()
      if (!window.location.pathname.startsWith('/login')) {
        window.location.assign('/login?expired=1')
      }
    }
    return Promise.reject(apiError)
  },
)

/* --- typed endpoints ------------------------------------------------------ */

export const api = {
  health: async () =>
    (
      await http.get<{
        status: string
        version: string
        database?: string
        uptime?: string
        qiskit?: string
        qiskit_available?: boolean
      }>('/api/health')
    ).data,

  login: async (role: Role, callsign: string) =>
    (await http.post<LoginResponse>('/api/auth/login', { role, callsign })).data,

  me: async () => (await http.get<SessionUser>('/api/auth/me')).data,

  /**
   * Communication sessions. Signing in and taking a seat are one act: the token
   * that comes back names both the role and the bench.
   */
  session: {
    create: async (role: Role, displayName: string, mode: SessionMode) =>
      (
        await http.post<SessionJoinResponse>('/api/session/create', {
          role,
          display_name: displayName,
          mode,
        })
      ).data,

    join: async (sessionId: string, role: Role, displayName: string, takeover = false) =>
      (
        await http.post<SessionJoinResponse>('/api/session/join', {
          session_id: sessionId,
          role,
          display_name: displayName,
          takeover,
        })
      ).data,

    /** Look a session up before joining, so taken seats can be greyed out. */
    read: async (sessionId: string) =>
      (await http.get<CommsSession>(`/api/session/${sessionId}`)).data,

    leave: async (sessionId: string) => {
      await http.post(`/api/session/${sessionId}/leave`)
    },
  },

  attacks: async () =>
    (await http.get<AttackProfile[]>('/api/simulation/attacks')).data,

  runSimulation: async (body: Record<string, unknown>) =>
    (await http.post<SimulationResponse>('/api/simulation/run', body)).data,

  getSession: async (sessionId: string) =>
    (await http.get<SimulationResponse>(`/api/simulation/session/${sessionId}`)).data,

  decrypt: async (sessionId: string, useHybridPqc = false) =>
    (
      await http.post<DecryptResponse>('/api/simulation/decrypt', {
        session_id: sessionId,
        use_hybrid_pqc: useHybridPqc,
      })
    ).data,

  /**
   * Laboratory Mode. One call per protocol step; each returns the caller's
   * redacted view of the session plus the events that step produced.
   */
  lab: {
    create: async (options: LabCreateOptions) =>
      (await http.post<LabView>('/api/lab/create', options)).data,

    read: async (sessionId: string) =>
      (await http.get<LabView>(`/api/lab/${sessionId}`)).data,

    message: async (sessionId: string, text: string) =>
      (await http.post<LabStepResult>(`/api/lab/${sessionId}/message`, { text })).data,

    bits: async (sessionId: string, bits: number[] | null) =>
      (
        await http.post<LabStepResult>(`/api/lab/${sessionId}/bits`, {
          mode: bits ? 'manual' : 'auto',
          bits,
        })
      ).data,

    bases: async (sessionId: string, bases: number[] | null) =>
      (
        await http.post<LabStepResult>(`/api/lab/${sessionId}/bases`, {
          mode: bases ? 'manual' : 'auto',
          bases,
        })
      ).data,

    encode: async (sessionId: string) =>
      (await http.post<LabStepResult>(`/api/lab/${sessionId}/encode`)).data,

    transmit: async (sessionId: string) =>
      (await http.post<LabStepResult>(`/api/lab/${sessionId}/transmit`)).data,

    eve: async (sessionId: string, decisions: EveDecision[]) =>
      (await http.post<LabStepResult>(`/api/lab/${sessionId}/eve`, { decisions })).data,

    respond: async (sessionId: string, accept: boolean) =>
      (await http.post<LabStepResult>(`/api/lab/${sessionId}/respond`, { accept })).data,

    measure: async (sessionId: string, bases: number[] | null) =>
      (
        await http.post<LabStepResult>(`/api/lab/${sessionId}/measure`, {
          mode: bases ? 'manual' : 'auto',
          bases,
        })
      ).data,

    compare: async (sessionId: string) =>
      (await http.post<LabStepResult>(`/api/lab/${sessionId}/compare`)).data,

    sample: async (sessionId: string, fraction: number | null) =>
      (await http.post<LabStepResult>(`/api/lab/${sessionId}/sample`, { fraction })).data,

    amplify: async (sessionId: string) =>
      (await http.post<LabStepResult>(`/api/lab/${sessionId}/amplify`)).data,

    encrypt: async (sessionId: string) =>
      (await http.post<LabStepResult>(`/api/lab/${sessionId}/encrypt`)).data,

    decrypt: async (sessionId: string) =>
      (await http.post<LabStepResult>(`/api/lab/${sessionId}/decrypt`)).data,

    restart: async (sessionId: string, keepMessage = true) =>
      (
        await http.post<LabStepResult>(`/api/lab/${sessionId}/restart`, {
          keep_message: keepMessage,
        })
      ).data,
  },

  experiments: async (params?: { limit?: number; attack?: string; secure?: boolean }) =>
    (await http.get<Experiment[]>('/api/experiments', { params })).data,

  experiment: async (sessionId: string) =>
    (await http.get<ExperimentDetail>(`/api/experiments/${sessionId}`)).data,

  stats: async () => (await http.get<Stats>('/api/experiments/stats')).data,

  deleteExperiment: async (sessionId: string) => {
    await http.delete(`/api/experiments/${sessionId}`)
  },

  /**
   * Reports need the auth header, so they are fetched as blobs and handed to
   * the browser rather than opened as a bare URL.
   */
  downloadReport: async (sessionId: string, format: 'pdf' | 'csv' | 'pdf-enhanced') => {
    const response = await http.get(`/api/reports/${sessionId}/${format}`, {
      responseType: 'blob',
    })
    const url = URL.createObjectURL(response.data as Blob)
    const link = document.createElement('a')
    link.href = url
    const ext = format === 'pdf-enhanced' ? 'pdf' : format
    link.download = `quantum-nexus-${sessionId}.${ext}`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  },

  /* --- Research Engines ---------------------------------------------------- */

  fullAnalysis: async (sessionId?: string, summary?: Record<string, unknown>) =>
    (
      await http.post<import('@/types').FullAnalysisResult>('/api/analysis/full', {
        session_id: sessionId,
        summary,
        include_history: true,
      })
    ).data,

  runBenchmark: async (photonCounts?: number[]) =>
    (
      await http.post<import('@/types').BenchmarkSuite>('/api/benchmark/run', {
        photon_counts: photonCounts,
        runs_per_size: 3,
      })
    ).data,

  getResearchDashboard: async (limit = 100) =>
    (
      await http.get<import('@/types').ResearchDashboardData>('/api/research/dashboard', {
        params: { limit },
      })
    ).data,

  getNoiseModels: async () =>
    (await http.get<import('@/types').NoiseModelDescriptor[]>('/api/noise/models')).data,

  simulateNoise: async (sessionId: string, model: string, probability: number) =>
    (
      await http.post<import('@/types').NoiseSimulationResult>('/api/noise/simulate', {
        session_id: sessionId,
        model,
        probability,
      })
    ).data,
}

