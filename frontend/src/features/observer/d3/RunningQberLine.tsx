/**
 * Graph 2 — Running QBER.
 *
 * `bb84.py` streams a live QBER estimate every 8 sifted bits during a run —
 * not just at the end (see `qberSeries`/`simulationStore.ts`'s `qber_updated`
 * handling) — so this genuinely draws itself as the transmission proceeds,
 * for every attack, rather than replaying a single final number.
 */

import { useEffect, useRef, useState } from 'react'
import * as d3 from 'd3'
import { Activity } from 'lucide-react'
import { EmptyState } from '@/components/ui/feedback'
import { selectQberSeries, selectThreshold } from '@/store/useSimulation'
import { useObserverSim } from '../twin/useObserverSim'
import { useD3Container } from './useD3Container'
import { D3_THEME } from './d3Theme'

interface Point {
  i: number
  qber: number
  threshold: number
}

export function RunningQberLine() {
  const data = useObserverSim(selectQberSeries)
  const threshold = useObserverSim(selectThreshold)
  const { containerRef, width, height } = useD3Container<HTMLDivElement>()
  const svgRef = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<{ point: Point; x: number; y: number } | null>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg || width === 0 || height === 0 || data.length === 0) return

    const margin = { top: 10, right: 14, bottom: 20, left: 34 }
    const innerW = Math.max(1, width - margin.left - margin.right)
    const innerH = Math.max(1, height - margin.top - margin.bottom)

    // Adaptive y-axis: always shows the threshold line and never clips a
    // breach, but doesn't waste vertical space on a headroom nobody needs.
    const maxQber = d3.max(data, (d) => d.qber) ?? 0
    const yMax = Math.max(threshold * 1.5, maxQber * 1.2, 0.02)

    const x = d3.scaleLinear().domain([data[0]!.i, data[data.length - 1]!.i]).range([0, innerW])
    const y = d3.scaleLinear().domain([0, yMax]).range([innerH, 0]).clamp(true)

    const root = d3.select(svg)
    root.selectAll('*').remove()
    const defs = root.append('defs')
    const glow = defs.append('filter').attr('id', 'qber-leading-glow')
    glow.append('feGaussianBlur').attr('stdDeviation', 4).attr('result', 'blur')
    const merge = glow.append('feMerge')
    merge.append('feMergeNode').attr('in', 'blur')
    merge.append('feMergeNode').attr('in', 'SourceGraphic')

    const g = root.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

    // Grid + axes.
    g.append('g')
      .attr('transform', `translate(0,${innerH})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(Math.min(6, data.length))
          .tickFormat((v) => String(v))
          .tickSizeOuter(0),
      )
      .call((sel) => sel.selectAll('text').attr('fill', D3_THEME.tick).attr('font-size', 9))
      .call((sel) => sel.selectAll('path,line').attr('stroke', D3_THEME.axis))

    g.append('g')
      .call(
        d3
          .axisLeft(y)
          .ticks(4)
          .tickFormat((v) => `${(Number(v) * 100).toFixed(0)}%`)
          .tickSizeOuter(0),
      )
      .call((sel) => sel.selectAll('text').attr('fill', D3_THEME.tick).attr('font-size', 9))
      .call((sel) => sel.selectAll('path,line').attr('stroke', D3_THEME.axis))

    g.append('g')
      .selectAll('line.grid')
      .data(y.ticks(4))
      .join('line')
      .attr('class', 'grid')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', (d) => y(d))
      .attr('y2', (d) => y(d))
      .attr('stroke', D3_THEME.grid)

    // Threshold reference line.
    g.append('line')
      .attr('x1', 0)
      .attr('x2', innerW)
      .attr('y1', y(threshold))
      .attr('y2', y(threshold))
      .attr('stroke', D3_THEME.status.critical)
      .attr('stroke-width', 1.2)
      .attr('stroke-dasharray', '4 4')

    g.append('text')
      .attr('x', innerW)
      .attr('y', y(threshold) - 4)
      .attr('text-anchor', 'end')
      .attr('fill', D3_THEME.status.critical)
      .attr('font-size', 9)
      .text(`abort ${(threshold * 100).toFixed(1)}%`)

    // The breach region — shaded above the threshold, same convention as the
    // Recharts QberChart elsewhere in the app.
    const area = d3
      .area<Point>()
      .x((d) => x(d.i))
      .y0(() => y(threshold))
      .y1((d) => y(Math.max(d.qber, threshold)))
      .curve(d3.curveMonotoneX)

    g.append('path')
      .datum(data.filter((d) => d.qber > threshold))
      .attr('fill', D3_THEME.status.critical)
      .attr('opacity', 0.12)
      .attr('d', area)

    // The line itself — self-drawing via a stroke-dash reveal.
    const line = d3
      .line<Point>()
      .x((d) => x(d.i))
      .y((d) => y(d.qber))
      .curve(d3.curveMonotoneX)

    const path = g
      .append('path')
      .datum(data)
      .attr('fill', 'none')
      .attr('stroke', D3_THEME.categorical[0])
      .attr('stroke-width', 2)
      .attr('d', line)

    const totalLength = (path.node() as SVGPathElement).getTotalLength()
    path
      .attr('stroke-dasharray', `${totalLength} ${totalLength}`)
      .attr('stroke-dashoffset', totalLength)
      .transition()
      .duration(400)
      .ease(d3.easeLinear)
      .attr('stroke-dashoffset', 0)

    // Leading-edge glow — a bright point that rides the trailing sample.
    const last = data[data.length - 1]!
    g.append('circle')
      .attr('cx', x(last.i))
      .attr('cy', y(last.qber))
      .attr('r', 3.5)
      .attr('fill', D3_THEME.categorical[0])
      .attr('filter', 'url(#qber-leading-glow)')

    // Hover.
    const bisect = d3.bisector<Point, number>((d) => d.i).left
    const overlay = g
      .append('rect')
      .attr('width', innerW)
      .attr('height', innerH)
      .attr('fill', 'transparent')
      .style('cursor', 'crosshair')

    overlay
      .on('mousemove', (event) => {
        const [mx] = d3.pointer(event)
        const i0 = x.invert(mx)
        const idx = bisect(data, i0)
        const point = data[Math.min(data.length - 1, Math.max(0, idx))]!
        setHover({ point, x: x(point.i) + margin.left, y: y(point.qber) + margin.top })
      })
      .on('mouseleave', () => setHover(null))
  }, [width, height, data, threshold])

  if (data.length < 2) {
    return (
      <EmptyState
        icon={<Activity className="size-4" />}
        title="Awaiting error telemetry"
        hint="QBER streams in as Alice and Bob reconcile bases during a transmission."
      />
    )
  }

  return (
    <div ref={containerRef} className="relative h-full w-full min-h-[120px]">
      <svg ref={svgRef} width={width} height={height} />
      {hover && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-lg border border-ink/15 bg-abyss/90 px-2.5 py-1.5 text-[10px] text-ink-soft shadow-xl backdrop-blur-sm"
          style={{ left: hover.x, top: hover.y - 8 }}
        >
          <p className="tabular font-semibold text-ink">{(hover.point.qber * 100).toFixed(2)}%</p>
          <p className="tabular text-ink-faint">after {hover.point.i} sifted bits</p>
        </div>
      )}
    </div>
  )
}
