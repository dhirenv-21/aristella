import { Suspense, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Activity,
  Atom,
  ChevronsLeft,
  Copy,
  FileText,
  FlaskConical,
  History,
  LogOut,
  MessagesSquare,
  Radar,
  Settings2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tooltip } from '@/components/ui/controls'
import { PanelSkeleton } from '@/components/ui/feedback'
import { QuantumBackground } from '@/components/fx/QuantumBackground'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { useAuth } from '@/store/AuthContext'
import { roleFor } from '@/features/auth/roles'
import { useSim, selectConnection, selectThreat } from '@/store/useSimulation'
import { useProtocol, selectCurrentStage } from '@/store/useProtocol'
import { useSocket } from '@/store/SocketContext'
import { DockBar, type DockTab } from './DockBar'
import { cn } from '@/lib/utils'

/**
 * The application is organised around the communication process, not around a
 * collection of dashboards. Each section is a phase of the same story: the
 * message, the protocol that protects it, the adversary, and what was recorded.
 */
const NAV = [
  {
    to: '/communication',
    label: 'Communication',
    icon: MessagesSquare,
    hint: 'Alice, the channel, and Bob',
  },
  {
    to: '/protocol',
    label: 'Protocol',
    icon: FlaskConical,
    hint: 'Run BB84 step by step',
  },
  {
    to: '/attack',
    label: 'Attack Lab',
    icon: Radar,
    hint: "Eve's strategies and what they cost her",
  },
  { to: '/replay', label: 'Replay', icon: History, hint: 'Step back through a session' },
  { to: '/reports', label: 'Reports', icon: FileText, hint: 'Export a session' },
  { to: '/research', label: 'Research', icon: Activity, hint: 'Telemetry, benchmarks & AI Advisor' },
  { to: '/settings', label: 'Settings', icon: Settings2, hint: 'Endpoints, motion, theme' },
]


export function AppShell() {
  const [collapsed, setCollapsed] = useState(false)
  const [dock, setDock] = useState<DockTab | null>(null)
  const [dockHeight, setDockHeight] = useState(320)
  const { user, signOut } = useAuth()
  const { pause, resume, stop, setSpeed } = useSocket()
  const location = useLocation()
  const threat = useSim(selectThreat)
  const role = user?.role ?? 'observer'
  const definition = roleFor(role)

  return (
    <div className="relative flex min-h-screen">
      {/* Six nav items sit between the top of the document and the content, so
          a keyboard user needs a way past them on every navigation. */}
      <a
        href="#workspace"
        className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:border focus:border-quantum/40 focus:bg-abyss focus:px-3 focus:py-2 focus:text-[12px] focus:text-ink"
      >
        Skip to workspace
      </a>

      <QuantumBackground
        intensity={threat === 'critical' ? 0.9 : threat === 'elevated' ? 0.7 : 0.45}
        hue={threat === 'critical' || threat === 'elevated' ? 'alert' : 'calm'}
      />

      {/* --- Rail ------------------------------------------------------- */}
      <aside
        className={cn(
          'sticky top-0 z-30 flex h-screen shrink-0 flex-col border-r border-ink/8 bg-abyss/55 backdrop-blur-xl transition-[width] duration-400 ease-[var(--ease-out-quantum)]',
          collapsed ? 'w-[68px]' : 'w-[236px]',
        )}
      >
        <div className="flex items-center gap-2.5 border-b border-ink/8 px-4 py-4">
          <div className="relative grid size-8 shrink-0 place-items-center rounded-lg border border-quantum/40 bg-quantum/12 text-quantum">
            <Atom className="size-4" />
            <span className="absolute inset-0 animate-[pulse-ring_3s_var(--ease-out-quantum)_infinite] rounded-lg border border-quantum/40" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-[12.5px] leading-tight font-semibold tracking-tight text-ink">
                Aristella
              </p>
              <p className="truncate text-[9.5px] tracking-[0.1em] text-ink-faint uppercase">
                Secure comms
              </p>
            </div>
          )}
        </div>

        <nav
          aria-label="Sections"
          className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2.5"
        >
          {NAV.map((item) => {
            const Icon = item.icon
            return (
              <Tooltip
                key={item.to}
                content={collapsed ? item.label : ''}
                side="right"
              >
                <NavLink
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'group relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] font-medium transition-colors duration-200',
                      isActive
                        ? 'bg-ink/8 text-ink'
                        : 'text-ink-mute hover:bg-ink/5 hover:text-ink-soft',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <motion.span
                          layoutId="nav-active"
                          className="absolute top-1/2 left-0 h-5 w-[2.5px] -translate-y-1/2 rounded-r-full bg-quantum"
                          transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                        />
                      )}
                      <Icon
                        className={cn(
                          'size-4 shrink-0 transition-colors',
                          isActive ? 'text-quantum' : '',
                        )}
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </>
                  )}
                </NavLink>
              </Tooltip>
            )
          })}
        </nav>

        <div className="border-t border-ink/8 p-2.5">
          <div
            className={cn(
              'mb-2 flex items-center gap-2.5 rounded-lg border border-ink/8 bg-ink/[0.03] p-2',
              collapsed && 'justify-center',
            )}
          >
            <div
              className={cn(
                'grid size-7 shrink-0 place-items-center rounded-md border',
                definition.accent.border,
                definition.accent.bg,
                definition.accent.text,
              )}
            >
              <definition.icon className="size-3.5" />
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11.5px] leading-tight font-medium text-ink">
                  {user?.callsign ?? definition.name}
                </p>
                <p className="truncate text-[9.5px] text-ink-faint">
                  {definition.name} · {user?.clearance}
                </p>
              </div>
            )}
          </div>

          <div className={cn('flex gap-1.5', collapsed && 'flex-col')}>
            <Tooltip content="Sign out" side="right">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={signOut}
                aria-label="Sign out"
              >
                <LogOut className="size-3.5" />
              </Button>
            </Tooltip>
            <Tooltip content={collapsed ? 'Expand rail' : 'Collapse rail'} side="right">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setCollapsed((v) => !v)}
                aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
                className={cn('ml-auto', collapsed && 'ml-0')}
              >
                <ChevronsLeft
                  className={cn(
                    'size-3.5 transition-transform duration-300',
                    collapsed && 'rotate-180',
                  )}
                />
              </Button>
            </Tooltip>
          </div>
        </div>
      </aside>

      {/* --- Content ---------------------------------------------------- */}
      <div className="flex h-screen min-w-0 flex-1 flex-col">
        <TopBar />
        <main
          id="workspace"
          tabIndex={-1}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 lg:p-6"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              className="h-full"
            >
              <ErrorBoundary label="This view">
                <Suspense
                  fallback={
                    <div className="grid gap-4 lg:grid-cols-2">
                      <PanelSkeleton rows={6} />
                      <PanelSkeleton rows={6} />
                    </div>
                  }
                >
                  <Outlet />
                </Suspense>
              </ErrorBoundary>
            </motion.div>
          </AnimatePresence>
        </main>

        {/* The protocol timeline and event log stay put across every section —
            they are the running story of the session, not a page. Observer is
            the one exception: its own Command Center carries an equivalent
            dock (Replay Controls) inside the page itself, so mounting the
            shared one here would be a second, redundant copy rather than
            "Observer owns its own DockBar." */}
        {role !== 'observer' && (
          <DockBar
            active={dock}
            onTabChange={setDock}
            height={dockHeight}
            onResize={setDockHeight}
            timelineProps={{
              onInspect: () => {},
              onPause: pause,
              onResume: resume,
              onStop: stop,
              onReplay: () => {},
              onSpeed: setSpeed,
              canControl: true,
            }}
          />
        )}
      </div>
    </div>
  )
}

