/**
 * Region 3 — Event Feed.
 *
 * Same underlying data the shared `EventLog.tsx` (used by the global DockBar
 * for every other role) already renders — `selectLog` — but a richer,
 * Observer-only presentation: severity icons, a level filter, hover detail,
 * animated arrival, and adjacent-source grouping. `EventLog.tsx` itself is
 * untouched; only its `SEVERITY`/`sourceOf`/`SOURCE_TONE` mappings are reused
 * (now exported) so the two views never disagree about what an event means.
 */

import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Atom, CheckCircle2, Info, Siren } from 'lucide-react'
import { Eyebrow } from '@/components/ui/panel'
import { EmptyState } from '@/components/ui/feedback'
import { Tooltip } from '@/components/ui/controls'
import { SEVERITY, SOURCE_TONE, sourceOf } from '@/features/log/EventLog'
import { selectLog } from '@/store/useSimulation'
import type { LogEntry } from '@/store/simulationStore'
import { cn } from '@/lib/utils'
import { useObserverSim } from '../twin/useObserverSim'

const LEVEL_ICON: Record<LogEntry['level'], typeof Info> = {
  info: Info,
  quantum: Atom,
  good: CheckCircle2,
  warn: AlertTriangle,
  bad: Siren,
}

const LEVELS: LogEntry['level'][] = ['bad', 'warn', 'good', 'quantum', 'info']

const timeOf = (at: number): string => {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(
    d.getSeconds(),
  ).padStart(2, '0')}`
}

export function ObserverEventFeed() {
  const log = useObserverSim(selectLog)
  const [hidden, setHidden] = useState<Set<LogEntry['level']>>(new Set())

  const visible = useMemo(() => log.filter((e) => !hidden.has(e.level)), [log, hidden])

  const toggle = (level: LogEntry['level']) => {
    setHidden((prev) => {
      const next = new Set(prev)
      if (next.has(level)) next.delete(level)
      else next.add(level)
      return next
    })
  }

  return (
    <section className="glass flex min-h-0 flex-col overflow-hidden rounded-2xl">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink/6 px-4 py-2">
        <Eyebrow>Event feed</Eyebrow>
        <span className="tabular text-[10px] text-ink-faint">{visible.length}</span>
        <div className="ml-auto flex items-center gap-1">
          {LEVELS.map((level) => {
            const Icon = LEVEL_ICON[level]
            const off = hidden.has(level)
            return (
              <Tooltip key={level} content={`${off ? 'Show' : 'Hide'} ${SEVERITY[level].label}`}>
                <button
                  type="button"
                  onClick={() => toggle(level)}
                  className={cn(
                    'grid size-5 place-items-center rounded-md border transition-colors',
                    off
                      ? 'border-ink/8 text-ink-faint/40'
                      : cn('border-ink/10', SEVERITY[level].tone),
                  )}
                >
                  <Icon className="size-3" />
                </button>
              </Tooltip>
            )
          })}
        </div>
      </div>

      <div className="fade-y min-h-0 flex-1 overflow-y-auto py-1">
        {visible.length === 0 ? (
          <EmptyState
            title="No events yet"
            hint="Protocol milestones stream here the moment a transmission starts."
          />
        ) : (
          <AnimatePresence initial={false}>
            {visible.map((entry, i) => {
              const source = sourceOf(entry.type)
              const prevSource = i > 0 ? sourceOf(visible[i - 1]!.type) : null
              const Icon = LEVEL_ICON[entry.level]
              const severity = SEVERITY[entry.level]
              const grouped = source === prevSource

              return (
                <motion.div
                  key={entry.id}
                  layout="position"
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="group relative flex items-start gap-2 px-4 py-[3px] transition-colors hover:bg-ink/[0.03]"
                >
                  <span
                    className={cn(
                      'absolute inset-y-[2px] left-0 w-[2px] rounded-full',
                      severity.rail,
                      entry.level === 'info' ? 'opacity-30' : 'opacity-80',
                    )}
                  />
                  <Icon className={cn('mt-[3px] size-3 shrink-0', severity.tone)} />
                  <span className="tabular w-[52px] shrink-0 font-mono text-[10px] leading-5 text-ink-faint">
                    {timeOf(entry.at)}
                  </span>
                  <span
                    className={cn(
                      'w-[80px] shrink-0 truncate text-[10px] leading-5',
                      grouped ? 'invisible' : (SOURCE_TONE[source] ?? 'text-ink-mute'),
                    )}
                  >
                    {source}
                  </span>
                  <Tooltip content={entry.detail ?? entry.message}>
                    <span className="min-w-0 flex-1 cursor-help truncate text-[11.5px] leading-5 text-ink-soft">
                      {entry.message}
                    </span>
                  </Tooltip>
                </motion.div>
              )
            })}
          </AnimatePresence>
        )}
      </div>
    </section>
  )
}
