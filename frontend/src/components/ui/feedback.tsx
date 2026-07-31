import * as React from 'react'
import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

/* --- Skeleton -------------------------------------------------------------- */

export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('shimmer rounded-lg', className)} {...props} />
}

/** Loading placeholder shaped like a data panel, used by Suspense fallbacks. */
export function PanelSkeleton({
  rows = 4,
  className,
}: {
  rows?: number
  className?: string
}) {
  return (
    <div className={cn('glass overflow-hidden rounded-2xl', className)}>
      <div className="flex items-center gap-3 border-b border-ink/8 px-5 py-3.5">
        <Skeleton className="size-8 rounded-lg" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-2 w-24" />
        </div>
      </div>
      <div className="space-y-3 p-5">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton
            key={i}
            className="h-3"
            style={{ width: `${92 - i * 11}%`, animationDelay: `${i * 90}ms` }}
          />
        ))}
      </div>
    </div>
  )
}

export function ChartSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn('flex h-full min-h-40 items-end gap-1.5 p-5', className)}>
      {Array.from({ length: 22 }).map((_, i) => (
        <Skeleton
          key={i}
          className="flex-1 rounded-sm"
          style={{
            height: `${28 + Math.abs(Math.sin(i * 1.3)) * 62}%`,
            animationDelay: `${i * 45}ms`,
          }}
        />
      ))}
    </div>
  )
}

/* --- Dialog ---------------------------------------------------------------- */

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close

export const DialogContent = React.forwardRef<
  React.ComponentRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    title?: React.ReactNode
    description?: React.ReactNode
  }
>(({ className, children, title, description, ...props }, ref) => (
  <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-void/75 backdrop-blur-sm data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        'glass-raised fixed top-1/2 left-1/2 z-50 w-[min(94vw,44rem)] max-h-[88vh] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-2xl shadow-[0_24px_120px_-30px_rgba(0,0,0,0.45)] duration-250 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95',
        className,
      )}
      {...props}
    >
      {(title || description) && (
        <div className="flex items-start justify-between gap-4 border-b border-ink/8 px-5 py-4">
          <div className="min-w-0">
            <DialogPrimitive.Title className="text-sm font-semibold tracking-tight text-ink">
              {title}
            </DialogPrimitive.Title>
            {description && (
              <DialogPrimitive.Description className="mt-1 text-[11px] leading-relaxed text-ink-mute">
                {description}
              </DialogPrimitive.Description>
            )}
          </div>
          <DialogPrimitive.Close className="grid size-7 shrink-0 place-items-center rounded-md text-ink-mute transition-colors hover:bg-ink/8 hover:text-ink">
            <X className="size-3.5" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        </div>
      )}
      {children}
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
))
DialogContent.displayName = 'DialogContent'

/* --- Empty state ----------------------------------------------------------- */

export function EmptyState({
  icon,
  title,
  hint,
  action,
  className,
}: {
  icon?: React.ReactNode
  title: string
  hint?: string
  action?: React.ReactNode
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 px-6 py-14 text-center',
        className,
      )}
    >
      {icon && (
        <div className="grid size-11 place-items-center rounded-xl border border-ink/10 bg-ink/[0.03] text-ink-faint">
          {icon}
        </div>
      )}
      <div>
        <p className="text-[13px] font-medium text-ink-soft">{title}</p>
        {hint && (
          <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-ink-faint">
            {hint}
          </p>
        )}
      </div>
      {action}
    </div>
  )
}
