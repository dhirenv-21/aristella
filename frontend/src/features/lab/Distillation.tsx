import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  Filter,
  Loader2,
  Lock,
  LockOpen,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sigma,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Eyebrow } from '@/components/ui/panel'
import { useAuth } from '@/store/AuthContext'
import { cn } from '@/lib/utils'
import { useLab } from './LabContext'
import { StepCard, NotYourStep, type StepState } from './StepCard'

const pct = (value: number | null | undefined, digits = 2): string =>
  value === null || value === undefined ? '—' : `${(value * 100).toFixed(digits)}%`

/* -------------------------------------------------------------------------- */
/*  Step 8 — sample the key to measure QBER                                   */
/* -------------------------------------------------------------------------- */

/** Error rate a full intercept-resend attack produces on the sifted key. */
const INTERCEPT_QBER = 0.25

/**
 * Chance a sample of `size` bits shows no errors at all while Eve is in fact
 * reading everything. Each checked bit is wrong with probability 0.25, so a
 * short sample clears a thoroughly tapped channel alarmingly often — two bits
 * miss her 56% of the time.
 */
const missChance = (size: number): number => (1 - INTERCEPT_QBER) ** size

/**
 * A textbook 10–30% sample assumes thousands of photons. A hand-driven run has
 * a dozen sifted bits, where 10% means *one* bit and detection becomes a coin
 * toss — so short runs are offered proportionally bigger samples.
 */
const fractionsFor = (sifted: number): number[] =>
  sifted <= 24 ? [0.3, 0.5, 0.6] : [0.1, 0.2, 0.3]

