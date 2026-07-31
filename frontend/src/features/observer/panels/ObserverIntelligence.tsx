/**
 * Region 4 — Observer Intelligence.
 *
 * Hosts the four D3 graphs: Sifting Funnel, Running QBER, Attack Intelligence,
 * Detector Verdict. D3 owns every mark inside these; Framer only wraps the
 * panel-level enter/exit here, so nothing is animated by two systems at once.
 */

import type { ReactNode } from 'react'
import { Eyebrow } from '@/components/ui/panel'
import { SiftingFunnel } from '../d3/SiftingFunnel'
import { RunningQberLine } from '../d3/RunningQberLine'
import { AttackSignatureStrip } from '../d3/AttackSignatureStrip'
import { DetectorVerdictPanel } from '../d3/DetectorVerdictPanel'

export function ObserverIntelligence() {
  return (
    <section className="glass flex min-h-0 flex-col overflow-hidden rounded-2xl">
      <div className="flex shrink-0 items-center gap-2 border-b border-ink/6 px-4 py-2">
        <Eyebrow>Observer intelligence</Eyebrow>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 sm:grid-cols-2">
        <IntelCard title="Quantum sifting funnel">
          <SiftingFunnel />
        </IntelCard>
        <IntelCard title="Running QBER">
          <RunningQberLine />
        </IntelCard>
        <IntelCard title="Attack intelligence">
          <AttackSignatureStrip />
        </IntelCard>
        <IntelCard title="Detector verdict">
          <DetectorVerdictPanel />
        </IntelCard>
      </div>
    </section>
  )
}

function IntelCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-[160px] flex-col rounded-xl border border-ink/8 bg-ink/[0.02] p-2.5">
      <p className="mb-1.5 shrink-0 text-[9.5px] font-medium tracking-[0.08em] text-ink-faint uppercase">
        {title}
      </p>
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  )
}
