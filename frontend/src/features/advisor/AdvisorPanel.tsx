import { useState, useEffect } from 'react'
import { Shield, AlertTriangle, ChevronRight, Eye } from 'lucide-react'
import { api } from '@/lib/api'
import type { FullAnalysisResult } from '@/types'

interface AdvisorPanelProps {
  sessionId?: string
  summary?: Record<string, unknown>
}

export function AdvisorPanel({ sessionId, summary }: AdvisorPanelProps) {
  const [analysis, setAnalysis] = useState<FullAnalysisResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [showReasoning, setShowReasoning] = useState(false)

  useEffect(() => {
    if (!sessionId && !summary) return

    let isMounted = true
    setLoading(true)

    api.fullAnalysis(sessionId, summary)
      .then((res) => {
        if (isMounted) setAnalysis(res)
      })
      .catch((err) => {
        console.error('Advisor analysis failed:', err)
      })
      .finally(() => {
        if (isMounted) setLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [sessionId, summary])

  if (loading) {
    return (
      <div className="rounded-xl border border-hairline bg-surface p-4 text-xs text-ink-mute flex items-center space-x-2">
        <div className="h-4 w-4 animate-spin rounded-full border-2 border-alice border-t-transparent" />
        <span>AI Security Advisor is analyzing quantum metrics…</span>
      </div>
    )
  }

  if (!analysis) return null

  const { optimization: opt, classification: cls, advisor: adv } = analysis

  const recBadgeColor = {
    ACCEPT: 'bg-nominal/15 text-nominal border-nominal/30',
    REJECT: 'bg-critical/15 text-critical border-critical/30',
    ESCALATE: 'bg-elevated/15 text-elevated border-elevated/30',
    MONITOR: 'bg-alice/15 text-alice border-alice/30',
  }[adv.session_recommendation] || 'bg-surface-2 text-ink'

  return (
    <div className="rounded-xl border border-hairline bg-surface p-4 space-y-4">
      {/* Header Banner */}
      <div className="flex items-center justify-between border-b border-hairline pb-3">
        <div className="flex items-center space-x-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-alice/10 text-alice">
            <Shield className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-ink">AI Quantum Security Advisor</h3>
            <p className="text-[11px] text-ink-mute">Deterministic rule-based reasoning engine</p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <div className="text-right">
            <div className="text-xs font-mono text-ink-soft">Security Score</div>
            <div className={`text-base font-bold ${opt.security_score >= 80 ? 'text-nominal' : opt.security_score >= 60 ? 'text-elevated' : 'text-critical'}`}>
              {opt.security_score} / 100
            </div>
          </div>

          <span className={`rounded-lg border px-3 py-1 text-xs font-bold tracking-wide ${recBadgeColor}`}>
            {adv.session_recommendation}
          </span>
        </div>
      </div>

      {/* Summary Statements */}
      <div className="grid grid-cols-2 gap-3 text-xs">
        <div className="rounded-lg bg-surface-2 p-3 space-y-1">
          <div className="text-[11px] font-medium text-ink-mute flex items-center space-x-1.5">
            <Eye className="h-3.5 w-3.5 text-alice" />
            <span>Threat Summary</span>
          </div>
          <p className="text-ink font-medium">{adv.threat_summary}</p>
        </div>

        <div className="rounded-lg bg-surface-2 p-3 space-y-1">
          <div className="text-[11px] font-medium text-ink-mute flex items-center space-x-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-elevated" />
            <span>Attack Classification</span>
          </div>
          <p className="text-ink font-medium">
            {cls.label} <span className="text-ink-mute">({(cls.confidence * 100).toFixed(1)}% confidence)</span>
          </p>
        </div>
      </div>

      {/* Recommendation Details */}
      <div className="rounded-lg bg-surface-2 p-3 space-y-1 text-xs">
        <div className="font-semibold text-alice">Recommended Action</div>
        <p className="text-ink-soft leading-relaxed">{opt.recommended_action}</p>
      </div>

      {/* Anomaly Flags (if present) */}
      {adv.anomaly_flags.length > 0 && (
        <div className="rounded-lg border border-elevated/30 bg-elevated/5 p-3 space-y-1.5 text-xs">
          <div className="font-semibold text-elevated flex items-center space-x-1.5">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Historical Anomalies Flagged ({adv.anomaly_flags.length})</span>
          </div>
          <ul className="space-y-1 text-ink-soft">
            {adv.anomaly_flags.map((flag, idx) => (
              <li key={idx} className="flex items-start space-x-1.5">
                <span className="text-elevated">•</span>
                <span>{flag}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Reasoning Chain Toggle */}
      <div>
        <button
          onClick={() => setShowReasoning(!showReasoning)}
          className="flex items-center space-x-1 text-xs text-alice hover:underline font-medium"
        >
          <ChevronRight className={`h-3.5 w-3.5 transition-transform ${showReasoning ? 'rotate-90' : ''}`} />
          <span>{showReasoning ? 'Hide Reasoning Chain' : 'View Full Explainable Reasoning Chain'}</span>
        </button>

        {showReasoning && (
          <div className="mt-2 space-y-1.5 rounded-lg bg-void p-3 font-mono text-[11px] text-ink-soft border border-hairline">
            <div className="text-alice font-semibold pb-1 border-b border-hairline mb-2">
              Optimization & Advisor Inference Steps:
            </div>
            {opt.reasoning.concat(adv.reasoning_steps).map((step, idx) => (
              <div key={idx} className="flex items-start space-x-2">
                <span className="text-ink-faint select-none">[{idx + 1}]</span>
                <span>{step}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
