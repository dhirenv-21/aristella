import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, ChevronUp, Radar, ShieldAlert } from 'lucide-react'
import { useTransmission } from '@/features/eve/useTransmission'
import { useSim, selectAttack, shallow } from '@/store/useSimulation'
import {
  attackShortLabel,
  isInvisibleToQber,
  isNoAttack,
  profileToMeta,
  useAttackCatalogue,
  useAttackMeta,
} from '@/features/eve/attackMeta'
import { cn, pct } from '@/lib/utils'
import { Eyebrow, Panel } from '@/components/ui/panel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/controls'

export interface EvePanelProps {
  collapsed: boolean
  onToggle: () => void
}

const SHORT_LABELS: Record<string, string> = {
  none: 'None',
  no_eve: 'None',
  intercept_resend: 'I-R',
  fractional: 'Frac',
  fractional_intercept: 'Frac',
  beam_splitting: 'Beam',
  photon_number_splitting: 'PNS',
  noise_injection: 'Noise',
  man_in_the_middle: 'MITM',
  mitm: 'MITM',
  detector_blinding: 'Blind',
  time_shift: 'Time',
  adaptive_eve: 'Adapt',
  breidbart: 'Breid',
  ancilla_entangle: 'Anc',
}

export function EvePanel({ collapsed, onToggle }: EvePanelProps) {
  const { config, setConfig } = useTransmission()
  const attack = useSim(selectAttack, shallow)
  const attackCatalogue = useAttackCatalogue()
  const meta = useAttackMeta(config.attack)

  const isArmed = !isNoAttack(config.attack)

  const predicted = meta.predictQber(config.attackStrength, config.channelNoise)
  const willBreach = predicted > config.qberThreshold
  const invisibleToQber = isInvisibleToQber(config.attack)

  return (
    <Panel
      className={cn(
        'transition-all duration-500 ease-[var(--ease-out-quantum)]',
        isArmed ? 'border-t-2 border-t-eve/40 bg-eve/[0.015]' : '',
        !collapsed && 'glass-raised'
      )}
    >
      {/* Collapsed Header / Toggle Bar */}
      <div
        onClick={onToggle}
        className={cn(
          'flex h-11 cursor-pointer items-center justify-between px-5 transition-colors hover:bg-ink/[0.02]',
          isArmed && collapsed && 'shadow-[inset_0_1px_12px_-4px_rgba(239,68,68,0.3)]'
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Radar className={cn('size-4 shrink-0', isArmed ? 'text-red' : 'text-ink-mute')} />
          <span className="field-label whitespace-nowrap">Adversary</span>
        </div>

        <div className="flex min-w-0 items-center gap-2.5">
          <span className="truncate text-[12px] font-medium whitespace-nowrap text-ink">
            {meta.label}
          </span>
          <div className="hidden sm:flex items-center gap-2 ml-2 w-20">
             <div className="relative h-1 w-full bg-ink/[0.07] rounded-full overflow-hidden">
                <motion.div
                   className={cn('absolute inset-y-0 left-0 rounded-full', willBreach ? 'bg-critical' : 'bg-eve')}
                   animate={{ width: `${Math.min(100, (predicted / 0.3) * 100)}%` }}
                   transition={{ duration: 0.3, ease: 'easeOut' }}
                />
             </div>
          </div>
          <Badge tone={isArmed ? 'eve' : 'neutral'} pulse={isArmed} dot>
            {isArmed ? 'Armed' : 'Standby'}
          </Badge>
          <Button
            variant="ghost"
            size="icon-sm"
            className="pointer-events-none -mr-2 shrink-0 text-ink-mute"
          >
            {collapsed ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
          </Button>
        </div>
      </div>

      {/* Expanded Content */}
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="overflow-hidden border-t border-ink/8"
          >
            <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-3">
              {/* Left Section: Eve Identity */}
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      'relative grid size-10 shrink-0 place-items-center rounded-xl bg-eve/10 text-eve transition-shadow duration-500',
                      isArmed && 'shadow-[0_0_24px_-4px_rgba(239,68,68,0.4)]'
                    )}
                  >
                    <ShieldAlert className="size-5" />
                  </div>
                  <div>
                    <Eyebrow>Eavesdropper</Eyebrow>
                    <div className="text-[14px] font-semibold tracking-tight text-ink">
                      Eve Node
                    </div>
                  </div>
                </div>

                <div className={cn("grid grid-cols-2 gap-2 mt-auto transition-opacity duration-300", isArmed ? "opacity-100" : "opacity-40")}>
                  <div className="rounded-md bg-ink/[0.03] p-2.5">
                    <div className="text-[9px] font-semibold text-ink-mute uppercase tracking-[0.14em]">Intercepted</div>
                    <motion.div
                      key={attack.intercepted}
                      initial={{ scale: 1.15, color: 'var(--color-critical)' }}
                      animate={{ scale: 1, color: 'var(--color-eve)' }}
                      className="text-[16px] text-eve font-mono font-semibold mt-0.5"
                    >
                      {isArmed ? attack.intercepted : '—'}
                    </motion.div>
                  </div>
                  <div className="rounded-md bg-ink/[0.03] p-2.5">
                    <div className="text-[9px] font-semibold text-ink-mute uppercase tracking-[0.14em]">Bits Learned</div>
                    <motion.div
                      key={attack.bitsLearned}
                      initial={{ scale: 1.15, color: 'var(--color-critical)' }}
                      animate={{ scale: 1, color: 'var(--color-eve)' }}
                      className="text-[16px] text-eve font-mono font-semibold mt-0.5"
                    >
                      {isArmed ? attack.bitsLearned : '—'}
                    </motion.div>
                  </div>
                </div>
              </div>

              {/* Center Section: Strategy */}
              <div className="flex flex-col gap-3">
                <Eyebrow>Attack Strategy</Eyebrow>
                <div className="flex flex-wrap items-center gap-1 bg-ink/[0.025] p-1 rounded-lg border border-ink/5">
                  {attackCatalogue.map((profile) => {
                    const key = profile.key
                    const aMeta = profileToMeta(profile)
                    const Icon = aMeta.icon
                    const isSel = config.attack === key || config.attack === profile.id

                    return (
                      <button
                        key={key}
                        onClick={(e) => {
                          e.stopPropagation()
                          setConfig({ attack: key })
                        }}
                        className={cn(
                          'group relative flex flex-1 min-w-[3.5rem] flex-col items-center gap-1.5 rounded-md py-2 px-1 transition-colors',
                          isSel
                            ? 'text-ink'
                            : 'text-ink-mute hover:bg-ink/[0.045] hover:text-ink-soft'
                        )}
                      >
                        {isSel && (
                          <motion.div
                            layoutId="eve-strat-bg"
                            className="absolute inset-0 rounded-md bg-ink/[0.06] border border-ink/10 shadow-sm"
                            transition={{ type: 'spring', bounce: 0.2, duration: 0.5 }}
                          />
                        )}
                        <Icon className="relative size-4" />
                        <span className="relative text-[10px] font-medium tracking-tight">
                          {SHORT_LABELS[key] ?? attackShortLabel(key, profile.label)}
                        </span>
                      </button>
                    )
                  })}
                </div>

                <div className="text-[11px] text-ink-soft leading-snug">
                  {meta.tagline}
                </div>

                {meta.tunable && (
                  <div className="mt-1 flex items-center gap-3 rounded-lg border border-ink/5 bg-ink/[0.02] px-3 py-2">
                    <span className="text-[10px] font-medium text-ink-mute whitespace-nowrap">
                      {meta.strengthLabel}
                    </span>
                    <Slider
                      value={[config.attackStrength]}
                      onValueChange={([v]) => setConfig({ attackStrength: v ?? 0 })}
                      min={0.05}
                      max={1}
                      step={0.05}
                      tone={meta.tone === 'quantum' ? 'bg-quantum' : 'bg-eve'}
                      className="flex-1"
                    />
                    <span className="text-[11px] tabular-nums font-semibold text-ink w-8 text-right">
                      {(config.attackStrength * 100).toFixed(0)}%
                    </span>
                  </div>
                )}
              </div>

              {/* Right Section: Predicted Outcome */}
              <div className="flex flex-col gap-3 lg:border-l border-ink/8 lg:pl-6">
                <Eyebrow>Predicted Impact</Eyebrow>
                
                <div className="flex items-baseline gap-2">
                  <span
                    className={cn(
                      'text-[32px] font-display font-semibold tracking-tight tabular-nums leading-none',
                      config.attack === 'none' || config.attack === 'no_eve' ? 'text-nominal' :
                      invisibleToQber ? 'text-elevated' :
                      willBreach ? 'text-critical' : 'text-eve'
                    )}
                  >
                    {pct(predicted, 1)}
                  </span>
                  <span className="text-[11px] text-ink-mute">Expected QBER</span>
                </div>

                <div className="flex flex-col gap-2 mt-1">
                  <div className="flex justify-between text-[10px] uppercase tracking-wider text-ink-mute">
                    <span>Threshold</span>
                    <span className="tabular-nums font-medium text-ink">{pct(config.qberThreshold, 1)}</span>
                  </div>
                  <div className="relative h-1.5 w-full bg-ink/[0.07] rounded-full overflow-hidden">
                    <div
                      className={cn(
                        'absolute inset-y-0 left-0 rounded-full transition-all duration-500',
                        isNoAttack(config.attack) ? 'bg-nominal' :
                        willBreach ? 'bg-critical' : 'bg-eve'
                      )}
                      style={{ width: `${Math.min(100, (predicted / 0.3) * 100)}%` }}
                    />
                    <div 
                      className="absolute inset-y-0 w-px bg-ink"
                      style={{ left: `${Math.min(100, (config.qberThreshold / 0.3) * 100)}%` }}
                    />
                  </div>
                </div>

                <div
                  className={cn(
                    'mt-auto inline-flex w-fit items-center rounded-md px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider border',
                    isNoAttack(config.attack)
                      ? 'bg-nominal/10 text-nominal border-nominal/20'
                      : config.attack === 'mitm' || config.attack === 'man_in_the_middle'
                        ? 'bg-critical/10 text-critical border-critical/20'
                        : config.attack === 'beam_splitting'
                          ? 'bg-quantum/10 text-quantum-bright border-quantum/20'
                          : willBreach
                            ? 'bg-critical/10 text-critical border-critical/20'
                            : 'bg-elevated/10 text-elevated border-elevated/20'
                  )}
                >
                  {isNoAttack(config.attack)
                    ? 'CLEAN CHANNEL'
                    : config.attack === 'mitm' || config.attack === 'man_in_the_middle'
                      ? 'AUTH DEFEATS'
                      : config.attack === 'beam_splitting'
                        ? 'STEALTH (EVADES QBER)'
                        : willBreach
                          ? 'DETECTABLE'
                          : 'PARTIAL CONCEALMENT'}
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </Panel>
  )
}
