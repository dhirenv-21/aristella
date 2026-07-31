/**
 * The D3 charts' theme — literal colour values, not Tailwind classes, because
 * D3 sets raw SVG attributes. These are the *same* validated tokens
 * `features/charts/theme.ts` already exports for Recharts; re-exported here so
 * the console never grows a second palette.
 */

import { CHART } from '@/features/charts/theme'

export const D3_THEME = {
  categorical: CHART.categorical,
  categoricalWide: CHART.categoricalWide,
  status: CHART.status,
  grid: CHART.grid,
  axis: CHART.axis,
  tick: CHART.tick,
  label: CHART.label,
  surface: CHART.surface,
} as const

export const axisTextStyle = {
  fill: D3_THEME.tick,
  fontSize: 9.5,
  fontFamily: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
} as const
