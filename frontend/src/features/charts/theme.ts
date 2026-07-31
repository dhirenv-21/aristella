/**
 * Chart palette — validated, not eyeballed.
 *
 * Every value below cleared the six categorical checks against the dark chart
 * surface #0c0f1a (lightness band, chroma floor, protan/deutan ΔE, normal-vision
 * floor, contrast). Two validated sets are documented:
 *
 *   CATEGORICAL (3 slots, all-pairs safe — donuts, scatter, small multiples)
 *     #0891b2, #a855f7, #d97706
 *     worst all-pairs ΔE 11.5 deutan / 24.4 normal · all checks PASS
 *
 *   CATEGORICAL_WIDE (5 slots, adjacent-safe — ordered bars and stacks)
 *     #0891b2, #f43f5e, #059669, #a855f7, #d97706
 *     worst adjacent ΔE 8.3 deutan / 32.1 normal · all checks PASS
 *     Order is the CVD-safety mechanism: assign in sequence, never cycle.
 *
 * These are deliberately a step darker than the UI accent tokens — the UI hues
 * sit above the dark-mode lightness band and fail as data marks.
 *
 * STATUS colours are reserved. A series that *means* good/bad (secure vs
 * compromised, error rate) wears these and always ships an icon or label so
 * meaning is never carried by colour alone.
 */

export const CHART = {
  /** All-pairs safe. Use slots in order. */
  categorical: ['#0891b2', '#a855f7', '#d97706'] as const,
  /** Adjacent-safe, for ordered bars/stacks only. */
  categoricalWide: ['#0891b2', '#f43f5e', '#059669', '#a855f7', '#d97706'] as const,

  status: {
    good: '#059669',
    warning: '#d97706',
    critical: '#f43f5e',
  },

  /** Recessive chrome. Grid and axes must never compete with the marks. */
  grid: 'rgba(238,242,255,0.06)',
  axis: 'rgba(238,242,255,0.10)',
  tick: '#6b7694',
  label: '#a8b2cf',
  surface: '#0c0f1a',
} as const

/** Shared Recharts axis props so every chart in the console reads identically. */
export const axisProps = {
  stroke: CHART.axis,
  tick: { fill: CHART.tick, fontSize: 10 },
  tickLine: false,
  axisLine: false,
} as const

export const gridProps = {
  stroke: CHART.grid,
  strokeDasharray: '3 3',
  vertical: false,
} as const
