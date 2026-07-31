import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Dices, Loader2, Pencil, Radio, Send, Shield, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Eyebrow } from '@/components/ui/panel'
import { cn } from '@/lib/utils'
import { useLab } from './LabContext'
import { PhotonGlyph } from './PhotonGlyph'
import { BASIS_SYMBOL, DIAGONAL, RECTILINEAR, stateLabel } from './polarisation'
import { PHASE_LABEL, useTransmissionQueue } from './useTransmissionQueue'
import { StepCard, NotYourStep, type StepState } from './StepCard'
import type { LabView } from '@/types'

/* -------------------------------------------------------------------------- */
/*  Step 1 — the message                                                      */
/* -------------------------------------------------------------------------- */

const SUGGESTIONS = ['Hello Bob', 'Transfer approved', 'Meet at 10 AM']

export function MessageStep({ state, mine }: { state: StepState; mine: boolean }) {
  const { view, message, busy } = useLab()
  const [draft, setDraft] = useState('')

  useEffect(() => {
    if (view?.message) setDraft(view.message)
  }, [view?.message])

  return (
    <StepCard
      step={1}
      title="Write the message"
      owner="alice"
      state={state}
      what="Alice composes the plaintext she wants Bob — and nobody else — to read."
      why="The protocol is not the point; the message is. BB84 runs because Alice has something to send and no safe key to send it with, so the first thing the laboratory asks for is the thing being protected."
    >
      {mine ? (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (draft.trim()) void message(draft)
          }}
          className="space-y-3"
        >
          <Input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Type the secret message"
            maxLength={2000}
            aria-label="Message to send to Bob"
            className="h-11"
          />
          <div className="flex flex-wrap items-center gap-2">
            {SUGGESTIONS.map((text) => (
              <button
                key={text}
                type="button"
                onClick={() => setDraft(text)}
                className="rounded-md border border-ink/10 bg-ink/[0.03] px-2 py-1 text-[10.5px] text-ink-mute transition-colors hover:border-ink/20 hover:text-ink"
              >
                {text}
              </button>
            ))}
          </div>
          <Button type="submit" variant="primary" disabled={!draft.trim() || busy === 'message'}>
            {busy === 'message' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
            Stage the message
          </Button>
          {view && view.stage !== 'created' && (
            <p className="rounded-lg border border-elevated/25 bg-elevated/8 px-3 py-2 text-[11px] leading-relaxed text-ink-soft">
              <span className="font-semibold text-elevated">Secure quantum channel required. </span>
              The message cannot move until Alice and Bob share a key that nobody
              else holds. That is what the rest of this laboratory builds.
            </p>
          )}
        </form>
      ) : (
        <div className="space-y-2">
          <NotYourStep owner="alice" />
          {view?.message_staged && (
            <p className="text-[11px] text-ink-mute">
              Alice has staged a message. Its contents stay on her console until
              the key exists and the ciphertext reaches you.
            </p>
          )}
        </div>
      )}

      {view?.message && state === 'done' && (
        <AnimatePresence>
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 flex items-start gap-3 rounded-xl border border-quantum/30 bg-quantum/5 p-4 backdrop-blur-sm"
          >
            <div className="rounded-full bg-quantum/20 p-2 text-quantum shadow-[0_0_12px_rgba(59,130,246,0.3)]">
              <Shield className="size-5" />
            </div>
            <div>
              <div className="font-semibold text-quantum">Secure Quantum Channel Required</div>
              <div className="mt-1 text-[12px] text-ink-soft">
                Generate a shared secret with BB84 to encrypt this message.
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      )}
    </StepCard>
  )
}

/* -------------------------------------------------------------------------- */
/*  Step 2 — the bits                                                         */
/* -------------------------------------------------------------------------- */

