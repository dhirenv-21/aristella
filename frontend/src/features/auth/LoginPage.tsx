import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Loader2, Lock, Users } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { QuantumBackground } from '@/components/fx/QuantumBackground'
import { QuantumLogo } from '@/components/fx/QuantumLogo'
import { useAuth } from '@/store/AuthContext'
import { api, ApiError } from '@/lib/api'
import { cn } from '@/lib/utils'
import { ROLES } from './roles'
import { ProtocolLoop } from './ProtocolLoop'
import type { CommsSession, Role, SessionMode } from '@/types'

const MODES: { key: SessionMode; label: string; blurb: string }[] = [
  {
    key: 'learning',
    label: 'Learning',
    blurb: 'Every stage explained as it happens.',
  },
  {
    key: 'laboratory',
    label: 'Laboratory',
    blurb: 'You perform every step by hand.',
  },
  {
    key: 'automatic',
    label: 'Automatic',
    blurb: 'The whole protocol runs itself. Good for a demo.',
  },
  {
    key: 'challenge',
    label: 'Challenge',
    blurb: 'No hints. You are graded at the end.',
  },
]

export default function LoginPage() {
  const [selected, setSelected] = useState<Role>('alice')
  const [mode, setMode] = useState<SessionMode>('laboratory')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<'create' | 'join' | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [peek, setPeek] = useState<CommsSession | null>(null)
  const [takeover, setTakeover] = useState(false)

  const { createSession, joinSession, user } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()

  useEffect(() => {
    if (params.get('expired')) {
      toast.warning('Your session expired — take a seat again to resume')
    }
    const invited = params.get('session')
    if (invited) setCode(invited.toUpperCase())
  }, [params])

  useEffect(() => {
    if (user && !leaving) navigate('/', { replace: true })
  }, [user, navigate, leaving])

  /* Look the session up as the code is typed, so taken seats grey out before
     anyone commits to one and gets refused. */
  useEffect(() => {
    const trimmed = code.trim().toUpperCase()
    if (trimmed.length < 6) {
      setPeek(null)
      setTakeover(false)
      return
    }
    let cancelled = false
    api.session
      .read(trimmed)
      .then((found) => {
        if (!cancelled) setPeek(found)
      })
      .catch(() => {
        if (!cancelled) setPeek(null)
      })
    return () => {
      cancelled = true
    }
  }, [code])

  const enter = useCallback(() => {
    setLeaving(true)
    setTimeout(() => navigate('/'), 700)
  }, [navigate])

  const onCreate = async () => {
    setBusy('create')
    try {
      await createSession(selected, name, mode)
      toast.success('Session open', {
        description: 'Share the code with whoever is joining you.',
      })
      enter()
    } catch (error) {
      toast.error('Could not open a session', {
        description:
          error instanceof Error ? error.message : 'The backend did not respond.',
      })
      setBusy(null)
    }
  }

  const onJoin = async () => {
    setBusy('join')
    try {
      await joinSession(code.trim().toUpperCase(), selected, name, takeover)
      enter()
    } catch (error) {
      const taken = error instanceof ApiError && error.status === 409
      toast.error(taken ? 'That station is taken' : 'Could not join', {
        description:
          error instanceof Error ? error.message : 'The backend did not respond.',
      })
      if (taken) setTakeover(true)
      setBusy(null)
    }
  }

  const seatTaken = (role: Role) =>
    role !== 'observer' && (peek?.taken_roles.includes(role) ?? false)

  return (
    <div className="relative min-h-screen overflow-x-hidden overflow-y-auto px-4 py-10">
      <QuantumBackground intensity={0.7} />

      <AnimatePresence>
        {!leaving && (
          <motion.div
            exit={{ opacity: 0, scale: 1.02, filter: 'blur(8px)' }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 mx-auto flex w-full max-w-4xl flex-col items-center"
          >
            {/* ── Hero ───────────────────────────────────────────────── */}
            <div className="flex flex-col items-center text-center">
              <div className="animate-breathe">
                <QuantumLogo size={92} intensity={0.8} />
              </div>
              <h1 className="mt-4 font-display text-[30px] font-semibold tracking-tight gradient-text">
                Aristella
              </h1>
              <p className="mt-2 text-[15px] font-medium text-ink-soft">
                Quantum-Secure Communications, Built on BB84
              </p>
              <p className="mt-3 max-w-xl text-[13px] leading-relaxed text-ink-mute">
                Experience how Alice and Bob establish a secure quantum channel
                while Eve attempts to intercept the communication.
              </p>
            </div>

            {/* ── The protocol, running on a loop ────────────────────── */}
            <ProtocolLoop className="mt-8" />

            {/* ── Role selection ─────────────────────────────────────── */}
            <div className="mt-10 w-full">
              <h2 className="text-center text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                Choose your station
              </h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {ROLES.map((definition, i) => {
                  const Icon = definition.icon
                  const active = selected === definition.role
                  const taken = seatTaken(definition.role)
                  return (
                    <motion.button
                      key={definition.role}
                      type="button"
                      initial={{ opacity: 0, y: 14 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{
                        delay: 0.08 + i * 0.05,
                        duration: 0.5,
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      onClick={() => setSelected(definition.role)}
                      aria-pressed={active}
                      className={cn(
                        'group relative flex flex-col items-start gap-2.5 rounded-2xl border p-4 text-left transition-all duration-300',
                        active
                          ? cn('glass-raised', definition.accent.border, definition.accent.glow)
                          : 'border-ink/8 bg-ink/[0.02] hover:border-ink/16 hover:bg-ink/[0.045]',
                      )}
                    >
                      <div className="flex w-full items-start justify-between">
                        <div
                          className={cn(
                            'grid size-10 place-items-center rounded-xl transition-colors',
                            active
                              ? cn(definition.accent.bg, definition.accent.text)
                              : 'bg-ink/[0.03] text-ink-mute group-hover:text-ink-soft',
                          )}
                        >
                          <Icon className="size-5" />
                        </div>
                        {taken && (
                          <Badge tone="elevated" className="px-1.5 py-0">
                            Taken
                          </Badge>
                        )}
                      </div>
                      <div>
                        <p
                          className={cn(
                            'text-[15px] font-semibold tracking-tight',
                            active ? definition.accent.text : 'text-ink',
                          )}
                        >
                          {definition.name}
                        </p>
                        <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-faint">
                          {definition.title}
                        </p>
                      </div>
                      <p className="text-[11.5px] leading-relaxed text-ink-mute">
                        {definition.blurb}
                      </p>
                    </motion.button>
                  )
                })}
              </div>
              {seatTaken(selected) && (
                <p className="mt-2 text-center text-[11px] text-elevated">
                  {peek?.participants.find((p) => p.role === selected)?.display_name ??
                    'Someone'}{' '}
                  already holds this station. Joining will take the seat from them.
                </p>
              )}
            </div>

            {/* ── Session ────────────────────────────────────────────── */}
            <div className="mt-8 grid w-full gap-3 md:grid-cols-2">
              {/* Create */}
              <div className="glass rounded-2xl p-5">
                <h3 className="text-[13px] font-semibold tracking-tight text-ink">
                  Start a new session
                </h3>
                <p className="mt-1 text-[11.5px] leading-relaxed text-ink-mute">
                  Opens a channel and gives you a code to share.
                </p>

                <label className="mt-4 block">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                    Your name
                  </span>
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder={selected.charAt(0).toUpperCase() + selected.slice(1)}
                    maxLength={32}
                    className="mt-1.5 h-10 w-full rounded-lg border border-ink/12 bg-ink/[0.03] px-3 text-[13px] text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-quantum/50"
                  />
                </label>

                <div className="mt-4">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                    Mode
                  </span>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                    {MODES.map((entry) => (
                      <button
                        key={entry.key}
                        type="button"
                        onClick={() => setMode(entry.key)}
                        title={entry.blurb}
                        aria-pressed={mode === entry.key}
                        className={cn(
                          'rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-all duration-200',
                          mode === entry.key
                            ? 'border-quantum/45 bg-quantum/12 text-quantum-bright'
                            : 'border-ink/12 bg-ink/[0.03] text-ink-mute hover:border-ink/25 hover:text-ink',
                        )}
                      >
                        {entry.label}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[10.5px] leading-relaxed text-ink-faint">
                    {MODES.find((m) => m.key === mode)?.blurb}
                  </p>
                </div>

                <Button
                  variant="primary"
                  className="mt-4 h-10 w-full"
                  onClick={() => void onCreate()}
                  disabled={busy !== null}
                >
                  {busy === 'create' ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <ArrowRight className="size-4" />
                  )}
                  Create session
                </Button>
              </div>

              {/* Join */}
              <div className="glass rounded-2xl p-5">
                <h3 className="text-[13px] font-semibold tracking-tight text-ink">
                  Join a session
                </h3>
                <p className="mt-1 text-[11.5px] leading-relaxed text-ink-mute">
                  Enter the code from whoever started it.
                </p>

                <label className="mt-4 block">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                    Session code
                  </span>
                  <input
                    value={code}
                    onChange={(event) => setCode(event.target.value.toUpperCase())}
                    placeholder="e.g. K7M2QP"
                    maxLength={6}
                    autoCapitalize="characters"
                    spellCheck={false}
                    className="tabular mt-1.5 h-10 w-full rounded-lg border border-ink/12 bg-ink/[0.03] px-3 text-[15px] tracking-[0.25em] text-ink outline-none transition-colors placeholder:tracking-normal placeholder:text-[13px] placeholder:text-ink-faint focus:border-quantum/50"
                  />
                </label>

                <div className="mt-3 min-h-[52px]">
                  {peek ? (
                    <div className="rounded-lg border border-nominal/25 bg-nominal/8 px-3 py-2">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-nominal">
                        <Users className="size-3" />
                        Session found — {peek.participant_count}{' '}
                        {peek.participant_count === 1 ? 'person' : 'people'} inside
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-ink-mute">
                        {peek.participants.length
                          ? peek.participants
                              .map((p) => `${p.display_name} (${p.role})`)
                              .join(', ')
                          : 'Nobody has taken a station yet.'}
                      </p>
                    </div>
                  ) : code.trim().length === 6 ? (
                    <p className="rounded-lg border border-elevated/25 bg-elevated/8 px-3 py-2 text-[11px] text-ink-soft">
                      No session with that code. Codes are six characters and never
                      contain O, 0, I or 1.
                    </p>
                  ) : (
                    <p className="px-1 text-[10.5px] text-ink-faint">
                      Everyone in a session sees the same protocol from their own
                      side of it.
                    </p>
                  )}
                </div>

                <Button
                  variant={takeover ? 'danger' : 'secondary'}
                  className="mt-1 h-10 w-full"
                  onClick={() => void onJoin()}
                  disabled={busy !== null || code.trim().length !== 6}
                >
                  {busy === 'join' ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <ArrowRight className="size-4" />
                  )}
                  {takeover ? 'Take the seat anyway' : 'Join session'}
                </Button>
              </div>
            </div>

            <p className="mt-6 flex items-center gap-1.5 text-[10.5px] text-ink-faint">
              <Lock className="size-3" />
              No passwords, anywhere. Stations are chosen, not authenticated.
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
