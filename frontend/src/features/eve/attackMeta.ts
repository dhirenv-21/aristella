import {
  Blend,
  CircleSlash2,
  Scissors,
  Split,
  UserRoundSearch,
  Waves,
  Eye,
  ShieldAlert,
  Clock,
  Activity,
  Cpu,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type { AttackProfile } from '@/types'
import { useAttacks } from '@/store/useAttacks'
import { FALLBACK_ATTACK_PROFILES } from './attackFallback'

export interface AttackMeta {
  key: string
  label: string
  tagline: string
  icon: LucideIcon
  tunable: boolean
  strengthLabel: string
  predictQber: (strength: number, noise: number) => number
  detectedBy: string
  signature: string
  countermeasure: string
  tone: 'nominal' | 'critical' | 'elevated' | 'quantum'
}

const ICON_MAP: Record<string, LucideIcon> = {
  no_eve: CircleSlash2,
  none: CircleSlash2,
  intercept_resend: Scissors,
  fractional: Split,
  fractional_intercept: Split,
  beam_splitting: Blend,
  photon_number_splitting: Zap,
  pns: Zap,
  noise_injection: Waves,
  man_in_the_middle: UserRoundSearch,
  mitm: UserRoundSearch,
  detector_blinding: ShieldAlert,
  time_shift: Clock,
  adaptive_eve: Activity,
  breidbart: Cpu,
  ancilla_entangle: Eye,
}

/** Offline / pre-fetch fallback — mirrors the backend registry shape. */
export { FALLBACK_ATTACK_PROFILES } from './attackFallback'

const SHORT_LABELS: Record<string, string> = {
  no_eve: 'None',
  none: 'None',
  intercept_resend: 'I-R',
  fractional: 'Frac',
  fractional_intercept: 'Frac',
  beam_splitting: 'Beam',
  photon_number_splitting: 'PNS',
  pns: 'PNS',
  noise_injection: 'Noise',
  man_in_the_middle: 'MITM',
  mitm: 'MITM',
  detector_blinding: 'Blind',
  time_shift: 'Time',
  adaptive_eve: 'Adapt',
  breidbart: 'Breid',
  ancilla_entangle: 'Anc',
}

export function isNoAttack(key: string): boolean {
  return key === 'none' || key === 'no_eve'
}

export function attackShortLabel(key: string, label?: string): string {
  return SHORT_LABELS[key] ?? label?.split(/\s+/).map((w) => w[0]).join('').slice(0, 4) ?? key
}

export function profileToMeta(p: AttackProfile): AttackMeta {
  const id = p.id || p.key
  const IconComponent = ICON_MAP[p.key] || ICON_MAP[id] || ShieldAlert
  const expectedQber = p.expected_qber ?? 0

  return {
    key: p.key || id,
    label: p.label,
    tagline: p.summary,
    icon: IconComponent,
    tunable: p.tunable ?? p.needs_fraction ?? false,
    strengthLabel: p.strength_label || (p.tunable ? 'Attack strength' : ''),
    predictQber: (strength: number, noise: number) => {
      if (expectedQber === 0) return noise
      if (p.tunable) return expectedQber * strength + noise * 0.5
      return expectedQber + noise * 0.5
    },
    detectedBy: p.breaks_authentication ? 'Classical channel authentication' : 'QBER estimation',
    signature: p.summary,
    countermeasure: p.breaks_authentication
      ? 'Wegman-Carter classical authentication check.'
      : 'QBER threshold verification and Privacy Amplification.',
    tone:
      p.tone ||
      (p.expected_qber > 0.15 ? 'critical' : p.expected_qber > 0 ? 'elevated' : 'nominal'),
  }
}

export function metaFromKey(key: string): AttackMeta {
  const profile = useAttacks.getState().getAttack(key)
  return profileToMeta(profile)
}

/** Reactive catalogue — prefers API data, falls back to registry-shaped defaults. */
export function useAttackCatalogue(): AttackProfile[] {
  const attacks = useAttacks((s) => s.attacks)
  const loaded = useAttacks((s) => s.loaded)
  return loaded && attacks.length > 0 ? attacks : FALLBACK_ATTACK_PROFILES
}

/** Ordered attack keys for selectors. */
export function useAttackOrder(): string[] {
  return useAttackCatalogue().map((p) => p.key)
}

/** Resolve rich UI metadata for a single attack key or alias. */
export function useAttackMeta(key: string): AttackMeta {
  const getAttack = useAttacks((s) => s.getAttack)
  return profileToMeta(getAttack(key))
}

export function isInvisibleToQber(key: string): boolean {
  const profile = useAttacks.getState().getAttack(key)
  const id = profile.id || profile.key
  return (
    profile.breaks_authentication ||
    id === 'beam_splitting' ||
    id === 'photon_number_splitting'
  )
}
