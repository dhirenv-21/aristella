/**
 * LabContext — the laboratory session, shared across every panel.
 *
 * One rule holds this together: **the server owns the protocol state**. Every
 * action here posts a step and replaces the whole view with whatever comes
 * back. Nothing is optimistically applied and nothing is derived locally, so
 * the interface cannot drift into believing the protocol is somewhere it isn't.
 *
 * The other half of the job is keeping four browser windows agreed. Each step
 * broadcasts, and any window that sees an event for its session from a *different*
 * station re-reads — arriving at its own redacted view rather than a copy of the
 * actor's. That is why Bob's window updates when Alice transmits without ever
 * learning what she sent.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { toast } from 'sonner'
import { useServices } from '@/services'
import { useAuth } from '@/store/AuthContext'
import { ApiError } from '@/lib/api'
import { labBus } from './labBus'
import type { EveDecision, LabCreateOptions, LabStepResult, LabView } from '@/types'

/** Which step is currently in flight, for per-button spinners. */
export type LabStep =
  | 'create'
  | 'message'
  | 'bits'
  | 'bases'
  | 'encode'
  | 'transmit'
  | 'eve'
  | 'respond'
  | 'measure'
  | 'compare'
  | 'sample'
  | 'amplify'
  | 'encrypt'
  | 'decrypt'
  | 'restart'

interface LabValue {
  view: LabView | null
  /** The step currently awaiting the server, if any. */
  busy: LabStep | null
  /** The most recent refusal, cleared when the next step succeeds. */
  refusal: string | null

  create: (options?: LabCreateOptions) => Promise<void>
  join: (sessionId: string) => Promise<void>
  leave: () => void

  message: (text: string) => Promise<void>
  bits: (bits: number[] | null) => Promise<void>
  bases: (bases: number[] | null) => Promise<void>
  encode: () => Promise<void>
  transmit: () => Promise<void>
  eve: (decisions: EveDecision[]) => Promise<void>
  respond: (accept: boolean) => Promise<void>
  measure: (bases: number[] | null) => Promise<void>
  compare: () => Promise<void>
  sample: (fraction: number | null) => Promise<void>
  amplify: () => Promise<void>
  encrypt: () => Promise<void>
  decrypt: () => Promise<void>
  restart: (keepMessage?: boolean) => Promise<void>
}

const LabContext = createContext<LabValue | null>(null)

/**
 * Survives a page reload so a refreshed window rejoins its laboratory.
 *
 * Per-tab like the auth token: each window tracks the session it joined, so
 * closing Eve's window cannot detach Alice's.
 */
const SESSION_KEY = 'quantumsolve.lab.session'

const remember = (id: string | null): void => {
  try {
    if (id) window.sessionStorage.setItem(SESSION_KEY, id)
    else window.sessionStorage.removeItem(SESSION_KEY)
  } catch {
    /* private mode — the session simply will not survive a reload */
  }
}

const recall = (): string | null => {
  try {
    return window.sessionStorage.getItem(SESSION_KEY)
  } catch {
    return null
  }
}

