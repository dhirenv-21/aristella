import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useSocket } from '@/store/SocketContext'
import { useSettings } from '@/store/SettingsContext'
import { useAuth } from '@/store/AuthContext'
import { useSim, selectStatus } from '@/store/useSimulation'
import {
  TransmissionContext,
  type TransmissionConfig,
  type TransmissionValue,
} from './useTransmission'
import { metaFromKey, isNoAttack } from './attackMeta'
import { useAttacks } from '@/store/useAttacks'

/**
 * Holds the pending transmission configuration shared by Mission Control, the
 * Comms console and the Eve Attack Center, so arming an attack in one view is
 * reflected everywhere else.
 */
export function TransmissionProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings()
  const { start, setSpeed } = useSocket()
  const { can } = useAuth()
  const status = useSim(selectStatus)
  const lastSeed = useRef<number | null>(null)
  const lastOverrides = useRef<Partial<TransmissionConfig> | null>(null)

  const [config, setConfigState] = useState<TransmissionConfig>({
    photonCount: settings.defaultPhotonCount,
    attack: 'none',
    attackStrength: 0.4,
    channelNoise: settings.defaultNoise,
    qberThreshold: settings.defaultThreshold,
    sampleFraction: 0.25,
    message: '',
  })

  const setConfig = useCallback((patch: Partial<TransmissionConfig>) => {
    setConfigState((prev) => ({ ...prev, ...patch }))
  }, [])

  const send = useCallback(
    (seed: number | null, overrides?: Partial<TransmissionConfig>) => {
      const merged = { ...config, ...overrides }
      const profile = useAttacks.getState().getAttack(merged.attack)
      const meta = metaFromKey(merged.attack)
      const strength =
        isNoAttack(merged.attack) ? 0 : meta.tunable ? merged.attackStrength : 1

      const ok = start({
        photon_count: merged.photonCount,
        attack: merged.attack,
        attack_strength: strength,
        channel_noise: merged.channelNoise,
        qber_threshold: merged.qberThreshold,
        sample_fraction: merged.sampleFraction,
        message: merged.message.trim() || null,
        ...(seed !== null ? { seed } : {}),
      })

      if (ok) {
        // The bench paces playback server-side, so the configured default has
        // to be pushed with every run rather than only when the slider moves.
        setSpeed(settings.animationSpeed)
        toast.info(
          isNoAttack(merged.attack)
            ? 'Transmission started — channel clear'
            : `Transmission started — ${profile.label} armed`,
          {
            description: `${merged.photonCount} photons · ${(merged.channelNoise * 100).toFixed(1)}% channel noise`,
          },
        )
      }
      return ok
    },
    [config, start, setSpeed, settings.animationSpeed],
  )

  const launch = useCallback(
    (overrides?: Partial<TransmissionConfig>) => {
      const seed = Math.floor(Math.random() * 1_000_000)
      lastSeed.current = seed
      lastOverrides.current = overrides ?? null
      send(seed, overrides)
    },
    [send],
  )

  // Replay reuses the same seed *and* the same overrides, so it reproduces the
  // run photon-for-photon rather than a subtly different one.
  const replay = useCallback(() => {
    send(lastSeed.current, lastOverrides.current ?? undefined)
  }, [send])

  const value = useMemo<TransmissionValue>(
    () => ({
      config,
      setConfig,
      launch,
      replay,
      // Alice launches a transmission normally; Eve is also allowed to run one
      // from the Attack Lab so arming a strategy there isn't a dead end.
      canLaunch: can('simulate') || can('attack'),
      running: status === 'running' || status === 'paused',
    }),
    [config, setConfig, launch, replay, can, status],
  )

  return (
    <TransmissionContext.Provider value={value}>{children}</TransmissionContext.Provider>
  )
}
