import { useState, useEffect, useRef } from 'react'
import {
  Waypoints,
  ShieldCheck,
  ShieldAlert,
  Lock,
  LockOpen,
  Ban,
  Loader2,
  Radio,
  Sparkles,
  KeyRound,
  Cpu,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Circle,
} from 'lucide-react'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import { useMutation } from '@tanstack/react-query'

import { useAuth } from '@/store/AuthContext'
import { useOccupant } from './useOccupant'
import { useSim, shallow, selectSessionId, selectStatus, selectSummary, selectEncrypted, selectQber, selectThreshold, selectAuth, selectKey, selectThreat, selectCounters } from '@/store/useSimulation'
import { api } from '@/lib/api'
import { protocolStore } from '@/store/protocolStore'
import { cn, pct } from '@/lib/utils'

import { Eyebrow } from '@/components/ui/panel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/controls'
import type { DecryptResponse, ThreatLevel } from '@/types'

const THREAT_TONE: Record<ThreatLevel, 'nominal' | 'guarded' | 'elevated' | 'critical'> = {
  nominal: 'nominal',
  guarded: 'guarded',
  elevated: 'elevated',
  critical: 'critical',
}

/** The realistic recovery sequence shown while the Hybrid PQC fallback runs.
 * The final outcome (success/blocked) is rendered by the real result panel
 * once the response lands, not by this list. */
const PQC_STEPS = [
  'Quantum channel compromised',
  'Negotiating Hybrid PQC...',
  'ML-KEM-768 key encapsulation...',
  'Establishing secure session...',
]

/** Minimum time the step animation plays for, so a fast server response never
 * makes the recovery feel instantaneous. */
const PQC_MIN_ANIMATION_MS = 1700

/** `security_level` arrives as one human-readable string, e.g.
 * "ML-KEM-768 (FIPS 203, NIST security category 3, ~192-bit classical)".
 * Split it back into the labelled fields the details panel shows. */
function parsePqcSecurityLevel(level: string | undefined): {
  algorithm: string | null
  standard: string | null
  category: string | null
} {
  if (!level) return { algorithm: null, standard: null, category: null }
  const match = level.match(/^([^(]+)\(([^)]*)\)/)
  const algorithm = (match ? match[1] : level).trim() || null
  const parts = match ? match[2].split(',').map((p) => p.trim()) : []
  const standard = parts.find((p) => /^FIPS/i.test(p)) ?? null
  const categoryRaw = parts.find((p) => /security category/i.test(p)) ?? null
  const categoryNum = categoryRaw?.match(/(\d+)/)?.[1]
  const category = categoryNum ? `NIST Category ${categoryNum}` : categoryRaw
  return { algorithm, standard, category }
}

const formatBytes = (value: number | undefined): string =>
  typeof value === 'number' ? `${value} bytes` : '—'

