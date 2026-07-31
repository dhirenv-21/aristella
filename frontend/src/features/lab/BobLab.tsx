import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Dices, Loader2, Pencil, PhoneOff, Radio, Scan, ShieldCheck, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Eyebrow } from '@/components/ui/panel'
import { cn } from '@/lib/utils'
import { useLab } from './LabContext'
import { PhotonGlyph } from './PhotonGlyph'
import { BASIS_SYMBOL, DIAGONAL, RECTILINEAR } from './polarisation'
import { StepCard, NotYourStep, type StepState } from './StepCard'
import type { LabPhotonView } from '@/types'

/* -------------------------------------------------------------------------- */
/*  Step 6 — Bob measures                                                     */
/* -------------------------------------------------------------------------- */

export function MeasureStep({ state, mine }: { state: StepState; mine: boolean }) {
  const { view, measure, busy } = useLab()
  // The view's own array, so the memo below has a stable reference to compare.
  const rows = view?.photons
  const photons = useMemo(() => rows ?? [], [rows])
  const measured = (view?.stage_index ?? 0) >= 7
  const [draft, setDraft] = useState<number[]>([])
  const [manual, setManual] = useState(false)

  const committed = useMemo(
    () => photons.map((p) => p.bob_basis ?? RECTILINEAR),
    [photons],
  )

  useEffect(() => {
    if (!manual || draft.length !== committed.length) setDraft(committed)
    // Only re-seed when the committed set changes shape or before editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [committed])

  const toggle = (index: number) => {
    setManual(true)
    setDraft((current) =>
      current.map((basis, i) =>
        i === index ? (basis === RECTILINEAR ? DIAGONAL : RECTILINEAR) : basis,
      ),
    )
  }

  return (
    <StepCard
      step={6}
      title="Measure the arriving photons"
      owner="bob"
      state={state}
      what="Bob picks a filter for each photon and reads whatever comes out of it."
      why="Bob has no idea which basis Alice used — telling him in advance would tell Eve too. So he guesses, independently, for every photon. He gets it right about half the time; on the other half his detector returns a random bit that means nothing. Both of them will find out which was which in a moment, and throw the rest away."
      underAttack="If Eve already measured this photon and resent it in the wrong basis, Bob can pick the right filter and still read the wrong bit. Those are the errors that give her away."
    >
      <div className="space-y-3">
        {/* Bob is a person, not a destination — establishing a channel takes
            both ends agreeing to it, so he is asked before anything is read. */}
        {view?.bob_accepted === null && (view?.stage_index ?? 0) >= 6 && (
          <IncomingPrompt mine={mine} />
        )}
        {view?.bob_accepted === false && (
          <div className="flex items-start gap-2 rounded-lg border border-elevated/30 bg-elevated/8 p-3">
            <PhoneOff className="mt-0.5 size-4 shrink-0 text-elevated" />
            <p className="text-[11.5px] leading-relaxed text-ink-soft">
              <span className="font-semibold text-elevated">Transmission declined. </span>
              Bob refused the channel, so nothing is measured and no key exists.
              The photons were still sent — anyone on the line saw them — which is
              why refusing late is not the same as never transmitting.
            </p>
          </div>
        )}

        {mine && !measured && view?.bob_accepted ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={manual ? 'outline' : 'secondary'}
                onClick={() => {
                  setManual(false)
                  void measure(null)
                }}
                disabled={busy === 'measure'}
              >
                {busy === 'measure' && !manual ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Dices className="size-4" />
                )}
                Random bases & measure
              </Button>
              <Button
                size="sm"
                variant={manual ? 'secondary' : 'outline'}
                onClick={() => setManual(true)}
              >
                <Pencil className="size-4" />
                Choose by hand
              </Button>
            </div>

            <div className="rounded-xl border border-ink/8 bg-ink/[0.02] p-3">
              <Eyebrow className="mb-2 block">
                Incoming photons — polarisation unknown until measured
              </Eyebrow>
              <div className="flex flex-wrap gap-2">
                {photons.map((photon, index) => (
                  <div key={photon.index} className="flex flex-col items-center gap-1">
                    {/* Bob genuinely cannot see what is inside these, so the
                        glyph shows a photon with no polarisation rather than
                        Alice's state greyed out. */}
                    <PhotonGlyph bit={null} basis={null} unknown tone="flight" size={22} />
                    <motion.button
                      whileTap={{ scale: 0.9 }}
                      whileHover={{ scale: 1.05 }}
                      animate={{ rotate: (draft[index] ?? 0) === RECTILINEAR ? 0 : 90 }}
                      type="button"
                      onClick={() => toggle(index)}
                      disabled={busy === 'measure'}
                      aria-label={`Photon ${index + 1} measurement basis ${BASIS_SYMBOL[draft[index] ?? 0]}. Click to switch.`}
                      className={cn(
                        'grid size-7 place-items-center rounded-md border text-[13px] font-semibold transition-all duration-200 disabled:opacity-60',
                        (draft[index] ?? 0) === RECTILINEAR
                          ? 'border-quantum/40 bg-quantum/12 text-quantum-bright'
                          : 'border-photon/40 bg-photon/12 text-photon',
                        'hover:brightness-125',
                      )}
                    >
                      {BASIS_SYMBOL[draft[index] ?? 0]}
                    </motion.button>
                  </div>
                ))}
              </div>
            </div>

            {manual && (
              <Button
                size="sm"
                variant="primary"
                onClick={() => void measure(draft)}
                disabled={busy === 'measure'}
              >
                {busy === 'measure' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Scan className="size-4" />
                )}
                Measure with these bases
              </Button>
            )}
          </>
        ) : measured ? (
          <MeasurementResults photons={photons} />
        ) : view?.bob_accepted === false ? null : (
          <NotYourStep owner="bob" />
        )}
      </div>
    </StepCard>
  )
}

