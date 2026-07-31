import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import {
  Check,
  Copy,
  Eye,
  FlaskConical,
  ListChecks,
  Loader2,
  LogOut,
  RotateCcw,
  Table2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Eyebrow } from '@/components/ui/panel'
import { useAuth } from '@/store/AuthContext'
import { cn } from '@/lib/utils'
import { useLab } from './LabContext'
import { PhotonLegend } from './PhotonGlyph'
import {
  BasisStep,
  BitsStep,
  EncodeStep,
  MessageStep,
  TransmitStep,
} from './AliceLab'
import { CompareStep, MeasureStep } from './BobLab'
import { AmplifyStep, DecisionStep, DeliveryStep, SampleStep } from './Distillation'
import { EveStep } from './EveLab'
import { LabTable } from './LabTable'
import { SecureChat } from '@/features/comms/SecureChat'
import { Scorecard } from './Scorecard'
import { useMode } from './ModeContext'
import type { StepState } from './StepCard'
import type { AttackKey, LabStage } from '@/types'
import { LAB_STAGE_ORDER } from '@/types'

/* -------------------------------------------------------------------------- */
/*  Stage bookkeeping                                                         */
/* -------------------------------------------------------------------------- */

/**
 * Which protocol stage each card is waiting for.
 *
 * A card is `done` once the protocol has passed its stage, `active` at it, and
 * `locked` before. Deriving this from one table keeps the cards from disagreeing
 * with each other about where the run is.
 */
const STEP_STAGE: Record<string, LabStage> = {
  message: 'created',
  bits: 'message_staged',
  bases: 'bits_ready',
  encode: 'bases_ready',
  transmit: 'encoded',
  eve: 'in_flight',
  measure: 'received',
  compare: 'measured',
  sample: 'compared',
  decision: 'sampled',
  amplify: 'sampled',
  delivery: 'key_ready',
}

function stateFor(step: keyof typeof STEP_STAGE, stageIndex: number): StepState {
  const target = LAB_STAGE_ORDER.indexOf(STEP_STAGE[step] as LabStage)
  if (stageIndex > target) return 'done'
  if (stageIndex === target) return 'active'
  return 'locked'
}

