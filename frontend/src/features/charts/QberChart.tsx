import { useMemo } from 'react'
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CHART, axisProps, gridProps } from './theme'
import { ChartLegend, ChartTooltip } from './ChartFrame'
import { EmptyState } from '@/components/ui/feedback'
import { Activity } from 'lucide-react'

interface Point {
  i: number
  qber: number
  threshold: number
}

/**
 * QBER against the abort bound.
 *
 * One measured series. The bound is a reference line and the region above it is
 * shaded — the shading carries "unsafe", not the line colour, so the reading
 * never depends on hue alone.
 */
export function QberChart({
  data,
  threshold,
  height = 200,
}: {
  data: Point[]
  threshold: number
  height?: number
}) {
  const shaped = useMemo(
    () =>
      data.map((d) => ({
        ...d,
        qberPct: d.qber * 100,
        // Only the portion above the bound is filled.
        breach: d.qber > threshold ? d.qber * 100 : null,
      })),
    [data, threshold],
  )

  if (data.length < 2) {
    return (
      <EmptyState
        icon={<Activity className="size-4" />}
        title="Awaiting error telemetry"
        hint="QBER samples stream in as Alice and Bob reconcile bases during a transmission."
      />
    )
  }

  const max = Math.max(threshold * 1.9, ...shaped.map((d) => d.qberPct / 100)) * 100

  return (
    <div className="px-2 pb-2">
      <ResponsiveContainer width="100%" height={height}>
        <ComposedChart data={shaped} margin={{ top: 8, right: 12, bottom: 4, left: -12 }}>
          <defs>
            <linearGradient id="qber-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART.categorical[0]} stopOpacity={0.28} />
              <stop offset="100%" stopColor={CHART.categorical[0]} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="qber-breach" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART.status.critical} stopOpacity={0.4} />
              <stop offset="100%" stopColor={CHART.status.critical} stopOpacity={0.04} />
            </linearGradient>
          </defs>

          <CartesianGrid {...gridProps} />
          <XAxis
            dataKey="i"
            {...axisProps}
            tickFormatter={(v: number) => String(v)}
            minTickGap={28}
          />
          <YAxis
            {...axisProps}
            domain={[0, Math.ceil(max)]}
            tickFormatter={(v: number) => `${v}%`}
            width={42}
          />

          <ReferenceLine
            y={threshold * 100}
            stroke={CHART.status.critical}
            strokeDasharray="4 4"
            strokeWidth={1.2}
            label={{
              value: `abort ${(threshold * 100).toFixed(1)}%`,
              position: 'insideTopRight',
              fill: CHART.status.critical,
              fontSize: 9.5,
            }}
          />

          <Area
            type="monotone"
            dataKey="qberPct"
            stroke="none"
            fill="url(#qber-fill)"
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="breach"
            stroke="none"
            fill="url(#qber-breach)"
            connectNulls={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="qberPct"
            stroke={CHART.categorical[0]}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 0 }}
            isAnimationActive={false}
          />

          <Tooltip
            cursor={{ stroke: CHART.axis, strokeWidth: 1 }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null
              const point = payload[0]?.payload as (typeof shaped)[number]
              return (
                <ChartTooltip
                  label={`after ${label} sifted bits`}
                  rows={[
                    {
                      key: 'qber',
                      label: 'QBER',
                      value: `${point.qberPct.toFixed(2)}%`,
                      colour: CHART.categorical[0],
                    },
                    {
                      key: 'threshold',
                      label: 'Abort bound',
                      value: `${(threshold * 100).toFixed(1)}%`,
                      colour: CHART.status.critical,
                    },
                    {
                      key: 'verdict',
                      label: 'Verdict',
                      value: point.qber > threshold ? 'compromised' : 'secure',
                    },
                  ]}
                />
              )
            }}
          />
        </ComposedChart>
      </ResponsiveContainer>

      <ChartLegend
        className="px-3 pt-1"
        items={[
          { label: 'Measured QBER', colour: CHART.categorical[0] },
          { label: 'Abort threshold — shaded region is unsafe', colour: CHART.status.critical },
        ]}
      />
    </div>
  )
}