/**
 * What came out of the detector.
 *
 * The bar under each reading is the honest one: until the bases are announced,
 * Bob has no way to tell a faithful measurement from a coin flip, so every
 * photon is drawn identically and the confidence line says "unknown". Colouring
 * the matches green at this point would hand him — and anyone reading over his
 * shoulder — information the protocol has not released yet, and would make the
 * comparison step look like a formality instead of the moment the key appears.
 */
function MeasurementResults({ photons }: { photons: LabPhotonView[] }) {
  // Present for the observer (who is omniscient by design) and for everyone
  // once reconciliation has made the bases public.
  const basesKnown = photons.some((p) => p.alice_basis !== null)
  const detected = photons.filter((p) => p.bob_bit !== null).length

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Eyebrow>Detector output</Eyebrow>
        <span className="tabular text-[10.5px] text-ink-faint">
          {detected} of {photons.length} photons registered
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {photons.map((photon, index) => {
          const agreed =
            basesKnown && photon.alice_basis !== null
              ? photon.alice_basis === photon.bob_basis
              : null
          return (
            <motion.div
              key={photon.index}
              // The wavefunction collapsing: the photon arrives as an
              // indeterminate blur and snaps to one definite value.
              initial={{ opacity: 0, scale: 1.6, filter: 'blur(6px)' }}
              animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
              transition={{
                delay: Math.min(index * 0.05, 1.2),
                duration: 0.4,
                ease: [0.16, 1, 0.3, 1],
              }}
              className={cn(
                'flex w-10 flex-col items-center gap-0.5 rounded-lg border py-1.5 transition-colors duration-500',
                agreed === null
                  ? 'border-ink/12 bg-ink/[0.04]'
                  : agreed
                    ? 'border-nominal/30 bg-nominal/10'
                    : 'border-elevated/25 bg-elevated/8',
              )}
              title={
                agreed === null
                  ? `Photon ${photon.index + 1} — whether this reading is meaningful is not known until the bases are announced`
                  : agreed
                    ? `Photon ${photon.index + 1} — same basis, so this bit is shared`
                    : `Photon ${photon.index + 1} — different basis, so this bit is a coin flip`
              }
            >
              <span
                className={cn(
                  'text-[11px] font-semibold',
                  (photon.bob_basis ?? RECTILINEAR) === RECTILINEAR
                    ? 'text-quantum-bright'
                    : 'text-photon',
                )}
              >
                {photon.bob_basis === null ? '?' : BASIS_SYMBOL[photon.bob_basis]}
              </span>
              <span className="tabular text-[13px] font-semibold text-ink">
                {photon.bob_bit ?? '–'}
              </span>
              <span className="text-[8px] leading-none text-ink-faint">
                {agreed === null ? '· · ·' : agreed ? 'shared' : 'random'}
              </span>
            </motion.div>
          )
        })}
      </div>

      {!basesKnown && (
        <p className="text-[11px] leading-relaxed text-ink-mute">
          Every one of these bits is a definite reading, and about half of them mean
          nothing — Bob cannot yet tell which half. That is not a limitation of the
          console; it is the state of his knowledge until the bases are announced.
        </p>
      )}
    </div>
  )
}

