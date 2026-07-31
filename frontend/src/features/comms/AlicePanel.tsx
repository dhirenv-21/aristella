import { useState } from 'react'
import { Radio, Loader2, Send, ChevronDown, Shield, SlidersHorizontal } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTransmission } from '@/features/eve/useTransmission'
import { useAuth } from '@/store/AuthContext'
import { useOccupant } from './useOccupant'
import { useSim, selectCounters, selectKey, selectStatus, shallow } from '@/store/useSimulation'
import { protocolStore } from '@/store/protocolStore'
import { useAttackCatalogue, useAttackMeta } from '@/features/eve/attackMeta'
import { pct } from '@/lib/utils'

import { Eyebrow } from '@/components/ui/panel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Slider, ScrollArea, Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/controls'
import { Textarea } from '@/components/ui/input'
import type { AttackKey } from '@/types'

export function AlicePanel() {
  const { config, setConfig, launch, canLaunch, running } = useTransmission()
  const { can } = useAuth()
  const occupant = useOccupant('alice')
  const counters = useSim(selectCounters, shallow)
  const key = useSim(selectKey, shallow)
  const status = useSim(selectStatus)
  const draft = config.message
  
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false)

  const handleLaunch = () => {
    // A new transmission invalidates the previous run's decryption and any
    // stage the operator had pinned for inspection.
    protocolStore.resetRun()
    protocolStore.setPlaintext(draft)
    launch({ message: draft })
  }

  const attackCatalogue = useAttackCatalogue()
  const attackMeta = useAttackMeta(config.attack)

  return (
    <div className="flex h-full w-full flex-col bg-abyss/40 backdrop-blur-sm">
      {/* Header */}
      <header className="sticky top-0 z-10 flex flex-col gap-2 border-b border-ink/8 bg-surface/50 p-4 backdrop-blur-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Radio className="size-4 text-alice" />
            <span className="font-display text-[15px] font-medium tracking-tight text-alice uppercase">Alice</span>
          </div>
          {/* The person at *this* station, not whoever is looking at the
              screen — Alice's window must not label Bob's panel with her name. */}
          <Badge tone="alice" dot={!!occupant}>
            {occupant?.display_name ?? 'Nobody yet'}
          </Badge>
        </div>
      </header>

      {/* Content */}
      <ScrollArea className="flex-1">
        <div className="flex flex-col p-4 space-y-5">
          
          {/* Message Composer */}
          <div className="space-y-2">
            <Eyebrow>Message</Eyebrow>
            <Textarea
              id="alice-message-composer"
              className="resize-none text-[14px] p-3 min-h-[120px]"
              placeholder="What do you want to send to Bob?"
              value={draft}
              onChange={(e) => {
                setConfig({ message: e.target.value })
                // Stage 2 of the protocol timeline is "Plaintext Entered"; the
                // simulation stream cannot see the draft, so tell the store.
                protocolStore.setPlaintext(e.target.value)
              }}
              disabled={!can('compose') || running}
            />
            <div className="flex justify-between items-start">
              <span className="text-[11px] text-ink-mute max-w-[80%]">
                Your message will be encrypted using a one-time pad derived from quantum key distribution.
              </span>
              <span className="text-[10px] tabular-nums text-ink-mute whitespace-nowrap">
                {draft?.length ?? 0} / 500
              </span>
            </div>
          </div>

          <AnimatePresence mode="popLayout">
            {draft.length > 0 && status === 'idle' && (
              <motion.div
                key="interstitial"
                initial={{ opacity: 0, height: 0, marginTop: 0 }}
                animate={{ opacity: 1, height: 'auto', marginTop: 16 }}
                exit={{ opacity: 0, height: 0, marginTop: 0 }}
                className="overflow-hidden"
              >
                <div className="rounded-lg border border-quantum/30 bg-quantum/10 p-4 backdrop-blur-md">
                  <div className="flex gap-3">
                    <Shield className="size-5 text-quantum mt-0.5 shrink-0" />
                    <div>
                      <h4 className="text-sm font-medium text-quantum-bright">Secure Quantum Channel Required</h4>
                      <p className="text-xs text-ink-soft mt-1 leading-relaxed">
                        BB84 key distribution will establish a shared secret before your message can be encrypted.
                      </p>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {status !== 'idle' && running && (
              <motion.div
                key="progress"
                initial={{ opacity: 0, height: 0, marginTop: 0 }}
                animate={{ opacity: 1, height: 'auto', marginTop: 16 }}
                exit={{ opacity: 0, height: 0, marginTop: 0 }}
                className="overflow-hidden"
              >
                <div className="rounded-lg border border-quantum/20 bg-surface/50 p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="size-2 rounded-full bg-quantum animate-pulse" />
                      <span className="text-xs font-medium text-ink">Establishing quantum channel...</span>
                    </div>
                    <span className="text-[10px] text-ink-mute tabular-nums">
                      {counters.sent} / {config.photonCount} photons
                    </span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="pt-2">
            <button
              onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
              className="flex items-center gap-1.5 text-xs font-medium text-ink-soft hover:text-ink transition-colors"
            >
              <SlidersHorizontal className="size-3.5" />
              Advanced Parameters
              <motion.div animate={{ rotate: isAdvancedOpen ? -180 : 0 }}>
                <ChevronDown className="size-3.5" />
              </motion.div>
            </button>
          </div>

          <AnimatePresence initial={false}>
            {isAdvancedOpen && (
              <motion.div
                key="advanced-params"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="space-y-5 pt-4 pb-2 border-t border-ink/8 mt-4">
                  {/* Channel Config */}
                  <div className="space-y-4">
                    <Eyebrow>Channel Parameters</Eyebrow>
                    
                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px] text-ink-soft">
                        <span>Photons</span>
                        <span className="tabular-nums font-mono">{config.photonCount}</span>
                      </div>
                      <Slider
                        value={[config.photonCount]}
                        min={32}
                        max={1024}
                        step={32}
                        onValueChange={([v]) => setConfig({ photonCount: v ?? 32 })}
                        disabled={running}
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px] text-ink-soft">
                        <span>Fibre Noise</span>
                        <span className="tabular-nums font-mono">{pct(config.channelNoise, 1)}</span>
                      </div>
                      <Slider
                        value={[config.channelNoise]}
                        min={0}
                        max={0.15}
                        step={0.005}
                        onValueChange={([v]) => setConfig({ channelNoise: v ?? 0 })}
                        disabled={running}
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px] text-ink-soft">
                        <span>Abort Threshold</span>
                        <span className="tabular-nums font-mono">{pct(config.qberThreshold, 1)}</span>
                      </div>
                      <Slider
                        value={[config.qberThreshold]}
                        min={0.02}
                        max={0.25}
                        step={0.005}
                        onValueChange={([v]) => setConfig({ qberThreshold: v ?? 0.11 })}
                        disabled={running}
                      />
                    </div>
                  </div>

                  <div className="h-px bg-ink/8" />

                  {/* Attack Selector */}
                  <div className="space-y-3">
                    <Eyebrow>Adversary Model</Eyebrow>
                    <Select
                      value={config.attack}
                      onValueChange={(v: AttackKey) => setConfig({ attack: v })}
                      disabled={running}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {attackCatalogue.map((profile) => (
                          <SelectItem key={profile.key} value={profile.key}>
                            {profile.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {attackMeta.tunable && (
                      <div className="space-y-2 mt-2">
                        <div className="flex justify-between text-[10px] text-ink-soft">
                          <span>{attackMeta.strengthLabel}</span>
                          <span className="tabular-nums font-mono">{pct(config.attackStrength, 0)}</span>
                        </div>
                        <Slider
                          value={[config.attackStrength]}
                          min={0.1}
                          max={1.0}
                          step={0.1}
                          onValueChange={([v]) => setConfig({ attackStrength: v ?? 0.1 })}
                          tone="bg-eve"
                          disabled={running}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Key Preview */}
          {key.preview && (
            <>
              <div className="h-px bg-ink/8" />
              <div className="space-y-1.5">
                <Eyebrow>Distilled Key Material</Eyebrow>
                <div className="rounded border border-quantum/20 bg-quantum/5 p-2 shadow-[0_0_8px_rgba(59,130,246,0.15)]">
                  <p className="font-mono text-[10px] leading-relaxed break-all text-quantum-bright">
                    {key.preview.slice(0, 64)}{key.preview.length > 64 && '…'}
                  </p>
                </div>
              </div>
            </>
          )}

        </div>
      </ScrollArea>

      {/* Footer Action */}
      <div className="p-4 border-t border-ink/8 bg-surface/30">
        <Button
          variant="primary"
          className="w-full"
          disabled={!canLaunch || !can('compose') || running}
          onClick={handleLaunch}
        >
          {running ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              Distributing Key…
            </>
          ) : (
            <>
              <Send className="size-4" />
              Send Securely
            </>
          )}
        </Button>
      </div>
    </div>
  )
}
