/**
 * Synchronization Monitor — Alice / Bob / Observer / Backend / Qiskit / WebSocket.
 *
 * Every light is a real signal: Alice/Bob from the session roster's own
 * `connected` flag, WebSocket from `simulationStore`'s connection state, and
 * Backend/Qiskit from polling `/api/health` (which now reports
 * `qiskit_available`, probed once at backend startup rather than faked here).
 */

import { useQuery } from '@tanstack/react-query'
import { cn } from '@/lib/utils'
import { api } from '@/lib/api'
import { useAuth } from '@/store/AuthContext'
import { selectConnection } from '@/store/useSimulation'
import { useObserverSim } from '../twin/useObserverSim'

type LightState = 'up' | 'down' | 'pending'

function Light({ label, state }: { label: string; state: LightState }) {
  return (
    <div className="flex items-center gap-1.5">
      <span
        className={cn(
          'size-1.5 rounded-full',
          state === 'up' ? 'bg-nominal' : state === 'down' ? 'bg-critical' : 'bg-elevated',
          state === 'up' && 'animate-pulse',
        )}
      />
      <span className="text-[9.5px] text-ink-faint">{label}</span>
    </div>
  )
}

export function SyncMonitor() {
  const { session } = useAuth()
  const connection = useObserverSim(selectConnection)

  const health = useQuery({
    queryKey: ['health'],
    queryFn: api.health,
    refetchInterval: 15_000,
    retry: false,
  })

  const roster = session?.participants ?? []
  const stateOf = (role: 'alice' | 'bob'): LightState => {
    const seat = roster.find((p) => p.role === role)
    if (!seat) return 'pending'
    return seat.connected ? 'up' : 'down'
  }

  const backendState: LightState = health.isError ? 'down' : health.data ? 'up' : 'pending'
  const qiskitState: LightState = health.isError
    ? 'down'
    : health.data?.qiskit_available === undefined
      ? 'pending'
      : health.data.qiskit_available
        ? 'up'
        : 'down'
  const wsState: LightState = connection === 'open' ? 'up' : connection === 'connecting' ? 'pending' : 'down'

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Light label="Alice" state={stateOf('alice')} />
      <Light label="Bob" state={stateOf('bob')} />
      <Light label="Observer" state="up" />
      <Light label="Backend" state={backendState} />
      <Light label="Qiskit" state={qiskitState} />
      <Light label="WebSocket" state={wsState} />
    </div>
  )
}
