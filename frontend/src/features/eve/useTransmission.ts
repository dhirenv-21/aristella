import { createContext, useContext } from 'react'
import type { AttackKey } from '@/types'

export interface TransmissionConfig {
  photonCount: number
  attack: AttackKey
  attackStrength: number
  channelNoise: number
  qberThreshold: number
  sampleFraction: number
  message: string
}

export interface TransmissionValue {
  config: TransmissionConfig
  setConfig: (patch: Partial<TransmissionConfig>) => void
  /**
   * Start a transmission. Pass overrides for values captured in the same event
   * as the launch — a React state update from that event has not landed yet,
   * so relying on `config` alone would send the previous value.
   */
  launch: (overrides?: Partial<TransmissionConfig>) => void
  replay: () => void
  canLaunch: boolean
  running: boolean
}

export const TransmissionContext = createContext<TransmissionValue | null>(null)

export function useTransmission(): TransmissionValue {
  const context = useContext(TransmissionContext)
  if (!context) {
    throw new Error('useTransmission must be used inside <TransmissionProvider>')
  }
  return context
}