/** PRD-style handshake: Alice is calling, and Bob decides whether to pick up. */
function IncomingPrompt({ mine }: { mine: boolean }) {
  const { respond, busy } = useLab()

  if (!mine) {
    return (
      <p className="rounded-lg border border-quantum/25 bg-quantum/8 px-3 py-2 text-[11px] leading-relaxed text-ink-soft">
        <span className="font-semibold text-quantum-bright">
          Waiting for Bob to accept.{' '}
        </span>
        The photons have arrived at his detector. Nothing is measured until he
        agrees to open the channel.
      </p>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="rounded-xl border border-quantum/35 bg-quantum/8 p-4 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
    >
      <div className="flex items-start gap-2.5">
        <motion.div animate={{ scale: [1, 1.15, 1] }} transition={{ repeat: Infinity, duration: 2 }}>
          <Radio className="mt-0.5 size-4 shrink-0 text-quantum-bright" />
        </motion.div>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold tracking-tight text-ink">
            Incoming quantum transmission
          </p>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-soft">
            Alice wants to establish a secure channel with you.
          </p>
          <p className="mt-1 text-[11.5px] font-medium leading-relaxed text-quantum-bright">
            Alice wants to establish a secure quantum channel
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          variant="success"
          size="sm"
          onClick={() => void respond(true)}
          disabled={busy === 'respond'}
        >
          {busy === 'respond' ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <ShieldCheck className="size-4" />
          )}
          Accept
        </Button>
        <Button
          variant="ghost"
          className="text-critical hover:bg-critical/10 hover:text-critical"
          size="sm"
          onClick={() => void respond(false)}
          disabled={busy === 'respond'}
        >
          <X className="size-4" />
          Reject
        </Button>
      </div>
    </motion.div>
  )
}

/* -------------------------------------------------------------------------- */
/*  Step 7 — basis reconciliation                                             */
/* -------------------------------------------------------------------------- */

export function CompareStep({ state, mine }: { state: StepState; mine: boolean }) {
  const { view, compare, busy } = useLab()
  const compared = (view?.stage_index ?? 0) >= 8
  const photons = view?.photons ?? []
  const kept = photons.filter((p) => p.sifted).length

  return (
    <StepCard
      step={7}
      title="Compare bases in public"
      owner="both"
      state={state}
      what="Alice and Bob announce which filter they used for each photon — and nothing else."
      why="This conversation happens in the clear, and it costs them nothing. A basis without its bit is useless: knowing Alice sent photon 4 through the diagonal filter tells you nothing about whether it was a 0 or a 1. Where the two bases agree, both parties already hold the same bit. Where they disagree, Bob's reading was random, so it is discarded."
      underAttack="Eve hears this whole exchange. It still does not help her — by now the photons are gone, and she cannot go back and re-measure them in the basis she has just learned was correct."
    >
      <div className="space-y-3">
        {compared ? (
          <ComparisonTable photons={photons} kept={kept} />
        ) : (
          <p className="text-[11.5px] text-ink-mute">
            Both sides have their bases. Announcing them costs no secrecy and
            reveals which {photons.length} positions are worth keeping.
          </p>
        )}

        {mine && !compared && (
          <Button variant="primary" onClick={() => void compare()} disabled={busy === 'compare'}>
            {busy === 'compare' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Check className="size-4" />
            )}
            Announce bases
          </Button>
        )}
        {!mine && !compared && <NotYourStep owner="both" />}
      </div>
    </StepCard>
  )
}

/**
 * The sift, animated as what it is: a public conversation that throws half the
 * run away.
 *
 * Three beats, in order, because the order carries the meaning. Rows arrive one
 * at a time and each is ruled on — this is the announcement happening. Then the
 * discarded rows slide out to the right and the survivors close the gap — this
 * is the discarding, and it has to be visibly *lossy*. Only then does the key
 * assemble, digit by digit, out of what is left.
 *
 * A run can be replayed with the toggle, because it is the most informative
 * three seconds in the application and nobody catches all of it the first time.
 */
