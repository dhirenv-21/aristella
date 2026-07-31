/**
 * Section 5 — Live Photon Statistics.
 */

import { motion } from 'framer-motion'
import { Eyebrow } from '@/components/ui/panel'
import { selectCounters, selectKey } from '@/store/useSimulation'
import { useObserverSim } from '../twin/useObserverSim'

const ROWS: { key: keyof ReturnType<typeof selectCounters>; label: string }[] = [
  { key: 'sent', label: 'Sent' },
  { key: 'measured', label: 'Measured' },
  { key: 'mismatched', label: 'Discarded' },
  { key: 'sifted', label: 'Sifted' },
]

export function LivePhotonStats() {
  const counters = useObserverSim(selectCounters)
  const key = useObserverSim(selectKey)

  return (
    <div className="rounded-xl border border-ink/8 bg-ink/[0.02] p-3.5">
      <Eyebrow>Live photon statistics</Eyebrow>
      <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
        {ROWS.map((row) => (
          <Counter key={row.key} label={row.label} value={counters[row.key]} />
        ))}
        <Counter label="Final key" value={key.length} tone="text-nominal" />
      </div>
    </div>
  )
}

function Counter({
  label,
  value,
  tone = 'text-ink',
}: {
  label: string
  value: number
  tone?: string
}) {
  return (
    <div className="rounded-lg border border-ink/8 bg-ink/[0.02] px-2 py-2 text-center">
      <motion.p
        key={value}
        initial={{ scale: 1.12, opacity: 0.5 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.25 }}
        className={`tabular text-[16px] font-semibold tracking-tight ${tone}`}
      >
        {value.toLocaleString()}
      </motion.p>
      <p className="mt-0.5 text-[8.5px] tracking-[0.1em] text-ink-faint uppercase">{label}</p>
    </div>
  )
}
