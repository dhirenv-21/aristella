import { lazy, Suspense, type PointerEvent as ReactPointerEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  BarChart3,
  CircuitBoard,
  Clock,
  Columns3,
  FileText,
  Filter,
  FlaskConical,
  ListChecks,
  ScrollText,
  UserRoundSearch,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/controls'
import { PanelSkeleton } from '@/components/ui/feedback'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { useSim, selectQberSeries, selectThreshold } from '@/store/useSimulation'
import { cn } from '@/lib/utils'

/* --- Lazy dock panel content --------------------------------------------- */

const ReplayTimeline = lazy(() =>
  import('@/features/timeline/ReplayTimeline').then((m) => ({ default: m.ReplayTimeline })),
)
type ReplayTimelineProps = import('@/features/timeline/ReplayTimeline').ReplayTimelineProps
const EventLog = lazy(() =>
  import('@/features/log/EventLog').then((m) => ({ default: m.EventLog })),
)
const ChartsPanel = lazy(() => import('@/features/charts/QberChart').then((m) => ({ default: m.QberChart })))
const SocPage = lazy(() => import('@/features/soc/SocPage'))
const QuantumCircuit = lazy(() =>
  import('@/features/circuit/QuantumCircuit').then((m) => ({ default: m.QuantumCircuit })),
)
const HistoryPage = lazy(() => import('@/features/history/HistoryPage'))
const ProtocolKeyFunnel = lazy(() =>
  import('@/features/keys/ProtocolKeyFunnel').then((m) => ({
    default: m.ProtocolKeyFunnel,
  })),
)
const ProtocolTimeline = lazy(() =>
  import('@/features/protocol/ProtocolTimeline').then((m) => ({
    default: m.ProtocolTimeline,
  })),
)
const BasisComparison = lazy(() =>
  import('@/features/protocol/BasisComparison').then((m) => ({
    default: m.BasisComparison,
  })),
)
const MitmView = lazy(() =>
  import('@/features/eve/MitmView').then((m) => ({ default: m.MitmView })),
)
const ReportCenter = lazy(() =>
  import('@/features/reports/ReportCenter').then((m) => ({ default: m.ReportCenter })),
)

/* --- Tab definitions ----------------------------------------------------- */

export type DockTab =
  | 'protocol'
  | 'basis'
  | 'timeline'
  | 'logs'
  | 'charts'
  | 'statistics'
  | 'circuit'
  | 'history'
  | 'keyfunnel'
  | 'mitm'
  | 'report'

interface DockTabDef {
  id: DockTab
  label: string
  icon: typeof Activity
  shortLabel: string
}

const DOCK_TABS: DockTabDef[] = [
  { id: 'protocol', label: 'Protocol Sequence', icon: ListChecks, shortLabel: 'Protocol' },
  { id: 'basis', label: 'Basis Reconciliation', icon: Columns3, shortLabel: 'Bases' },
  { id: 'keyfunnel', label: 'Key Distillation', icon: Filter, shortLabel: 'Key' },
  { id: 'timeline', label: 'Photon Replay', icon: Clock, shortLabel: 'Replay' },
  { id: 'logs', label: 'Event Log', icon: ScrollText, shortLabel: 'Event Log' },
  { id: 'charts', label: 'Channel Analytics', icon: BarChart3, shortLabel: 'Analytics' },
  { id: 'statistics', label: 'Channel Security', icon: Activity, shortLabel: 'Channel Security' },
  { id: 'circuit', label: 'Quantum Circuit', icon: CircuitBoard, shortLabel: 'Circuit' },
  { id: 'mitm', label: 'Relay Analysis', icon: UserRoundSearch, shortLabel: 'Relay' },
  { id: 'report', label: 'Session Report', icon: FileText, shortLabel: 'Report' },
  { id: 'history', label: 'Experiment Archive', icon: FlaskConical, shortLabel: 'Archive' },
]

/* --- Component ----------------------------------------------------------- */

interface DockBarProps {
  active: DockTab | null
  onTabChange: (tab: DockTab | null) => void
  height: number
  onResize: (height: number) => void
  timelineProps?: ReplayTimelineProps
}

const MIN_DOCK = 180
const MAX_DOCK_RATIO = 0.78

export function DockBar({
  active,
  onTabChange,
  height,
  onResize,
  timelineProps,
}: DockBarProps) {
  const toggle = (tab: DockTab) => {
    onTabChange(active === tab ? null : tab)
  }

  /**
   * Drag the top edge to resize the dock. Pointer capture keeps the drag alive
   * even when the cursor outruns the 6px handle, and the listeners live only
   * for the duration of the gesture.
   */
  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const startY = event.clientY
    const startHeight = height
    const max = window.innerHeight * MAX_DOCK_RATIO

    const onMove = (move: PointerEvent) => {
      // Dragging up (negative delta) grows the dock.
      const next = startHeight + (startY - move.clientY)
      onResize(Math.round(Math.min(max, Math.max(MIN_DOCK, next))))
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }

    document.body.style.cursor = 'ns-resize'
    document.body.style.userSelect = 'none'
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  return (
    <div className="relative z-30 flex shrink-0 flex-col border-t border-ink/8">
      {/* ── Expanded panel ──────────────────────────────────────── */}
      <AnimatePresence mode="wait">
        {active && (
          <motion.div
            key={active}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height, opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="relative overflow-hidden border-t border-ink/8 bg-abyss/70 backdrop-blur-xl"
          >
            {/* Resize grip */}
            <div
              onPointerDown={startResize}
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize panel"
              className="group absolute inset-x-0 top-0 z-20 flex h-1.5 cursor-ns-resize items-center justify-center"
            >
              <span className="h-[2px] w-10 rounded-full bg-ink/15 transition-colors duration-200 group-hover:bg-quantum/70" />
            </div>

            {/* Tab header inside expanded area */}
            <div className="flex h-8 items-center justify-between border-b border-ink/6 px-3">
              <span className="text-[10px] font-semibold tracking-[0.12em] uppercase text-ink-faint">
                {DOCK_TABS.find((t) => t.id === active)?.label}
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => onTabChange(null)}
                aria-label="Close panel"
                className="h-5 w-5"
              >
                <X className="size-3" />
              </Button>
            </div>

            {/* Content */}
            <div className="h-[calc(100%-32px)] overflow-auto p-3">
              <ErrorBoundary label="Dock panel">
                <Suspense fallback={<PanelSkeleton rows={4} />}>
                  <DockContent tab={active} timelineProps={timelineProps} />
                </Suspense>
              </ErrorBoundary>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Tab bar ─────────────────────────────────────────────── */}
      <div className="flex h-10 items-center gap-0.5 bg-abyss/50 px-2 backdrop-blur-sm">
        {DOCK_TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = active === tab.id
          return (
            <Tooltip key={tab.id} content={tab.label}>
              <button
                onClick={() => toggle(tab.id)}
                className={cn(
                  'group relative flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] font-medium transition-all duration-200',
                  isActive
                    ? 'bg-ink/8 text-ink'
                    : 'text-ink-faint hover:bg-ink/4 hover:text-ink-mute',
                )}
              >
                <Icon className={cn('size-3.5', isActive && 'text-quantum')} />
                <span className="hidden lg:inline">{tab.shortLabel}</span>
                {isActive && (
                  <motion.span
                    layoutId="dock-active"
                    className="absolute -bottom-1.5 left-1/2 h-[2px] w-4 -translate-x-1/2 rounded-full bg-quantum"
                    transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  />
                )}
              </button>
            </Tooltip>
          )
        })}
      </div>
    </div>
  )
}

