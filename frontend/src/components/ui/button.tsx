import * as React from 'react'
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

/**
 * Press feedback is deliberately understated: a 1% scale on press and a slow
 * colour settle. No bounce, no lift — the console should feel like it is
 * acknowledging a command, not celebrating one.
 */
const buttonVariants = cva(
  'relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-[13px] font-medium tracking-tight transition-[transform,background-color,border-color,box-shadow,opacity] duration-300 ease-[var(--ease-out-quantum)] disabled:pointer-events-none disabled:opacity-40 active:scale-[0.99] active:duration-75 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 select-none',
  {
    variants: {
      variant: {
        primary:
          'bg-blue/85 text-white border border-blue/40 hover:bg-blue shadow-[0_0_0_1px_rgba(59,130,246,0.18)] hover:shadow-[0_0_0_1px_rgba(59,130,246,0.3)]',
        secondary:
          'glass-raised text-ink-soft hover:text-ink hover:border-ink/20 hover:bg-ink/[0.06]',
        ghost: 'text-ink-mute hover:text-ink hover:bg-ink/[0.06] border border-transparent',
        outline:
          'border border-ink/12 text-ink-soft hover:text-ink hover:border-ink/25 hover:bg-ink/[0.04]',
        danger:
          'bg-critical/15 text-critical border border-critical/35 hover:bg-critical/25 hover:border-critical/55',
        success:
          'bg-nominal/15 text-nominal border border-nominal/35 hover:bg-nominal/25 hover:border-nominal/55',
        warning:
          'bg-elevated/15 text-elevated border border-elevated/35 hover:bg-elevated/25 hover:border-elevated/55',
        eve: 'bg-eve/15 text-eve border border-eve/35 hover:bg-eve/25 hover:border-eve/55',
      },
      size: {
        sm: 'h-8 px-3 text-xs rounded-md',
        md: 'h-9.5 px-4',
        lg: 'h-11 px-5 text-sm',
        icon: 'size-9 p-0',
        'icon-sm': 'size-7.5 p-0 rounded-md',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button'
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    )
  },
)
Button.displayName = 'Button'

export { buttonVariants }
