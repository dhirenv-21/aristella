/**
 * The conversation that BB84 was run in order to have.
 *
 * Everything before this point distributed a key. This spends it. The panel only
 * exists once a key has actually been distilled, it never re-runs the protocol,
 * and it never asks the engine for anything — it reads the key the laboratory
 * already produced and encrypts in the browser.
 *
 * What each station sees is decided by what the server gave it. Alice and Bob
 * receive identical key bits and can therefore open every frame. Eve receives an
 * empty string, subscribes to exactly the same wire, and gets hex. That contrast
 * is the whole panel.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { KeyRound, Loader2, Lock, Send, ShieldAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useLab } from '@/features/lab/LabContext'
import { useAuth } from '@/store/AuthContext'
import { cn } from '@/lib/utils'
import {
  SecureWire,
  deriveChannelKey,
  hexPreview,
  open as openMessage,
  seal,
  transcriptFor,
  type OpenedMessage,
  type SealedMessage,
} from './secureChannel'
import { LAB_STAGE_ORDER, type Role } from '@/types'

const KEY_READY = LAB_STAGE_ORDER.indexOf('key_ready')

const ROLE_STYLE: Record<Role, { label: string; text: string; bubble: string }> = {
  alice: { label: 'Alice', text: 'text-alice', bubble: 'border-alice/30 bg-alice/8' },
  bob: { label: 'Bob', text: 'text-bob', bubble: 'border-bob/30 bg-bob/8' },
  eve: { label: 'Eve', text: 'text-eve', bubble: 'border-eve/30 bg-eve/8' },
  observer: {
    label: 'Observer',
    text: 'text-ink-mute',
    bubble: 'border-ink/12 bg-ink/[0.03]',
  },
}

const clock = (at: number): string => {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function SecureChat() {
  const { view, restart, busy } = useLab()
  const { user } = useAuth()
  const role: Role = user?.role ?? 'observer'

  const sessionId = view?.session_id ?? null
  const keyBits = view?.key_preview ?? ''
  const keyLength = view?.key_length ?? 0
  const established = (view?.stage_index ?? 0) >= KEY_READY && keyLength > 0

  const [channelKey, setChannelKey] = useState<CryptoKey | null>(null)
  const [messages, setMessages] = useState<OpenedMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const wireRef = useRef<SecureWire | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  /* --- the key ----------------------------------------------------------- */

  useEffect(() => {
    if (!established || !sessionId) {
      setChannelKey(null)
      return
    }
    let cancelled = false
    void deriveChannelKey(keyBits, sessionId).then((key) => {
      if (!cancelled) setChannelKey(key)
    })
    return () => {
      cancelled = true
    }
  }, [established, keyBits, sessionId])

  /* --- the wire ----------------------------------------------------------- */

  const ingest = useCallback(
    async (message: SealedMessage, key: CryptoKey | null) => {
      const plaintext = await openMessage(key, message)
      setMessages((current) =>
        current.some((m) => m.id === message.id)
          ? current
          : [...current, { ...message, plaintext }],
      )
    },
    [],
  )

  useEffect(() => {
    if (!established || !sessionId) {
      setMessages([])
      return
    }
    const wire = new SecureWire(sessionId)
    wireRef.current = wire

    // Anything that arrived while this window was on another screen.
    setMessages([])
    for (const message of transcriptFor(sessionId)) void ingest(message, channelKey)

    const stop = wire.subscribe((message) => void ingest(message, channelKey))
    return () => {
      stop()
      wire.close()
      wireRef.current = null
    }
  }, [established, sessionId, channelKey, ingest])

  // Follow the tail as the conversation grows.
  useEffect(() => {
    const element = scrollRef.current
    if (element) element.scrollTop = element.scrollHeight
  }, [messages])

  /* --- what the key is actually worth ------------------------------------- */

  /**
   * A one-time pad spends one key bit per plaintext bit and then it is gone.
   * AES-256-GCM does not: it stretches a fixed key over unlimited traffic, and
   * buys computational security where the pad bought information-theoretic
   * security. Both facts are worth showing, so the counter tracks the pad's
   * accounting without ever blocking the AES channel — a hand-driven run
   * distils a handful of bits, so a real pad here would be exhausted before the
   * first word, which is precisely the tradeoff worth pointing at rather than
   * hiding behind a disabled button.
   */
  const spent = useMemo(
    () => messages.reduce((total, message) => total + message.cost, 0),
    [messages],
  )
  const padRemaining = Math.max(0, keyLength - spent)
  const padExceeded = spent > keyLength
  const draftCost = new Blob([draft]).size * 8

  const canSend = role === 'alice' || role === 'bob'

  const send = async () => {
    const text = draft.trim()
    if (!text || !channelKey || !wireRef.current) return
    setSending(true)
    try {
      wireRef.current.publish(await seal(channelKey, role, text))
      setDraft('')
    } finally {
      setSending(false)
    }
  }

  if (!established) return null

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="glass overflow-hidden rounded-2xl"
    >
      <header className="flex flex-wrap items-center gap-2 border-b border-ink/8 px-4 py-3">
        <div className="grid size-7 shrink-0 place-items-center rounded-lg border border-nominal/30 bg-nominal/10 text-nominal">
          <Lock className="size-3.5" />
        </div>
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold tracking-tight text-ink">
            Secure channel — open
          </h3>
          <p className="text-[11px] leading-tight text-ink-mute">
            Protected by the {keyLength}-bit key this run distilled. No further photons
            are sent.
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Badge
            tone={padExceeded ? 'elevated' : 'nominal'}
            dot
            title="What a one-time pad would have left. AES does not consume the key this way."
          >
            pad equivalent {padRemaining} / {keyLength} bits
          </Badge>
          {!channelKey && (
            <Badge tone="eve" dot pulse>
              No key at this station
            </Badge>
          )}
        </div>
      </header>

      {/* The pad's budget, drawn as the scarce thing it would have been. */}
      <div className="h-0.5 w-full bg-ink/8">
        <motion.div
          className={cn('h-full', padExceeded ? 'bg-elevated' : 'bg-nominal')}
          animate={{ width: `${keyLength ? (padRemaining / keyLength) * 100 : 0}%` }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        />
      </div>

      <div
        ref={scrollRef}
        className="fade-y max-h-[300px] min-h-[120px] space-y-2.5 overflow-y-auto p-4"
      >
        {messages.length === 0 ? (
          <p className="py-8 text-center text-[11.5px] leading-relaxed text-ink-faint">
            {canSend
              ? 'The key is live. Anything sent from here is encrypted under it — and Eve’s console receives the same frames as hex.'
              : 'Nothing has been sent yet. Messages appear here as Alice and Bob use the key.'}
          </p>
        ) : (
          <AnimatePresence initial={false}>
            {messages.map((message) => (
              <Bubble key={message.id} message={message} mine={message.from === role} />
            ))}
          </AnimatePresence>
        )}
      </div>

      <div className="space-y-2 border-t border-ink/8 p-3">
        {padExceeded && canSend && (
          <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-elevated/30 bg-elevated/8 px-3 py-2.5">
            <KeyRound className="size-4 shrink-0 text-elevated" />
            <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-ink-soft">
              <span className="font-semibold text-elevated">
                A one-time pad would have run out by now.{' '}
              </span>
              This run distilled {keyLength} secret bits and the conversation has already
              needed {spent}. The channel keeps working because AES-256-GCM stretches a fixed
              key instead of consuming it — which is a real trade, not a free one: it buys
              computational security where the pad bought security no amount of computing
              can break. Distributing more key is what closes that gap.
            </p>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void restart(true)}
              disabled={busy === 'restart'}
            >
              {busy === 'restart' ? <Loader2 className="size-4 animate-spin" /> : null}
              Distribute more key
            </Button>
          </div>
        )}

        {canSend && channelKey ? (
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void send()
            }}
            className="flex items-center gap-2"
          >
            <Input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={`Message ${role === 'alice' ? 'Bob' : 'Alice'} over the secure channel`}
              aria-label="Message to send over the secure channel"
              className="h-9 min-w-0 flex-1 text-[12px]"
            />
            <span className="tabular shrink-0 text-[10.5px] text-ink-faint">{draftCost} b</span>
            <Button type="submit" size="sm" variant="primary" disabled={!draft.trim() || sending}>
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              Send
            </Button>
          </form>
        ) : !channelKey ? (
          <p className="flex items-start gap-2 rounded-lg border border-eve/25 bg-eve/8 px-3 py-2.5 text-[11px] leading-relaxed text-ink-soft">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-eve" />
            <span>
              This station never received the distilled key, so it receives the traffic and
              not the conversation. Tapping the fibre earlier would not have changed that —
              the bits Eve holds are not these bits.
            </span>
          </p>
        ) : (
          <p className="text-[11px] leading-relaxed text-ink-faint">
            Watching a conversation between Alice and Bob. Only the two endpoints can send.
          </p>
        )}

        <p className="text-[10px] leading-relaxed text-ink-faint">
          AES-256-GCM under a key derived from the distilled bits. The counter above tracks
          what a one-time pad would have spent — one key bit per plaintext bit — so the
          scarcity BB84 actually creates stays visible. It never blocks a message, because
          AES does not consume the key that way.
        </p>
      </div>
    </motion.section>
  )
}