/* --- Top bar ---------------------------------------------------------- */

const THREAT_TONE = {
  nominal: 'nominal',
  guarded: 'guarded',
  elevated: 'elevated',
  critical: 'critical',
} as const

function TopBar() {
  const connection = useSim(selectConnection)
  const threat = useSim(selectThreat)
  const stage = useProtocol(selectCurrentStage)
  const { retry } = useSocket()
  const { user, session } = useAuth()

  // The roster, not the socket count. One participant can hold more than one
  // connection — a reconnect, or React's development double-mount — and
  // counting sockets would report four people in a two-person session.
  const people = session?.participants.length ?? 0

  const code = session?.session_id ?? user?.session_id ?? null

  const link = {
    open: { tone: 'nominal' as const, label: 'Quantum link live', pulse: false },
    connecting: { tone: 'guarded' as const, label: 'Connecting…', pulse: true },
    reconnecting: { tone: 'elevated' as const, label: 'Reconnecting…', pulse: true },
    closed: { tone: 'critical' as const, label: 'Link down', pulse: false },
  }[connection]

  const copy = () => {
    if (!code) return
    void navigator.clipboard.writeText(code)
    toast.success('Session code copied', {
      description: 'Anyone with this can join from another window.',
    })
  }

  return (
    <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-ink/8 bg-abyss/45 px-4 py-2.5 backdrop-blur-xl lg:px-6">
      {code && (
        <div className="flex items-center gap-2">
          <Tooltip content="Copy the session code so someone else can join">
            <button
              onClick={copy}
              className="tabular inline-flex items-center gap-1.5 rounded-md border border-ink/10 bg-ink/[0.03] px-2.5 py-1 text-[11.5px] tracking-[0.12em] text-ink-soft transition-colors hover:border-ink/20 hover:text-ink"
            >
              {code}
              <Copy className="size-3 opacity-60" />
            </button>
          </Tooltip>
          {session && (
            <Badge tone="quantum">
              Stage: {stage || 'idle'}
            </Badge>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        <Badge tone={link.tone} dot pulse={link.pulse}>
          {link.label}
        </Badge>
        {connection !== 'open' && (
          <Button variant="ghost" size="sm" onClick={retry} className="h-6 px-2 text-[11px]">
            Retry
          </Button>
        )}
      </div>

      <div className="ml-auto flex items-center gap-2">
        <Tooltip
          content={
            session?.participants.length
              ? session.participants
                  .map((p) => `${p.display_name} — ${p.role}${p.connected ? '' : ' (away)'}`)
                  .join('\n')
              : 'Nobody else has joined yet'
          }
        >
          <span className="hidden items-center gap-1.5 rounded-md border border-ink/8 bg-ink/[0.03] px-2 py-1 text-[10.5px] text-ink-mute sm:inline-flex">
            <Activity className="size-3" />
            {people} {people === 1 ? 'participant' : 'participants'}
          </span>
        </Tooltip>
        <Badge tone={THREAT_TONE[threat]} dot pulse={threat === 'critical'}>
          Channel {threat}
        </Badge>
      </div>
    </header>
  )
}
