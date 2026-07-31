import { useMemo } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  CartesianGrid,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CheckCircle2, ShieldAlert } from 'lucide-react'
import { CHART, axisProps, gridProps } from './theme'
import { ChartLegend, ChartTooltip } from './ChartFrame'
import { EmptyState } from '@/components/ui/feedback'
import type { Stats } from '@/types'

const ATTACK_LABEL: Record<string, string> = {
  none: 'No attack',
  intercept_resend: 'Intercept-resend',
  fractional_intercept: 'Fractional',
  beam_splitting: 'Beam split',
  mitm: 'MITM',
}

/* ---------------------------------------------------------------------------
 * 1. Attack statistics — two series that mean good/bad, so they wear status
 *    colours and ship an icon in the legend.
 * ------------------------------------------------------------------------- */

export function AttackStatsChart({ stats, height = 210 }: { stats: Stats; height?: number }) {
  const data = useMemo(
    () =>
      stats.attack_breakdown.map((row) => ({
        name: ATTACK_LABEL[row.attack] ?? row.attack,
        secure: row.secure_count,
        compromised: row.count - row.secure_count,
        qber: row.average_qber,
      })),
    [stats],
  )

  if (data.length === 0) {
    return (
      <EmptyState
        title="No runs recorded yet"
        hint="Attack outcomes accumulate here once experiments are stored."
      />
    )
  }

  return (
    <div className="px-2 pb-2">
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -16 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="name" {...axisProps} interval={0} angle={0} height={28} />
          <YAxis {...axisProps} allowDecimals={false} width={34} />
          <Tooltip
            cursor={{ fill: 'rgba(238,242,255,0.04)' }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null
              const row = payload[0]?.payload as (typeof data)[number]
              return (
                <ChartTooltip
                  label={String(label)}
                  rows={[
                    {
                      key: 's',
                      label: 'Secure',
                      value: String(row.secure),
                      colour: CHART.status.good,
                    },
                    {
                      key: 'c',
                      label: 'Compromised',
                      value: String(row.compromised),
                      colour: CHART.status.critical,
                    },
                    {
                      key: 'q',
                      label: 'Mean QBER',
                      value: `${(row.qber * 100).toFixed(2)}%`,
                    },
                  ]}
                />
              )
            }}
          />
          {/* 2px surface gap between stacked segments */}
          <Bar
            dataKey="secure"
            stackId="a"
            fill={CHART.status.good}
            stroke={CHART.surface}
            strokeWidth={2}
            isAnimationActive={false}
          />
          <Bar
            dataKey="compromised"
            stackId="a"
            fill={CHART.status.critical}
            stroke={CHART.surface}
            strokeWidth={2}
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>

      <ChartLegend
        className="px-3 pt-1"
        items={[
          {
            label: 'Secure — key accepted',
            colour: CHART.status.good,
            icon: <CheckCircle2 className="size-3" style={{ color: CHART.status.good }} />,
          },
          {
            label: 'Compromised — key discarded',
            colour: CHART.status.critical,
            icon: <ShieldAlert className="size-3" style={{ color: CHART.status.critical }} />,
          },
        ]}
      />
    </div>
  )
}

/* ---------------------------------------------------------------------------
 * 2. Noise distribution — one series across ordered buckets, single hue.
 * ------------------------------------------------------------------------- */

