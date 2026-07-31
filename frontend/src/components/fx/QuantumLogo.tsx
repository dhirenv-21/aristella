import { cn } from '@/lib/utils'

interface QuantumLogoProps {
  size?: number
  animate?: boolean
  intensity?: number
  className?: string
}

export function QuantumLogo({
  size = 120,
  animate = true,
  intensity = 0.7,
  className,
}: QuantumLogoProps) {
  const origin = { transformOrigin: '50px 50px' }

  return (
    <div
      className={cn('relative flex items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 100 100"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="size-full overflow-visible"
      >
        <defs>
          <radialGradient id="logo-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--color-quantum)" stopOpacity={intensity} />
            <stop offset="100%" stopColor="var(--color-quantum)" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Glow behind the atom */}
        <circle cx="50" cy="50" r="34" fill="url(#logo-glow)" className="opacity-60" />

        {/* Central atom core */}
        <circle cx="50" cy="50" r="2.5" fill="var(--color-photon)" />
        <g>
          <ellipse cx="50" cy="50" rx="9" ry="3.5" stroke="var(--color-quantum)" strokeWidth="0.8" opacity="0.6" transform="rotate(30 50 50)" />
          <ellipse cx="50" cy="50" rx="9" ry="3.5" stroke="var(--color-quantum)" strokeWidth="0.8" opacity="0.6" transform="rotate(90 50 50)" />
          <ellipse cx="50" cy="50" rx="9" ry="3.5" stroke="var(--color-quantum)" strokeWidth="0.8" opacity="0.6" transform="rotate(150 50 50)" />
        </g>

        {/* Full rings */}
        {size > 32 && (
          <g>
            {/* Ring 1: 0deg tilt */}
            <g style={origin} className={cn(animate && "animate-orbit")}>
              <ellipse cx="50" cy="50" rx="42" ry="14" stroke="var(--color-quantum)" strokeWidth="0.5" opacity="0.4" />
              <circle cx="92" cy="50" r="1.5" fill="var(--color-photon)" className={cn(animate && "animate-photon-pulse")} />
            </g>
            
            {/* Ring 2: 60deg tilt */}
            <g transform="rotate(60 50 50)">
              <g style={origin} className={cn(animate && "animate-orbit-reverse")}>
                <ellipse cx="50" cy="50" rx="34" ry="11" stroke="var(--color-quantum)" strokeWidth="0.5" opacity="0.4" />
                <circle cx="84" cy="50" r="1.5" fill="var(--color-photon)" className={cn(animate && "animate-photon-pulse")} />
              </g>
            </g>
            
            {/* Ring 3: -30deg tilt */}
            <g transform="rotate(-30 50 50)">
              <g style={origin} className={cn(animate && "animate-[orbit_15s_linear_infinite]")}>
                <ellipse cx="50" cy="50" rx="38" ry="12.5" stroke="var(--color-entangle)" strokeWidth="0.5" opacity="0.4" />
                <circle cx="88" cy="50" r="1.5" fill="var(--color-photon)" className={cn(animate && "animate-photon-pulse")} />
              </g>
            </g>
          </g>
        )}
      </svg>
    </div>
  )
}
