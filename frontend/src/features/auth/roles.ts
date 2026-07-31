import { Crosshair, Eye, Radio, Waypoints, type LucideIcon } from 'lucide-react'
import type { Permission, Role } from '@/types'

export interface RoleDefinition {
  role: Role
  name: string
  /** What this participant is, in one word. */
  title: string
  blurb: string
  clearance: string
  icon: LucideIcon
  /** Tailwind class fragments so each participant keeps a consistent identity. */
  accent: {
    text: string
    border: string
    bg: string
    ring: string
    glow: string
  }
  /** The protocol steps this participant may drive. */
  capabilities: string[]
}

/**
 * The four participants, in protocol order.
 *
 * These are not permission tiers — nobody outranks anybody. They are the four
 * positions BB84 defines, and each one is missing capabilities the others have.
 * Alice can prepare photons but never open the message; Bob can open it but
 * never prepare. The backend enforces exactly this split, so the asymmetry is
 * real rather than a UI convention.
 */
export const ROLES: RoleDefinition[] = [
  {
    role: 'alice',
    name: 'Alice',
    title: 'Sender',
    blurb: 'Creates the secret key and initiates secure communication.',
    clearance: 'QSC-1',
    icon: Radio,
    accent: {
      text: 'text-alice',
      border: 'border-alice/45',
      bg: 'bg-alice/10',
      ring: 'ring-alice/40',
      glow: 'shadow-[0_0_24px_-12px_rgba(59,130,246,0.45)]',
    },
    capabilities: ['Compose & encode', 'Transmit photons', 'Reveal the sample'],
  },
  {
    role: 'bob',
    name: 'Bob',
    title: 'Receiver',
    blurb: 'Measures photons and reconstructs the shared key.',
    clearance: 'QSC-1',
    icon: Waypoints,
    accent: {
      text: 'text-bob',
      border: 'border-bob/45',
      bg: 'bg-bob/10',
      ring: 'ring-bob/40',
      glow: 'shadow-[0_0_24px_-12px_rgba(16,185,129,0.45)]',
    },
    capabilities: ['Choose bases & measure', 'Sift the key', 'Decrypt the message'],
  },
  {
    role: 'eve',
    name: 'Eve',
    title: 'Attacker',
    blurb: 'Attempts to intercept photons and compromise security.',
    clearance: 'QSC-2',
    icon: Crosshair,
    accent: {
      text: 'text-eve',
      border: 'border-eve/45',
      bg: 'bg-eve/10',
      ring: 'ring-eve/40',
      glow: 'shadow-[0_0_24px_-12px_rgba(239,68,68,0.45)]',
    },
    capabilities: ['Tap the fibre', 'Measure & resend', 'Watch QBER betray her'],
  },
  {
    role: 'observer',
    name: 'Observer',
    title: 'Viewer',
    blurb: 'Monitors the protocol and replay in real time.',
    clearance: 'QSC-3',
    icon: Eye,
    accent: {
      text: 'text-entangle',
      border: 'border-entangle/45',
      bg: 'bg-entangle/10',
      ring: 'ring-entangle/40',
      glow: 'shadow-[0_0_24px_-12px_rgba(139,92,246,0.45)]',
    },
    capabilities: ['See every hand at once', 'Replay any session', 'Export reports'],
  },
]

export const roleFor = (role: Role): RoleDefinition =>
  ROLES.find((r) => r.role === role) ?? (ROLES[0] as RoleDefinition)

/**
 * Which protocol step each station owns, keyed by the capability the backend
 * checks. Used to explain a refusal rather than merely hiding the control.
 */
export const STEP_OWNER: Record<Permission, Role | null> = {
  compose: 'alice',
  transmit: 'alice',
  simulate: 'alice',
  configure: 'alice',
  measure: 'bob',
  decrypt: 'bob',
  intercept: 'eve',
  attack: null, // Alice arms scenarios for a demo; Eve runs them for real.
  reconcile: null, // A conversation between the endpoints, not one station's step.
  read: null,
  report: null,
}
