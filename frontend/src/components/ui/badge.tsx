import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.09em] whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'border-ink/12 bg-ink/5 text-ink-mute',
        quantum: 'border-quantum/30 bg-quantum/10 text-quantum-bright',
        alice: 'border-alice/30 bg-alice/10 text-alice',
        bob: 'border-bob/30 bg-bob/10 text-bob',
        eve: 'border-eve/35 bg-eve/12 text-eve',
        nominal: 'border-nominal/30 bg-nominal/10 text-nominal',
        guarded: 'border-guarded/30 bg-guarded/10 text-guarded',
        elevated: 'border-elevated/35 bg-elevated/12 text-elevated',
        critical: 'border-critical/40 bg-critical/14 text-critical',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean
  pulse?: boolean
}

export function Badge({ className, tone, dot, pulse, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot && (
        <span className="relative flex size-1.5">
          {pulse && (
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-70" />
          )}
          <span className="relative inline-flex size-1.5 rounded-full bg-current" />
        </span>
      )}
      {children}
    </span>
  )
}

export { badgeVariants }
