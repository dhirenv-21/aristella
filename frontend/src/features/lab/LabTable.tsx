/**
 * The laboratory bench, as one table.
 *
 * The step-by-step cards teach the protocol as a *sequence* — this teaches it as
 * a *lifecycle*. One row per photon, and every column is a thing that happened
 * to that photon: Alice's bit, her basis, the state it collapsed into, whether
 * it is still in the fibre, what filter Bob used, what his detector said, and
 * whether the two of them ended up keeping it.
 *
 * The row never lies about what a station is entitled to know. A cell renders a
 * dash when the backend redacted it, which is why Bob's table has an empty
 * "Alice Basis" column until reconciliation and Eve never sees one at all. That
 * emptiness is the lesson; filling it in with a greyed-out true value would
 * quietly delete the problem BB84 solves.
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Check,
  Dices,
  Loader2,
  Lock,
  Radio,
  Scan,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Eyebrow } from '@/components/ui/panel'
import { cn } from '@/lib/utils'
import { useLab } from './LabContext'
import { PhotonGlyph } from './PhotonGlyph'
import { BASIS_SYMBOL, DIAGONAL, RECTILINEAR, stateLabel } from './polarisation'
import {
  PHASE_CLASS,
  PHASE_LABEL,
  useTransmissionQueue,
  type PhotonPhase,
} from './useTransmissionQueue'
import { LAB_STAGE_ORDER, type LabPhotonView, type Role } from '@/types'

const STAGE = Object.fromEntries(
  LAB_STAGE_ORDER.map((stage, index) => [stage, index]),
) as Record<(typeof LAB_STAGE_ORDER)[number], number>

/** Rendered wherever this station is not entitled to a value. */
function Redacted({ hint }: { hint: string }) {
  return (
    <span className="text-ink-faint" title={hint} aria-label={hint}>
      ·
    </span>
  )
}

function BasisCell({
  basis,
  onToggle,
  label,
}: {
  basis: number | null
  onToggle?: () => void
  label: string
}) {
  if (basis === null || basis < 0) {
    return <Redacted hint={`${label} — not disclosed to this station yet`} />
  }

  const tone =
    basis === RECTILINEAR
      ? 'border-quantum/40 bg-quantum/12 text-quantum-bright'
      : 'border-photon/40 bg-photon/12 text-photon'

  if (!onToggle) {
    return (
      <span
        className={cn('inline-grid size-6 place-items-center rounded-md border text-[13px] font-semibold', tone)}
        title={`${label}: ${basis === RECTILINEAR ? 'rectilinear' : 'diagonal'}`}
      >
        {BASIS_SYMBOL[basis]}
      </span>
    )
  }

  return (
    <motion.button
      type="button"
      onClick={onToggle}
      whileTap={{ scale: 0.9 }}
      aria-label={`${label} is ${basis === RECTILINEAR ? 'rectilinear' : 'diagonal'}. Activate to switch.`}
      className={cn(
        'grid size-6 place-items-center rounded-md border text-[13px] font-semibold transition-all duration-200 hover:brightness-125',
        tone,
      )}
    >
      <motion.span
        animate={{ rotate: basis === RECTILINEAR ? 0 : 90 }}
        transition={{ type: 'spring', stiffness: 220, damping: 16 }}
      >
        {BASIS_SYMBOL[basis]}
      </motion.span>
    </motion.button>
  )
}

function StatusCell({ phase, index }: { phase: PhotonPhase; index: number }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.06em] uppercase',
        PHASE_CLASS[phase],
      )}
    >
      {phase === 'flying' ? (
        <motion.span
          key={`fly-${index}`}
          className="size-1.5 rounded-full bg-current"
          animate={{ opacity: [1, 0.25, 1], x: [0, 3, 0] }}
          transition={{ repeat: Infinity, duration: 0.9, ease: 'easeInOut' }}
        />
      ) : (
        <span className="size-1.5 rounded-full bg-current opacity-70" />
      )}
      {PHASE_LABEL[phase]}
    </span>
  )
}

/**
 * How much Bob's reading is worth.
 *
 * Deliberately unknowable until the bases are public: Bob cannot tell a faithful
 * measurement from a coin flip at the moment he takes it, and a console that
 * told him would be teaching the opposite of the protocol.
 */
