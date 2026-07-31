import { Suspense, lazy, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { PanelSkeleton } from '@/components/ui/feedback'
import { SecurityBar } from '@/components/layout/SecurityBar'
import { AlicePanel } from '@/features/comms/AlicePanel'
import { BobPanel } from '@/features/comms/BobPanel'
import { ChannelPanel } from '@/features/channel/ChannelPanel'
import { EvePanel } from '@/features/eve/EvePanel'
import { useSim, selectStatus } from '@/store/useSimulation'
import { useProtocol, selectStageStatuses } from '@/store/useProtocol'
import type { ProtocolStage } from '@/protocol/types'
import { useAuth } from '@/store/AuthContext'
import { cn } from '@/lib/utils'
import { Shield, ArrowLeft, Check, Circle, Dot } from 'lucide-react'

/**
 * The spectator gets a different screen, not the same screen with the controls
 * greyed out. A console full of buttons somebody can never press is worse than
 * useless in a demonstration — it invites the wrong question. Loaded lazily so
 * the three participant stations never pay for it.
 */
const ObserverCommandCenter = lazy(() => import('@/features/observer/ObserverCommandCenter'))

const PROTOCOL_MILESTONES: { id: ProtocolStage; label: string }[] = [
  { id: 'bits_generated', label: 'Bits' },
  { id: 'basis_generated', label: 'Bases' },
  { id: 'quantum_transmission', label: 'Transmit' },
  { id: 'bob_basis_generated', label: 'Measure' },
  { id: 'sifted_key', label: 'Sift' },
  { id: 'privacy_amplification', label: 'Key' }
]

/**
 * The Communication screen: Alice on the left, Bob on the right, and the
 * quantum channel between them taking every pixel the sides can spare.
 *
 * The channel is the centrepiece of the whole application, so the two stations
 * are fixed-width and give ground first — it is never squeezed to a sliver by a
 * long callsign or a narrow laptop.
 */
export default function CommunicationWorkspace() {
  const [eveCollapsed, setEveCollapsed] = useState(false)
  const status = useSim(selectStatus)
  const stageStatuses = useProtocol(selectStageStatuses)
  const { user } = useAuth()
  const role = user?.role

  if (role === 'observer') {
    return (
      <ErrorBoundary label="The observer command center">
        <Suspense fallback={<PanelSkeleton rows={8} className="h-full" />}>
          <ObserverCommandCenter />
        </Suspense>
      </ErrorBoundary>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex min-h-0 flex-1 gap-3">
        <motion.div
          initial={{ opacity: 0, x: -16 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          className="glass w-[240px] shrink-0 overflow-y-auto rounded-2xl lg:w-[276px]"
        >
          <ErrorBoundary label="Alice">
            <Suspense fallback={<PanelSkeleton rows={6} />}>
              <AlicePanel />
            </Suspense>
          </ErrorBoundary>
        </motion.div>

        {/* Everything Alice hasn't unlocked yet — channel, Eve, Bob — sits behind
            its own overlay. Alice's panel is deliberately outside this wrapper:
            it's the one thing the operator needs untouched and in focus while
            idle, so it must never be blurred or covered. */}
        <div className="relative flex min-w-0 flex-1 gap-3">
          <AnimatePresence>
            {status === 'idle' && role === 'alice' && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-40 flex items-center justify-center bg-void/60 backdrop-blur-sm rounded-2xl pointer-events-none"
              >
                <div className="glass pointer-events-auto flex max-w-lg flex-col items-center gap-4 rounded-2xl border border-ink/10 p-8 text-center">
                  <div className="rounded-full border border-quantum/25 bg-quantum/10 p-3">
                    <Shield className="size-8 text-quantum" />
                  </div>
                  <h2 className="text-xl font-semibold tracking-tight text-ink">
                    Quantum secure communication
                  </h2>
                  <p className="text-[13px] leading-relaxed text-ink-mute">
                    Type a message in Alice's panel to begin BB84 key distribution.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const el = document.getElementById('alice-message-composer')
                      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      el?.focus()
                    }}
                    className="mt-4 flex items-center gap-2 text-quantum-bright transition-opacity hover:opacity-75"
                  >
                    <motion.span
                      animate={{ x: [-5, 5, -5] }}
                      transition={{ repeat: Infinity, duration: 2, ease: 'easeInOut' }}
                      className="flex items-center gap-2"
                    >
                      <ArrowLeft className="size-4" />
                      <span className="text-[12px] font-medium">Alice's panel</span>
                    </motion.span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="glass min-h-0 flex-1 overflow-hidden rounded-2xl"
            >
              <ErrorBoundary label="Quantum channel">
                <ChannelPanel />
              </ErrorBoundary>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="glass shrink-0 overflow-hidden rounded-2xl"
            >
              <ErrorBoundary label="Eve">
                <Suspense fallback={<PanelSkeleton rows={2} />}>
                  <EvePanel
                    collapsed={eveCollapsed}
                    onToggle={() => setEveCollapsed((v) => !v)}
                  />
                </Suspense>
              </ErrorBoundary>
            </motion.div>
          </div>

          <motion.div
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="glass w-[240px] shrink-0 overflow-y-auto rounded-2xl lg:w-[276px]"
          >
            <ErrorBoundary label="Bob">
              <Suspense fallback={<PanelSkeleton rows={6} />}>
                <BobPanel />
              </Suspense>
            </ErrorBoundary>
          </motion.div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-center">
        <div className="glass flex items-center gap-1.5 rounded-full px-4 py-1.5">
          {PROTOCOL_MILESTONES.map((milestone, index) => {
            const status = stageStatuses[milestone.id] ?? 'locked'
            const completed = status === 'completed'
            const active = status === 'active'
            return (
              <div key={milestone.id} className="flex items-center gap-1.5">
                {index > 0 && (
                  <span
                    className={cn(
                      'h-px w-3',
                      completed ? 'bg-nominal/50' : active ? 'bg-quantum/50' : 'bg-ink/10',
                    )}
                  />
                )}
                <span
                  className={cn(
                    'flex items-center gap-1 text-[11px] font-medium',
                    active
                      ? 'text-quantum-bright'
                      : completed
                        ? 'text-nominal'
                        : 'text-ink-faint',
                  )}
                >
                  {completed ? (
                    <Check className="size-3" />
                  ) : active ? (
                    <Dot className="size-3" />
                  ) : (
                    <Circle className="size-3 opacity-50" />
                  )}
                  {milestone.label}
                </span>
              </div>
            )
          })}
          <span className="sr-only">
            Protocol progress:{' '}
            {PROTOCOL_MILESTONES.filter((m) => stageStatuses[m.id] === 'completed').length} of{' '}
            {PROTOCOL_MILESTONES.length} milestones complete
          </span>
        </div>
      </div>

      <div className="glass shrink-0 overflow-hidden rounded-2xl">
        <SecurityBar />
      </div>
    </div>
  )
}
