/**
 * Region 1 — Session Status / Quantum Twin Health.
 */

import { Eye, Radar } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Eyebrow } from '@/components/ui/panel'
import { useAuth } from '@/store/AuthContext'
import { selectSessionId } from '@/store/useSimulation'
import { useObserverSim } from '../twin/useObserverSim'
import { useObserverStage } from '../twin/useObserverStage'
import { computeTwinHealth } from '../twin/health'
import { getStage } from '@/protocol/stages'
import { TwinHealthGauge } from './TwinHealthGauge'
import { SyncMonitor } from './SyncMonitor'

export function TwinHeaderBar() {
  const { session } = useAuth()
  const sessionId = useObserverSim(selectSessionId)
  const health = useObserverSim(computeTwinHealth)
  const { current } = useObserverStage()
  const participants = session?.participants ?? []

  return (
    <header className="glass flex flex-wrap items-center gap-4 rounded-2xl px-4 py-3">
      <div className="flex items-center gap-2">
        <div className="grid size-8 shrink-0 place-items-center rounded-lg border border-quantum/35 bg-quantum/10 text-quantum">
          <Eye className="size-4" />
        </div>
        <div>
          <p className="text-[13px] font-semibold leading-tight tracking-tight text-ink">
            Observer Command Center
          </p>
          <p className="tabular text-[10px] leading-tight text-ink-faint">
            {sessionId ? `session ${sessionId.slice(0, 12)}` : 'no active session'}
          </p>
        </div>
      </div>

      <span className="hidden h-8 w-px bg-ink/10 sm:block" />

      <div className="flex items-center gap-1.5">
        <Radar className="size-3.5 text-ink-faint" />
        <Badge tone="quantum">{getStage(current).label}</Badge>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {participants.length === 0 ? (
          <span className="text-[11px] text-ink-faint">Nobody has joined yet</span>
        ) : (
          participants.map((p) => (
            <Badge
              key={p.role}
              tone={p.role === 'alice' ? 'alice' : p.role === 'bob' ? 'bob' : p.role === 'eve' ? 'eve' : 'neutral'}
              dot
              pulse={p.connected}
            >
              {p.display_name}
            </Badge>
          ))
        )}
      </div>

      <div className="ml-auto flex items-center gap-4">
        <div className="hidden md:block">
          <Eyebrow className="mb-1">Sync</Eyebrow>
          <SyncMonitor />
        </div>
        <TwinHealthGauge health={health} size={72} />
      </div>
    </header>
  )
}
