/**
 * Graph 1 — Quantum Sifting Funnel.
 *
 * Sent → Matching Bases → Sifted Key → Final Secret Key, drawn to scale as a
 * narrowing D3 funnel rather than styled bars. Real protocol data, attack
 * independent — the same counters (`counters.sent/matched/sifted`) every
 * other panel reads, plus the same live-prediction engine (`twin/predict.ts`)
 * for "final" before a run completes.
 */

import { useEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import { EmptyState } from '@/components/ui/feedback'
import { Waves } from 'lucide-react'
import { selectCounters } from '@/store/useSimulation'
import { useObserverSim } from '../twin/useObserverSim'
import { computeLivePrediction } from '../twin/predict'
import { useD3Container } from './useD3Container'
import { D3_THEME } from './d3Theme'

interface Stage {
  label: string
  value: number
}

interface Hover {
  stage: Stage
  index: number
  x: number
  y: number
}

export function SiftingFunnel() {
  const counters = useObserverSim(selectCounters)
  const prediction = useObserverSim(computeLivePrediction)
  const { containerRef, width, height } = useD3Container<HTMLDivElement>()
  const svgRef = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<Hover | null>(null)

  const sent = counters.sent
  const matched = counters.matched
  const sifted = counters.sifted
  const final = Math.max(0, prediction.predictedKeyLength)

  const stages: Stage[] = [
    { label: 'Sent', value: sent },
    { label: 'Matching Bases', value: matched },
    { label: 'Sifted Key', value: sifted },
    { label: 'Final Secret Key', value: final },
  ]

  useEffect(() => {
    const svg = svgRef.current
    if (!svg || width === 0 || height === 0) return

    const margin = { top: 18, right: 16, bottom: 26, left: 16 }
    const innerW = Math.max(1, width - margin.left - margin.right)
    const innerH = Math.max(1, height - margin.top - margin.bottom)
    const maxValue = Math.max(1, stages[0]!.value)

    const x = d3.scaleLinear().domain([0, stages.length - 1]).range([0, innerW])
    const h = d3.scaleLinear().domain([0, maxValue]).range([0, innerH]).clamp(true)
    const colour = d3.scaleOrdinal<string>().domain(stages.map((s) => s.label)).range([
      ...D3_THEME.categoricalWide,
    ])

    const root = d3.select(svg)
    root.selectAll('*').remove()

    const g = root.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

    const segmentPath = (i: number): string => {
      const x0 = x(i)
      const x1 = x(i + 1)
      const h0 = h(stages[i]!.value) / 2
      const h1 = h(stages[i + 1]!.value) / 2
      const midY = innerH / 2
      return [
        `M ${x0} ${midY - h0}`,
        `L ${x1} ${midY - h1}`,
        `L ${x1} ${midY + h1}`,
        `L ${x0} ${midY + h0}`,
        'Z',
      ].join(' ')
    }

    const segments = g
      .selectAll<SVGPathElement, number>('path.segment')
      .data(d3.range(stages.length - 1))
      .join(
        (enter) =>
          enter
            .append('path')
            .attr('class', 'segment')
            .attr('opacity', 0)
            .attr('d', (i) => segmentPath(i)),
        (update) => update,
        (exit) => exit.remove(),
      )

    segments
      .attr('fill', (i) => colour(stages[i]!.label))
      .attr('stroke', D3_THEME.grid)
      .attr('stroke-width', 1)
      .style('cursor', 'pointer')
      .transition()
      .duration(500)
      .ease(d3.easeCubicOut)
      .attr('opacity', 0.85)
      .attr('d', (i) => segmentPath(i))

    g.selectAll<SVGPathElement, number>('path.segment')
      .on('mousemove', function (event: MouseEvent, i: number) {
        const [mx, my] = d3.pointer(event, svg)
        setHover({ stage: stages[i + 1]!, index: i + 1, x: mx, y: my })
        d3.select(this).attr('opacity', 1)
      })
      .on('mouseleave', function () {
        setHover(null)
        d3.select(this).attr('opacity', 0.85)
      })

    // Stage labels + counts.
    const labels = g
      .selectAll<SVGGElement, Stage>('g.stage-label')
      .data(stages)
      .join('g')
      .attr('class', 'stage-label')
      .attr('transform', (_d, i) => `translate(${x(i)},${innerH + 16})`)

    labels
      .selectAll('text.count')
      .data((d) => [d])
      .join('text')
      .attr('class', 'count')
      .attr('text-anchor', (_d, i) => (i === 0 ? 'start' : 'middle'))
      .attr('fill', D3_THEME.label)
      .attr('font-size', 11)
      .attr('font-weight', 600)
      .text((d) => d.value.toLocaleString())

    labels
      .selectAll('text.name')
      .data((d) => [d])
      .join('text')
      .attr('class', 'name')
      .attr('dy', 12)
      .attr('text-anchor', (_d, i) => (i === 0 ? 'start' : 'middle'))
      .attr('fill', D3_THEME.tick)
      .attr('font-size', 8.5)
      .text((d) => d.label)
    // `stages` is a fresh literal every render; the effect only needs to
    // re-run when the numbers it draws actually change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height, sent, matched, sifted, final])

  if (counters.sent === 0) {
    return (
      <EmptyState
        icon={<Waves className="size-4" />}
        title="Awaiting the first photon"
        hint="The funnel narrows as photons are sent, sifted and distilled into a key."
      />
    )
  }

  const previous = hover ? stages[hover.index - 1]!.value : 0
  const retained = hover && previous > 0 ? hover.stage.value / previous : 1
  const discarded = 1 - retained

  return (
    <div ref={containerRef} className="relative h-full w-full min-h-[120px]">
      <svg ref={svgRef} width={width} height={height} />
      {hover && (
        <div
          className="pointer-events-none absolute z-10 rounded-lg border border-ink/15 bg-abyss/90 px-2.5 py-1.5 text-[10px] text-ink-soft shadow-xl backdrop-blur-sm"
          style={{ left: hover.x + 12, top: hover.y + 12 }}
        >
          <p className="font-semibold text-ink">{hover.stage.label}</p>
          <p className="tabular">{hover.stage.value.toLocaleString()} bits</p>
          <p className="tabular text-nominal">{(retained * 100).toFixed(0)}% retained</p>
          <p className="tabular text-critical">{(discarded * 100).toFixed(0)}% discarded</p>
        </div>
      )}
    </div>
  )
}
