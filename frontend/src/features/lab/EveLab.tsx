import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Crosshair, Loader2, MoveRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Eyebrow } from '@/components/ui/panel'
import { cn } from '@/lib/utils'
import { useLab } from './LabContext'
import { PhotonGlyph } from './PhotonGlyph'
import { BASIS_SYMBOL, DIAGONAL, RECTILINEAR } from './polarisation'
import { StepCard, type StepState } from './StepCard'
import type { EveDecision, LabPhotonView } from '@/types'

/**
 * Eve's console.
 *
 * She is given exactly what she would actually have: a count of photons in
 * flight and nothing about what is in them. She picks a filter and finds out
 * what her own detector says — which is not the same as finding out what Alice
 * sent, and the difference is the reason this attack fails.
 */
export function EveStep({ state, mine }: { state: StepState; mine: boolean }) {
  const { view, eve, busy } = useLab()
  // Stable across renders, so the seeding effect below fires on real changes.
  const rows = view?.photons
  const photons = useMemo(() => rows ?? [], [rows])
  const awaiting = view?.awaiting_eve ?? false
  const resolved = (view?.stage_index ?? 0) >= 6

  const [decisions, setDecisions] = useState<Record<number, { intercept: boolean; basis: number; simulatedBit?: number }>>({})

  useEffect(() => {
    if (!awaiting) return
    setDecisions((current) =>
      Object.keys(current).length === photons.length
        ? current
        : Object.fromEntries(
            photons.map((p) => [p.index, { intercept: false, basis: RECTILINEAR }]),
          ),
    )
  }, [awaiting, photons])

  const setAll = (intercept: boolean) => {
    setDecisions(
      Object.fromEntries(
        photons.map((p) => [
          p.index,
          {
            intercept,
            // Random filters when she taps everything: guessing is the only
            // strategy available to her, and pretending otherwise would teach
            // the wrong lesson about why the attack is loud.
            basis: intercept ? (Math.random() < 0.5 ? RECTILINEAR : DIAGONAL) : RECTILINEAR,
          },
        ]),
      ),
    )
  }

  const toggleIntercept = (index: number) => {
    const p = photons.find((x) => x.index === index)
    setDecisions((current) => {
      const prev = current[index]
      const intercept = !prev?.intercept
      const basis = prev?.basis ?? RECTILINEAR
      let simulatedBit = prev?.simulatedBit
      if (intercept && simulatedBit === undefined && p) {
        simulatedBit = basis === p.alice_basis ? (p.alice_bit ?? undefined) : Math.random() < 0.5 ? 1 : 0
      }
      return { ...current, [index]: { basis, intercept, simulatedBit } }
    })
  }

  const toggleBasis = (index: number) => {
    const p = photons.find((x) => x.index === index)
    setDecisions((current) => {
      const prev = current[index]
      const basis = prev?.basis === DIAGONAL ? RECTILINEAR : DIAGONAL
      let simulatedBit = prev?.simulatedBit
      if (p) {
        simulatedBit = basis === p.alice_basis ? (p.alice_bit ?? undefined) : Math.random() < 0.5 ? 1 : 0
      }
      return {
        ...current,
        [index]: {
          intercept: prev?.intercept ?? false,
          basis,
          simulatedBit,
        },
      }
    })
  }

  const submit = () => {
    const payload: EveDecision[] = photons.map((photon) => ({
      index: photon.index,
      intercept: decisions[photon.index]?.intercept ?? false,
      basis: decisions[photon.index]?.basis ?? RECTILINEAR,
    }))
    void eve(payload)
  }

  const tapped = Object.values(decisions).filter((d) => d.intercept).length

  return (
    <StepCard
      step={5}
      title="Tap the fibre"
      owner="eve"
      state={state}
      className={cn(state === 'active' && "shadow-[0_0_15px_rgba(239,68,68,0.15)] ring-1 ring-eve/30")}
      what="Eve intercepts photons in flight, measures them through a filter of her choosing, and resends what she saw."
      why="She cannot copy a photon — no-cloning forbids it — so to learn anything she must measure, and measuring destroys the original. Whatever she sends onward is a fresh photon in the basis she guessed, not the one Alice prepared. When she guesses wrong, she is not passing on a slightly degraded signal; she is passing on a different one."
      underAttack="Half her guesses are wrong, and half of those wrong guesses reach Bob as an outright error. That is where 25% comes from — and 25% is nowhere near quiet enough to hide under an 11% threshold."
    >
      {resolved ? (
        <EveResult photons={photons} />
      ) : !awaiting ? (
        <p className="text-[11.5px] text-ink-mute">
          The fibre is dark. Nothing is in flight for Eve to touch — she gets one
          chance per photon, while it is between Alice and Bob, and no chance
          afterwards.
        </p>
      ) : !mine ? (
        <p className="rounded-lg border border-eve/30 bg-eve/8 px-3 py-2 text-[11px] leading-relaxed text-ink-soft">
          <span className="font-semibold text-eve">Photons held mid-flight. </span>
          Eve has the line. Neither Alice nor Bob can see what she is doing —
          they will only find out later, from the error rate.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="eve" onClick={() => setAll(true)}>
              <Crosshair className="size-4" />
              Intercept all
            </Button>
            <Button size="sm" variant="outline" onClick={() => setAll(false)}>
              <MoveRight className="size-4" />
              Let all pass
            </Button>
            <Badge tone={tapped ? 'eve' : 'neutral'} className="ml-auto">
              {tapped} / {photons.length} tapped
            </Badge>
          </div>

          <div className="rounded-xl border border-eve/20 bg-eve/[0.03] p-3">
            <Eyebrow className="mb-2 block">
              Photons in flight — contents unknown
            </Eyebrow>
            <div className="flex flex-col gap-2">
              {photons.map((photon) => {
                const decision = decisions[photon.index] ?? {
                  intercept: false,
                  basis: RECTILINEAR,
                }
                return (
                  <motion.div
                    whileTap={decision.intercept ? { x: [0, -2, 2, -2, 2, 0], transition: { duration: 0.3 } } : undefined}
                    key={photon.index}
                    className={cn(
                      'flex items-center justify-between gap-3 rounded-lg border p-2 transition-all duration-300',
                      decision.intercept
                        ? 'border-eve/45 bg-eve/10'
                        : 'border-ink/10 bg-ink/[0.02]',
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <motion.div
                          key={decision.intercept ? `measured-${decision.basis}` : 'unknown'}
                          initial={{ scale: 0.8, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                        >
                          <PhotonGlyph
                            bit={decision.intercept && decision.simulatedBit !== undefined ? decision.simulatedBit : null}
                            basis={decision.intercept ? decision.basis : null}
                            unknown={!decision.intercept}
                            tone={decision.intercept ? 'intercepted' : 'flight'}
                            size={24}
                            className={cn(!decision.intercept && "animate-[pulse_2s_ease-in-out_infinite]")}
                          />
                        </motion.div>
                      </div>
                      <div className="flex flex-col">
                        <span className="text-[11px] font-medium text-ink">
                          Incoming Photon #{photon.index + 1}
                        </span>
                        {decision.intercept ? (
                          <span className="text-[10px] text-eve">
                            You measured: {decision.simulatedBit ?? '?'} with basis {BASIS_SYMBOL[decision.basis]}
                          </span>
                        ) : (
                          <span className="text-[10px] text-ink-faint">
                            Unknown Basis
                          </span>
                        )}
                      </div>
                    </div>
                    
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleBasis(photon.index)}
                        disabled={!decision.intercept}
                        aria-label={`Photon ${photon.index + 1} filter ${BASIS_SYMBOL[decision.basis]}`}
                        className={cn(
                          'flex h-7 items-center gap-1.5 rounded border px-2 text-[11px] font-semibold transition-all duration-200 disabled:opacity-25',
                          decision.basis === RECTILINEAR
                            ? 'border-quantum/40 bg-quantum/12 text-quantum-bright'
                            : 'border-photon/40 bg-photon/12 text-photon',
                        )}
                      >
                        Filter {BASIS_SYMBOL[decision.basis]}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleIntercept(photon.index)}
                        className={cn(
                          'flex h-7 items-center rounded px-2.5 text-[11px] font-semibold uppercase tracking-wide transition-colors',
                          decision.intercept
                            ? 'bg-eve text-white shadow-sm'
                            : 'bg-ink/5 text-ink-mute hover:bg-ink/10',
                        )}
                      >
                        {decision.intercept ? 'Tap' : 'Pass'}
                      </button>
                    </div>
                  </motion.div>
                )
              })}
            </div>
          </div>

          <Button 
            variant="eve" 
            onClick={submit} 
            disabled={busy === 'eve'}
            className="shadow-[0_0_12px_rgba(239,68,68,0.25)]"
          >
            {busy === 'eve' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Crosshair className="size-4" />
            )}
            Measure and resend
          </Button>
        </div>
      )}
    </StepCard>
  )
}

/** What Eve actually walked away with, once the photons have moved on. */
function EveResult({ photons }: { photons: LabPhotonView[] }) {
  const tapped = photons.filter((p) => p.eve_intercepted)
  if (!tapped.length) {
    return (
      <p className="text-[11.5px] text-ink-mute">
        Eve let every photon through untouched. The channel carries no trace of
        her, and the error rate will say so.
      </p>
    )
  }

  const interceptedFraction = tapped.length / photons.length
  const qberImpact = Math.round(interceptedFraction * 0.25 * 100)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Eyebrow>Eve's readings</Eyebrow>
        <div className="flex gap-2">
          <Badge tone="eve">Intercepted: {tapped.length}/{photons.length}</Badge>
          <Badge tone="critical">Predicted QBER impact: ~{qberImpact}%</Badge>
        </div>
      </div>
      
      <div className="flex flex-col gap-2">
        {tapped.map((photon, position) => {
          // Only knowable once Alice's bases are public — which is the point.
          // Eve does not find out which of her guesses were right at the moment
          // she makes them; she finds out later, from the same announcement
          // everyone else hears, and by then the photons are gone.
          const match =
            photon.alice_basis !== null ? photon.eve_basis === photon.alice_basis : null
          return (
            <motion.div
              key={photon.index}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: Math.min(position * 0.04, 1), duration: 0.3 }}
              className="flex items-center justify-between rounded-lg border border-eve/30 bg-eve/8 px-3 py-2"
            >
              <div className="flex items-center gap-3">
                <div className="flex w-9 flex-col items-center gap-0.5 tabular text-[11px]">
                  <span className="text-eve">
                    {photon.eve_basis === null ? '?' : BASIS_SYMBOL[photon.eve_basis]}
                  </span>
                  <span className="font-semibold text-ink">{photon.eve_bit ?? '–'}</span>
                </div>
                <span className="text-[11px] text-ink-mute">Photon #{photon.index + 1}</span>
              </div>
              {match === null ? (
                <span className="text-[10px] text-ink-faint">
                  Right filter? Unknowable until they announce
                </span>
              ) : match ? (
                <span className="text-[10px] text-nominal">Matched Alice's basis</span>
              ) : (
                <span className="text-[10px] text-elevated">Wrong filter — resent wrong</span>
              )}
            </motion.div>
          )
        })}
      </div>
      
      <div className="rounded-md bg-ink/[0.03] p-2.5">
        <p className="text-[11px] leading-relaxed text-ink-mute">
          <span className="font-medium text-ink-soft">Note:</span> Eve's basis choice is random — she cannot know Alice's encoding basis. She holds a bit for each intercepted photon. About half were read through the wrong filter, so about half of them are simply wrong — and she has no way to tell which half.
        </p>
      </div>
    </div>
  )
}