export function SampleStep({ state, mine }: { state: StepState; mine: boolean }) {
  const { view, sample, restart, busy } = useLab()
  const { user } = useAuth()
  const canCompose = user?.permissions.includes('compose') ?? false
  const sampled = (view?.stage_index ?? 0) >= 9
  const revealed = view?.photons.filter((p) => p.sampled) ?? []
  const siftedCount = view?.sifted_indices.length ?? 0

  const options = fractionsFor(siftedCount)
  const [chosen, setChosen] = useState<number | null>(null)
  const fraction = chosen ?? (options[1] as number)
  const setFraction = setChosen
  const plannedSize = Math.max(1, Math.round(siftedCount * fraction))
  const blindSpot = missChance(plannedSize)

  return (
    <StepCard
      step={8}
      title="Spend part of the key to check the channel"
      owner="both"
      state={state}
      what="A random slice of the sifted key is read out loud by both sides and compared bit for bit."
      why="Alice and Bob now believe they hold identical bits. The only way to know is to check some — and checking means announcing them, which burns them. Those bits can never be key material again. That is the price of finding out whether anyone was listening, and it is always worth paying."
      underAttack="Every bit Eve corrupted has a chance of landing in this sample. She cannot know which positions get checked, so she cannot avoid them. A big enough sample makes hiding statistically hopeless."
    >
      <div className="space-y-3">
        {!sampled && siftedCount === 0 ? (
          // Alice and Bob disagreed on every basis. Improbable, not impossible —
          // and with nothing sifted there is no key to sample, so the only way
          // on is another run. Saying so beats leaving a dead control on screen.
          <div className="space-y-2">
            <div className="flex items-start gap-2 rounded-lg border border-elevated/30 bg-elevated/8 p-3">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-elevated" />
              <div>
                <p className="text-[12px] font-semibold text-elevated">
                  Nothing survived sifting
                </p>
                <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-soft">
                  Alice and Bob picked opposite bases on every photon. With a
                  short run that is rare but perfectly possible — about a
                  1-in-256 chance over eight photons — and it is not an attack.
                  There is simply no shared key material to check. Restart and
                  send another batch; longer runs make this vanishingly unlikely.
                </p>
              </div>
            </div>
            {/* Restarting re-stages Alice's message, so it is her call. */}
            {canCompose ? (
              <Button variant="primary" onClick={() => void restart(true)} disabled={busy === 'restart'}>
                {busy === 'restart' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <RotateCcw className="size-4" />
                )}
                Restart with the same message
              </Button>
            ) : (
              <p className="text-[11px] text-ink-mute">Waiting for Alice to send another batch.</p>
            )}
          </div>
        ) : !sampled ? (
          <>
            <p className="text-[11.5px] text-ink-mute">
              {siftedCount} sifted bits available. A larger sample gives a more
              confident QBER estimate and leaves less key behind.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {options.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFraction(value)}
                  className={cn(
                    'tabular rounded-lg border px-3 py-1.5 text-[12px] font-semibold transition-all duration-200',
                    fraction === value
                      ? 'border-quantum bg-quantum/20 text-quantum-bright ring-1 ring-quantum shadow-[0_0_8px_rgba(var(--color-quantum),0.3)]'
                      : 'border-ink/12 bg-ink/[0.03] text-ink-mute hover:border-ink/25 hover:text-ink',
                  )}
                >
                  {Math.round(value * 100)}%
                  <span className="ml-1.5 text-[10px] font-normal opacity-70">
                    ≈{Math.max(1, Math.round(siftedCount * value))} bits
                  </span>
                </button>
              ))}
            </div>

            {/* The sample is the entire detection mechanism, and on a run this
                short it can quietly be too weak to work. Saying so is the
                difference between teaching BB84 and appearing to disprove it. */}
            <div
              className={cn(
                'flex items-start gap-2 rounded-lg border p-2.5',
                blindSpot > 0.1
                  ? 'border-elevated/30 bg-elevated/8'
                  : 'border-ink/8 bg-ink/[0.02]',
              )}
            >
              {blindSpot > 0.1 && (
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-elevated" />
              )}
              <p className="text-[11px] leading-relaxed text-ink-mute">
                Checking <span className="tabular text-ink-soft">{plannedSize}</span>{' '}
                {plannedSize === 1 ? 'bit' : 'bits'} against an eavesdropper who
                is reading everything:{' '}
                <span
                  className={cn(
                    'tabular font-semibold',
                    blindSpot > 0.1 ? 'text-elevated' : 'text-nominal',
                  )}
                >
                  {(blindSpot * 100).toFixed(0)}%
                </span>{' '}
                chance she slips through unseen.
                {blindSpot > 0.1 &&
                  ' Take a larger sample, or run more photons — this is a limit of the sample size, not of the protocol.'}
              </p>
            </div>
            {mine ? (
              <Button
                variant="primary"
                onClick={() => void sample(fraction)}
                disabled={busy === 'sample' || siftedCount === 0}
              >
                {busy === 'sample' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Sigma className="size-4" />
                )}
                Reveal the sample
              </Button>
            ) : (
              <NotYourStep owner="both" />
            )}
          </>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {revealed.map((photon, position) => {
                const wrong = photon.error === true
                return (
                  <motion.div
                    key={photon.index}
                    initial={{ opacity: 0, y: -6 }}
                    animate={
                      wrong
                        ? { opacity: 1, y: 0, x: [0, -3, 3, -2, 2, 0] }
                        : { opacity: 1, y: 0 }
                    }
                    transition={{
                      delay: Math.min(position * 0.07, 1.4),
                      duration: wrong ? 0.4 : 0.3,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                    className={cn(
                      'tabular flex flex-col items-center gap-0.5 rounded-lg border px-2 py-1.5 text-[11px] transition-all',
                      wrong
                        ? 'border-critical/60 bg-critical/10 text-critical ring-1 ring-critical/40 shadow-[0_0_8px_rgba(239,68,68,0.2)]'
                        : 'border-nominal/40 bg-nominal/10 text-nominal ring-1 ring-nominal/40',
                    )}
                    title={`Position ${photon.index + 1}: Alice ${photon.alice_bit}, Bob ${photon.bob_bit}`}
                  >
                    <span className="text-[9px] opacity-60">#{photon.index + 1}</span>
                    <span className="font-semibold">
                      {photon.alice_bit}
                      <span className="opacity-50">/</span>
                      {photon.bob_bit}
                    </span>
                    {/* Never colour alone: the mismatch carries a glyph too. */}
                    <span className="text-[9px] font-semibold">{wrong ? '✕' : '✓'}</span>
                  </motion.div>
                )
              })}
            </div>

            <QberReadout
              qber={view?.qber ?? null}
              threshold={view?.params.qber_threshold ?? 0.11}
              sampleSize={revealed.length}
              errors={revealed.filter((p) => p.error).length}
            />
          </div>
        )}
      </div>
    </StepCard>
  )
}