export function LabProvider({ children }: { children: ReactNode }) {
  const { lab } = useServices()
  const { user, session } = useAuth()
  const [view, setView] = useState<LabView | null>(null)
  const [busy, setBusy] = useState<LabStep | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)

  // Read inside callbacks and socket handlers without making every one of them
  // depend on the current view.
  const sessionRef = useRef<string | null>(null)
  sessionRef.current = view?.session_id ?? null
  const role = user?.role ?? 'observer'

  const apply = useCallback((next: LabView) => {
    setView(next)
    setRefusal(null)
    remember(next.session_id)
  }, [])

  /**
   * Run one step. A refusal is expected traffic — the engine says no when a
   * step is out of order — so it is surfaced and held, not thrown onward.
   */
  const step = useCallback(
    async (name: LabStep, run: () => Promise<LabStepResult | LabView>) => {
      setBusy(name)
      try {
        const result = await run()
        apply('view' in result ? result.view : result)
      } catch (error) {
        const message =
          error instanceof ApiError
            ? error.message
            : error instanceof Error
              ? error.message
              : 'The laboratory did not respond.'
        setRefusal(message)
        toast.error('Step refused', { description: message })
        // A refusal usually means this window's picture is stale; re-read so the
        // controls match what the protocol will actually accept next.
        const id = sessionRef.current
        if (id) {
          try {
            setView(await lab.read(id))
          } catch {
            /* the read failed too — leave the refusal on screen */
          }
        }
      } finally {
        setBusy(null)
      }
    },
    [apply, lab],
  )

  /* --- joining ------------------------------------------------------------ */

  const join = useCallback(
    async (sessionId: string) => {
      setBusy('create')
      try {
        apply(await lab.read(sessionId))
      } catch {
        // A stale identifier from localStorage is not worth a toast on boot.
        remember(null)
      } finally {
        setBusy(null)
      }
    },
    [apply, lab],
  )

  const leave = useCallback(() => {
    setView(null)
    setRefusal(null)
    remember(null)
  }, [])

  // Rejoin whatever session this browser was last attached to.
  useEffect(() => {
    const stored = recall()
    if (stored && !sessionRef.current) void join(stored)
    // Deliberately once, on mount: later joins are driven by the socket.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * Adopt the bench this window's session already has open.
   *
   * The socket announcement only reaches windows that were listening when Alice
   * opened the laboratory — which is exactly the wrong set of windows, because
   * the other stations normally arrive afterwards. The roster records the
   * laboratory the session is running, so a console that joins late can pick it
   * up from there instead of waiting for an event that has already been and gone.
   */
  const benchId = user?.session_id ? (session?.lab_session_id ?? null) : null
  useEffect(() => {
    if (benchId && !sessionRef.current) void join(benchId)
  }, [benchId, join])

  /* --- staying in step with the other windows ----------------------------- */

  useEffect(
    () =>
      labBus.subscribe((event) => {
        if (!event.sessionId) return

        // Alice opened a laboratory and this window is not in one yet: adopt it,
        // which is what makes Bob's console light up without anyone typing an id.
        if (event.type === 'lab_session_created' && !sessionRef.current) {
          void join(event.sessionId)
          return
        }

        if (event.sessionId !== sessionRef.current) return
        // Our own step already returned the authoritative view.
        if (event.actor === role) return

        void lab
          .read(event.sessionId)
          .then(setView)
          .catch(() => {
            /* transient — the next event will re-read */
          })
      }),
    [join, lab, role],
  )

  /* --- the steps ---------------------------------------------------------- */

  const needSession = useCallback((): string => {
    const id = sessionRef.current
    if (!id) throw new Error('No laboratory session is open.')
    return id
  }, [])

  const value = useMemo<LabValue>(
    () => ({
      view,
      busy,
      refusal,

      create: (options = {}) => step('create', () => lab.create(options)),
      join,
      leave,

      message: (text) => step('message', () => lab.message(needSession(), text)),
      bits: (bits) => step('bits', () => lab.bits(needSession(), bits)),
      bases: (bases) => step('bases', () => lab.bases(needSession(), bases)),
      encode: () => step('encode', () => lab.encode(needSession())),
      transmit: () => step('transmit', () => lab.transmit(needSession())),
      eve: (decisions) => step('eve', () => lab.eve(needSession(), decisions)),
      respond: (accept) => step('respond', () => lab.respond(needSession(), accept)),
      measure: (bases) => step('measure', () => lab.measure(needSession(), bases)),
      compare: () => step('compare', () => lab.compare(needSession())),
      sample: (fraction) => step('sample', () => lab.sample(needSession(), fraction)),
      amplify: () => step('amplify', () => lab.amplify(needSession())),
      encrypt: () => step('encrypt', () => lab.encrypt(needSession())),
      decrypt: () => step('decrypt', () => lab.decrypt(needSession())),
      restart: (keepMessage = true) =>
        step('restart', () => lab.restart(needSession(), keepMessage)),
    }),
    [view, busy, refusal, step, lab, join, leave, needSession],
  )

  return <LabContext.Provider value={value}>{children}</LabContext.Provider>
}

export function useLab(): LabValue {
  const context = useContext(LabContext)
  if (!context) throw new Error('useLab must be used inside <LabProvider>')
  return context
}