/* --- Dock content renderer ----------------------------------------------- */

function DockContent({
  tab,
  timelineProps,
}: {
  tab: DockTab
  timelineProps?: ReplayTimelineProps
}) {
  switch (tab) {
    case 'protocol':
      return <ProtocolTimeline className="h-full" />
    case 'basis':
      return <BasisComparison />
    case 'timeline':
      return timelineProps ? <ReplayTimeline {...timelineProps} /> : null
    case 'logs':
      return <EventLog className="h-full" />
    case 'charts':
      return <ChartsDockPanel />
    case 'statistics':
      return <SocPage />
    case 'circuit':
      return <QuantumCircuit photon={null} />
    case 'keyfunnel':
      return <ProtocolKeyFunnel />
    case 'mitm':
      return <MitmView />
    case 'report':
      return <ReportCenter />
    case 'history':
      return <HistoryPage />
    default:
      return null
  }
}

/* --- Charts dock panel (combines QBER chart with store data) ------------- */

function ChartsDockPanel() {
  return (
    <div className="space-y-4">
      <ChartsDockContent />
    </div>
  )
}

/** Separate component so the lazy QberChart + store selectors resolve cleanly. */
function ChartsDockContent() {
  const qberSeries = useSim(selectQberSeries)
  const threshold = useSim(selectThreshold)
  return <ChartsPanel data={qberSeries} threshold={threshold} height={280} />
}