function Bubble({ message, mine }: { message: OpenedMessage; mine: boolean }) {
  const style = ROLE_STYLE[message.from]

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
      className={cn('flex flex-col gap-1', mine ? 'items-end' : 'items-start')}
    >
      <div className="flex items-center gap-1.5">
        <span className={cn('text-[10px] font-semibold uppercase tracking-[0.1em]', style.text)}>
          {style.label}
        </span>
        <span className="tabular text-[9.5px] text-ink-faint">{clock(message.at)}</span>
        <Lock
          className={cn('size-2.5', message.plaintext === null ? 'text-eve' : 'text-nominal')}
          aria-label={
            message.plaintext === null
              ? 'Encrypted — this station holds no key for it'
              : 'Encrypted in transit, opened with the shared key'
          }
        />
      </div>
      <div
        className={cn(
          'max-w-[80%] rounded-xl border px-3 py-2',
          message.plaintext === null ? 'border-eve/25 bg-eve/[0.06]' : style.bubble,
        )}
      >
        {message.plaintext === null ? (
          <p className="tabular break-all font-mono text-[10.5px] leading-relaxed text-eve/80">
            {hexPreview(message)}…
          </p>
        ) : (
          <p className="text-[12.5px] leading-relaxed text-ink">{message.plaintext}</p>
        )}
      </div>
    </motion.div>
  )
}
