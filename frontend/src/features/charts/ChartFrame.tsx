import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** Shared tooltip shell — same surface, type scale and padding for every chart. */
export function ChartTooltip({
  label,
  rows,
}: {
  label?: ReactNode
  rows: { key: string; label: string; value: string; colour?: string }[]
}) {
  return (
    <div className="glass-raised rounded-lg px-2.5 py-2 shadow-[0_16px_40px_-20px_rgba(0,0,0,0.45)]">
      {label !== undefined && label !== '' && (
        <p className="mb-1 text-[10px] tracking-wide text-ink-faint">{label}</p>
      )}
      <div className="space-y-0.5">
        {rows.map((row) => (
          <div key={row.key} className="flex items-center gap-2">
            {row.colour && (
              <span
                className="size-1.5 shrink-0 rounded-[2px]"
                style={{ background: row.colour }}
              />
            )}
            <span className="text-[10.5px] text-ink-mute">{row.label}</span>
            <span className="tabular ml-auto text-[11px] font-medium text-ink">
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Legend row. Present whenever a chart carries two or more series. */
export function ChartLegend({
  items,
  className,
}: {
  items: { label: string; colour: string; icon?: ReactNode }[]
  className?: string
}) {
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3.5 gap-y-1', className)}>
      {items.map((item) => (
        <span
          key={item.label}
          className="inline-flex items-center gap-1.5 text-[10px] text-ink-mute"
        >
          {item.icon ?? (
            <span
              className="size-2 shrink-0 rounded-[2px]"
              style={{ background: item.colour }}
            />
          )}
          {item.label}
        </span>
      ))}
    </div>
  )
}
