/**
 * Shared ResizeObserver + ref boilerplate for the four D3 charts, so each one
 * doesn't reimplement its own sizing logic. The chart itself still owns its
 * `useEffect`-driven D3 join — this only measures the box it draws into.
 *
 * Uses a callback ref (backed by state), not a plain `useRef` + mount-only
 * effect. Two of the four charts (Sifting Funnel, Running QBER) render an
 * `EmptyState` instead of their container div until the first photon arrives —
 * with a plain ref, the ResizeObserver-setup effect (deps `[]`) would run once
 * at mount against a `null` ref (because the container wasn't rendered yet)
 * and never run again, leaving the chart permanently unmeasured even once
 * data starts flowing and the real container finally appears. A callback ref
 * re-fires this effect exactly when the DOM node actually shows up.
 */

import { useCallback, useEffect, useState } from 'react'

export function useD3Container<T extends HTMLElement = HTMLDivElement>() {
  const [element, setElement] = useState<T | null>(null)
  const containerRef = useCallback((node: T | null) => {
    setElement(node)
  }, [])
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    if (!element) return
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0]
      if (!entry) return
      const { width, height } = entry.contentRect
      setSize((prev) => (prev.width === width && prev.height === height ? prev : { width, height }))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])

  return { containerRef, width: size.width, height: size.height }
}
