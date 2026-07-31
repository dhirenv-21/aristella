import { motion } from 'framer-motion'
import { ShieldCheck, AlertTriangle, Activity, Zap, Cpu, Lock, Key, Radio, Gauge } from 'lucide-react'

interface MetricsDashboardProps {
  securityScore?: number
  threatLevel?: string
  attackConfidence?: number
  qber?: number
  noise?: number
  photonLoss?: number
  keyRate?: number
  latencyMs?: number
  authenticated?: boolean
  sessionState?: string
}

export function MetricsDashboard({
  securityScore = 95,
  threatLevel = 'nominal',
  attackConfidence = 0.0,
  qber = 0.015,
  noise = 0.01,
  photonLoss = 0.02,
  keyRate = 0.35,
  latencyMs = 12,
  authenticated = true,
  sessionState = 'ACTIVE',
}: MetricsDashboardProps) {

  const cards = [
    {
      label: 'Security Score',
      value: `${securityScore} / 100`,
      sub: threatLevel.toUpperCase(),
      icon: ShieldCheck,
      color: securityScore >= 80 ? 'text-nominal' : securityScore >= 60 ? 'text-elevated' : 'text-critical',
    },
    {
      label: 'Threat Level',
      value: threatLevel.toUpperCase(),
      sub: threatLevel === 'nominal' ? 'Channel Pristine' : 'Threat Activity Detected',
      icon: AlertTriangle,
      color: threatLevel === 'nominal' ? 'text-nominal' : 'text-critical',
    },
    {
      label: 'Attack Confidence',
      value: `${(attackConfidence * 100).toFixed(1)}%`,
      sub: attackConfidence < 0.2 ? 'No Attack Active' : 'Adversary Detected',
      icon: Activity,
      color: attackConfidence < 0.2 ? 'text-nominal' : 'text-elevated',
    },
    {
      label: 'QBER',
      value: `${(qber * 100).toFixed(2)}%`,
      sub: 'Threshold: 11.0%',
      icon: Gauge,
      color: qber <= 0.05 ? 'text-nominal' : qber <= 0.11 ? 'text-elevated' : 'text-critical',
    },
    {
      label: 'Channel Noise',
      value: `${(noise * 100).toFixed(1)}%`,
      sub: 'Thermal & Fibre Birefringence',
      icon: Radio,
      color: 'text-alice',
    },
    {
      label: 'Photon Loss Rate',
      value: `${(photonLoss * 100).toFixed(1)}%`,
      sub: 'Detector & Channel Loss',
      icon: Zap,
      color: photonLoss <= 0.10 ? 'text-nominal' : 'text-elevated',
    },
    {
      label: 'Secure Key Rate',
      value: `${(keyRate * 100).toFixed(1)}%`,
      sub: 'Bits per Transmitted Photon',
      icon: Key,
      color: 'text-nominal',
    },
    {
      label: 'Simulation Latency',
      value: `${latencyMs} ms`,
      sub: 'Real-time timeline delivery',
      icon: Cpu,
      color: 'text-ink-soft',
    },
    {
      label: 'Authentication Status',
      value: authenticated ? 'VERIFIED' : 'FAILED',
      sub: authenticated ? 'HMAC-SHA256 Valid' : 'Relay Attack Suspected',
      icon: Lock,
      color: authenticated ? 'text-nominal' : 'text-critical',
    },
    {
      label: 'Session State',
      value: sessionState,
      sub: 'BB84 Engine Ready',
      icon: Activity,
      color: 'text-alice',
    },
  ]

  return (
    <div className="grid grid-cols-5 gap-3">
      {cards.map((c, idx) => {
        const Icon = c.icon
        return (
          <motion.div
            key={idx}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: idx * 0.03 }}
            className="rounded-xl border border-hairline bg-surface p-3 space-y-1 hover:border-alice/30 transition-colors"
          >
            <div className="flex items-center justify-between text-[11px] text-ink-mute">
              <span className="truncate">{c.label}</span>
              <Icon className={`h-3.5 w-3.5 ${c.color}`} />
            </div>
            <div className={`text-base font-bold tracking-tight ${c.color}`}>
              {c.value}
            </div>
            <div className="text-[10px] text-ink-faint truncate">{c.sub}</div>
          </motion.div>
        )
      })}
    </div>
  )
}
