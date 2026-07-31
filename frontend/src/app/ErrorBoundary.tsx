import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertOctagon, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'

interface Props {
  children: ReactNode
  /** Name of the module being guarded, shown in the fallback. */
  label?: string
  fallback?: ReactNode
}

interface State {
  error: Error | null
}

/**
 * Module-level error isolation. A failing chart must not blank the whole
 * mission console, so each major panel is wrapped in one of these.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error(`[Aristella] ${this.props.label ?? 'module'} crashed`, error, info)
  }

  private reset = (): void => this.setState({ error: null })

  override render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children
    if (this.props.fallback) return this.props.fallback

    return (
      <div className="glass flex flex-col items-center justify-center gap-3 rounded-2xl px-6 py-10 text-center">
        <div className="grid size-10 place-items-center rounded-xl border border-critical/30 bg-critical/10 text-critical">
          <AlertOctagon className="size-5" />
        </div>
        <div>
          <p className="text-[13px] font-medium text-ink">
            {this.props.label ?? 'This module'} stopped responding
          </p>
          <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-ink-mute">
            {error.message || 'An unexpected error occurred while rendering.'}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={this.reset}>
          <RotateCcw className="size-3.5" />
          Reload module
        </Button>
      </div>
    )
  }
}
