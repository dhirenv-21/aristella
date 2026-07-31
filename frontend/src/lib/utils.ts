import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}

export const pct = (value: number, digits = 2): string =>
  `${(value * 100).toFixed(digits)}%`

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

/** Linear interpolation, used by the photon animation loop. */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

export const basisSymbol = (basis: number | null | undefined): string =>
  basis === 0 ? '+' : basis === 1 ? '×' : '—'

export const basisName = (basis: number | null | undefined): string =>
  basis === 0 ? 'rectilinear' : basis === 1 ? 'diagonal' : 'unknown'

export function formatTime(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString(undefined, {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export function relativeTime(iso: string): string {
  const delta = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(delta / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  return `${Math.floor(hours / 24)}d ago`
}

/** Short, stable id for client-side list keys. */
let idCounter = 0
export const nextId = (): number => ++idCounter
