import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  ScatterChart, Scatter, BarChart, Bar, Cell
} from 'recharts'
import { Download, RefreshCw, Cpu, Activity, AlertTriangle, ShieldCheck, Zap } from 'lucide-react'
import { api } from '@/lib/api'
import type { ResearchDashboardData, BenchmarkSuite } from '@/types'

const ATTACK_COLORS: Record<string, string> = {
  none: '#22a374',
  intercept_resend: '#e5484d',
  fractional_intercept: '#e39323',
  beam_splitting: '#7c6fe0',
  noise_injection: '#838da3',
  mitm: '#e5484d',
}

export default function ResearchDashboard() {
  const [data, setData] = useState<ResearchDashboardData | null>(null)
  const [benchmark, setBenchmark] = useState<BenchmarkSuite | null>(null)
  const [loading, setLoading] = useState(true)
  const [benchmarking, setBenchmarking] = useState(false)
  const [exporting, setExporting] = useState(false)

  const loadDashboard = async () => {
    setLoading(true)
    try {
      const res = await api.getResearchDashboard(100)
      setData(res)
    } catch (err) {
      console.error('Failed to load research dashboard:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDashboard()
  }, [])

  const handleRunBenchmark = async () => {
    setBenchmarking(true)
    try {
      const res = await api.runBenchmark([100, 500, 1000, 5000])
      setBenchmark(res)
    } catch (err) {
      console.error('Benchmark failed:', err)
    } finally {
      setBenchmarking(false)
    }
  }

  const handleExportJSON = async () => {
    setExporting(true)
    try {
      const res = await fetch('/api/research/export')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `quantum-nexus-research-${Date.now()}.json`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      console.error('Export failed:', err)
    } finally {
      setExporting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="flex items-center space-x-3 text-ink-mute text-sm">
          <RefreshCw className="h-5 w-5 animate-spin text-alice" />
          <span>Loading Quantum Research Telemetry…</span>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-hairline pb-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold tracking-tight text-ink">Research Analytics Dashboard</h1>
            <span className="rounded-full bg-alice/10 px-2.5 py-0.5 text-xs font-semibold text-alice">
              FIPS-203 / BB84 Research Suite
            </span>
          </div>
          <p className="mt-1 text-xs text-ink-mute">
            Live telemetry, attack correlations, performance benchmarks, and quantum security trends.
          </p>
        </div>

        <div className="flex items-center space-x-3">
          <button
            onClick={handleRunBenchmark}
            disabled={benchmarking}
            className="flex items-center space-x-2 rounded-lg bg-alice/20 px-3.5 py-2 text-xs font-semibold text-alice hover:bg-alice/30 transition-colors disabled:opacity-50"
          >
            <Cpu className={`h-4 w-4 ${benchmarking ? 'animate-spin' : ''}`} />
            <span>{benchmarking ? 'Benchmarking…' : 'Run Benchmark (100–5000)'}</span>
          </button>

          <button
            onClick={handleExportJSON}
            disabled={exporting}
            className="flex items-center space-x-2 rounded-lg bg-surface-2 px-3.5 py-2 text-xs font-semibold text-ink border border-hairline hover:border-alice/40 transition-colors"
          >
            <Download className="h-4 w-4 text-alice" />
            <span>Export Research JSON</span>
          </button>
        </div>
      </div>

      {/* Benchmark Summary Cards (if available) */}
      {benchmark && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl border border-alice/30 bg-alice/5 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-alice flex items-center space-x-2">
              <Zap className="h-4 w-4" />
              <span>Benchmark Results ({benchmark.total_duration_s}s total)</span>
            </h3>
            <span className="text-[11px] text-ink-mute">Ran at {new Date(benchmark.completed_at).toLocaleTimeString()}</span>
          </div>

          <div className="grid grid-cols-4 gap-4">
            {benchmark.aggregates.map((agg) => (
              <div key={agg.photon_count} className="rounded-lg bg-surface p-3 border border-hairline">
                <div className="text-xs text-ink-mute font-mono">{agg.photon_count} Photons</div>
                <div className="mt-1 text-lg font-bold text-ink">{agg.avg_execution_time_ms} ms</div>
                <div className="mt-0.5 text-[11px] text-nominal font-medium">
                  {agg.avg_secure_key_bits} key bits ({agg.throughput_bits_per_ms} bits/ms)
                </div>
                <div className="text-[10px] text-ink-faint mt-1">Memory: {agg.avg_memory_peak_kb} KB peak</div>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {/* 2x2 Grid for Primary Charts */}
      <div className="grid grid-cols-2 gap-6">
        {/* Chart 1: QBER vs Channel Noise Scatter */}
        <div className="rounded-xl border border-hairline bg-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-ink">QBER vs Channel Noise Correlation</h3>
              <p className="text-[11px] text-ink-mute">Observed QBER response under varying channel noise</p>
            </div>
            <Activity className="h-4 w-4 text-alice" />
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 10, bottom: 20, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1b2030" />
                <XAxis type="number" dataKey="channel_noise" name="Noise" unit="" stroke="#838da3" fontSize={11} />
                <YAxis type="number" dataKey="qber" name="QBER" unit="" stroke="#838da3" fontSize={11} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={{ backgroundColor: '#0E1117', borderColor: '#1b2030', fontSize: '11px' }} />
                <Scatter name="Sessions" data={data?.qber_vs_noise || []} fill="#3e6fe0" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Security Score Trend */}
        <div className="rounded-xl border border-hairline bg-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-ink">Security Score Trend</h3>
              <p className="text-[11px] text-ink-mute">Adaptive Optimization Engine score over recent sessions</p>
            </div>
            <ShieldCheck className="h-4 w-4 text-nominal" />
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.security_score_trend || []} margin={{ top: 10, right: 10, bottom: 20, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1b2030" />
                <XAxis dataKey="timestamp" stroke="#838da3" fontSize={10} tickFormatter={(t) => t.slice(11, 16)} />
                <YAxis domain={[0, 100]} stroke="#838da3" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0E1117', borderColor: '#1b2030', fontSize: '11px' }} />
                <Area type="monotone" dataKey="security_score" stroke="#22a374" fill="#22a374" fillOpacity={0.15} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 3: Attack Frequency Distribution */}
        <div className="rounded-xl border border-hairline bg-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-ink">Attack Frequency Breakdown</h3>
              <p className="text-[11px] text-ink-mute">Distribution of detected attack strategies</p>
            </div>
            <AlertTriangle className="h-4 w-4 text-elevated" />
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.attack_frequency || []} margin={{ top: 10, right: 10, bottom: 20, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1b2030" />
                <XAxis dataKey="attack" stroke="#838da3" fontSize={10} />
                <YAxis stroke="#838da3" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0E1117', borderColor: '#1b2030', fontSize: '11px' }} />
                <Bar dataKey="count">
                  {(data?.attack_frequency || []).map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={ATTACK_COLORS[entry.attack] || '#3e6fe0'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 4: Key Length vs Privacy Amplification */}
        <div className="rounded-xl border border-hairline bg-surface p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-ink">Key Length vs Privacy Amplification</h3>
              <p className="text-[11px] text-ink-mute">Effective secure key yield after PA reduction</p>
            </div>
            <Zap className="h-4 w-4 text-photon" />
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 10, bottom: 20, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1b2030" />
                <XAxis type="number" dataKey="pa_fraction" name="PA Discard %" stroke="#838da3" fontSize={11} />
                <YAxis type="number" dataKey="secure_key_length" name="Secure Key Bits" stroke="#838da3" fontSize={11} />
                <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={{ backgroundColor: '#0E1117', borderColor: '#1b2030', fontSize: '11px' }} />
                <Scatter name="Sessions" data={data?.key_vs_pa || []} fill="#7c6fe0" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  )
}
