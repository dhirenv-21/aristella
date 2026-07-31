/**
 * Region 5-left — Timeline.
 *
 * `ProtocolTimeline` already renders the full 16-stage walkable rail
 * (Session→Bits→Bases→Encoding→Transmission→Attack→Measurement→Sifting→QBER→
 * Privacy Amplification→Encryption→Decryption→Verdict→Report) with its own
 * click-to-inspect pinning — reused as-is rather than rebuilt.
 */

import { Eyebrow } from '@/components/ui/panel'
import { ProtocolTimeline } from '@/features/protocol/ProtocolTimeline'

export function ObserverTimeline() {
  return (
    <section className="glass flex min-h-0 flex-col overflow-hidden rounded-2xl p-4">
      <Eyebrow className="mb-3 shrink-0">Protocol timeline</Eyebrow>
      <div className="min-h-0 flex-1">
        <ProtocolTimeline className="h-full" />
      </div>
    </section>
  )
}
