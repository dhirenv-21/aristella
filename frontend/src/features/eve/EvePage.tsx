import { AnimatePresence, motion } from 'framer-motion'
import {
  Crosshair,
  Play,
  Radar,
  ShieldQuestion,
  Siren,
  TrendingUp,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Panel, PanelHeader, Eyebrow } from '@/components/ui/panel'
import { Slider, Tooltip } from '@/components/ui/controls'
import { useTransmission } from './useTransmission'
import {
  isInvisibleToQber,
  isNoAttack,
  useAttackCatalogue,
  useAttackMeta,
} from './attackMeta'
import {
  useSim,
  shallow, selectAttack, selectQber, selectSummary } from '@/store/useSimulation'
import { cn, pct } from '@/lib/utils'
import type { AttackKey } from '@/types'

const TONE_CLASS = {
  nominal: {
    text: 'text-nominal',
    border: 'border-nominal/45',
    bg: 'bg-nominal/10',
    glow: 'shadow-[0_0_24px_-14px_rgba(16,185,129,0.45)]',
  },
  critical: {
    text: 'text-critical',
    border: 'border-critical/50',
    bg: 'bg-critical/12',
    glow: 'shadow-[0_0_24px_rgba(239,68,68,0.2)] ring-1 ring-eve/30',
  },
  elevated: {
    text: 'text-elevated',
    border: 'border-elevated/50',
    bg: 'bg-elevated/12',
    glow: 'shadow-[0_0_24px_-14px_rgba(245,158,11,0.45)]',
  },
  quantum: {
    text: 'text-quantum-bright',
    border: 'border-quantum/50',
    bg: 'bg-quantum/12',
    glow: 'shadow-[0_0_24px_-14px_rgba(59,130,246,0.45)]',
  },
} as const