export function NoiseDistributionChart({
  values,
  threshold,
  height = 190,
}: {
  values: number[]
  threshold: number
  height?: number
}) {
  const data = useMemo(() => {
    if (values.length === 0) return []
    const buckets = 12
    const max = Math.max(threshold * 2.2, ...values, 0.01)
    const width = max / buckets
    const counts = Array.from({ length: buckets }, (_, i) => ({
      bucket: `${(i * width * 100).toFixed(1)}`,
      low: i * width,
      high: (i + 1) * width,
      count: 0,
      unsafe: i * width >= threshold,
    }))
    for (const v of values) {
      const idx = Math.min(buckets - 1, Math.floor(v / width))
      const slot = counts[idx]
      if (slot) slot.count += 1
    }
    return counts
  }, [values, threshold])

  if (data.length === 0) {
    return (
      <EmptyState
        title="No error samples yet"
        hint="Each completed run contributes its measured error rate to this distribution."
      />
    )
  }

  return (
    <div className="px-2 pb-2">
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: -16 }}>
          <CartesianGrid {...gridProps} />
          <XAxis
            dataKey="bucket"
            {...axisProps}
            tickFormatter={(v: string) => `${v}%`}
            interval={1}
          />
          <YAxis {...axisProps} allowDecimals={false} width={34} />
          <Tooltip
            cursor={{ fill: 'rgba(238,242,255,0.04)' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const row = payload[0]?.payload as (typeof data)[number]
              return (
                <ChartTooltip
                  label={`${(row.low * 100).toFixed(1)}% – ${(row.high * 100).toFixed(1)}% QBER`}
                  rows={[
                    { key: 'n', label: 'Sessions', value: String(row.count) },
                    {
                      key: 'v',
                      label: 'Region',
                      value: row.unsafe ? 'above abort bound' : 'secure',
                    },
                  ]}
                />
              )
            }}
          />
          <Bar dataKey="count" radius={[4, 4, 0, 0]} isAnimationActive={false}>
            {data.map((row, i) => (
              <Cell
                key={i}
                fill={row.unsafe ? CHART.status.critical : CHART.categorical[0]}
                stroke={CHART.surface}
                strokeWidth={2}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>

      <ChartLegend
        className="px-3 pt-1"
        items={[
          { label: 'Sessions below the abort bound', colour: CHART.categorical[0] },
          { label: 'Sessions above it — key discarded', colour: CHART.status.critical },
        ]}
      />
    </div>
  )
}

/* ---------------------------------------------------------------------------
 * 3. Basis matching — two outcomes. All-pairs-safe categorical slots 1 and 2.
 * ------------------------------------------------------------------------- */

export function BasisMatchChart({
  matched,
  mismatched,
  height = 190,
}: {
  matched: number
  mismatched: number
  height?: number
}) {
  const total = matched + mismatched
  const data = [
    { name: 'Bases agreed', value: matched, colour: CHART.categorical[0] },
    { name: 'Bases differed', value: mismatched, colour: CHART.categorical[1] },
  ]

  if (total === 0) {
    return (
      <EmptyState
        title="No reconciliation yet"
        hint="Alice and Bob choose bases independently, so roughly half of all photons survive sifting."
      />
    )
  }

  return (
    <div className="px-2 pb-2">
      <div className="relative">
        <ResponsiveContainer width="100%" height={height}>
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="62%"
              outerRadius="86%"
              paddingAngle={2}
              stroke={CHART.surface}
              strokeWidth={2}
              isAnimationActive={false}
            >
              {data.map((entry) => (
                <Cell key={entry.name} fill={entry.colour} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null
                const row = payload[0]?.payload as (typeof data)[number]
                return (
                  <ChartTooltip
                    rows={[
                      {
                        key: 'n',
                        label: row.name,
                        value: `${row.value} (${((row.value / total) * 100).toFixed(1)}%)`,
                        colour: row.colour,
                      },
                    ]}
                  />
                )
              }}
            />
          </PieChart>
        </ResponsiveContainer>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="tabular text-[22px] leading-none font-semibold text-ink">
            {total > 0 ? ((matched / total) * 100).toFixed(1) : '0.0'}
            <span className="text-[12px]">%</span>
          </span>
          <span className="mt-1 text-[9px] tracking-[0.12em] text-ink-faint uppercase">
            sifting yield
          </span>
        </div>
      </div>

      <ChartLegend
        className="justify-center px-3 pt-1"
        items={data.map((d) => ({
          label: `${d.name} · ${d.value.toLocaleString()}`,
          colour: d.colour,
        }))}
      />
    </div>
  )
}

/* ---------------------------------------------------------------------------
 * 4. Secure key length across recent sessions — one series.
 * ------------------------------------------------------------------------- */

export function KeyLengthChart({
  data,
  height = 190,
}: {
  data: { session_id: string; key_rate: number; secure: boolean; attack: string }[]
  height?: number
}) {
  const shaped = useMemo(
    () =>
      data.map((d, i) => ({
        i: i + 1,
        rate: d.key_rate * 100,
        session: d.session_id.slice(0, 8),
        attack: ATTACK_LABEL[d.attack] ?? d.attack,
        secure: d.secure,
      })),
    [data],
  )

  if (shaped.length < 2) {
    return (
      <EmptyState
        title="Not enough sessions yet"
        hint="Run a few transmissions to see how each adversary erodes the secure key rate."
      />
    )
  }

  return (
    <div className="px-2 pb-2">
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={shaped} margin={{ top: 8, right: 12, bottom: 4, left: -14 }}>
          <defs>
            <linearGradient id="key-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART.categorical[0]} stopOpacity={0.34} />
              <stop offset="100%" stopColor={CHART.categorical[0]} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="i" {...axisProps} minTickGap={24} />
          <YAxis
            {...axisProps}
            width={40}
            tickFormatter={(v: number) => `${v.toFixed(0)}%`}
          />
          <Tooltip
            cursor={{ stroke: CHART.axis, strokeWidth: 1 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const row = payload[0]?.payload as (typeof shaped)[number]
              return (
                <ChartTooltip
                  label={`session ${row.session}`}
                  rows={[
                    {
                      key: 'r',
                      label: 'Secure key rate',
                      value: `${row.rate.toFixed(2)}%`,
                      colour: CHART.categorical[0],
                    },
                    { key: 'a', label: 'Adversary', value: row.attack },
                    {
                      key: 's',
                      label: 'Outcome',
                      value: row.secure ? 'key accepted' : 'key discarded',
                    },
                  ]}
                />
              )
            }}
          />
          <Area
            type="monotone"
            dataKey="rate"
            stroke={CHART.categorical[0]}
            strokeWidth={2}
            fill="url(#key-fill)"
            dot={false}
            activeDot={{ r: 4, strokeWidth: 0 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>

      <ChartLegend
        className="px-3 pt-1"
        items={[
          {
            label: 'Secure key rate as a share of transmitted photons',
            colour: CHART.categorical[0],
          },
        ]}
      />
    </div>
  )
}
