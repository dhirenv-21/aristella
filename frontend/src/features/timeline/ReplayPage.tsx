import { lazy, Suspense } from 'react'
import { PanelSkeleton } from '@/components/ui/feedback'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { useSocket } from '@/store/SocketContext'
import { ReplayTimeline } from './ReplayTimeline'

const HistoryPage = lazy(() => import('@/features/history/HistoryPage'))

/**
 * Replay: scrub the run that just happened, or reopen one from the archive.
 *
 * A session that has been recorded should be watchable forever, so the player
 * sits above the archive rather than inside it — you arrive here to look at the
 * current run, and only go hunting for an older one if that is not it.
 */
export default function ReplayPage() {
  const { pause, resume, stop, setSpeed } = useSocket()

  return (
    <div className="space-y-4">
      <ErrorBoundary label="Replay">
        <ReplayTimeline
          onInspect={() => {}}
          onPause={pause}
          onResume={resume}
          onStop={stop}
          onReplay={() => {}}
          onSpeed={setSpeed}
          canControl
        />
      </ErrorBoundary>

      <ErrorBoundary label="Archive">
        <Suspense fallback={<PanelSkeleton rows={5} />}>
          <HistoryPage />
        </Suspense>
      </ErrorBoundary>
    </div>
  )
}
