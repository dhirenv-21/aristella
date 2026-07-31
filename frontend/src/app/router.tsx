import { lazy, Suspense } from 'react'
import { Navigate, Outlet, createBrowserRouter } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
import { PanelSkeleton } from '@/components/ui/feedback'
import { useAuth } from '@/store/AuthContext'
import { SocketProvider } from '@/store/SocketContext'
import { TransmissionProvider } from '@/features/eve/TransmissionProvider'
import { LabProvider } from '@/features/lab/LabContext'
import { ModeProvider } from '@/features/lab/ModeContext'

const LoginPage = lazy(() => import('@/features/auth/LoginPage'))
const CommunicationWorkspace = lazy(
  () => import('@/features/comms/CommunicationWorkspace'),
)
const LabPage = lazy(() => import('@/features/lab/LabPage'))
const EvePage = lazy(() => import('@/features/eve/EvePage'))
const ReplayPage = lazy(() => import('@/features/timeline/ReplayPage'))
const ReportCenter = lazy(() =>
  import('@/features/reports/ReportCenter').then((m) => ({ default: m.ReportCenter })),
)
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'))
const ResearchDashboard = lazy(() => import('@/features/research/ResearchDashboard'))

/** Blocks the console until the stored token has been re-validated. */
function RequireAuth() {
  const { user, loading } = useAuth()

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <div className="w-full max-w-md space-y-4">
          <PanelSkeleton rows={3} />
          <p className="text-center text-[11px] tracking-wide text-ink-faint">
            Restoring your station…
          </p>
        </div>
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />

  // The live socket, the shared transmission configuration and the laboratory
  // session only exist for a station that has taken a seat. `LabProvider` sits
  // inside the socket so it can adopt a session the moment Alice opens one.
  return (
    <SocketProvider>
      <TransmissionProvider>
        <LabProvider>
          <ModeProvider>
            <Outlet />
          </ModeProvider>
        </LabProvider>
      </TransmissionProvider>
    </SocketProvider>
  )
}

export const router = createBrowserRouter([
  {
    path: '/login',
    element: (
      <Suspense fallback={null}>
        <LoginPage />
      </Suspense>
    ),
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <Navigate to="/communication" replace /> },
          { path: '/communication', element: <CommunicationWorkspace /> },
          { path: '/protocol', element: <LabPage /> },
          { path: '/attack', element: <EvePage /> },
          { path: '/replay', element: <ReplayPage /> },
          { path: '/reports', element: <ReportCenter /> },
          { path: '/research', element: <ResearchDashboard /> },
          { path: '/settings', element: <SettingsPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])

