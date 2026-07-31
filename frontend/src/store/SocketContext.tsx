import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react'
import { toast } from 'sonner'
import { useServices } from '@/services'
import { isLabEvent, labBus } from '@/features/lab/labBus'
import { isSessionEvent, sessionBus } from './sessionBus'
import { simulationStore } from './simulationStore'
import { useAuth } from './AuthContext'
import { useSettings } from './SettingsContext'
import type { SimulationParams } from '@/types'

interface SocketValue {
  start: (params: Partial<SimulationParams> & { message?: string | null }) => boolean
  pause: () => void
  resume: () => void
  stop: () => void
  setSpeed: (speed: number) => void
  retry: () => void
}

const SocketContext = createContext<SocketValue | null>(null)

export function SocketProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth()
  const { settings } = useSettings()
  const { socket } = useServices()
  const wasOpen = useRef(false)

  useEffect(() => {
    if (!token) {
      socket.close()
      return
    }

    // Wire the ISocket callbacks to the store and toast notifications.
    // Laboratory events go to their own bus: they carry a per-session sequence
    // number that would corrupt the simulation store's replay guard.
    socket.onMessage = (message) => {
      if (isLabEvent(message.type)) labBus.dispatch(message)
      else if (isSessionEvent(message.type)) sessionBus.dispatch(message)
      else simulationStore.ingest(message)
    }
    socket.onState = (state) => {
      simulationStore.setConnection(state)
      if (state === 'open') {
        if (wasOpen.current) toast.success('Quantum link re-established')
        wasOpen.current = true
      } else if (state === 'reconnecting' && wasOpen.current) {
        toast.warning('Link lost — reconnecting to the optical bench…', {
          id: 'ws-reconnect',
        })
      }
    }

    socket.connect(token)

    return () => {
      socket.close()
    }
    // The socket URL is read from `runtime` at connect time, so a change to the
    // endpoint must tear the connection down and dial again.
  }, [token, settings.wsBaseUrl, socket])

  const start = useCallback<SocketValue['start']>((params) => {
    simulationStore.resetRun()
    const sent = socket.send({ action: 'start', params })
    if (!sent) toast.error('No live link to the bench — cannot start a transmission')
    return sent
  }, [socket])

  const value = useMemo<SocketValue>(
    () => ({
      start,
      pause: () => socket.send({ action: 'pause' }),
      resume: () => socket.send({ action: 'resume' }),
      stop: () => socket.send({ action: 'stop' }),
      setSpeed: (speed: number) =>
        socket.send({ action: 'speed', value: speed }),
      retry: () => socket.retryNow(),
    }),
    [start, socket],
  )

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>
}

export function useSocket(): SocketValue {
  const context = useContext(SocketContext)
  if (!context) throw new Error('useSocket must be used inside <SocketProvider>')
  return context
}