export function BobPanel() {
  const { can } = useAuth()
  const occupant = useOccupant('bob')
  
  const sessionId = useSim(selectSessionId)
  const status = useSim(selectStatus)
  const summary = useSim(selectSummary)
  const encrypted = useSim(selectEncrypted)
  const qber = useSim(selectQber)
  const threshold = useSim(selectThreshold)
  const auth = useSim(selectAuth, shallow)
  const key = useSim(selectKey, shallow)
  const threat = useSim(selectThreat, shallow)
  const counters = useSim(selectCounters, shallow)

  const [decrypted, setDecrypted] = useState<DecryptResponse | null>(null)
  const [pqcRunning, setPqcRunning] = useState(false)
  const [pqcStepIndex, setPqcStepIndex] = useState(0)
  const [pqcDetailsOpen, setPqcDetailsOpen] = useState(false)
  const pqcTimer = useRef<number | null>(null)

  useEffect(() => {
    setDecrypted(null)
    setPqcRunning(false)
    setPqcStepIndex(0)
    setPqcDetailsOpen(false)
    if (pqcTimer.current !== null) {
      window.clearInterval(pqcTimer.current)
      pqcTimer.current = null
    }
  }, [sessionId])

  useEffect(() => () => {
    if (pqcTimer.current !== null) window.clearInterval(pqcTimer.current)
  }, [])

  const decryptMutation = useMutation({
    mutationFn: (id: string) => api.decrypt(id),
    onSuccess: (result) => {
      setDecrypted(result)
      // Stage 14 of the protocol timeline turns on this outcome.
      protocolStore.setDecryption({
        allowed: result.allowed,
        plaintext: result.plaintext,
      })
      if (result.allowed) {
        toast.success('Message decrypted')
      } else {
        toast.error('Decryption blocked')
      }
    },
    onError: (error: Error) => {
      toast.error('Could not reach Bob’s console', { description: error.message })
    },
  })

  const hybridMutation = useMutation({
    mutationFn: (id: string) => api.decrypt(id, true),
    onError: (error: Error) => {
      toast.error('Could not reach Bob’s console', { description: error.message })
    },
  })

  // The fallback is only a valid remedy when the classical channel is still
  // authenticated but the quantum channel's QBER tripped the abort threshold —
  // mirrors the security scope the backend itself enforces.
  const canTryHybridFallback =
    !!decrypted &&
    !decrypted.allowed &&
    decrypted.authenticated &&
    decrypted.quantum_channel_status === 'compromised'

  const handleHybridFallback = async () => {
    if (!sessionId || pqcRunning) return
    setPqcRunning(true)
    setPqcStepIndex(1) // "Quantum channel compromised" is already known — start it checked.
    setPqcDetailsOpen(false)

    pqcTimer.current = window.setInterval(() => {
      setPqcStepIndex((i) => (i < PQC_STEPS.length - 1 ? i + 1 : i))
    }, 420)

    const startedAt = Date.now()
    try {
      const result = await hybridMutation.mutateAsync(sessionId)
      const elapsed = Date.now() - startedAt
      if (elapsed < PQC_MIN_ANIMATION_MS) {
        await new Promise((resolve) => setTimeout(resolve, PQC_MIN_ANIMATION_MS - elapsed))
      }
      setDecrypted(result)
      protocolStore.setDecryption({ allowed: result.allowed, plaintext: result.plaintext })
      if (result.allowed) {
        toast.success('Delivered via Hybrid PQC Fallback')
      } else {
        toast.error('Hybrid PQC fallback blocked', { description: result.reason ?? undefined })
      }
    } catch {
      // The mutation's onError already surfaced a toast.
    } finally {
      if (pqcTimer.current !== null) {
        window.clearInterval(pqcTimer.current)
        pqcTimer.current = null
      }
      setPqcRunning(false)
    }
  }

  const secure = summary?.secure ?? false
  const finished = status === 'finished' && summary !== null
  // Named ahead of the decryption attempt so Bob can see *why* the channel is
  // untrusted before he presses the button, not only after the server refuses.
  const blockedReason = !summary
    ? null
    : !summary.authenticated
      ? 'Authentication failed — the classical channel is being relayed'
      : qber > threshold
        ? `QBER ${pct(qber, 2)} is above the ${pct(threshold, 1)} abort bound`
        : null

  const handleDecrypt = () => {
    if (sessionId) decryptMutation.mutate(sessionId)
  }

  return (
    <div className="flex h-full w-full flex-col bg-abyss/40 backdrop-blur-sm">
      {/* Header */}
      <header className="sticky top-0 z-10 flex flex-col gap-2 border-b border-ink/8 bg-surface/50 p-4 backdrop-blur-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Waypoints className="size-4 text-bob" />
            <span className="font-display text-[15px] font-medium tracking-tight text-bob uppercase">Bob</span>
          </div>
          <Badge tone="bob" dot={!!occupant}>
            {occupant?.display_name ?? 'Nobody yet'}
          </Badge>
        </div>
      </header>

      {/* Content */}
      <ScrollArea className="flex-1">
        {status === 'idle' ? (
          <motion.div
            key="idle"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex h-full flex-col items-center justify-center space-y-4 p-6 text-center mt-20"
          >
            <div className="relative">
              <Waypoints className="size-10 text-bob animate-pulse" />
              <div className="absolute inset-0 rounded-full bg-bob/20 animate-ping" />
            </div>
            <div>
              <p className="text-sm font-medium text-ink">Waiting for Secure Communication...</p>
              <p className="text-xs text-ink-mute mt-1">Alice hasn't initiated a quantum key exchange yet.</p>
            </div>
          </motion.div>
        ) : (
          <div className="flex flex-col p-4 space-y-5">
            
            {/* Incoming Transmission Notification */}
            {status !== 'finished' && !decrypted && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass rounded-xl p-4 border border-bob/20 shadow-lg shadow-bob/5 relative overflow-hidden"
              >
                <div className="absolute inset-0 bg-gradient-to-br from-bob/10 to-transparent" />
                <div className="relative flex items-start gap-3">
                  <div className="rounded-full bg-bob/10 p-2 mt-0.5">
                    <Radio className="size-4 text-bob animate-pulse" />
                  </div>
                  <div className="flex-1 space-y-1">
                    <p className="text-xs font-semibold text-bob uppercase tracking-wider">Incoming Quantum Transmission</p>
                    <p className="text-[11px] text-ink-soft">Alice is establishing a secure channel</p>
                    <div className="mt-2 pt-2 border-t border-bob/10">
                      <p className="text-[10px] text-ink-mute font-mono">
                        {counters.sent.toLocaleString()} photons received...
                      </p>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
            
            {/* Security Assessment */}
            <div className="space-y-3">
              <Eyebrow>Security Assessment</Eyebrow>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-ink/8 bg-ink/[0.025] px-2 py-1.5">
                  <span className="block text-[9px] text-ink-faint uppercase">QBER / Limit</span>
                  <span className={cn("text-[12.5px] font-semibold tabular-nums mt-0.5 block", qber > threshold ? 'text-critical' : 'text-nominal')}>
                    {pct(qber, 1)} / {pct(threshold, 1)}
                  </span>
                </div>
                <div className="rounded-lg border border-ink/8 bg-ink/[0.025] px-2 py-1.5">
                  <span className="block text-[9px] text-ink-faint uppercase">Auth / Threat</span>
                  <span className="mt-0.5 flex gap-1 items-center flex-wrap">
                    <Badge
                      tone={
                        auth.status === 'failed'
                          ? 'critical'
                          : auth.status === 'verified'
                            ? 'nominal'
                            : 'neutral'
                      }
                      className="text-[9px] px-1 py-0 border-none"
                    >
                      {auth.status || 'pending'}
                    </Badge>
                    <Badge tone={THREAT_TONE[threat]} className="text-[9px] px-1 py-0 border-none">
                      {threat}
                    </Badge>
                  </span>
                </div>
              </div>
            </div>

          <div className="h-px bg-ink/8" />

          {/* Ciphertext Display */}
          <div className="space-y-3">
            <Eyebrow>Ciphertext</Eyebrow>
            {encrypted && !encrypted.blocked ? (
              <div className="space-y-2">
                <div className="rounded border border-ink/10 bg-ink/5 p-2">
                  <p className="font-mono text-[10px] break-all text-ink-soft">
                    {encrypted.hex_preview}
                    {(encrypted.length ?? 0) * 2 > (encrypted.hex_preview?.length ?? 0) && '…'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[9px] text-ink-mute font-mono">
                  <div className="truncate" title={encrypted.nonce}>N: {encrypted.nonce}</div>
                  <div className="truncate" title={encrypted.tag}>T: {encrypted.tag?.slice(0,16)}…</div>
                </div>
              </div>
            ) : encrypted?.blocked ? (
              <div className="rounded border border-critical/30 bg-critical/10 p-2 flex items-center gap-2">
                <Ban className="size-3 text-critical" />
                <span className="text-[10px] text-critical">No ciphertext (Key discarded)</span>
              </div>
            ) : (
              <div className="rounded border border-ink/5 bg-ink/[0.02] p-3 text-center">
                <span className="text-[10.5px] text-ink-faint">Standing by for transmission</span>
              </div>
            )}
          </div>

          {/* Pre-flight verdict: why decryption will be refused, before trying. */}
          {finished && blockedReason && !decrypted && (
            <div className="flex items-start gap-2 rounded-lg border border-critical/35 bg-critical/8 p-2.5">
              <ShieldAlert className="mt-px size-3 shrink-0 text-critical" />
              <span className="text-[10px] leading-relaxed text-critical">{blockedReason}</span>
            </div>
          )}

          {/* Plaintext / Blocked Display */}
          <AnimatePresence mode="wait">
            {decrypted?.allowed && decrypted.key_source !== 'hybrid_pqc_fallback' && (
              <motion.div
                key="plaintext"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                className="space-y-3"
              >
                <div className="h-px bg-ink/8 my-3" />
                <motion.div
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.2 }}
                  className="flex items-center gap-2"
                >
                  <span className="text-base font-semibold text-ink">Secure Message Received</span>
                </motion.div>

                <div className="rounded-xl border border-nominal/40 bg-nominal/10 p-5 shadow-[0_0_20px_rgba(16,185,129,0.15)] relative overflow-hidden">
                  <div className="absolute top-0 left-0 w-1 h-full bg-nominal" />
                  <div className="flex items-center gap-1.5 mb-3">
                    <ShieldCheck className="size-4 text-nominal" />
                    <span className="text-xs font-semibold text-nominal uppercase tracking-wider">Channel Secure</span>
                  </div>
                  <p className="text-sm text-ink leading-relaxed font-medium">
                    {decrypted.plaintext}
                  </p>
                  <div className="mt-4 pt-3 border-t border-nominal/10 space-y-1">
                    <p className="text-[10px] text-nominal/80">
                      Quantum key verified · Channel authenticated
                    </p>
                    <p className="text-[10px] text-nominal/80 flex items-center gap-1.5">
                      <KeyRound className="size-3" /> Quantum Key Source · BB84
                    </p>
                    <p className="text-[10px] text-nominal/80">
                      Quantum Channel · Secure
                    </p>
                  </div>
                </div>
              </motion.div>
            )}

            {decrypted?.allowed && decrypted.key_source === 'hybrid_pqc_fallback' && (
              <motion.div
                key="pqc-plaintext"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                className="space-y-3"
              >
                <div className="h-px bg-ink/8 my-3" />
                <motion.div
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.2 }}
                  className="flex items-center gap-2"
                >
                  <span className="text-base font-semibold text-ink">Secure Message Received</span>
                </motion.div>

                <div className="rounded-xl border border-elevated/40 bg-elevated/10 p-5 shadow-[0_0_20px_rgba(245,158,11,0.15)] relative overflow-hidden">
                  <div className="absolute top-0 left-0 w-1 h-full bg-elevated" />
                  <div className="flex items-center gap-1.5 mb-3">
                    <ShieldAlert className="size-4 text-elevated" />
                    <span className="text-xs font-semibold text-elevated uppercase tracking-wider">
                      Delivered via Hybrid PQC Fallback
                    </span>
                  </div>
                  <p className="text-sm text-ink leading-relaxed font-medium">
                    {decrypted.plaintext}
                  </p>
                  <div className="mt-4 pt-3 border-t border-elevated/15 space-y-1">
                    <p className="text-[10px] text-elevated/90 flex items-center gap-1.5">
                      <KeyRound className="size-3" /> Key Source · Hybrid PQC Fallback
                    </p>
                    <p className="text-[10px] text-elevated/90">
                      Quantum Channel · Compromised
                    </p>
                  </div>
                </div>

                {decrypted.pqc_details && (
                  <div className="rounded-lg border border-elevated/25 bg-elevated/5 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setPqcDetailsOpen((open) => !open)}
                      className="flex w-full items-center justify-between px-3 py-2 text-[10.5px] font-semibold uppercase tracking-wider text-elevated"
                    >
                      <span className="flex items-center gap-1.5">
                        <Cpu className="size-3" /> Hybrid PQC Details
                      </span>
                      {pqcDetailsOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
                    </button>
                    <AnimatePresence initial={false}>
                      {pqcDetailsOpen && (() => {
                        const info = parsePqcSecurityLevel(decrypted.pqc_details?.security_level)
                        return (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            className="overflow-hidden"
                          >
                            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 px-3 pb-3 text-[10.5px]">
                              <dt className="text-ink-faint">Algorithm</dt>
                              <dd className="text-right font-mono text-ink-soft">{info.algorithm ?? '—'}</dd>
                              <dt className="text-ink-faint">Standard</dt>
                              <dd className="text-right font-mono text-ink-soft">{info.standard ?? '—'}</dd>
                              <dt className="text-ink-faint">Security</dt>
                              <dd className="text-right font-mono text-ink-soft">{info.category ?? '—'}</dd>
                              <dt className="text-ink-faint">Public Key</dt>
                              <dd className="text-right font-mono text-ink-soft">
                                {formatBytes(decrypted.pqc_details?.kem_public_key_bytes)}
                              </dd>
                              <dt className="text-ink-faint">Ciphertext</dt>
                              <dd className="text-right font-mono text-ink-soft">
                                {formatBytes(decrypted.pqc_details?.kem_ciphertext_bytes)}
                              </dd>
                              <dt className="text-ink-faint">Shared Secret</dt>
                              <dd className="text-right font-mono text-ink-soft">
                                {formatBytes(decrypted.pqc_details?.shared_secret_bytes)}
                              </dd>
                            </dl>
                          </motion.div>
                        )
                      })()}
                    </AnimatePresence>
                  </div>
                )}
              </motion.div>
            )}

            {decrypted && !decrypted.allowed && !pqcRunning && (
              <motion.div
                key="blocked"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                className="space-y-2"
              >
                <div className="h-px bg-ink/8 my-3" />
                <Eyebrow>Security Alert</Eyebrow>
                <div className="rounded-lg border border-critical/50 bg-critical/10 p-3 shadow-[0_0_12px_rgba(239,68,68,0.2)]">
                  <div className="flex items-center gap-1.5 mb-2">
                    <ShieldAlert className="size-3.5 text-critical animate-pulse" />
                    <span className="text-[10px] font-semibold text-critical uppercase tracking-wider">Transmission Blocked</span>
                  </div>
                  <p className="text-[11px] text-ink-soft leading-relaxed">
                    {decrypted.reason}
                  </p>
                </div>

                {canTryHybridFallback && (
                  <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
                    <Button variant="warning" className="w-full" onClick={handleHybridFallback}>
                      <Sparkles className="size-4" />
                      Try Hybrid PQC Fallback
                    </Button>
                  </motion.div>
                )}
              </motion.div>
            )}

            {pqcRunning && (
              <motion.div
                key="pqc-running"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                className="space-y-2"
              >
                <div className="h-px bg-ink/8 my-3" />
                <Eyebrow>Hybrid PQC Fallback</Eyebrow>
                <div className="space-y-2 rounded-lg border border-elevated/35 bg-elevated/8 p-3">
                  {PQC_STEPS.map((label, i) => (
                    <div key={label} className="flex items-center gap-2 text-[11px]">
                      {i < pqcStepIndex ? (
                        <CheckCircle2 className="size-3.5 shrink-0 text-elevated" />
                      ) : i === pqcStepIndex ? (
                        <Loader2 className="size-3.5 shrink-0 animate-spin text-elevated" />
                      ) : (
                        <Circle className="size-3 shrink-0 text-ink-faint" />
                      )}
                      <span className={cn(i <= pqcStepIndex ? 'text-ink-soft' : 'text-ink-faint')}>{label}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Key Preview */}
          {key.preview && (
            <>
              <div className="h-px bg-ink/8" />
              <div className="space-y-1.5">
                <Eyebrow>Received Key</Eyebrow>
                <div className="rounded border border-bob/20 bg-bob/5 p-2 shadow-[0_0_8px_rgba(16,185,129,0.1)]">
                  <p className="font-mono text-[10px] leading-relaxed break-all text-bob">
                    {key.preview.slice(0, 64)}{key.preview.length > 64 && '…'}
                  </p>
                </div>
              </div>
            </>
          )}

          </div>
        )}
      </ScrollArea>

      {/* Footer Action */}
      <div className="p-4 border-t border-ink/8 bg-surface/30">
        <Button
          variant={secure ? 'success' : 'danger'}
          className="w-full"
          disabled={!finished || !sessionId || !can('decrypt') || decryptMutation.isPending}
          onClick={handleDecrypt}
        >
          {decryptMutation.isPending ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Verifying...
            </>
          ) : secure ? (
            <>
              <LockOpen className="size-4" />
              Decrypt Message
            </>
          ) : (
            <>
              <Lock className="size-4" />
              Attempt Decryption
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
