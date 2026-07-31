/**
 * ILabService — the contract for hand-driven BB84.
 *
 * `IQKDService.runSimulation` takes parameters and returns a finished protocol.
 * This interface does the opposite: it holds a session open and exposes one
 * method per step, so the operator walks the protocol forward themselves.
 *
 * Two rules the implementations must preserve:
 *
 *  - **Every method may be refused.** The engine owns the ordering, so calling
 *    `encode()` before `bases()` throws rather than silently succeeding. UI code
 *    is free to hide unavailable controls, but must never assume its own idea of
 *    the current stage is authoritative.
 *  - **The returned view is already redacted.** What comes back is what the
 *    calling station is entitled to see, not the full session with a flag on it.
 *    There is no client-side filtering to forget to apply.
 *
 * `null` in place of a bit or basis list means "generate them" — the difference
 * between Automatic and Laboratory mode is exactly this argument.
 */

import type {
  EveDecision,
  LabCreateOptions,
  LabStepResult,
  LabView,
} from '@/types'

export interface ILabService {
  /* --- session ------------------------------------------------------------ */

  /** Open a laboratory session. Alice only. */
  create(options: LabCreateOptions): Promise<LabView>

  /** Re-read the session as the current station is entitled to see it. */
  read(sessionId: string): Promise<LabView>

  /** Discard the run and go again, optionally keeping the staged message. */
  restart(sessionId: string, keepMessage?: boolean): Promise<LabStepResult>

  /* --- Alice's steps ------------------------------------------------------ */

  /** Stage the plaintext. Nothing else may happen before this. */
  message(sessionId: string, text: string): Promise<LabStepResult>

  /** Alice's raw bits — `null` to generate them. */
  bits(sessionId: string, bits: number[] | null): Promise<LabStepResult>

  /** A polarisation basis per photon: 0 = `+`, 1 = `×`. `null` to generate. */
  bases(sessionId: string, bases: number[] | null): Promise<LabStepResult>

  /** Collapse each (bit, basis) pair into one of the four BB84 states. */
  encode(sessionId: string): Promise<LabStepResult>

  /** Launch the queue into the fibre. */
  transmit(sessionId: string): Promise<LabStepResult>

  /** Encrypt the staged message under the distilled key. */
  encrypt(sessionId: string): Promise<LabStepResult>

  /* --- Eve's step --------------------------------------------------------- */

  /** One ruling per photon while the channel is stalled mid-flight. */
  eve(sessionId: string, decisions: EveDecision[]): Promise<LabStepResult>

  /* --- Bob's steps -------------------------------------------------------- */

  /** Accept or refuse the incoming transmission. Refusing ends the session. */
  respond(sessionId: string, accept: boolean): Promise<LabStepResult>

  /** Bob's measurement bases — `null` to generate them. */
  measure(sessionId: string, bases: number[] | null): Promise<LabStepResult>

  /** Attempt decryption. The refusal, if any, is decided server-side. */
  decrypt(sessionId: string): Promise<LabStepResult>

  /* --- joint classical steps ---------------------------------------------- */

  /** Announce bases and keep the positions where they agree. */
  compare(sessionId: string): Promise<LabStepResult>

  /** Sacrifice part of the sifted key to measure QBER. */
  sample(sessionId: string, fraction: number | null): Promise<LabStepResult>

  /** Error-correction accounting, then privacy amplification. */
  amplify(sessionId: string): Promise<LabStepResult>
}
