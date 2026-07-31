import { useState, useEffect } from 'react'
import { Radio, Activity, Info } from 'lucide-react'
import { api } from '@/lib/api'
import type { NoiseModelDescriptor, NoiseSimulationResult } from '@/types'

interface NoisePanelProps {
  sessionId?: string
  onNoiseSimulated?: (result: NoiseSimulationResult) => void
}

export function NoisePanel({ sessionId, onNoiseSimulated }: NoisePanelProps) {
  const [models, setModels] = useState<NoiseModelDescriptor[]>([])
  const [selectedModel, setSelectedModel] = useState('ideal')
  const [probability, setProbability] = useState(0.05)
  const [loading, setLoading] = useState(false)
  const [simResult, setSimResult] = useState<NoiseSimulationResult | null>(null)

  useEffect(() => {
    api.getNoiseModels()
      .then(setModels)
      .catch(console.error)
  }, [])

  const handleSimulate = async () => {
    if (!sessionId) return
    setLoading(true)
    try {
      const res = await api.simulateNoise(sessionId, selectedModel, probability)
      setSimResult(res)
      if (onNoiseSimulated) onNoiseSimulated(res)
    } catch (err) {
      console.error('Noise simulation failed:', err)
    } finally {
      setLoading(false)
    }
  }

  const currentDesc = models.find((m) => m.name === selectedModel)

  return (
    <div className="rounded-xl border border-hairline bg-surface p-4 space-y-4">
      <div className="flex items-center justify-between border-b border-hairline pb-3">
        <div className="flex items-center space-x-2">
          <Radio className="h-4 w-4 text-photon" />
          <h3 className="text-sm font-semibold text-ink">Quantum Channel Noise Simulation</h3>
        </div>
        <span className="text-[11px] text-ink-mute">5 Physical Noise Models</span>
      </div>

      <div className="grid grid-cols-5 gap-2">
        {models.map((m) => (
          <button
            key={m.name}
            onClick={() => setSelectedModel(m.name)}
            className={`rounded-lg p-2.5 text-left border transition-all text-xs ${
              selectedModel === m.name
                ? 'border-photon bg-photon/10 text-ink font-semibold'
                : 'border-hairline bg-surface-2 text-ink-mute hover:border-hairline/80'
            }`}
          >
            <div className="font-medium text-ink">{m.label}</div>
            <div className="text-[10px] text-ink-faint mt-0.5 truncate">{m.param_label}</div>
          </button>
        ))}
      </div>

      {currentDesc && (
        <div className="rounded-lg bg-surface-2 p-3 text-xs space-y-2 border border-hairline">
          <div className="flex items-start space-x-2 text-ink-soft">
            <Info className="h-4 w-4 text-photon shrink-0 mt-0.5" />
            <p className="leading-relaxed">{currentDesc.description}</p>
          </div>

          {selectedModel !== 'ideal' && (
            <div className="flex items-center space-x-4 pt-2 border-t border-hairline">
              <label className="text-ink-mute flex items-center space-x-2 font-medium">
                <span>Probability ({currentDesc.param_label}):</span>
                <span className="font-mono text-photon">{(probability * 100).toFixed(1)}%</span>
              </label>

              <input
                type="range"
                min="0.0"
                max="0.40"
                step="0.01"
                value={probability}
                onChange={(e) => setProbability(parseFloat(e.target.value))}
                className="w-48 accent-photon"
              />

              {sessionId && (
                <button
                  onClick={handleSimulate}
                  disabled={loading}
                  className="rounded-lg bg-photon/20 px-3 py-1.5 text-xs font-semibold text-photon hover:bg-photon/30 transition-colors disabled:opacity-50 flex items-center space-x-1"
                >
                  <Activity className="h-3.5 w-3.5" />
                  <span>{loading ? 'Simulating…' : 'Simulate Noise Impact'}</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Simulation Result Output */}
      {simResult && (
        <div className="rounded-lg border border-photon/30 bg-photon/5 p-3 space-y-2 text-xs">
          <div className="font-semibold text-photon">Noise Simulation Output ({simResult.model})</div>
          <div className="grid grid-cols-4 gap-3 text-ink-soft">
            <div>
              <span className="text-ink-faint block text-[10px]">New QBER</span>
              <span className="font-mono font-bold text-ink">{(simResult.new_qber * 100).toFixed(2)}%</span>
            </div>
            <div>
              <span className="text-ink-faint block text-[10px]">QBER Delta</span>
              <span className={`font-mono font-bold ${simResult.qber_delta > 0 ? 'text-critical' : 'text-nominal'}`}>
                {simResult.qber_delta > 0 ? '+' : ''}{(simResult.qber_delta * 100).toFixed(2)}%
              </span>
            </div>
            <div>
              <span className="text-ink-faint block text-[10px]">Additional Errors</span>
              <span className="font-mono font-bold text-ink">{simResult.additional_errors}</span>
            </div>
            <div>
              <span className="text-ink-faint block text-[10px]">Photons Surviving</span>
              <span className="font-mono font-bold text-ink">{simResult.photons_after_loss}</span>
            </div>
          </div>
          <div className="text-[11px] text-ink-mute pt-1 border-t border-photon/20">
            Impact Assessment: <span className="text-ink font-medium">{simResult.security_score_impact}</span>
          </div>
        </div>
      )}
    </div>
  )
}