const STAGE_LABEL: Record<LabStage, string> = {
  created: 'Message',
  message_staged: 'Bits',
  bits_ready: 'Bases',
  bases_ready: 'Encoding',
  encoded: 'Transmission',
  in_flight: 'In flight',
  received: 'Measurement',
  measured: 'Comparison',
  compared: 'QBER',
  sampled: 'Decision',
  key_ready: 'Encryption',
  encrypted: 'Delivery',
  delivered: 'Complete',
  aborted: 'Aborted',
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Two ways to read the same run.
 *
 * `steps` is the protocol as a sequence — one card per thing a person does.
 * `table` is the protocol as a lifecycle — one row per photon, every column a
 * thing that happened to it. Neither replaces the other, and the choice is
 * remembered per window so a demo does not snap back on every navigation.
 */
type LabView = 'steps' | 'table'

const VIEW_KEY = 'quantumsolve.lab.view'

const recallView = (): LabView => {
  try {
    return window.sessionStorage.getItem(VIEW_KEY) === 'steps' ? 'steps' : 'table'
  } catch {
    return 'table'
  }
}

export default function LabPage() {
  const { user } = useAuth()
  const { view } = useLab()
  const role = user?.role ?? 'observer'
  const [layout, setLayout] = useState<LabView>(recallView)

  useEffect(() => {
    try {
      window.sessionStorage.setItem(VIEW_KEY, layout)
    } catch {
      /* private mode — the preference simply will not survive a reload */
    }
  }, [layout])

  useEffect(() => {
    if (layout !== 'steps') return
    if (role === 'observer' && view?.stage) {
      const el = document.getElementById(`stage-${view.stage}`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [layout, role, view?.stage])

  if (!view) return <LabSetup />

  const stageIndex = view.stage_index
  const isAlice = role === 'alice'
  const isBob = role === 'bob'
  const isEve = role === 'eve'
  const isObserver = role === 'observer'
  // The spectator watches every hand, so every step is "theirs" to see — but
  // never to drive; the buttons stay off because the server would refuse them.
  const endpoint = isAlice || isBob || isObserver

  return (
    <div
      className={cn(
        'mx-auto w-full space-y-4 p-4 pb-16',
        layout === 'table' ? 'max-w-[1180px]' : 'max-w-[880px]',
      )}
    >
      {isObserver && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-3 rounded-xl border border-quantum/20 bg-quantum/5 px-4 py-3"
        >
          <Eye className="size-5 shrink-0 text-quantum" />
          <span className="text-[13px] text-quantum-bright">
            Spectator mode — every hand is visible from here, and none of them is yours to
            play.
          </span>
        </motion.div>
      )}

      <LabHeader layout={layout} onLayout={setLayout} />

      <StageRail stage={view.stage} stageIndex={stageIndex} />

      {layout === 'table' ? (
        <>
          <LabTable role={role} />

          {/* Eve's decisions are per-photon but they are hers alone, so they stay
              on her own card rather than becoming a column everyone can read. */}
          {(view.params.eve_manual || isEve) && (
            <EveStep state={stateFor('eve', stageIndex)} mine={isEve} />
          )}

          {/* Sampling onwards is not a per-photon story, so the table hands back
              to the cards that already tell it properly. */}
          <SampleStep state={stateFor('sample', stageIndex)} mine={isAlice || isBob} />
          <DecisionStep state={stateFor('decision', stageIndex)} mine={isAlice || isBob} />
          <AmplifyStep state={stateFor('amplify', stageIndex)} />
          <DeliveryStep
            state={stateFor('delivery', stageIndex)}
            isAlice={isAlice}
            isBob={isBob}
          />
        </>
      ) : (
        <>
          <div id="stage-created"><MessageStep state={stateFor('message', stageIndex)} mine={isAlice} /></div>
          <div id="stage-message_staged"><BitsStep state={stateFor('bits', stageIndex)} mine={isAlice} /></div>
          <div id="stage-bits_ready"><BasisStep state={stateFor('bases', stageIndex)} mine={isAlice} /></div>
          <div id="stage-bases_ready"><EncodeStep state={stateFor('encode', stageIndex)} mine={isAlice} /></div>
          <div id="stage-encoded"><TransmitStep state={stateFor('transmit', stageIndex)} mine={isAlice} /></div>

          {/* Eve's card only earns a slot when she is actually on the line. */}
          {(view.params.eve_manual || isEve) && (
            <div id="stage-in_flight"><EveStep state={stateFor('eve', stageIndex)} mine={isEve} /></div>
          )}

          <div id="stage-received"><MeasureStep state={stateFor('measure', stageIndex)} mine={isBob} /></div>
          <div id="stage-measured"><CompareStep state={stateFor('compare', stageIndex)} mine={isAlice || isBob} /></div>
          <div id="stage-compared"><SampleStep state={stateFor('sample', stageIndex)} mine={isAlice || isBob} /></div>
          <div id="stage-sampled" className="space-y-4">
            <DecisionStep state={stateFor('decision', stageIndex)} mine={isAlice || isBob} />
            <AmplifyStep state={stateFor('amplify', stageIndex)} />
          </div>
          <div id="stage-key_ready">
            <DeliveryStep
              state={stateFor('delivery', stageIndex)}
              isAlice={isAlice}
              isBob={isBob}
            />
          </div>
        </>
      )}

      {/* The key outlives the run that produced it: once it exists, Alice and Bob
          keep talking under it without redistributing anything. */}
      <SecureChat />

      <Scorecard />

      {!endpoint && !isEve && (
        <p className="text-center text-[11px] text-ink-faint">
          You are watching, not participating.
        </p>
      )}

      <PhotonLegend className="justify-center pt-2" />
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  Header                                                                    */
/* -------------------------------------------------------------------------- */

function LabHeader({
  layout,
  onLayout,
}: {
  layout: LabView
  onLayout: (next: LabView) => void
}) {
  const { view, restart, leave, busy, refusal } = useLab()
  const { user } = useAuth()
  const { mode } = useMode()
  const [copied, setCopied] = useState(false)
  if (!view) return null

  const canDrive = user?.permissions.includes('compose') ?? false

  const copy = () => {
    void navigator.clipboard.writeText(view.session_id)
    setCopied(true)
    toast.success('Session identifier copied')
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="glass rounded-2xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FlaskConical className="size-4 text-quantum" />
            <h1 className="text-[15px] font-semibold tracking-tight text-ink">
              {mode === 'challenge'
                ? 'Challenge'
                : mode === 'learning'
                  ? 'Learning Mode'
                  : 'Laboratory Mode'}
            </h1>
          </div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-ink-mute">
            {mode === 'challenge'
              ? 'No hints. Run the protocol, then find out how you did.'
              : mode === 'learning'
                ? 'Every step of BB84, explained as you perform it.'
                : 'Every step of BB84, driven by hand. Nothing advances until someone makes it.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ViewSwitch layout={layout} onLayout={onLayout} />
          <button
            type="button"
            onClick={copy}
            className="tabular inline-flex items-center gap-1.5 rounded-lg border border-ink/10 bg-ink/[0.03] px-2.5 py-1.5 text-[11px] text-ink-mute transition-colors hover:border-ink/20 hover:text-ink"
            title="Copy the session identifier so another window can join"
          >
            {copied ? <Check className="size-3 text-nominal" /> : <Copy className="size-3" />}
            {view.session_id}
          </button>
          {canDrive && (
            <Button size="sm" variant="outline" onClick={() => void restart(true)} disabled={busy === 'restart'}>
              {busy === 'restart' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RotateCcw className="size-4" />
              )}
              Restart
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={leave}>
            <LogOut className="size-4" />
            Leave
          </Button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Badge tone="quantum">{view.params.photon_count} photons</Badge>
        <Badge tone="neutral">
          noise {(view.params.channel_noise * 100).toFixed(1)}%
        </Badge>
        <Badge tone="neutral">
          threshold {(view.params.qber_threshold * 100).toFixed(1)}%
        </Badge>
        {view.params.attack !== 'none' && (
          <Badge tone="eve" dot pulse>
            {view.params.attack.replace(/_/g, ' ')}
          </Badge>
        )}
        {view.params.eve_manual && (
          <Badge tone="eve" dot>
            Eve on the line
          </Badge>
        )}
      </div>

      {refusal && (
        <p className="mt-3 rounded-lg border border-critical/30 bg-critical/8 px-3 py-2 text-[11px] leading-relaxed text-ink-soft">
          <span className="font-semibold text-critical">Step refused: </span>
          {refusal}
        </p>
      )}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  View switch                                                               */
/* -------------------------------------------------------------------------- */

const VIEW_OPTIONS: { id: LabView; label: string; icon: typeof Table2; hint: string }[] = [
  {
    id: 'table',
    label: 'Table',
    icon: Table2,
    hint: 'One row per photon, every column updating live',
  },
  {
    id: 'steps',
    label: 'Steps',
    icon: ListChecks,
    hint: 'The protocol as a sequence of cards, one per action',
  },
]

function ViewSwitch({
  layout,
  onLayout,
}: {
  layout: LabView
  onLayout: (next: LabView) => void
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Laboratory layout"
      className="flex items-center gap-0.5 rounded-lg border border-ink/10 bg-ink/[0.03] p-0.5"
    >
      {VIEW_OPTIONS.map((option) => {
        const Icon = option.icon
        const active = layout === option.id
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={option.hint}
            onClick={() => onLayout(option.id)}
            className={cn(
              'relative flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors duration-200',
              active ? 'text-ink' : 'text-ink-faint hover:text-ink-soft',
            )}
          >
            {active && (
              <motion.span
                layoutId="lab-view-active"
                className="absolute inset-0 rounded-md bg-ink/8"
                transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
              />
            )}
            <Icon className={cn('relative size-3.5', active && 'text-quantum')} />
            <span className="relative">{option.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  Stage rail                                                                */
/* -------------------------------------------------------------------------- */

function StageRail({ stage, stageIndex }: { stage: LabStage; stageIndex: number }) {
  return (
    <div className="glass flex items-center gap-1 overflow-x-auto rounded-2xl px-3 py-2.5">
      {LAB_STAGE_ORDER.map((entry, index) => {
        const done = index < stageIndex
        const active = index === stageIndex
        return (
          <div key={entry} className="flex shrink-0 items-center gap-1">
            <div
              className={cn(
                'flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-medium transition-colors duration-300',
                active && 'bg-quantum/12 text-quantum-bright',
                done && 'text-nominal',
                !active && !done && 'text-ink-faint',
              )}
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  active ? 'bg-quantum-bright' : done ? 'bg-nominal' : 'bg-ink/20',
                )}
              />
              {STAGE_LABEL[entry]}
            </div>
            {index < LAB_STAGE_ORDER.length - 1 && (
              <span className={cn('h-px w-3', done ? 'bg-nominal/40' : 'bg-ink/10')} />
            )}
          </div>
        )
      })}
      <span className="sr-only">Current stage: {STAGE_LABEL[stage]}</span>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  Empty state                                                               */
/* -------------------------------------------------------------------------- */

const ATTACKS: { key: AttackKey; label: string }[] = [
  { key: 'none', label: 'No attack' },
  { key: 'intercept_resend', label: 'Intercept-resend' },
  { key: 'beam_splitting', label: 'Beam splitting' },
  { key: 'mitm', label: 'Man-in-the-middle' },
]

function LabSetup() {
  const { create, join, busy } = useLab()
  const { user } = useAuth()
  const [photons, setPhotons] = useState(16)
  const [attack, setAttack] = useState<AttackKey>('none')
  const [manualEve, setManualEve] = useState(false)
  const [joinId, setJoinId] = useState('')

  const canCreate = user?.permissions.includes('compose') ?? false

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4 p-6">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="glass rounded-2xl p-5"
      >
        <div className="flex items-center gap-2">
          <FlaskConical className="size-4 text-quantum" />
          <h1 className="text-[15px] font-semibold tracking-tight text-ink">
            Laboratory Mode
          </h1>
        </div>
        <p className="mt-1.5 text-[12px] leading-relaxed text-ink-mute">
          Run BB84 by hand — choose the bits, pick a polarisation for every
          photon, send them across, and watch what survives. Alice opens the
          laboratory; everyone else joins it.
        </p>

        {canCreate ? (
          <div className="mt-5 space-y-4">
            <div>
              <Eyebrow className="mb-2 block">Photons</Eyebrow>
              <div className="flex flex-wrap gap-2">
                {[8, 16, 24, 32].map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => setPhotons(count)}
                    className={cn(
                      'tabular rounded-lg border px-3 py-1.5 text-[12px] font-semibold transition-all duration-200',
                      photons === count
                        ? 'border-quantum/45 bg-quantum/12 text-quantum-bright'
                        : 'border-ink/12 bg-ink/[0.03] text-ink-mute hover:border-ink/25 hover:text-ink',
                    )}
                  >
                    {count}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[10.5px] text-ink-faint">
                Small on purpose — every photon here is one you click.
              </p>
            </div>

            <div>
              <Eyebrow className="mb-2 block">Adversary</Eyebrow>
              <div className="flex flex-wrap gap-2">
                {ATTACKS.map((entry) => (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => {
                      setAttack(entry.key)
                      if (entry.key !== 'none') setManualEve(false)
                    }}
                    className={cn(
                      'rounded-lg border px-3 py-1.5 text-[11.5px] font-medium transition-all duration-200',
                      attack === entry.key
                        ? entry.key === 'none'
                          ? 'border-nominal/40 bg-nominal/10 text-nominal'
                          : 'border-eve/45 bg-eve/12 text-eve'
                        : 'border-ink/12 bg-ink/[0.03] text-ink-mute hover:border-ink/25 hover:text-ink',
                    )}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-ink/10 bg-ink/[0.02] p-3">
              <input
                type="checkbox"
                checked={manualEve}
                onChange={(event) => {
                  setManualEve(event.target.checked)
                  if (event.target.checked) setAttack('none')
                }}
                className="mt-0.5 size-3.5 accent-[var(--color-eve)]"
              />
              <span className="text-[11.5px] leading-relaxed text-ink-soft">
                <span className="font-semibold text-ink">Let Eve play herself.</span>{' '}
                The photons stall mid-flight until whoever is signed in as Eve
                rules on each one. Replaces the scripted adversary above.
              </span>
            </label>

            <Button
              variant="primary"
              className="w-full"
              onClick={() =>
                void create({
                  photon_count: photons,
                  channel_noise: 0,
                  attack,
                  eve_manual: manualEve,
                })
              }
              disabled={busy === 'create'}
            >
              {busy === 'create' && <Loader2 className="size-4 animate-spin" />}
              Open the laboratory
            </Button>
          </div>
        ) : (
          <p className="mt-4 rounded-lg border border-ink/8 bg-ink/[0.03] px-3 py-2 text-[11.5px] leading-relaxed text-ink-mute">
            Alice opens the laboratory. Once she does, this console joins it
            automatically — or paste her session identifier below.
          </p>
        )}
      </motion.div>

      <div className="glass rounded-2xl p-5">
        <Eyebrow className="mb-2 block">Join an existing session</Eyebrow>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (joinId.trim()) void join(joinId.trim())
          }}
          className="flex gap-2"
        >
          <input
            value={joinId}
            onChange={(event) => setJoinId(event.target.value)}
            placeholder="Session identifier"
            aria-label="Session identifier"
            className="tabular h-9.5 min-w-0 flex-1 rounded-lg border border-ink/12 bg-ink/[0.03] px-3 text-[12px] text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-quantum/50"
          />
          <Button type="submit" variant="secondary" disabled={!joinId.trim()}>
            Join
          </Button>
        </form>
      </div>
    </div>
  )
}
