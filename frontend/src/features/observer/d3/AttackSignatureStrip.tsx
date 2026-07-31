/**
 * Graph 3 — Attack Intelligence.
 *
 * Every one of the 12 canonical strategies in the catalogue (`attackFallback
 * .ts` — the spec's own prose list of 11 omits `noise_injection`, which the
 * backend/registry both carry, so it's covered here for consistency with the
 * rest of the app) gets its own small D3 visual keyed on what's actually
 * observable for that family — never a generic fallback.
 */

import { useEffect, useRef } from 'react'
import * as d3 from 'd3'
import { ShieldAlert } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Eyebrow } from '@/components/ui/panel'
import { useAttacks } from '@/store/useAttacks'
import { selectAttack, selectAuth, selectCounters } from '@/store/useSimulation'
import { useObserverSim } from '../twin/useObserverSim'
import { useAttackIntensityHistory, type IntensitySample } from '../twin/history'
import { useD3Container } from './useD3Container'
import { D3_THEME } from './d3Theme'

interface Bar {
  label: string
  value: number
  colour: string
}

type Signature =
  | { kind: 'bars'; bars: Bar[] }
  | { kind: 'area'; samples: IntensitySample[] }
  | { kind: 'badge'; text: string; tone: string }

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))

export function AttackSignatureStrip() {
  const attack = useObserverSim(selectAttack)
  const auth = useObserverSim(selectAuth)
  const counters = useObserverSim(selectCounters)
  const history = useAttackIntensityHistory()
  const canonical = useAttacks((s) => s.resolveKey(attack.strategy))
  const profile = useAttacks((s) => s.getAttack(attack.strategy))

  const compared = counters.matched + counters.mismatched
  const mismatchRate = compared > 0 ? counters.mismatched / compared : 0
  const lossRate = counters.sent > 0 ? counters.lost / counters.sent : 0

  let signature: Signature

  switch (canonical) {
    case 'no_eve':
      signature = { kind: 'bars', bars: [{ label: 'Channel clarity', value: 1, colour: D3_THEME.status.good }] }
      break
    case 'intercept_resend':
    case 'fractional':
      signature = {
        kind: 'bars',
        bars: [{ label: 'QBER magnitude', value: clamp(attack.strength), colour: D3_THEME.status.critical }],
      }
      break
    case 'beam_splitting':
    case 'photon_number_splitting':
      signature = {
        kind: 'bars',
        bars: [
          { label: 'QBER (stays near zero)', value: clamp(attack.bitsLearned > 0 ? 0.04 : 0), colour: D3_THEME.status.good },
          { label: 'Information leaked to Eve', value: clamp(attack.strength * 0.6), colour: D3_THEME.categorical[2] },
        ],
      }
      break
    case 'detector_blinding':
      signature = {
        kind: 'bars',
        bars: [{ label: 'Detector loss anomaly', value: clamp(lossRate / 0.2), colour: D3_THEME.status.critical }],
      }
      break
    case 'time_shift':
      signature = {
        kind: 'bars',
        bars: [{ label: 'Timing jitter', value: clamp(attack.strength * 0.5), colour: D3_THEME.categorical[1] }],
      }
      break
    case 'adaptive_eve':
      signature = { kind: 'area', samples: history }
      break
    case 'breidbart':
      signature = {
        kind: 'bars',
        bars: [{ label: 'Basis mismatch rate', value: clamp(mismatchRate), colour: D3_THEME.categorical[1] }],
      }
      break
    case 'man_in_the_middle':
      signature =
        auth.status === 'failed'
          ? { kind: 'badge', text: 'Authentication FAILED — relay detected', tone: 'text-critical' }
          : { kind: 'badge', text: 'Authentication pending — QBER stays clean', tone: 'text-elevated' }
      break
    case 'ancilla_entangle':
      signature = {
        kind: 'bars',
        bars: [
          { label: 'Matched bases', value: compared > 0 ? counters.matched / compared : 0.5, colour: D3_THEME.status.good },
          { label: 'Mismatched bases', value: mismatchRate, colour: D3_THEME.categorical[2] },
        ],
      }
      break
    case 'noise_injection':
      signature = {
        kind: 'bars',
        bars: [{ label: 'Disruption level (non-quantum DoS)', value: clamp(attack.strength), colour: D3_THEME.status.warning }],
      }
      break
    default:
      signature = { kind: 'bars', bars: [{ label: 'No signature yet', value: 0, colour: D3_THEME.tick }] }
  }

  return (
    <div className="flex h-full flex-col gap-2">
      <div className="flex items-center justify-between">
        <Eyebrow>Attack intelligence</Eyebrow>
        <Badge tone={profile.tone ?? 'neutral'} dot pulse={attack.active}>
          {profile.label}
        </Badge>
      </div>
      <p className="text-[9.5px] leading-relaxed text-ink-faint">Stealth: {profile.stealth}</p>
      <div className="min-h-0 flex-1">
        <SignatureVisual signature={signature} />
      </div>
    </div>
  )
}