/** Flip-a-cell editor. Clicking a cell toggles 0 ↔ 1. */
function BitCells({
  bits,
  onToggle,
  disabled,
}: {
  bits: number[]
  onToggle: (index: number) => void
  disabled?: boolean
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {bits.map((bit, index) => (
        <motion.button
          key={index}
          type="button"
          disabled={disabled}
          onClick={() => onToggle(index)}
          whileTap={{ scale: 0.95 }}
          animate={{ scale: bit === 1 ? [1, 1.15, 1] : [1, 1.15, 1.01, 1] }}
          transition={{ duration: 0.2 }}
          aria-label={`Photon ${index + 1}, bit ${bit}. Click to flip.`}
          className={cn(
            'tabular relative grid size-9 place-items-center rounded-lg border text-[13px] font-semibold transition-all duration-200',
            'disabled:cursor-not-allowed disabled:opacity-60',
            bit === 1
              ? 'border-quantum/40 bg-quantum/15 text-quantum-bright'
              : 'border-ink/12 bg-ink/10 text-ink-soft',
            !disabled && 'hover:border-quantum/60 hover:bg-quantum/18',
          )}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={bit}
              initial={{ y: -8, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 8, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            >
              {bit}
            </motion.span>
          </AnimatePresence>
          <span className="tabular absolute -bottom-0.5 right-1 text-[7px] text-ink-faint">
            {index + 1}
          </span>
        </motion.button>
      ))}
    </div>
  )
}

export function BitsStep({ state, mine }: { state: StepState; mine: boolean }) {
  const { view, bits: submitBits, busy } = useLab()
  const count = view?.params.photon_count ?? 16
  const committed = useMemo(
    () => view?.photons.map((p) => p.alice_bit ?? 0) ?? [],
    [view?.photons],
  )
  const [draft, setDraft] = useState<number[]>(() => Array.from({ length: count }, () => 0))
  const [manual, setManual] = useState(false)

  // Follow the committed bits until the operator starts editing by hand.
  useEffect(() => {
    if (committed.length === count && !manual) setDraft(committed)
  }, [committed, count, manual])

  useEffect(() => {
    setDraft((current) =>
      current.length === count ? current : Array.from({ length: count }, () => 0),
    )
  }, [count])

  const toggle = (index: number) => {
    setManual(true)
    setDraft((current) => current.map((bit, i) => (i === index ? bit ^ 1 : bit)))
  }

  return (
    <StepCard
      step={2}
      title="Choose the raw bits"
      owner="alice"
      state={state}
      what="One random bit per photon. This string is the raw material the final key is carved from."
      why="Alice's bits must be unpredictable. Anything an attacker could guess — a counter, a timestamp, a pattern — hands them the key without any physics being broken at all. Typing them by hand here is a teaching device, not a recommendation: real hardware uses a quantum random source."
    >
      {mine ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={manual ? 'outline' : 'secondary'}
              onClick={() => {
                setManual(false)
                void submitBits(null)
              }}
              disabled={busy === 'bits'}
            >
              {busy === 'bits' && !manual ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Dices className="size-4" />
              )}
              Generate
            </Button>
            <Button
              size="sm"
              variant={manual ? 'secondary' : 'outline'}
              onClick={() => setManual(true)}
            >
              <Pencil className="size-4" />
              Set by hand
            </Button>
            <span className="ml-auto text-[10.5px] text-ink-faint">
              Click any cell to flip it
            </span>
          </div>

          <BitCells bits={draft} onToggle={toggle} disabled={busy === 'bits'} />

          {manual && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => void submitBits(draft)}
              disabled={busy === 'bits'}
            >
              {busy === 'bits' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              Commit {draft.length} bits
            </Button>
          )}
        </div>
      ) : (
        <NotYourStep owner="alice" />
      )}
    </StepCard>
  )
}

/* -------------------------------------------------------------------------- */
/*  Step 3 — the bases                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The bit/basis grid. Each row is one photon: its bit on the left, a basis
 * toggle in the middle, and the state that pair produces on the right.
 */
