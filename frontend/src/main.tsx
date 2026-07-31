import { StrictMode, Suspense, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MotionConfig } from 'framer-motion'
import { Toaster } from 'sonner'
import { TooltipProvider } from '@/components/ui/controls'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { router } from '@/app/router'
import { AuthProvider } from '@/store/AuthContext'
import { SettingsProvider, useSettings } from '@/store/SettingsContext'
import { ServiceProvider } from '@/services'
import { ApiError } from '@/lib/api'
import { simulationStore } from '@/store/simulationStore'
import { protocolStore } from '@/store/protocolStore'
import './index.css'

// Dev-only inspection handle. Lets you read live protocol/simulation state from
// the browser console without wiring temporary logging into components.
if (import.meta.env.DEV) {
  ;(window as unknown as Record<string, unknown>)['__qsolve'] = {
    sim: simulationStore,
    protocol: protocolStore,
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => {
        // Auth and not-found failures will never succeed on retry.
        if (error instanceof ApiError && [401, 403, 404].includes(error.status)) {
          return false
        }
        return failureCount < 2
      },
    },
    mutations: { retry: false },
  },
})

// The boot stylesheet is unlayered and therefore outranks @layer base. Drop it
// as soon as the app owns the paint, or the theme toggle would have no effect.
document.getElementById('boot-style')?.remove()

/**
 * Carries the two settings that have to reach things React does not style.
 *
 * The CSS damping rule in `index.css` reaches keyframe animations, but most of
 * the motion in this console is Framer's — springs, layout transitions, the
 * comparison collapse — and none of that is a CSS animation, so the rule cannot
 * touch it. `MotionConfig` is the only place that can, and it has to sit inside
 * `SettingsProvider` to read the in-app switch rather than only the OS one.
 *
 * The toaster is here for the same reason: it portals outside the app tree and
 * would otherwise stay dark against a light console.
 */
function Chrome({ children }: { children: ReactNode }) {
  const { settings } = useSettings()

  return (
    <MotionConfig reducedMotion={settings.reduceMotion ? 'always' : 'user'}>
      {children}
      <Toaster
        position="bottom-right"
        closeButton
        theme={settings.theme === 'light' ? 'light' : 'dark'}
        toastOptions={{
          classNames: {
            toast:
              'glass-raised !rounded-xl !border-ink/10 !text-ink !text-[12.5px] !shadow-[0_24px_60px_-24px_rgba(0,0,0,0.45)]',
            description: '!text-ink-mute !text-[11px]',
            success: '!border-nominal/30',
            error: '!border-critical/35',
            warning: '!border-elevated/35',
          },
        }}
      />
    </MotionConfig>
  )
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <ErrorBoundary label="Aristella">
      <ServiceProvider>
        <QueryClientProvider client={queryClient}>
          <SettingsProvider>
            <Chrome>
              <AuthProvider>
                <TooltipProvider delayDuration={200} skipDelayDuration={400}>
                  <Suspense fallback={null}>
                    <RouterProvider router={router} />
                  </Suspense>
                </TooltipProvider>
              </AuthProvider>
            </Chrome>
          </SettingsProvider>
        </QueryClientProvider>
      </ServiceProvider>
    </ErrorBoundary>
  </StrictMode>,
)