function SignatureVisual({ signature }: { signature: Signature }) {
  if (signature.kind === 'badge') {
    return (
      <div className="flex h-full items-center gap-2 rounded-lg border border-ink/8 bg-ink/[0.02] px-3">
        <ShieldAlert className={`size-4 shrink-0 ${signature.tone}`} />
        <p className={`text-[11px] ${signature.tone}`}>{signature.text}</p>
      </div>
    )
  }
  if (signature.kind === 'area') return <IntensityArea samples={signature.samples} />
  return <BarList bars={signature.bars} />
}

/* --- Bar list (shared bar-chart rendering, D3 join/transition) ------------ */

function BarList({ bars }: { bars: Bar[] }) {
  const { containerRef, width, height } = useD3Container<HTMLDivElement>()
  const svgRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg || width === 0 || height === 0) return

    const margin = { top: 2, right: 40, bottom: 2, left: 2 }
    const innerW = Math.max(1, width - margin.left - margin.right)
    const rowHeight = 32
    const barHeight = 12
    const x = d3.scaleLinear().domain([0, 1]).range([0, innerW])

    const root = d3.select(svg)
    root.selectAll('*').remove()
    const g = root.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

    const rows = g
      .selectAll<SVGGElement, Bar>('g.row')
      .data(bars, (d) => (d as Bar).label)
      .join('g')
      .attr('class', 'row')
      .attr('transform', (_d, i) => `translate(0,${i * rowHeight})`)

    rows
      .selectAll('text.label')
      .data((d) => [d])
      .join('text')
      .attr('y', 0)
      .attr('fill', D3_THEME.tick)
      .attr('font-size', 9)
      .text((d) => d.label)

    rows
      .selectAll('rect.track')
      .data((d) => [d])
      .join('rect')
      .attr('class', 'track')
      .attr('y', 6)
      .attr('width', innerW)
      .attr('height', barHeight)
      .attr('rx', 3)
      .attr('fill', D3_THEME.grid)

    rows
      .selectAll<SVGRectElement, Bar>('rect.fill')
      .data((d) => [d])
      .join(
        (enter) => enter.append('rect').attr('class', 'fill').attr('y', 6).attr('width', 0),
        (update) => update,
        (exit) => exit.remove(),
      )
      .attr('height', barHeight)
      .attr('rx', 3)
      .attr('fill', (d) => d.colour)
      .transition()
      .duration(450)
      .ease(d3.easeCubicOut)
      .attr('width', (d) => x(clamp(d.value)))

    rows
      .selectAll('text.value')
      .data((d) => [d])
      .join('text')
      .attr('x', innerW + 6)
      .attr('y', 6 + barHeight / 2 + 3)
      .attr('fill', D3_THEME.label)
      .attr('font-size', 9.5)
      .attr('font-weight', 600)
      .text((d) => `${Math.round(clamp(d.value) * 100)}%`)
  }, [width, height, bars])

  return (
    <div ref={containerRef} className="relative h-full min-h-[64px] w-full">
      <svg ref={svgRef} width={width} height={height} />
    </div>
  )
}

/* --- Intensity area (Adaptive Eve) ---------------------------------------- */

function IntensityArea({ samples }: { samples: IntensitySample[] }) {
  const { containerRef, width, height } = useD3Container<HTMLDivElement>()
  const svgRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg || width === 0 || height === 0 || samples.length < 2) return

    const margin = { top: 6, right: 6, bottom: 6, left: 6 }
    const innerW = Math.max(1, width - margin.left - margin.right)
    const innerH = Math.max(1, height - margin.top - margin.bottom)

    const x = d3.scaleLinear().domain([samples[0]!.i, samples[samples.length - 1]!.i]).range([0, innerW])
    const y = d3.scaleLinear().domain([0, 1]).range([innerH, 0])

    const root = d3.select(svg)
    root.selectAll('*').remove()
    const g = root.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

    const area = d3
      .area<IntensitySample>()
      .x((d) => x(d.i))
      .y0(innerH)
      .y1((d) => y(d.strength))
      .curve(d3.curveMonotoneX)

    g.append('path').datum(samples).attr('fill', D3_THEME.categorical[1]).attr('opacity', 0.25).attr('d', area)

    const line = d3
      .line<IntensitySample>()
      .x((d) => x(d.i))
      .y((d) => y(d.strength))
      .curve(d3.curveMonotoneX)

    g.append('path')
      .datum(samples)
      .attr('fill', 'none')
      .attr('stroke', D3_THEME.categorical[1])
      .attr('stroke-width', 2)
      .attr('d', line)
  }, [width, height, samples])

  if (samples.length < 2) {
    return <p className="p-2 text-[10px] text-ink-faint">Sampling attack intensity…</p>
  }

  return (
    <div ref={containerRef} className="relative h-full min-h-[64px] w-full">
      <svg ref={svgRef} width={width} height={height} />
      <p className="absolute bottom-0 left-0 text-[9px] text-ink-faint">Attack intensity ramp over time</p>
    </div>
  )
}