export default function EvePage() {
  const { config, setConfig, launch, canLaunch, running } = useTransmission()
  const attack = useSim(selectAttack, shallow)
  const qber = useSim(selectQber)
  const summary = useSim(selectSummary)
  const attackCatalogue = useAttackCatalogue()

  const meta = useAttackMeta(config.attack)
  const predicted = meta.predictQber(config.attackStrength, config.channelNoise)
  const willBreach = predicted > config.qberThreshold
  const invisibleToQber = isInvisibleToQber(config.attack)

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Radar className="size-4 text-eve" />
            <Eyebrow>Adversary bench</Eyebrow>
          </div>
          <h1 className="mt-1 text-xl font-semibold tracking-tight text-ink">
            Eve Attack Center
          </h1>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-ink-mute">
            Arm an eavesdropping strategy and watch what it does to the channel.
            Each model reproduces the real signature of the attack — including the
            two that QBER cannot see.
          </p>
        </div>
        <Button
          variant={isNoAttack(config.attack) ? 'primary' : 'eve'}
          onClick={() => launch()}
          disabled={!canLaunch || running}
        >
          <Play className="size-4" />
          {running ? 'Transmission in progress…' : 'Run with this strategy'}
        </Button>
      </header>

      {/* --- Strategy selection ------------------------------------------ */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {attackCatalogue.map((profile, i) => (
          <StrategyCard
            key={profile.key}
            attackKey={profile.key}
            index={i}
            selected={config.attack === profile.key || config.attack === profile.id}
            onSelect={() => setConfig({ attack: profile.key })}
          />
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.15fr_1fr]">
        {/* --- Briefing ------------------------------------------------- */}
        <Panel>
          <PanelHeader
            icon={<meta.icon className="size-4" />}
            title={meta.label}
            subtitle={meta.tagline}
            accent={meta.tone === 'quantum' ? 'quantum' : meta.tone}
            actions={
              <Badge tone={meta.tone === 'quantum' ? 'quantum' : meta.tone}>
                {isNoAttack(config.attack) ? 'baseline' : 'armed'}
              </Badge>
            }
          />

          <div className="space-y-4 p-5">
            <Section title="Mechanism" body={meta.signature} />
            <Section title="Detected by" body={meta.detectedBy} />
            <Section title="Countermeasure" body={meta.countermeasure} />

            {meta.tunable && (
              <div className="rounded-xl border border-ink/8 bg-ink/[0.025] p-4">
                <div className="mb-2 flex items-baseline justify-between">
                  <Eyebrow>{meta.strengthLabel}</Eyebrow>
                  <span className="tabular text-[13px] font-semibold text-ink">
                    {(config.attackStrength * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Slider
                    value={[config.attackStrength]}
                    onValueChange={([v]) => setConfig({ attackStrength: v ?? 0 })}
                    min={0.05}
                    max={1}
                    step={0.05}
                    tone={meta.tone === 'quantum' ? 'bg-quantum' : 'bg-eve'}
                    className={cn(
                      config.attackStrength > 0.75 ? '[&_[role=slider]]:bg-critical [&_.rt-SliderTrack]:bg-critical' :
                      config.attackStrength > 0.5 ? '[&_[role=slider]]:bg-amber-500 [&_.rt-SliderTrack]:bg-amber-500' : ''
                    )}
                    aria-label={meta.strengthLabel}
                  />
                  <div className="flex justify-between px-1 text-[9px] text-ink-mute">
                    <span>0%</span>
                    <span>25%</span>
                    <span>50%</span>
                    <span>75%</span>
                    <span>100%</span>
                  </div>
                </div>
                <p className="mt-2.5 text-[10.5px] leading-relaxed text-ink-faint">
                  {config.attack === 'fractional' || config.attack === 'fractional_intercept'
                    ? 'Greed versus stealth: every point of interception buys information and costs concealment.'
                    : 'How tightly Eve couples her splitter to the fibre. Higher coupling steals more, at the cost of transmission loss.'}
                </p>
              </div>
            )}
          </div>
        </Panel>

        {/* --- Predicted outcome ---------------------------------------- */}
        <div className="space-y-4">
          <Panel>
            <PanelHeader
              icon={<TrendingUp className="size-4" />}
              title="Predicted outcome"
              subtitle="What theory says will happen before you press run"
              accent={willBreach ? 'critical' : 'nominal'}
            />
            <div className="space-y-4 p-5">
              <div className="grid grid-cols-2 gap-3">
                <Prediction
                  label="Expected QBER"
                  value={pct(predicted, 2)}
                  tone={willBreach ? 'critical' : 'nominal'}
                />
                <Prediction
                  label="Abort threshold"
                  value={pct(config.qberThreshold, 1)}
                  tone="neutral"
                />
              </div>

              {/* Threshold bar with the prediction marked against it */}
              <div>
                <div className="mb-2 flex justify-between text-[11px] font-medium">
                  <span className={willBreach ? 'text-critical' : 'text-nominal'}>
                    Predicted QBER: {pct(predicted, 2)}
                  </span>
                  <span className="text-ink-mute">
                    (threshold: {pct(config.qberThreshold, 1)})
                  </span>
                </div>
                <div className="relative h-2.5 overflow-hidden rounded-full bg-ink/[0.07]">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-nominal/35"
                    style={{ width: `${Math.min(100, (config.qberThreshold / 0.3) * 100)}%` }}
                  />
                  <motion.div
                    className={cn(
                      'absolute inset-y-0 left-0 rounded-full',
                      willBreach ? 'bg-critical' : 'bg-nominal',
                    )}
                    animate={{ width: `${Math.min(100, (predicted / 0.3) * 100)}%` }}
                    transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between text-[9px] text-ink-faint">
                  <span>0%</span>
                  <span>secure region ends at {pct(config.qberThreshold, 1)}</span>
                  <span>30%</span>
                </div>
              </div>

              <AnimatePresence mode="wait">
                <motion.div
                  key={config.attack}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.25 }}
                  className={cn(
                    'flex gap-2.5 rounded-xl border p-3',
                    invisibleToQber
                      ? 'border-elevated/40 bg-elevated/8'
                      : willBreach
                        ? 'border-critical/40 bg-critical/8'
                        : 'border-nominal/35 bg-nominal/8',
                  )}
                >
                  {invisibleToQber ? (
                    <ShieldQuestion className="mt-px size-4 shrink-0 text-elevated" />
                  ) : willBreach ? (
                    <Siren className="mt-px size-4 shrink-0 text-critical" />
                  ) : (
                    <Crosshair className="mt-px size-4 shrink-0 text-nominal" />
                  )}
                  <p className="text-[11.5px] leading-relaxed text-ink-soft">
                    {config.attack === 'mitm' || config.attack === 'man_in_the_middle'
                      ? 'QBER will look perfect. This attack is caught by the authentication tag on the classical channel, not by the error rate — watch the authentication panel instead.'
                      : config.attack === 'beam_splitting' || config.attack === 'photon_number_splitting'
                        ? 'QBER will barely move. Eve gains information without disturbing the photons; privacy amplification is what actually protects the key here, so watch the key rate shrink rather than the error rate rise.'
                        : willBreach
                          ? 'The error rate will cross the abort bound. Bob will refuse to decrypt and the key will be discarded.'
                          : 'The error rate should stay inside the bound, so a key will be distilled — but Eve still walks away with part of it.'}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>
          </Panel>

          {/* --- Measured result -------------------------------------- */}
          <Panel>
            <PanelHeader
              icon={<Radar className="size-4" />}
              title="Last measured result"
              subtitle={summary ? `session ${summary.session_id.slice(0, 12)}` : 'no run yet'}
              accent={summary?.secure === false ? 'critical' : 'nominal'}
            />
            <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">
              <Prediction
                label="Actual QBER"
                value={summary ? pct(qber, 2) : '—'}
                tone={summary && qber > summary.qber_threshold ? 'critical' : 'nominal'}
              />
              <Prediction
                label="Photons touched"
                value={summary ? String(attack.intercepted) : '—'}
                tone="neutral"
              />
              <Prediction
                label="Bits leaked"
                value={summary ? String(attack.bitsLearned) : '—'}
                tone={attack.bitsLearned > 0 ? 'elevated' : 'neutral'}
              />
              <Prediction
                label="Verdict"
                value={summary ? (summary.secure ? 'secure' : 'blocked') : '—'}
                tone={summary ? (summary.secure ? 'nominal' : 'critical') : 'neutral'}
              />
            </div>
          </Panel>
        </div>
      </div>
    </div>
  )
}

/* --- pieces ------------------------------------------------------------- */

function StrategyCard({
  attackKey,
  selected,
  index,
  onSelect,
}: {
  attackKey: AttackKey
  selected: boolean
  index: number
  onSelect: () => void
}) {
  const meta = useAttackMeta(attackKey)
  const tone = TONE_CLASS[meta.tone]
  const Icon = meta.icon

  return (
    <Tooltip content={meta.tagline}>
      <motion.button
        type="button"
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -2, transition: { duration: 0.2 } }}
        transition={{ delay: index * 0.05, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
        onClick={onSelect}
        aria-pressed={selected}
        className={cn(
          'group relative overflow-hidden rounded-xl border p-3.5 text-left transition-all duration-300 ease-[var(--ease-out-quantum)]',
          selected
            ? cn(tone.border, tone.bg, tone.glow)
            : 'border-ink/8 bg-ink/[0.02] hover:border-ink/16 hover:bg-ink/[0.045]',
        )}
      >
        {selected && (
          <>
            <motion.span
              layoutId="attack-active"
              className={cn('absolute inset-x-0 top-0 h-[2px]', tone.text, 'bg-current')}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            />
            <div className="absolute right-2 top-2">
              <Badge tone={meta.tone === 'quantum' ? 'quantum' : meta.tone} className="px-1.5 py-0 text-[9px]">
                🛡 Armed
              </Badge>
            </div>
          </>
        )}
        <div
          className={cn(
            'grid size-8 place-items-center rounded-lg border transition-colors duration-300',
            selected
              ? cn(tone.border, tone.text)
              : 'border-ink/10 text-ink-mute group-hover:text-ink-soft',
          )}
        >
          <Icon className="size-4" />
        </div>
        <p
          className={cn(
            'mt-2.5 text-[12px] font-semibold tracking-tight transition-colors',
            selected ? tone.text : 'text-ink',
          )}
        >
          {meta.label}
        </p>
        <p className="mt-1 line-clamp-2 text-[10.5px] leading-snug text-ink-faint">
          {meta.tagline}
        </p>
      </motion.button>
    </Tooltip>
  )
}

function Section({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <Eyebrow>{title}</Eyebrow>
      <p className="mt-1.5 text-[12px] leading-relaxed text-ink-soft">{body}</p>
    </div>
  )
}

function Prediction({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone: 'nominal' | 'critical' | 'elevated' | 'neutral'
}) {
  const colour = {
    nominal: 'text-nominal',
    critical: 'text-critical',
    elevated: 'text-elevated',
    neutral: 'text-ink-soft',
  }[tone]

  return (
    <div className="rounded-lg border border-ink/8 bg-ink/[0.025] px-3 py-2.5">
      <p className="text-[9px] tracking-[0.1em] text-ink-faint uppercase">{label}</p>
      <p className={cn('tabular mt-1 text-[16px] font-semibold tracking-tight', colour)}>
        {value}
      </p>
    </div>
  )
}