function QberReadout({
  qber,
  threshold,
  sampleSize,
  errors,
}: {
  qber: number | null
  threshold: number
  sampleSize: number
  errors: number
}) {
  const breached = qber !== null && qber > threshold
  const ratio = qber === null ? 0 : Math.min(1, qber / Math.max(threshold * 2, 0.001))

  return (
    <div className="rounded-xl border border-ink/8 bg-ink/[0.02] p-3">
      <div className="flex items-baseline justify-between">
        <Eyebrow>Quantum bit error rate</Eyebrow>
        <span
          className={cn(
            'tabular text-[20px] font-semibold tracking-tight',
            breached ? 'text-critical' : 'text-nominal',
          )}
        >
          {pct(qber)}
        </span>
      </div>

      <div className="relative mt-8 h-1.5 rounded-full bg-ink/8">
        <motion.div
          initial={{ width: 0, backgroundColor: 'var(--color-nominal)' }}
          animate={{
            width: `${ratio * 100}%`,
            backgroundColor: breached ? 'var(--color-critical)' : (ratio > 0.7 ? '#f59e0b' : 'var(--color-nominal)')
          }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className={cn('h-full rounded-full', breached && 'shadow-[0_0_16px_rgba(239,68,68,0.4)]')}
        />
        {/* The abort threshold, drawn where it actually sits. */}
        <div
          className="absolute -top-6 bottom-0 w-px bg-ink/40"
          style={{ left: `${(threshold / Math.max(threshold * 2, 0.001)) * 100}%` }}
          aria-hidden
        >
          <span className="absolute -top-3 -translate-x-1/2 whitespace-nowrap text-[10px] font-medium text-ink-mute">
            Threshold
          </span>
        </div>
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-ink-mute">
        {errors} of {sampleSize} revealed bits disagree. The abort threshold is{' '}
        <span className="tabular text-ink-soft">{pct(threshold, 1)}</span> — below
        it, error correction and privacy amplification can still produce a key
        Eve does not know.
      </p>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  Step 9 — the decision                                                     */
/* -------------------------------------------------------------------------- */

export function DecisionStep({ state, mine }: { state: StepState; mine: boolean }) {
  const { view, amplify, restart, busy } = useLab()
  const stageIndex = view?.stage_index ?? 0
  const sampled = stageIndex >= 9
  const distilled = stageIndex >= 10
  const aborted = view?.aborted
  const authenticated = view?.authenticated
  const sampleSize = view?.sample_indices.length ?? 0
  const blindSpot = missChance(sampleSize)
  const weakEvidence = sampleSize > 0 && blindSpot > 0.1

  if (!sampled) {
    return (
      <StepCard
        step={9}
        title="Decide whether to trust the channel"
        owner="both"
        state={state}
        what="Compare the measured error rate against the abort threshold."
        why="This is the moment BB84 exists for. Classical key exchange has no equivalent: there is no measurement you can run on an intercepted Diffie-Hellman handshake that tells you it was intercepted."
      />
    )
  }

  return (
    <StepCard
      step={9}
      title={aborted ? 'Channel compromised' : 'Channel accepted'}
      owner="both"
      state={state}
      what={
        aborted
          ? 'The evidence says someone was on the line. The key is thrown away.'
          : 'The error rate is within bounds. What remains can be distilled into a secret key.'
      }
      why="Eavesdropping is not prevented here — it is detected. Alice and Bob cannot stop Eve from listening, but they can refuse to use a key she may have touched, and that refusal is what keeps the message safe."
    >
      <div className="space-y-3">
        <AnimatePresence mode="wait">
          {aborted ? (
            <motion.div
              key="aborted"
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              className="flex items-start gap-3 rounded-xl border border-critical/50 bg-critical/10 p-3 shadow-[0_0_12px_rgba(239,68,68,0.15)] ring-1 ring-critical/20"
            >
              <motion.div animate={{ x: [0, -4, 4, -3, 3, 0] }} transition={{ duration: 0.4, delay: 0.1 }}>
                <ShieldAlert className="mt-0.5 size-5 shrink-0 text-critical" />
              </motion.div>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold tracking-tight text-critical">
                  ⚠ Possible Eavesdropper Detected
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                  {authenticated === false
                    ? 'Authentication failed — the classical channel is being relayed'
                    : aborted === 'qber_above_threshold'
                      ? `${pct(view?.qber)} of the checked bits disagreed, against a ${pct(view?.params.qber_threshold, 1)} threshold. Somebody measured these photons in flight.`
                      : 'Session aborted'}
                </p>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="accepted"
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              className="flex items-start gap-3 rounded-xl border border-nominal/50 bg-nominal/10 p-3 shadow-[0_0_12px_rgba(34,197,94,0.15)] ring-1 ring-nominal/20"
            >
              <motion.div animate={{ scale: [1, 1.3, 1] }} transition={{ duration: 0.5, delay: 0.1 }}>
                <ShieldCheck className="mt-0.5 size-5 shrink-0 text-nominal drop-shadow-[0_0_6px_rgba(34,197,94,0.6)]" />
              </motion.div>
              <div className="min-w-0">
                <p className="text-[13px] font-semibold tracking-tight text-nominal">
                  ✓ Secure Channel Established — Ready for encryption
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-ink-soft">
                  {`${pct(view?.qber)} error rate, inside the ${pct(view?.params.qber_threshold, 1)} threshold, and the classical channel authenticated.`}
                </p>
                {weakEvidence && (
                  <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-elevated">
                    <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                    Only {sampleSize} {sampleSize === 1 ? 'bit was' : 'bits were'} checked. A full intercept-resend attack would have escaped a sample this small about {(blindSpot * 100).toFixed(0)}% of the time, so "clean" here means "not caught", not "not tapped".
                  </p>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {mine && !distilled && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant={aborted ? 'primary' : 'outline'}
              onClick={() => void restart(true)}
              disabled={busy === 'restart'}
            >
              {busy === 'restart' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RotateCcw className="size-4" />
              )}
              Restart the protocol
            </Button>
            <Button
              variant={aborted ? 'outline' : 'primary'}
              onClick={() => void amplify()}
              disabled={busy === 'amplify' || !!aborted}
              title={
                aborted
                  ? 'Refused: the engine will not distil a key from a channel this noisy.'
                  : undefined
              }
            >
              {busy === 'amplify' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Filter className="size-4" />
              )}
              Privacy amplification
            </Button>
          </div>
        )}

        {mine && aborted && (
          <p className="flex items-start gap-2 text-[11px] leading-relaxed text-ink-mute">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-elevated" />
            Amplification is greyed out here, and the server would refuse it
            anyway — no interface can talk it into distilling a key from a
            channel this noisy. Restarting is the only way forward.
          </p>
        )}

        {!mine && !distilled && <NotYourStep owner="both" />}
      </div>
    </StepCard>
  )
}

/* -------------------------------------------------------------------------- */
/*  Step 10 — amplification result                                            */
/* -------------------------------------------------------------------------- */

export function AmplifyStep({ state }: { state: StepState }) {
  const { view } = useLab()
  const distilled = (view?.stage_index ?? 0) >= 10
  const summary = (view?.summary ?? {}) as Record<string, number>

  const stages = [
    { label: 'Photons sent', value: view?.params.photon_count ?? 0, tone: 'text-ink-soft' },
    { label: 'Sifted', value: view?.sifted_indices.length ?? 0, tone: 'text-quantum-bright' },
    {
      label: 'After sampling',
      value: (view?.sifted_indices.length ?? 0) - (view?.sample_indices.length ?? 0),
      tone: 'text-photon',
    },
    { label: 'Secret key', value: view?.key_length ?? 0, tone: 'text-nominal' },
  ]
  const widest = Math.max(1, ...stages.map((s) => s.value))

  return (
    <StepCard
      step={10}
      title="Distil a key Eve cannot know"
      owner="both"
      state={state}
      what="Hash the surviving bits down to a shorter string, discarding exactly as much as leaked."
      why="Error correction fixes the remaining mismatches, but it does so over the public channel — so it hands Eve information as it goes. Privacy amplification pays that back: compress the key by at least what leaked, and what comes out is something no one else knows any part of. A shorter key you fully own beats a longer one you share."
      underAttack="This is the only defence against beam splitting, which produces no errors at all. Eve holds real bits from the multi-photon pulses; amplification simply removes more than she has."
    >
      {distilled ? (
        <div className="space-y-3">
          <div className="space-y-4">
            {stages.map((stage, index) => {
              const prevValue = index > 0 ? stages[index - 1].value : stage.value;
              return (
                <div key={stage.label} className="relative">
                  {index > 0 && (
                    <div className="absolute -top-3 left-[7.5rem] flex w-5 justify-center text-ink/20">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 2v20M12 22l4-4M12 22l-4-4"/>
                      </svg>
                    </div>
                  )}
                  <div className="flex items-center gap-3">
                    <span className="w-28 shrink-0 text-[11px] text-ink-mute">{stage.label}</span>
                    <div className="h-5 min-w-0 flex-1 overflow-hidden rounded-md bg-ink/6">
                      <motion.div
                        initial={{ width: `${(prevValue / widest) * 100}%` }}
                        animate={{ width: `${(stage.value / widest) * 100}%` }}
                        transition={{
                          delay: index * 0.2,
                          duration: 0.7,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className={cn(
                          'h-full rounded-md',
                          index === 3 ? 'bg-nominal/45' : 'bg-quantum/30',
                        )}
                      >
                        {index === 3 && (
                          <motion.div
                            animate={{ x: ['-100%', '200%'] }}
                            transition={{ repeat: Infinity, duration: 1.5, ease: 'linear' }}
                            className="h-full w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent"
                          />
                        )}
                      </motion.div>
                    </div>
                    <span className={cn('tabular w-10 shrink-0 text-right text-[12px] font-semibold', stage.tone)}>
                      {stage.value}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="nominal" dot>
              {view?.key_length} secret bits
            </Badge>
            <Badge tone="neutral">
              Eve's information {pct(summary['eve_information'] ?? 0)}
            </Badge>
            <Badge tone="neutral">
              Reconciliation leak {pct(summary['leak_fraction'] ?? 0)}
            </Badge>
          </div>

          {view?.key_preview && (
            <div className="rounded-lg border border-ink/8 bg-ink/[0.02] p-2.5">
              <Eyebrow className="mb-1 block">Shared secret</Eyebrow>
              <p className="tabular break-all text-[11px] leading-relaxed text-nominal">
                {view.key_preview.split('').map((char, i) => (
                  <motion.span
                    key={i}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: i * 0.05 + 1, duration: 0.1 }}
                  >
                    {char}
                  </motion.span>
                ))}
                {view.key_length > view.key_preview.length && '…'}
              </p>
            </div>
          )}
        </div>
      ) : (
        <p className="text-[11.5px] text-ink-mute">
          Waiting on the decision above.
        </p>
      )}
    </StepCard>
  )
}

/* -------------------------------------------------------------------------- */
/*  Steps 11 & 12 — the message finally moves                                 */
/* -------------------------------------------------------------------------- */

export function DeliveryStep({
  state,
  isAlice,
  isBob,
}: {
  state: StepState
  isAlice: boolean
  isBob: boolean
}) {
  const { view, encrypt, decrypt, busy } = useLab()
  const stageIndex = view?.stage_index ?? 0
  const encrypted = stageIndex >= 11
  const decryption = view?.decryption

  return (
    <StepCard
      step={11}
      title="Encrypt, send, decrypt"
      owner="both"
      state={state}
      what="Alice encrypts under the distilled key; Bob opens it with his identical copy."
      why="Everything before this was key distribution — the message itself never touched the quantum channel. Now it moves over an ordinary link, protected by a key that two people hold and nobody else does. That is the whole payoff: the quantum part exists so this classical part is safe."
    >
      <div className="space-y-3">
        {isAlice && !encrypted && (
          <Button variant="primary" onClick={() => void encrypt()} disabled={busy === 'encrypt'}>
            {busy === 'encrypt' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Lock className="size-4" />
            )}
            Encrypt the message
          </Button>
        )}

        <AnimatePresence>
          {view?.encrypted?.hex_preview && (
            <motion.div
              initial={{ opacity: 0, y: 8, filter: 'blur(10px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-lg border border-ink/8 bg-ink/[0.02] p-2.5"
            >
              <Eyebrow className="mb-1 block">Ciphertext</Eyebrow>
              <p className="tabular break-all text-[11px] leading-relaxed text-ink-soft">
                {view.encrypted.hex_preview}…
              </p>
            </motion.div>
          )}
        </AnimatePresence>

        {isBob && encrypted && !decryption?.allowed && (
          <Button variant="primary" onClick={() => void decrypt()} disabled={busy === 'decrypt'}>
            {busy === 'decrypt' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <LockOpen className="size-4" />
            )}
            Decrypt
          </Button>
        )}

        {decryption && !decryption.allowed && (
          <div className="flex items-start gap-2 rounded-lg border border-critical/35 bg-critical/8 p-3">
            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-critical" />
            <div>
              <p className="text-[12px] font-semibold text-critical">Decryption refused</p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-soft">
                {decryption.reason}
              </p>
            </div>
          </div>
        )}

        {decryption?.allowed && decryption.plaintext && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97, filter: 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-xl border border-nominal/50 bg-nominal/10 p-4 text-center shadow-[0_0_15px_rgba(34,197,94,0.1)] ring-1 ring-nominal/20 backdrop-blur-sm"
          >
            <Eyebrow className="text-nominal/70">Recovered plaintext</Eyebrow>
            <p className="mt-1.5 text-[18px] font-semibold tracking-tight text-ink">
              {decryption.plaintext.split('').map((char, i) => (
                <motion.span
                  key={i}
                  initial={{ opacity: 0, filter: 'blur(4px)' }}
                  animate={{ opacity: 1, filter: 'blur(0px)' }}
                  transition={{ delay: i * 0.02, duration: 0.3 }}
                >
                  {char}
                </motion.span>
              ))}
            </p>
            <p className="mt-2 flex items-center justify-center gap-1.5 text-[12px] font-semibold text-nominal">
              <ShieldCheck className="size-4" />
              ✓ Secure Quantum Communication Established
            </p>
          </motion.div>
        )}

        {decryption?.allowed && !decryption.plaintext && (
          <p className="text-[11.5px] text-ink-mute">
            Bob has opened the message. The plaintext appears on his console only.
          </p>
        )}

        {!isAlice && !isBob && !decryption && <NotYourStep owner="both" />}
      </div>
    </StepCard>
  )
}
