/**
 * ServiceProvider — React context that exposes the service registry app-wide.
 *
 * Wrap the application tree with `<ServiceProvider>` and use `useServices()`
 * from any component to access `qkd`, `socket`, and `sessions`.
 */

import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react'
import { createServices, type ServiceRegistry } from './registry'
import { useAttacks } from '@/store/useAttacks'

/* -------------------------------------------------------------------------- */
/*  Context                                                                   */
/* -------------------------------------------------------------------------- */

const ServiceContext = createContext<ServiceRegistry | null>(null)

/* -------------------------------------------------------------------------- */
/*  Provider                                                                  */
/* -------------------------------------------------------------------------- */

interface Props {
  children: ReactNode
  /** Optional override — pass a custom registry for testing or storybook. */
  registry?: ServiceRegistry
}

export function ServiceProvider({ children, registry }: Props) {
  // Build services once. The registry is intentionally stable for the lifetime
  // of the application — swapping implementations at runtime is not a use case.
  const services = useMemo(() => registry ?? createServices(), [registry])

  useEffect(() => {
    void useAttacks.getState().fetchAttacks()
  }, [])

  return (
    <ServiceContext.Provider value={services}>{children}</ServiceContext.Provider>
  )
}

/* -------------------------------------------------------------------------- */
/*  Hook                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Access the service registry from any component inside `<ServiceProvider>`.
 *
 * ```tsx
 * const { qkd, socket, sessions } = useServices()
 * const user = await qkd.login('alice', 'ALPHA')
 * ```
 */
export function useServices(): ServiceRegistry {
  const context = useContext(ServiceContext)
  if (!context) {
    throw new Error('useServices must be used inside <ServiceProvider>')
  }
  return context
}