function ConfidenceCell({ photon }: { photon: LabPhotonView }) {
  if (photon.lost) return <span className="text-[10.5px] text-ink-faint">no detection</span>
  if (photon.bob_bit === null && photon.bob_basis === null) {
    return <Redacted hint="Not measured yet" />
  }

  const known = photon.alice_basis !== null && photon.bob_basis !== null
  if (!known) {
    return (
      <span
        className="text-[10.5px] text-ink-faint"
        title="Bob cannot tell a faithful reading from a coin flip until the bases are announced."
      >
        unknown
      </span>
    )
  }

  const agreed = photon.alice_basis === photon.bob_basis
  return (
    <span
      className={cn('text-[10.5px] font-medium', agreed ? 'text-nominal' : 'text-elevated')}
      title={
        agreed
          ? 'Same basis — the detector reproduces what Alice sent, up to channel noise and anything Eve did.'
          : 'Bases 45° apart — this outcome is a physical coin flip and carries no information.'
      }
    >
      {agreed ? 'faithful' : 'coin flip'}
    </span>
  )
}

/* -------------------------------------------------------------------------- */
/*  The table                                                                 */
/* -------------------------------------------------------------------------- */

export function LabTable({ role }: { role: Role }) {
  const { view, bits, bases, encode, transmit, measure, compare, respond, busy } = useLab()
  const queue = useTransmissionQueue(view)

  const photons = view?.photons
  const rows = useMemo(() => photons ?? [], [photons])
  const stageIndex = view?.stage_index ?? 0
  const isAlice = role === 'alice'
  const isBob = role === 'bob'

  /* --- Alice's drafts ---------------------------------------------------- */

  // Drafts need a concrete value to toggle, so a redacted cell falls back to
  // zero *here* — but only here. The drafts are never used for display unless
  // this station is the one editing them, because rendering a fabricated `0`
  // where the server sent `null` would show Bob a bit of Alice's he does not
  // have, which is the exact failure this whole application is about.
  const committedBits = useMemo(() => rows.map((p) => p.alice_bit ?? 0), [rows])
  const committedBases = useMemo(
    () => rows.map((p) => (p.alice_basis === null || p.alice_basis < 0 ? RECTILINEAR : p.alice_basis)),
    [rows],
  )
  const committedBobBases = useMemo(
    () => rows.map((p) => p.bob_basis ?? RECTILINEAR),
    [rows],
  )

  const [bitDraft, setBitDraft] = useState<number[]>(committedBits)
  const [basisDraft, setBasisDraft] = useState<number[]>(committedBases)
  const [bobDraft, setBobDraft] = useState<number[]>(committedBobBases)
  const [dirty, setDirty] = useState<{ bits: boolean; bases: boolean; bob: boolean }>({
    bits: false,
    bases: false,
    bob: false,
  })

  // Follow the server until the operator starts editing, then stop overwriting
  // what they are in the middle of typing.
  useEffect(() => {
    if (!dirty.bits) setBitDraft(committedBits)
  }, [committedBits, dirty.bits])
  useEffect(() => {
    if (!dirty.bases) setBasisDraft(committedBases)
  }, [committedBases, dirty.bases])
  useEffect(() => {
    if (!dirty.bob) setBobDraft(committedBobBases)
  }, [committedBobBases, dirty.bob])

  if (!view) return null

  /* --- What is editable, and by whom ------------------------------------- */

  // Bits stay editable right up until the photons are encoded, which is exactly
  // the window the engine accepts them in.
  const canEditBits = isAlice && stageIndex >= STAGE.message_staged && stageIndex < STAGE.encoded
  const canEditBases = isAlice && stageIndex >= STAGE.bits_ready && stageIndex < STAGE.encoded
  const canEditBobBasis =
    isBob && stageIndex === STAGE.received && view.bob_accepted === true

  const bitsFor = canEditBits ? bitDraft : null
  const basesFor = canEditBases ? basisDraft : null
  const bobBasesFor = canEditBobBasis ? bobDraft : null

  const toggleBit = (index: number) => {
    setDirty((d) => ({ ...d, bits: true }))
    setBitDraft((current) => current.map((bit, i) => (i === index ? bit ^ 1 : bit)))
  }
  const toggleBasis = (index: number) => {
    setDirty((d) => ({ ...d, bases: true }))
    setBasisDraft((current) =>
      current.map((b, i) => (i === index ? (b === RECTILINEAR ? DIAGONAL : RECTILINEAR) : b)),
    )
  }
  const toggleBobBasis = (index: number) => {
    setDirty((d) => ({ ...d, bob: true }))
    setBobDraft((current) =>
      current.map((b, i) => (i === index ? (b === RECTILINEAR ? DIAGONAL : RECTILINEAR) : b)),
    )
  }

  const commitBits = async () => {
    await bits(bitDraft)
    setDirty((d) => ({ ...d, bits: false }))
  }
  const commitBases = async () => {
    await bases(basisDraft)
    setDirty((d) => ({ ...d, bases: false }))
  }
  const commitMeasure = async () => {
    await measure(bobDraft)
    setDirty((d) => ({ ...d, bob: false }))
  }

  const kept = rows.filter((p) => p.sifted).length
  // An edited cell is a draft, not a decision. Until it is committed the server
  // still holds the old value — so the protocol must not be allowed to move past
  // it, or Alice would encode a column she can see she has changed.
  const uncommitted = isAlice && (dirty.bits || dirty.bases)

  return (
    <section className="glass overflow-hidden rounded-2xl">
      {uncommitted && (
        <div className="flex flex-wrap items-center gap-2 border-b border-elevated/25 bg-elevated/[0.07] px-4 py-2.5">
          <span className="field-label shrink-0 text-elevated">Uncommitted</span>
          <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-ink-soft">
            {dirty.bits && dirty.bases
              ? 'Bits and bases have been edited on this console only.'
              : dirty.bits
                ? 'Bits have been edited on this console only.'
                : 'Bases have been edited on this console only.'}{' '}
            The bench still holds the previous column until you commit.
          </p>
          {dirty.bits && (
            <Button size="sm" variant="primary" onClick={() => void commitBits()} disabled={busy === 'bits'}>
              {busy === 'bits' ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              Commit bits
            </Button>
          )}
          {dirty.bases && (
            <Button size="sm" variant="primary" onClick={() => void commitBases()} disabled={busy === 'bases'}>
              {busy === 'bases' ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              Commit bases
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setBitDraft(committedBits)
              setBasisDraft(committedBases)
              setDirty((d) => ({ ...d, bits: false, bases: false }))
            }}
          >
            Discard
          </Button>
        </div>
      )}

      <ActionBar
        role={role}
        stageIndex={stageIndex}
        blocked={uncommitted}
        onGenerateBits={() => {
          setDirty((d) => ({ ...d, bits: false }))
          void bits(null)
        }}
        onCommitBits={() => void commitBits()}
        onGenerateBases={() => {
          setDirty((d) => ({ ...d, bases: false }))
          void bases(null)
        }}
        onCommitBases={() => void commitBases()}
        onEncode={() => void encode()}
        onTransmit={() => void transmit()}
        onRandomMeasure={() => {
          setDirty((d) => ({ ...d, bob: false }))
          void measure(null)
        }}
        onMeasure={() => void commitMeasure()}
        onCompare={() => void compare()}
        onRespond={(accept) => void respond(accept)}
        bitsDirty={dirty.bits}
        basesDirty={dirty.bases}
        busy={busy}
        accepted={view.bob_accepted}
        awaitingEve={view.awaiting_eve}
      />

      <div className="overflow-x-auto">
        <table className="w-full min-w-[880px] border-collapse text-[12px]">
          <caption className="sr-only">
            One row per photon: Alice's bit and basis, the prepared state, its progress
            across the quantum channel, Bob's measurement basis and result, and whether
            the position survived basis reconciliation.
          </caption>
          <thead className="sticky top-0 z-10 bg-abyss/95 backdrop-blur">
            <tr className="border-b border-ink/10 text-left">
              {[
                'Photon',
                'Alice bit',
                'Alice basis',
                'Preview',
                'Transmission',
                'Bob basis',
                'Result',
                'Comparison',
                'Verdict',
              ].map((label) => (
                <th
                  key={label}
                  scope="col"
                  className="px-3 py-2.5 text-[9.5px] font-semibold uppercase tracking-[0.14em] text-ink-faint"
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-[11.5px] text-ink-mute">
                  No photons yet.{' '}
                  {isAlice
                    ? 'Stage a message, then generate the raw bits to fill this bench.'
                    : 'Alice has not prepared a batch yet.'}
                </td>
              </tr>
            ) : (
              rows.map((photon, index) => (
                <PhotonRow
                  key={photon.index}
                  photon={photon}
                  index={index}
                  phase={queue.phaseOf(photon)}
                  bit={bitsFor ? (bitsFor[index] ?? 0) : photon.alice_bit}
                  basis={basesFor ? (basesFor[index] ?? RECTILINEAR) : photon.alice_basis}
                  bobBasis={bobBasesFor ? (bobBasesFor[index] ?? RECTILINEAR) : photon.bob_basis}
                  onToggleBit={canEditBits ? () => toggleBit(index) : undefined}
                  onToggleBasis={canEditBases ? () => toggleBasis(index) : undefined}
                  onToggleBobBasis={canEditBobBasis ? () => toggleBobBasis(index) : undefined}
                  compared={stageIndex >= STAGE.compared}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-ink/8 px-4 py-2.5">
        <Eyebrow>
          {rows.length} {rows.length === 1 ? 'photon' : 'photons'}
        </Eyebrow>
        {stageIndex >= STAGE.compared && (
          <>
            <Badge tone="nominal">{kept} kept</Badge>
            <Badge tone="elevated">{rows.length - kept} discarded</Badge>
          </>
        )}
        {queue.launching && (
          <Badge tone="quantum" dot pulse>
            {queue.landed} of {rows.length} arrived
          </Badge>
        )}
        <span className="ml-auto text-[10.5px] text-ink-faint">
          A dot means this station is not entitled to that value yet.
        </span>
      </div>
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/*  One photon                                                                */
/* -------------------------------------------------------------------------- */

function PhotonRow({
  photon,
  index,
  phase,
  bit,
  basis,
  bobBasis,
  onToggleBit,
  onToggleBasis,
  onToggleBobBasis,
  compared,
}: {
  photon: LabPhotonView
  index: number
  phase: PhotonPhase
  bit: number | null
  basis: number | null
  bobBasis: number | null
  onToggleBit?: () => void
  onToggleBasis?: () => void
  onToggleBobBasis?: () => void
  compared: boolean
}) {
  const previewKnown = bit !== null && basis !== null && basis >= 0
  const agreed =
    photon.alice_basis !== null && photon.bob_basis !== null
      ? photon.alice_basis === photon.bob_basis
      : null

  return (
    <motion.tr
      layout="position"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25, delay: Math.min(index * 0.015, 0.4) }}
      className={cn(
        'border-b border-ink/6 transition-colors duration-500',
        compared && photon.sifted && 'bg-nominal/[0.045]',
        compared && photon.sifted === false && 'text-ink-mute',
        photon.error === true && 'bg-critical/[0.06]',
      )}
    >
      <th scope="row" className="tabular px-3 py-1.5 text-left font-normal text-ink-faint">
        {photon.index + 1}
        {photon.sampled && (
          <span className="ml-1.5 text-[9px] text-elevated" title="Revealed to measure QBER — burned as key material">
            ✦
          </span>
        )}
      </th>

      <td className="px-3 py-1.5">
        {bit === null ? (
          <Redacted hint="Alice's bit is not disclosed to this station" />
        ) : onToggleBit ? (
          <motion.button
            type="button"
            onClick={onToggleBit}
            whileTap={{ scale: 0.9 }}
            aria-label={`Photon ${photon.index + 1} carries bit ${bit}. Activate to flip.`}
            className={cn(
              'tabular grid size-6 place-items-center rounded-md border text-[12px] font-semibold transition-all duration-200 hover:brightness-125',
              bit === 1
                ? 'border-quantum/40 bg-quantum/15 text-quantum-bright'
                : 'border-ink/14 bg-ink/10 text-ink-soft',
            )}
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={bit}
                initial={{ y: -7, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 7, opacity: 0 }}
                transition={{ duration: 0.16 }}
              >
                {bit}
              </motion.span>
            </AnimatePresence>
          </motion.button>
        ) : (
          <span className="tabular font-semibold text-ink">{bit}</span>
        )}
      </td>

      <td className="px-3 py-1.5">
        <BasisCell basis={basis} onToggle={onToggleBasis} label="Alice's basis" />
      </td>

      <td className="px-3 py-1.5">
        {previewKnown ? (
          <span className="flex items-center gap-2">
            <PhotonGlyph
              bit={bit}
              basis={basis}
              tone={
                photon.eve_intercepted
                  ? 'intercepted'
                  : phase === 'flying'
                    ? 'flight'
                    : basis === RECTILINEAR
                      ? 'rectilinear'
                      : 'diagonal'
              }
              size={20}
            />
            <span className="tabular text-[11px] text-ink-soft">{stateLabel(bit, basis)}</span>
          </span>
        ) : (
          <span className="flex items-center gap-2">
            <PhotonGlyph bit={null} basis={null} unknown tone="flight" size={20} />
            {/* Reconciliation makes the *axis* public and leaves the state
                secret, which is a real and specific piece of knowledge — not the
                same as knowing nothing, and worth naming precisely. */}
            <span className="text-[11px] text-ink-faint">
              {basis !== null && basis >= 0
                ? `${BASIS_SYMBOL[basis]} axis, state withheld`
                : 'state unknown'}
            </span>
          </span>
        )}
      </td>

      <td className="px-3 py-1.5">
        <StatusCell phase={phase} index={photon.index} />
      </td>

      <td className="px-3 py-1.5">
        <BasisCell basis={bobBasis} onToggle={onToggleBobBasis} label="Bob's basis" />
      </td>

      <td className="px-3 py-1.5">
        <div className="flex items-center gap-2">
          {photon.bob_bit === null ? (
            <Redacted hint="Bob's reading is not disclosed to this station" />
          ) : (
            <motion.span
              key={`bit-${photon.bob_bit}`}
              initial={{ scale: 1.5, opacity: 0, filter: 'blur(4px)' }}
              animate={{ scale: 1, opacity: 1, filter: 'blur(0px)' }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              className="tabular text-[13px] font-semibold text-ink"
            >
              {photon.bob_bit}
            </motion.span>
          )}
          <ConfidenceCell photon={photon} />
        </div>
      </td>

      <td className="px-3 py-1.5">
        {agreed === null ? (
          <Redacted hint="Bases have not been announced yet" />
        ) : (
          <span
            className={cn(
              'inline-flex items-center gap-1 text-[11px] font-medium',
              agreed ? 'text-nominal' : 'text-elevated',
            )}
          >
            {BASIS_SYMBOL[photon.alice_basis as number]}
            <span className="text-ink-faint">vs</span>
            {BASIS_SYMBOL[photon.bob_basis as number]}
            <span className="ml-1">{agreed ? 'match' : 'differ'}</span>
          </span>
        )}
      </td>

      <td className="px-3 py-1.5">
        {photon.lost ? (
          <span className="text-[11px] font-semibold text-ink-faint">LOST</span>
        ) : photon.sifted === null ? (
          <Redacted hint="Decided at basis reconciliation" />
        ) : photon.sifted ? (
          <motion.span
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-nominal"
          >
            <Check className="size-3.5" /> KEEP
          </motion.span>
        ) : (
          <motion.span
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-elevated"
          >
            <X className="size-3.5" /> DISCARD
          </motion.span>
        )}
      </td>
    </motion.tr>
  )
}

/* -------------------------------------------------------------------------- */
/*  Action bar — whatever the protocol is waiting for, and who owes it        */
/* -------------------------------------------------------------------------- */

interface ActionBarProps {
  role: Role
  stageIndex: number
  /** Uncommitted edits are on screen; nothing may advance past them. */
  blocked: boolean
  onGenerateBits: () => void
  onCommitBits: () => void
  onGenerateBases: () => void
  onCommitBases: () => void
  onEncode: () => void
  onTransmit: () => void
  onRandomMeasure: () => void
  onMeasure: () => void
  onCompare: () => void
  onRespond: (accept: boolean) => void
  bitsDirty: boolean
  basesDirty: boolean
  busy: string | null
  accepted: boolean | null
  awaitingEve: boolean
}

/**
 * Whatever the protocol is waiting for, and who owes it.
 *
 * Driven by the stage the *server* reports and nothing else. The flight
 * animation deliberately has no say here: a tab in the background has its
 * timers throttled, and gating Bob's accept prompt on a local clock would let a
 * decorative queue hold up a real protocol step for as long as nobody was
 * looking at that window. Where the photons are is narrated in the transmission
 * column; what to do next is decided by the stage.
 */
function ActionBar(props: ActionBarProps) {
  const { role, stageIndex, busy, blocked } = props
  const isAlice = role === 'alice'
  const isBob = role === 'bob'
  const spin = (name: string) => busy === name
  const blockedTitle = blocked
    ? 'Commit or discard the edited column first — the bench still holds the previous one.'
    : undefined

  let content: ReactNode = null
  let owner: 'alice' | 'bob' | 'eve' | 'both' = 'alice'

  if (blocked) {
    // One place to resolve an edit, and it is the strip above — offering a
    // second copy of the same button here is how two of them end up disagreeing.
    owner = 'alice'
    content = (
      <Hint>
        The column on screen is not the column the bench holds. Commit or discard it above
        before the protocol goes any further.
      </Hint>
    )
  } else if (stageIndex === STAGE.created) {
    owner = 'alice'
    content = <MessageInline mine={isAlice} />
  } else if (stageIndex === STAGE.message_staged) {
    owner = 'alice'
    content = isAlice ? (
      <>
        <Button size="sm" variant="secondary" onClick={props.onGenerateBits} disabled={spin('bits')}>
          {spin('bits') ? <Loader2 className="size-4 animate-spin" /> : <Dices className="size-4" />}
          Generate bits
        </Button>
        <Button size="sm" variant="primary" onClick={props.onCommitBits} disabled={spin('bits')}>
          <Sparkles className="size-4" />
          Commit the column
        </Button>
        <Hint>Click any bit cell to flip it, then commit.</Hint>
      </>
    ) : (
      <Waiting who="Alice" what="is choosing the raw bits" />
    )
  } else if (stageIndex === STAGE.bits_ready) {
    owner = 'alice'
    content = isAlice ? (
      <>
        <Button size="sm" variant="secondary" onClick={props.onGenerateBases} disabled={spin('bases')}>
          {spin('bases') ? <Loader2 className="size-4 animate-spin" /> : <Dices className="size-4" />}
          Generate bases
        </Button>
        <Button size="sm" variant="primary" onClick={props.onCommitBases} disabled={spin('bases')}>
          <Sparkles className="size-4" />
          Commit the column
        </Button>
        <Hint>Toggling a basis rotates the preview — that is the state Bob receives.</Hint>
      </>
    ) : (
      <Waiting who="Alice" what="is choosing a polarisation basis per photon" />
    )
  } else if (stageIndex === STAGE.bases_ready) {
    owner = 'alice'
    content = isAlice ? (
      <>
        <Button
          size="sm"
          variant="primary"
          onClick={props.onEncode}
          disabled={spin('encode') || blocked}
          title={blockedTitle}
        >
          {spin('encode') ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          Encode the photons
        </Button>
        <Hint>Each bit/basis pair collapses into one of four polarisation states.</Hint>
      </>
    ) : (
      <Waiting who="Alice" what="is preparing the photons" />
    )
  } else if (stageIndex === STAGE.encoded) {
    owner = 'alice'
    content = isAlice ? (
      <>
        <Button size="sm" variant="primary" onClick={props.onTransmit} disabled={spin('transmit')}>
          {spin('transmit') ? <Loader2 className="size-4 animate-spin" /> : <Radio className="size-4" />}
          Transmit
        </Button>
        <Hint>The queue launches one photon at a time — watch the transmission column.</Hint>
      </>
    ) : (
      <Waiting who="Alice" what="is holding the queue, ready to transmit" />
    )
  } else if (props.awaitingEve) {
    owner = 'eve'
    content = (
      <Hint tone="eve">
        Photons are held mid-flight. Eve has the fibre and is ruling on each one — nothing
        arrives at Bob's detector until she is finished.
      </Hint>
    )
  } else if (stageIndex === STAGE.received && props.accepted === null) {
    owner = 'bob'
    content = isBob ? (
      <>
        <Button size="sm" variant="success" onClick={() => props.onRespond(true)} disabled={spin('respond')}>
          {spin('respond') ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
          Accept the transmission
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-critical hover:bg-critical/10 hover:text-critical"
          onClick={() => props.onRespond(false)}
          disabled={spin('respond')}
        >
          <X className="size-4" />
          Reject
        </Button>
      </>
    ) : (
      <Waiting who="Bob" what="is deciding whether to open the channel" />
    )
  } else if (stageIndex === STAGE.received && props.accepted === false) {
    owner = 'bob'
    content = <Hint tone="eve">Bob declined the transmission. No key comes out of this run.</Hint>
  } else if (stageIndex === STAGE.received) {
    owner = 'bob'
    content = isBob ? (
      <>
        <Button size="sm" variant="secondary" onClick={props.onRandomMeasure} disabled={spin('measure')}>
          {spin('measure') ? <Loader2 className="size-4 animate-spin" /> : <Dices className="size-4" />}
          Random bases
        </Button>
        <Button size="sm" variant="primary" onClick={props.onMeasure} disabled={spin('measure')}>
          <Scan className="size-4" />
          Measure
        </Button>
        <Hint>
          Pick a filter per photon. The bits are what your detector returns — you do not get
          to choose them.
        </Hint>
      </>
    ) : (
      <Waiting who="Bob" what="is choosing a measurement basis per photon" />
    )
  } else if (stageIndex === STAGE.measured) {
    owner = 'both'
    content =
      isAlice || isBob ? (
        <>
          <Button size="sm" variant="primary" onClick={props.onCompare} disabled={spin('compare')}>
            {spin('compare') ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
            Announce bases
          </Button>
          <Hint>Bases only — never bits. The two columns fill in for both stations at once.</Hint>
        </>
      ) : (
        <Waiting who="Alice and Bob" what="are about to announce their bases" />
      )
  } else {
    owner = 'both'
    content = (
      <Hint tone="quantum">
        Every photon has been ruled on. Sampling, the security decision and delivery continue
        below.
      </Hint>
    )
  }

  const accent = {
    alice: 'text-alice',
    bob: 'text-bob',
    eve: 'text-eve',
    both: 'text-quantum',
  }[owner]

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-ink/8 px-4 py-3">
      <span className={cn('field-label shrink-0', accent)}>
        {{ alice: 'Alice', bob: 'Bob', eve: 'Eve', both: 'Alice + Bob' }[owner]}
      </span>
      <span className="h-4 w-px shrink-0 bg-ink/10" />
      {content}
    </div>
  )
}

function Hint({
  children,
  tone = 'neutral',
}: {
  children: ReactNode
  tone?: 'neutral' | 'quantum' | 'eve'
}) {
  return (
    <p
      className={cn(
        'min-w-0 flex-1 text-[11px] leading-relaxed',
        tone === 'eve' ? 'text-eve' : tone === 'quantum' ? 'text-quantum-bright' : 'text-ink-faint',
      )}
    >
      {children}
    </p>
  )
}

function Waiting({ who, what }: { who: string; what: string }) {
  return (
    <p className="flex min-w-0 flex-1 items-center gap-2 text-[11px] text-ink-mute">
      <Lock className="size-3 shrink-0 text-ink-faint" />
      <span>
        <span className="font-semibold text-ink-soft">{who}</span> {what}. Your console is
        watching — the backend refuses this call from here.
      </span>
    </p>
  )
}

/** The one step that is not a photon: Alice's plaintext. */
function MessageInline({ mine }: { mine: boolean }) {
  const { view, message, busy } = useLab()
  const [draft, setDraft] = useState('')

  useEffect(() => {
    if (view?.message) setDraft(view.message)
  }, [view?.message])

  if (!mine) return <Waiting who="Alice" what="is composing the message this run protects" />

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (draft.trim()) void message(draft)
      }}
      className="flex min-w-0 flex-1 items-center gap-2"
    >
      <Input
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="The message this run exists to protect"
        maxLength={2000}
        aria-label="Message to send to Bob"
        className="h-8 min-w-0 flex-1 text-[12px]"
      />
      <Button type="submit" size="sm" variant="primary" disabled={!draft.trim() || busy === 'message'}>
        {busy === 'message' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
        Stage
      </Button>
    </form>
  )
}
