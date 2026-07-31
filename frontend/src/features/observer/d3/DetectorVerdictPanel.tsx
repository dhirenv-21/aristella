/**
 * Graph 4 — Detector Verdict.
 *
 * Ground truth (omniscient — only Observer may know it) vs. the explainable
 * heuristic's guess (`twin/detector.ts`, built only from signals a real
 * detector could observe) vs. its confidence. Deliberately not perfect: a
 * stealthy strategy is *supposed* to leave ground truth and guess disagreeing,
 * which is the point of the pulse in the header.
 */

import { useEffect, useRef } from 'react'
import * as d3 from 'd3'
import { motion } from 'framer-motion'
import { CheckCircle2, XCircle } from 'lucide-react'
import { Eyebrow } from '@/components/ui/panel'
import { cn } from '@/lib/utils'
import { computeDetectorVerdict } from '../twin/detector'
import { useObserverSim } from '../twin/useObserverSim'
import { useD3Container } from './useD3Container'
import { D3_THEME } from './d3Theme'

interface Bar {
  key: string
  label: string
  value: number
  colour: string
}

const BAR_HEIGHT = 14
const ROW_HEIGHT = 38

export function DetectorVerdictPanel() {
  const verdict = useObserverSim(computeDetectorVerdict)
  const { containerRef, width, height } = useD3Container<HTMLDivElement>()
  const svgRef = useRef<SVGSVGElement>(null)

  const groundTruthValue = verdict.groundTruth ? 1 : 0
  const confidenceValue = verdict.confidence

  const bars: Bar[] = [
    {
      key: 'ground-truth',
      label: 'Ground truth — Eve active',
      value: groundTruthValue,
      colour: verdict.groundTruth ? D3_THEME.status.critical : D3_THEME.status.good,
    },
    {
      key: 'confidence',
      label: 'Detector confidence',
      value: confidenceValue,
      colour: verdict.detected ? D3_THEME.status.warning : D3_THEME.status.good,
    },
  ]

  useEffect(() => {
    const svg = svgRef.current
    if (!svg || width === 0 || height === 0) return

    const margin = { top: 4, right: 42, bottom: 4, left: 4 }
    const innerW = Math.max(1, width - margin.left - margin.right)
    const x = d3.scaleLinear().domain([0, 1]).range([0, innerW])

    const root = d3.select(svg)
    root.selectAll('*').remove()
    const g = root.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

    const rows = g
      .selectAll<SVGGElement, Bar>('g.row')
      .data(bars, (d) => (d as Bar).key)
      .join('g')
      .attr('class', 'row')
      .attr('transform', (_d, i) => `translate(0,${i * ROW_HEIGHT})`)

    rows
      .selectAll('text.label')
      .data((d) => [d])
      .join('text')
      .attr('class', 'label')
      .attr('y', 0)
      .attr('fill', D3_THEME.tick)
      .attr('font-size', 9)
      .text((d) => d.label)

    rows
      .selectAll('rect.track')
      .data((d) => [d])
      .join('rect')
      .attr('class', 'track')
      .attr('y', 8)
      .attr('width', innerW)
      .attr('height', BAR_HEIGHT)
      .attr('rx', 4)
      .attr('fill', D3_THEME.grid)

    rows
      .selectAll<SVGRectElement, Bar>('rect.fill')
      .data((d) => [d])
      .join(
        (enter) => enter.append('rect').attr('class', 'fill').attr('y', 8).attr('width', 0),
        (update) => update,
        (exit) => exit.remove(),
      )
      .attr('height', BAR_HEIGHT)
      .attr('rx', 4)
      .attr('fill', (d) => d.colour)
      .transition()
      .duration(500)
      .ease(d3.easeCubicOut)
      .attr('width', (d) => x(d.value))

    rows
      .selectAll('text.value')
      .data((d) => [d])
      .join('text')
      .attr('class', 'value')
      .attr('x', innerW + 8)
      .attr('y', 8 + BAR_HEIGHT / 2 + 3.5)
      .attr('fill', D3_THEME.label)
      .attr('font-size', 10)
      .attr('font-weight', 600)
      .text((d) => `${Math.round(d.value * 100)}%`)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, groundTruthValue, confidenceValue, verdict.detected])

  return (
    <div className="flex h-full min-h-[110px] flex-col gap-2">
      <div className="flex items-center justify-between">
        <Eyebrow>Detector verdict</Eyebrow>
        <MatchPulse match={verdict.groundTruth === verdict.detected} />
      </div>
      <div ref={containerRef} className="relative min-h-[80px] flex-1">
        <svg ref={svgRef} width={width} height={height} />
      </div>
    </div>
  )
}

function MatchPulse({ match }: { match: boolean }) {
  return (
    <motion.div
      key={String(match)}
      initial={{ scale: 0.7, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      className={cn(
        'flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide',
        match ? 'border-nominal/35 bg-nominal/10 text-nominal' : 'border-elevated/35 bg-elevated/10 text-elevated',
      )}
    >
      {match ? <CheckCircle2 className="size-2.5" /> : <XCircle className="size-2.5" />}
      {match ? 'Detector matches' : 'Detector fooled'}
    </motion.div>
  )
}
