import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * The console's primary surface. Every module sits inside one of these, so the
 * header/toolbar rhythm stays identical across the whole application.
 */
export const Panel = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { inset?: boolean }
>(({ className, inset, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      'glass relative overflow-hidden rounded-2xl',
      inset && 'p-5',
      className,
    )}
    {...props}
  />
))
Panel.displayName = 'Panel'

export function PanelHeader({
  className,
  title,
  subtitle,
  icon,
  actions,
  accent = 'quantum',
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  title: React.ReactNode
  subtitle?: React.ReactNode
  icon?: React.ReactNode
  actions?: React.ReactNode
  accent?: 'quantum' | 'alice' | 'bob' | 'eve' | 'nominal' | 'critical' | 'elevated'
}) {
  const accentClass = {
    quantum: 'text-quantum',
    alice: 'text-alice',
    bob: 'text-bob',
    eve: 'text-eve',
    nominal: 'text-nominal',
    critical: 'text-critical',
    elevated: 'text-elevated',
  }[accent]

  return (
    <div
      className={cn(
        'flex items-start justify-between gap-4 border-b border-ink/8 px-5 py-3.5',
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 items-center gap-3">
        {icon && (
          <div
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-lg border border-current/20 bg-current/8',
              accentClass,
            )}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <h2 className="truncate text-[13px] font-semibold tracking-tight text-ink">
            {title}
          </h2>
          {subtitle && (
            <p className="mt-0.5 truncate text-[11px] leading-tight text-ink-mute">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  )
}

export function PanelBody({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)} {...props} />
}

/** Small uppercase label used above dense data groups. */
export function Eyebrow({
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        'text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint',
        className,
      )}
      {...props}
    />
  )
}