function ComparisonTable({
  photons,
  kept,
}: {
  photons: LabPhotonView[]
  kept: number
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [manual, setManual] = useState(false)

  // Let the row-by-row verdict land before the discarded rows are removed, so
  // the sifting reads as a consequence of the comparison rather than a
  // separate, unexplained animation.
  useEffect(() => {
    if (manual) return
    const timer = setTimeout(
      () => setCollapsed(true),
      500 + Math.min(photons.length * 70, 1600),
    )
    return () => clearTimeout(timer)
  }, [photons.length, manual])

  const survivors = photons.filter((p) => p.sifted)
  const visible = collapsed ? survivors : photons

  // Alice's bit is the shared value where the bases agreed; Bob's copy is the
  // one this station holds if it is Bob's. Either is correct on a clean
  // channel, and where they differ, that difference is exactly the QBER the
  // next step goes looking for.
  const keyBits = survivors.map((p) => p.alice_bit ?? p.bob_bit)

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Eyebrow aria-live="polite">
          {collapsed
            ? `Sifted key — ${kept} of ${photons.length} positions survive`
            : 'Announcing bases…'}
        </Eyebrow>
        <button
          type="button"
          onClick={() => {
            setManual(true)
            setCollapsed((v) => !v)
          }}
          className="text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint transition-colors hover:text-ink-soft"
        >
          {collapsed ? 'Show discarded' : 'Collapse now'}
        </button>
      </div>

      <div className="max-h-[320px] overflow-y-auto rounded-xl border border-ink/8">
        <table className="w-full text-[12px]">
          <thead className="sticky top-0 z-10 bg-abyss/95 backdrop-blur">
            <tr className="text-left text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
              <th scope="col" className="px-3 py-2">#</th>
              <th scope="col" className="px-3 py-2">Alice</th>
              <th scope="col" className="px-3 py-2">Bob</th>
              <th scope="col" className="px-3 py-2">Verdict</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {visible.map((photon, position) => (
                <motion.tr
                  key={photon.index}
                  layout
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  // Discarded rows leave to the right and take their height with
                  // them, so the survivors close up rather than leaving holes.
                  exit={{ opacity: 0, x: 90, height: 0 }}
                  transition={{
                    duration: 0.32,
                    delay: collapsed ? 0 : Math.min(position * 0.07, 1.5),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  className={cn(
                    'border-t border-ink/6',
                    collapsed && photon.sifted && 'bg-nominal/[0.06]',
                  )}
                >
                  <th
                    scope="row"
                    className="tabular px-3 py-1.5 text-left font-normal text-ink-faint"
                  >
                    {photon.index + 1}
                  </th>
                  <td className="px-3 py-1.5">
                    <BasisChip basis={photon.alice_basis} />
                  </td>
                  <td className="px-3 py-1.5">
                    <BasisChip basis={photon.bob_basis} />
                  </td>
                  <td className="px-3 py-1.5">
                    {photon.sifted ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-nominal">
                        <Check className="size-3.5" /> KEEP
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-elevated">
                        <X className="size-3.5" />
                        {photon.lost ? 'LOST' : 'DISCARD'}
                      </span>
                    )}
                  </td>
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      </div>

      <AnimatePresence>
        {collapsed && (
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.25, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-center gap-2 rounded-xl border border-nominal/25 bg-nominal/[0.06] p-4"
          >
            <Eyebrow>Sifted key</Eyebrow>
            <p className="tabular flex flex-wrap justify-center gap-1 font-mono text-[17px] font-semibold text-nominal">
              {keyBits.length === 0 ? (
                <span className="text-[13px] font-normal text-ink-mute">
                  Nothing survived — the two of them disagreed on every basis.
                </span>
              ) : (
                keyBits.map((bit, position) => (
                  <motion.span
                    key={position}
                    initial={{ opacity: 0, y: -10, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{
                      delay: 0.4 + position * 0.06,
                      duration: 0.3,
                      ease: [0.16, 1, 0.3, 1],
                    }}
                  >
                    {bit ?? '·'}
                  </motion.span>
                ))
              )}
            </p>
            {keyBits.length > 0 && (
              <p className="text-center text-[10.5px] leading-relaxed text-ink-faint">
                {kept} bits, held identically at both ends and announced nowhere. Part of
                this is about to be spent finding out whether that is true.
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function BasisChip({ basis }: { basis: number | null }) {
  if (basis === null) {
    return <span className="text-[13px] text-ink-faint">?</span>
  }
  return (
    <span
      className={cn(
        'inline-grid size-6 place-items-center rounded-md border text-[13px] font-semibold',
        basis === RECTILINEAR
          ? 'border-quantum/35 bg-quantum/10 text-quantum-bright'
          : 'border-photon/35 bg-photon/10 text-photon',
      )}
    >
      {BASIS_SYMBOL[basis]}
    </span>
  )
}