export function BasisStep({ state, mine }: { state: StepState; mine: boolean }) {
  const { view, bases: submitBases, busy } = useLab()
  // Depend on the view's own array, not a fresh `?? []` — otherwise the memo
  // sees a new reference every render and never actually memoises.
  const rows = view?.photons
  const photons = useMemo(() => rows ?? [], [rows])
  const committed = useMemo(
    () => photons.map((p) => (p.alice_basis === null || p.alice_basis < 0 ? 0 : p.alice_basis)),
    [photons],
  )
  const [draft, setDraft] = useState<number[]>(committed)
  const [manual, setManual] = useState(false)

  useEffect(() => {
    if (!manual) setDraft(committed)
  }, [committed, manual])

  const toggle = (index: number) => {
    setManual(true)
    setDraft((current) =>
      current.map((basis, i) => (i === index ? (basis === RECTILINEAR ? DIAGONAL : RECTILINEAR) : basis)),
    )
  }

  const chosen = manual ? draft : committed

  return (
    <StepCard
      step={3}
      title="Choose a basis for every photon"
      owner="alice"
      state={state}
      what="Each bit is sent through either the rectilinear filter (+) or the diagonal one (×)."
      why="Two bases, forty-five degrees apart. A photon prepared in one basis and measured in the other gives a genuinely random answer — not an approximation, a physical coin flip. Alice choosing her basis at random for every single photon is what denies an eavesdropper a filter setting that works."
      underAttack="Eve has to guess a basis too. She gets it right half the time; the other half she measures through the wrong filter, destroys the state, and resends something Alice never sent."
    >
      {mine ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={manual ? 'outline' : 'secondary'}
              onClick={() => {
                setManual(false)
                void submitBases(null)
              }}
              disabled={busy === 'bases'}
            >
              {busy === 'bases' && !manual ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Dices className="size-4" />
              )}
              Generate
            </Button>
            <Button
              size="sm"
              variant={manual ? 'secondary' : 'outline'}
              onClick={() => setManual(true)}
            >
              <Pencil className="size-4" />
              Set by hand
            </Button>
          </div>

          <BasisTable
            photons={photons}
            bases={chosen}
            onToggle={toggle}
            interactive={!!photons.length && busy !== 'bases'}
          />

          {manual && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => void submitBases(draft)}
              disabled={busy === 'bases'}
            >
              {busy === 'bases' ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Sparkles className="size-4" />
              )}
              Commit {draft.length} bases
            </Button>
          )}
        </div>
      ) : (
        <NotYourStep owner="alice" />
      )}
    </StepCard>
  )
}

