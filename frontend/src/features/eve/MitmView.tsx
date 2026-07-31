import { motion } from 'framer-motion'
import { Fingerprint, Radio, ShieldX, UserRoundSearch, Waypoints, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSim, shallow, selectAttack, selectAuth, selectQber, selectThreshold } from '@/store/useSimulation'

/**
 * The man-in-the-middle story, told as two severed links.
 *
 * The teaching point is that the quantum statistics look *perfect* here — Eve
 * runs a clean BB84 session with each party — so QBER cannot save you. What
 * catches her is the authentication tag on the classical channel, which she
 * cannot forge without the pre-shared secret.
 */
export function MitmView({ className }: { className?: string }) {
  const attack = useSim(selectAttack, shallow)
  const auth = useSim(selectAuth, shallow)
  const qber = useSim(selectQber)
  const threshold = useSim(selectThreshold)

  const engaged = attack.strategy === 'mitm' && attack.active
  const broken = auth.status === 'failed'

  return (
    <div className={cn('flex flex-col gap-4 p-1', className)}>
      {/* ── The relay chain ──────────────────────────────────────── */}
      <div className="rounded-xl border border-ink/8 bg-ink/[0.02] p-4">
        <div className="flex flex-wrap items-stretch justify-center gap-2 sm:flex-nowrap">
          <Node
            icon={<Radio className="size-4" />}
            title="Alice"
            sub="genuine sender"
            tone="alice"
          />
          <Link severed={engaged} label={engaged ? 'terminated' : 'quantum'} />
          <Node
            icon={<UserRoundSearch className="size-4" />}
            title="Fake Bob"
            sub="Eve, receiving"
            tone="eve"
            ghost={!engaged}
          />
          <Relay engaged={engaged} />
          <Node
            icon={<UserRoundSearch className="size-4" />}
            title="Fake Alice"
            sub="Eve, re-sending"
            tone="eve"
            ghost={!engaged}
          />
          <Link severed={engaged} label={engaged ? 'terminated' : 'quantum'} />
          <Node
            icon={<Waypoints className="size-4" />}
            title="Bob"
            sub="genuine receiver"
            tone="bob"
          />
        </div>

        <p className="mt-4 text-center text-[11px] leading-relaxed text-ink-mute">
          {engaged
            ? 'Eve has terminated the fibre. She runs one clean BB84 session with Alice and a second with Bob, relaying between them. Neither endpoint is talking to who they think they are.'
            : 'The link runs end to end. Arm the man-in-the-middle attack to see Eve split it into two sessions she controls.'}
        </p>
      </div>

      {/* ── Why QBER does not catch it ───────────────────────────── */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Verdict
          icon={<X className="size-4" />}
          title="QBER — blind to this attack"
          value={`${(qber * 100).toFixed(2)}%`}
          detail={`Under the ${(threshold * 100).toFixed(1)}% bound. Each of Eve's two sessions is internally consistent, so the error statistics look pristine. This is the failure mode QBER cannot see.`}
          tone="elevated"
        />
        <Verdict
          icon={broken ? <ShieldX className="size-4" /> : <Fingerprint className="size-4" />}
          title={broken ? 'Authentication — FAILED' : 'Authentication — the real defence'}
          value={broken ? 'FORGED TAG' : auth.status === 'verified' ? 'VERIFIED' : 'pending'}
          detail={
            broken
              ? 'The Wegman–Carter tag over the basis-reconciliation transcript does not match the pre-shared key. Eve cannot compute it, so the handshake fails and the session is refused before any key material is used.'
              : 'A tag computed with a secret Alice and Bob shared in advance. It is the only step in the protocol that binds the classical channel to a real identity.'
          }
          tone={broken ? 'critical' : 'nominal'}
        />
      </div>

      {/* ── Where trust breaks ───────────────────────────────────── */}
      {engaged && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="rounded-xl border border-critical/35 bg-critical/8 p-4"
        >
          <p className="text-[10px] font-semibold tracking-[0.12em] text-critical uppercase">
            Where trust breaks
          </p>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-soft">
            BB84 assumes an <em>authenticated</em> classical channel. Without
            that assumption the protocol is not broken so much as inapplicable —
            Eve is simply two honest protocol runs wearing a trench coat. The
            pre-shared authentication key is what makes the quantum guarantee
            mean anything.
          </p>
        </motion.div>
      )}
    </div>
  )
}

/* --- pieces --------------------------------------------------------------- */

function Node({
  icon,
  title,
  sub,
  tone,
  ghost,
}: {
  icon: React.ReactNode
  title: string
  sub: string
  tone: 'alice' | 'bob' | 'eve'
  ghost?: boolean
}) {
  const toneClass = {
    alice: 'border-alice/40 bg-alice/8 text-alice',
    bob: 'border-bob/40 bg-bob/8 text-bob',
    eve: 'border-eve/45 bg-eve/10 text-eve',
  }[tone]

  return (
    <div
      className={cn(
        'flex min-w-[92px] flex-col items-center gap-1.5 rounded-xl border px-3 py-2.5 transition-opacity duration-500',
        toneClass,
        ghost && 'opacity-25',
      )}
    >
      {icon}
      <span className="text-[11px] font-semibold tracking-tight">{title}</span>
      <span className="text-[8.5px] leading-tight text-ink-faint">{sub}</span>
    </div>
  )
}

function Link({ severed, label }: { severed: boolean; label: string }) {
  return (
    <div className="flex min-w-[44px] flex-1 flex-col items-center justify-center gap-1">
      <div className="relative h-px w-full">
        <div
          className={cn(
            'absolute inset-0',
            severed ? 'bg-critical/50' : 'bg-quantum/40',
          )}
          style={severed ? { maskImage: 'repeating-linear-gradient(90deg, #000 0 4px, transparent 4px 8px)' } : undefined}
        />
      </div>
      <span
        className={cn(
          'text-[8px] tracking-wider uppercase',
          severed ? 'text-critical' : 'text-ink-faint',
        )}
      >
        {label}
      </span>
    </div>
  )
}

function Relay({ engaged }: { engaged: boolean }) {
  return (
    <div className="flex min-w-[44px] flex-1 flex-col items-center justify-center gap-1">
      <div className="relative h-px w-full">
        <div className={cn('absolute inset-0', engaged ? 'bg-eve/70' : 'bg-ink/10')} />
        {engaged && (
          <motion.span
            className="absolute top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-eve"
            animate={{ left: ['0%', '100%'] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: 'linear' }}
          />
        )}
      </div>
      <span
        className={cn(
          'text-[8px] tracking-wider uppercase',
          engaged ? 'text-eve' : 'text-ink-faint',
        )}
      >
        {engaged ? 'relayed' : 'idle'}
      </span>
    </div>
  )
}

function Verdict({
  icon,
  title,
  value,
  detail,
  tone,
}: {
  icon: React.ReactNode
  title: string
  value: string
  detail: string
  tone: 'nominal' | 'elevated' | 'critical'
}) {
  const toneClass = {
    nominal: 'border-nominal/35 bg-nominal/8 text-nominal',
    elevated: 'border-elevated/35 bg-elevated/8 text-elevated',
    critical: 'border-critical/40 bg-critical/8 text-critical',
  }[tone]

  return (
    <div className={cn('rounded-xl border p-3.5', toneClass)}>
      <div className="flex items-center gap-2">
        {icon}
        <span className="text-[10px] font-semibold tracking-[0.1em] uppercase">
          {title}
        </span>
      </div>
      <p className="tabular mt-2 text-[20px] font-semibold tracking-tight">{value}</p>
      <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-soft">{detail}</p>
    </div>
  )
}
