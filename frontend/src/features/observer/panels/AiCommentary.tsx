/**
 * Section 6 — Observer AI Commentary. Rule-based, not an LLM: every line is a
 * template filled from `twin/detector.ts`'s signal engine and the attack
 * catalogue, so it never says anything the rest of the console can't also
 * show the receipts for.
 */

import { AnimatePresence, motion } from 'framer-motion'
import { Sparkles } from 'lucide-react'
import { Eyebrow } from '@/components/ui/panel'
import { pct } from '@/lib/utils'
import { selectCounters } from '@/store/useSimulation'
import { computeAttackSignatureGuess } from '../twin/detector'
import { useObserverSim } from '../twin/useObserverSim'

export function AiCommentary() {
  const counters = useObserverSim(selectCounters)
  const guess = useObserverSim(computeAttackSignatureGuess)

  const compared = counters.matched + counters.mismatched
  const agreement = compared > 0 ? counters.matched / compared : null

  // Stable per-slot keys, not the rendered text: the numbers inside these
  // sentences change almost every render, and keying on the text itself made
  // AnimatePresence treat every tick as a brand new line entering while the
  // previous one exited — a pile-up of overlapping fade animations rather
  // than one line quietly updating in place.
  const lines: { key: string; text: string }[] = []

  if (agreement !== null) {
    lines.push({ key: 'basis-agreement', text: `${pct(agreement, 0)} basis agreement observed.` })
  }
  lines.push({
    key: 'expected-qber',
    text:
      guess.profile.expected_qber > 0
        ? `Expected QBER for this signature ≈ ${pct(guess.profile.expected_qber, 1)}.`
        : 'Expected QBER for this signature ≈ 0% — a clean channel.',
  })
  lines.push({ key: 'signature', text: `Attack signature resembles ${guess.profile.label}.` })
  lines.push({ key: 'confidence', text: `Confidence ${pct(guess.confidence, 0)}.` })

  return (
    <div className="rounded-xl border border-ink/8 bg-ink/[0.02] p-3.5">
      <div className="flex items-center gap-1.5">
        <Sparkles className="size-3.5 text-quantum" />
        <Eyebrow>Observer commentary</Eyebrow>
      </div>
      <ul className="mt-2.5 space-y-1.5">
        <AnimatePresence initial={false}>
          {lines.map((line) => (
            <motion.li
              key={line.key}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="text-[11.5px] leading-relaxed text-ink-soft"
            >
              {line.text}
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  )
}