function BasisTable({
  photons,
  bases,
  onToggle,
  interactive,
}: {
  photons: LabView['photons']
  bases: number[]
  onToggle: (index: number) => void
  interactive: boolean
}) {
  return (
    <div className="max-h-[340px] overflow-y-auto rounded-xl border border-ink/8">
      <table className="w-full text-[12px]">
        <thead className="sticky top-0 z-10 bg-abyss/95 backdrop-blur">
          <tr className="text-left text-ink-faint">
            <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em]">#</th>
            <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em]">Bit</th>
            <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em]">Basis</th>
            <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em]">State</th>
            <th className="px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.1em]">Photon</th>
          </tr>
        </thead>
        <tbody>
          {photons.map((photon, index) => {
            const bit = photon.alice_bit ?? 0
            const basis = bases[index] ?? 0
            return (
              <tr key={photon.index} className="border-t border-ink/6">
                <td className="tabular px-3 py-1.5 text-ink-faint">{index + 1}</td>
                <td className="tabular px-3 py-1.5 font-semibold text-ink">{bit}</td>
                <td className="px-3 py-1.5">
                  <motion.button
                    type="button"
                    disabled={!interactive}
                    onClick={() => onToggle(index)}
                    whileTap={{ scale: 0.92 }}
                    aria-label={`Photon ${index + 1} basis ${BASIS_SYMBOL[basis]}. Click to switch.`}
                    className={cn(
                      'grid size-7 place-items-center rounded-md border text-[14px] font-semibold transition-all duration-200',
                      basis === RECTILINEAR
                        ? 'border-quantum/40 bg-quantum/12 text-quantum-bright'
                        : 'border-photon/40 bg-photon/12 text-photon',
                      interactive && 'hover:brightness-125',
                      !interactive && 'opacity-70',
                    )}
                  >
                    <motion.div
                      animate={{ rotate: basis === RECTILINEAR ? 0 : 90 }}
                      transition={{ type: 'spring', stiffness: 200, damping: 15 }}
                    >
                      {BASIS_SYMBOL[basis]}
                    </motion.div>
                  </motion.button>
                </td>
                <td className="tabular px-3 py-1.5 text-ink-soft">{stateLabel(bit, basis)}</td>
                <td className="px-3 py-1.5">
                  <motion.div
                    key={basis}
                    initial={{ opacity: 0.5, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.2 }}
                  >
                    <PhotonGlyph
                      bit={bit}
                      basis={basis}
                      tone={basis === RECTILINEAR ? 'rectilinear' : 'diagonal'}
                      size={22}
                    />
                  </motion.div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/*  Steps 4 & 5 — encoding and transmission                                   */
/* -------------------------------------------------------------------------- */

export function EncodeStep({ state, mine }: { state: StepState; mine: boolean }) {
  const { view, encode, busy } = useLab()
  const encoded = (view?.stage_index ?? 0) >= 4
  const photons = view?.photons ?? []

  return (
    <StepCard
      step={4}
      title="Encode the photons"
      owner="alice"
      state={state}
      what="Each (bit, basis) pair collapses into one of exactly four polarisation states."
      why="Two bits of intent — the value and the filter — become one photon carrying a single polarisation. That is the whole trick: the photon does not hold both, so nobody downstream can recover both. Measuring it in one basis destroys the answer the other basis would have given."
    >
      <div className="space-y-3">
        {encoded ? (
          <div className="flex flex-wrap gap-2">
            {photons.map((photon, index) => (
              <motion.div
                key={photon.index}
                initial={{ opacity: 0, scale: 0 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: index * 0.06, type: 'spring', stiffness: 300, damping: 25 }}
                className="relative flex flex-col items-center gap-1"
              >
                {index > 0 && (
                  <div className="absolute right-[50%] top-[15px] -z-10 h-[1px] w-full bg-ink/10" />
                )}
                <PhotonGlyph
                  bit={photon.alice_bit}
                  basis={photon.alice_basis}
                  tone={photon.alice_basis === RECTILINEAR ? 'rectilinear' : 'diagonal'}
                  size={30}
                />
                <span className="tabular text-[9px] text-ink-faint">
                  {photon.state ?? ''}
                </span>
              </motion.div>
            ))}
          </div>
        ) : (
          <p className="text-[11.5px] text-ink-mute">
            {photons.length} bit/basis pairs are ready to be prepared as photons.
          </p>
        )}

        {mine && !encoded && (
          <Button variant="primary" onClick={() => void encode()} disabled={busy === 'encode'}>
            {busy === 'encode' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Sparkles className="size-4" />
            )}
            Prepare {photons.length} photons
          </Button>
        )}
        {!mine && !encoded && <NotYourStep owner="alice" />}
      </div>
    </StepCard>
  )
}

export function TransmitStep({ state, mine }: { state: StepState; mine: boolean }) {
  const { view, transmit, busy } = useLab()
  const queue = useTransmissionQueue(view)
  const stageIndex = view?.stage_index ?? 0
  const sent = stageIndex >= 5
  const photons = view?.photons ?? []
  const manualEve = view?.params.eve_manual

  return (
    <StepCard
      step={5}
      title="Send them down the fibre"
      owner="alice"
      state={state}
      what="The queue leaves Alice's bench and crosses the quantum channel to Bob, one photon at a time."
      why="Nothing has been kept secret yet — a photon in flight is just a photon. What matters is that it cannot be copied. No-cloning means an eavesdropper has to measure it to learn anything, and measuring is exactly what leaves a mark. They go one at a time because that is what makes the mark attributable: each photon is a separate opportunity for Eve, and a separate piece of evidence against her."
      underAttack="Eve sits on this segment of the fibre. Anything she measures, she has to resend — and she can only resend what she thinks she saw."
    >
      <div className="space-y-3">
        {/* The fibre, drawn end to end: Alice's queue, the span, Bob's bench. */}
        <div className="rounded-xl border border-ink/8 bg-ink/[0.02] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <Eyebrow>
              {!sent
                ? `Queue — ${photons.length} photons holding`
                : queue.launching
                  ? 'In flight'
                  : 'Queue delivered'}
            </Eyebrow>
            {sent && (
              <span className="tabular text-[10px] text-ink-faint">
                {queue.landed} / {photons.length} arrived
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {photons.map((photon) => {
              const phase = queue.phaseOf(photon)
              const waiting = phase === 'ready' || phase === 'pending'
              const flying = phase === 'flying'
              return (
                <motion.div
                  key={photon.index}
                  layout
                  animate={
                    flying
                      ? { y: [0, -7, 0], opacity: [1, 1, 0.85] }
                      : waiting
                        ? { y: [0, -2, 0], opacity: 1 }
                        : { y: 0, opacity: 1 }
                  }
                  transition={
                    flying
                      ? { duration: 0.7, repeat: Infinity, ease: 'easeInOut' }
                      : waiting
                        ? {
                            duration: 2,
                            repeat: Infinity,
                            delay: (photon.index % 6) * 0.15,
                            ease: 'easeInOut',
                          }
                        : { duration: 0.3 }
                  }
                  className={cn(
                    'rounded-lg p-0.5 transition-shadow duration-300',
                    flying && 'shadow-[0_0_10px_-2px_var(--color-quantum)]',
                  )}
                >
                  <PhotonGlyph
                    bit={photon.alice_bit}
                    basis={photon.alice_basis}
                    unknown={photon.alice_basis === null}
                    tone={
                      photon.eve_intercepted
                        ? 'intercepted'
                        : flying
                          ? 'flight'
                          : phase === 'arrived' || phase === 'measured'
                            ? 'kept'
                            : photon.alice_basis === RECTILINEAR
                              ? 'rectilinear'
                              : 'diagonal'
                    }
                    size={22}
                    title={`Photon ${photon.index + 1} — ${PHASE_LABEL[phase]}`}
                  />
                </motion.div>
              )
            })}
          </div>

          {sent && (
            <div className="mt-3 h-0.5 w-full overflow-hidden rounded-full bg-ink/8">
              <motion.div
                className="h-full rounded-full bg-quantum"
                animate={{
                  width: `${photons.length ? (queue.landed / photons.length) * 100 : 0}%`,
                }}
                transition={{ duration: 0.25, ease: 'linear' }}
              />
            </div>
          )}
        </div>

        {view?.awaiting_eve && (
          <p className="rounded-lg border border-eve/30 bg-eve/8 px-3 py-2 text-[11px] leading-relaxed text-ink-soft">
            <span className="font-semibold text-eve">Photons held mid-flight. </span>
            Eve has the fibre and is deciding which ones to look at. Bob cannot
            measure until she is finished.
          </p>
        )}

        {mine && !sent && (
          <Button
            variant="primary"
            onClick={() => void transmit()}
            disabled={busy === 'transmit'}
            className="shadow-[0_0_12px_rgba(59,130,246,0.3)] transition-shadow duration-1000"
          >
            {busy === 'transmit' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Radio className="size-4" />
            )}
            Transmit
            {manualEve && <span className="text-[10px] opacity-70">(Eve is on the line)</span>}
          </Button>
        )}
        {!mine && !sent && <NotYourStep owner="alice" />}
      </div>
    </StepCard>
  )
}
