import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { EmptyState } from '@/components/ui/feedback'
import { useSim, selectLog } from '@/store/useSimulation'
import { useSettings } from '@/store/SettingsContext'
import { cn } from '@/lib/utils'
import type { LogEntry } from '@/store/simulationStore'

/* -------------------------------------------------------------------------- */
/*  Severity + source classification                                          */
/* -------------------------------------------------------------------------- */

export const SEVERITY = {
  info: { label: 'INFO', tone: 'text-ink-mute', rail: 'bg-ink/25' },
  quantum: { label: 'QNTM', tone: 'text-blue', rail: 'bg-blue' },
  good: { label: 'OK', tone: 'text-green', rail: 'bg-green' },
  warn: { label: 'WARN', tone: 'text-orange', rail: 'bg-orange' },
  bad: { label: 'ALERT', tone: 'text-red', rail: 'bg-red' },
} as const

/**
 * Attribute an event to the subsystem that produced it.
 *
 * Operators read logs by scanning the source column, so this has to be
 * consistent — the mapping is on the event type rather than the message text.
 */
export function sourceOf(type: string): string {
  if (type.startsWith('attack_') || type === 'command_rejected') return 'Eve'
  if (type.startsWith('authentication') || type === 'simulation_completed') return 'Security'
  if (type === 'qber_updated' || type === 'secure_key_updated') return 'Security'
  if (type === 'basis_matched' || type === 'basis_mismatch') return 'Bob'
  if (type.startsWith('photon_')) return 'Quantum Engine'
  if (type.startsWith('run_') || type === 'simulation_started') return 'Quantum Engine'
  return 'System'
}

export const SOURCE_TONE: Record<string, string> = {
  Alice: 'text-blue',
  Bob: 'text-green',
  Eve: 'text-red',
  Security: 'text-purple',
  'Quantum Engine': 'text-ink-soft',
  System: 'text-ink-mute',
}

const timeOf = (at: number): string => {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(
    d.getSeconds(),
  ).padStart(2, '0')}`
}

/* -------------------------------------------------------------------------- */
/*  Log                                                                       */
/* -------------------------------------------------------------------------- */

export function EventLog({ className }: { className?: string }) {
  const log = useSim(selectLog)
  const { settings } = useSettings()
  const scrollRef = useRef<HTMLDivElement>(null)
  const pinnedRef = useRef(true)

  // Follow the tail smoothly, but stop fighting the operator the moment they
  // scroll up to read something.
  useEffect(() => {
    const element = scrollRef.current
    if (!element || !settings.autoScrollLog || !pinnedRef.current) return
    element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' })
  }, [log, settings.autoScrollLog])

  const onScroll = (): void => {
    const element = scrollRef.current
    if (!element) return
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight
    pinnedRef.current = distance < 48
  }

  if (log.length === 0) {
    return (
      <EmptyState
        className={className}
        title="Telemetry idle"
        hint="Protocol milestones stream here as the channel runs — basis reconciliation, error-rate estimates, authentication and key distillation."
      />
    )
  }

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      {/* Column header — fixed, so the columns stay legible while scrolling. */}
      <div className="flex shrink-0 items-center gap-3 border-b border-ink/8 px-3 pb-1.5">
        <span className="field-label w-[52px] shrink-0">Time</span>
        <span className="field-label w-[92px] shrink-0">Source</span>
        <span className="field-label w-[40px] shrink-0">Sev</span>
        <span className="field-label min-w-0 flex-1">Message</span>
      </div>

      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="fade-y min-h-0 flex-1 overflow-y-auto py-1"
      >
        <AnimatePresence initial={false}>
          {log.map((entry) => (
            <LogRow key={entry.id} entry={entry} />
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

function LogRow({ entry }: { entry: LogEntry }) {
  const severity = SEVERITY[entry.level]
  const source = sourceOf(entry.type)

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className="group relative flex gap-3 py-[3px] pr-3 pl-3 transition-colors hover:bg-ink/[0.03]"
    >
      {/* Severity rail — the only colour on an otherwise neutral row. */}
      <span
        className={cn(
          'absolute inset-y-[2px] left-0 w-[2px] rounded-full',
          severity.rail,
          entry.level === 'info' ? 'opacity-30' : 'opacity-80',
        )}
      />

      <span className="w-[52px] shrink-0 font-mono text-[10.5px] leading-5 text-ink-faint tabular">
        {timeOf(entry.at)}
      </span>

      <span
        className={cn(
          'w-[92px] shrink-0 truncate text-[10.5px] leading-5',
          SOURCE_TONE[source] ?? 'text-ink-mute',
        )}
      >
        {source}
      </span>

      <span
        className={cn(
          'w-[40px] shrink-0 font-mono text-[9.5px] leading-5 tracking-wider',
          severity.tone,
        )}
      >
        {severity.label}
      </span>

      <span className="min-w-0 flex-1 text-[11.5px] leading-5 text-ink-soft">
        {entry.message}
        {entry.detail && (
          <span className="ml-2 text-[10.5px] text-ink-faint">— {entry.detail}</span>
        )}
      </span>
    </motion.div>
  )
}
