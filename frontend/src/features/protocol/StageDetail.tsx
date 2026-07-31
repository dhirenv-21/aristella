import { motion } from 'framer-motion'
import { Eyebrow } from '@/components/ui/panel'
import { cn, pct } from '@/lib/utils'
import { getStage } from '@/protocol/stages'
import type { ProtocolStage, ProtocolState } from '@/protocol/types'

/**
 * The "what actually happened here" panel for a single protocol stage.
 *
 * Every figure comes from the projected protocol state, so an operator stepping
 * back through history sees the real numbers for that stage rather than a
 * generic description of it.
 */
export function StageDetail({
  stage,
  state,
}: {
  stage: ProtocolStage
  state: ProtocolState
}) {
  const def = getStage(stage)
  const rows = readoutsFor(stage, state)

  const isTransmissionOrMeasurement = 
    stage === 'quantum_transmission' || 
    stage === 'bob_basis_generated' || 
    stage === 'basis_comparison' ||
    stage === 'photon_encoding'

  return (
    <motion.div
      key={stage}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="flex min-w-0 flex-col gap-4"
    >
      <div>
        <Eyebrow>
          Stage {def.index + 1} of 16
        </Eyebrow>
        <h3 className="mt-1 font-display text-[15px] font-semibold tracking-tight text-ink">
          {def.label}
        </h3>
        
        <div className="mt-3 flex flex-col gap-3 max-w-2xl">
          <blockquote className="border-l-2 border-quantum/30 pl-3 text-[11px] leading-relaxed text-ink-soft">
            <span className="mb-1 block font-medium text-quantum">Educational Note</span>
            {def.description}
          </blockquote>
          
          {isTransmissionOrMeasurement && (
            <blockquote className="border-l-2 border-eve/30 pl-3 text-[11px] leading-relaxed text-ink-soft">
              <span className="mb-1 block font-medium text-eve">What if Eve attacks?</span>
              {stage === 'quantum_transmission' || stage === 'photon_encoding'
                ? "If Eve intercepts the photons in transit, she must measure them. Without knowing Alice's bases, quantum mechanics dictates her measurement will fundamentally alter the photon states."
                : "Because Eve's earlier measurements permanently altered the photon states, Bob's measurements will yield random results even when his bases match Alice's. This creates detectable errors, exposing the eavesdropper."}
            </blockquote>
          )}
        </div>
      </div>

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4 rounded-xl border border-ink/8 bg-ink/[0.02] px-4 py-3">
          {rows.map((row, i) => (
            <div key={row.label} className="flex items-center">
              <div className="flex flex-col gap-1">
                <p className="text-[10px] font-medium tracking-widest text-ink-faint uppercase">
                  {row.label}
                </p>
                <p
                  className={cn(
                    'font-mono text-[15px] font-medium tracking-tight',
                    row.tone ?? 'text-ink',
                  )}
                >
                  {row.value}
                </p>
              </div>
              {i < rows.length - 1 && (
                <div className="ml-6 hidden h-8 w-px bg-ink/10 sm:block" />
              )}
            </div>
          ))}
        </div>
      )}
    </motion.div>
  )
}

interface Readout {
  label: string
  value: string
  tone?: string
}

/** Which live numbers are meaningful for each stage. */
function readoutsFor(stage: ProtocolStage, s: ProtocolState): Readout[] {
  const bits = (n: number) => n.toLocaleString()

  switch (stage) {
    case 'session_created':
      return [
        { label: 'Session', value: s.sessionId ? s.sessionId.slice(0, 10) : '—' },
        { label: 'Participants', value: String(s.participants.length) },
        { label: 'Adversary', value: s.attack.label },
      ]

    case 'plaintext_entered':
      return [
        { label: 'Characters', value: bits(s.plaintext.length) },
        { label: 'Bits required', value: bits(s.plaintext.length * 8) },
      ]

    case 'bits_generated':
      return [
        { label: 'Random bits', value: bits(s.aliceBits.length) },
        { label: 'Ones', value: bits(s.aliceBits.filter((b) => b === 1).length) },
        { label: 'Zeros', value: bits(s.aliceBits.filter((b) => b === 0).length) },
      ]

    case 'basis_generated':
      return [
        { label: 'Rectilinear +', value: bits(s.aliceBases.filter((b) => b === 0).length) },
        { label: 'Diagonal ×', value: bits(s.aliceBases.filter((b) => b === 1).length) },
      ]

    case 'photon_encoding':
      return [
        { label: '|0⟩', value: bits(s.photons.filter((p) => p.stateLabel === '|0⟩').length) },
        { label: '|1⟩', value: bits(s.photons.filter((p) => p.stateLabel === '|1⟩').length) },
        { label: '|+⟩', value: bits(s.photons.filter((p) => p.stateLabel === '|+⟩').length) },
        { label: '|−⟩', value: bits(s.photons.filter((p) => p.stateLabel === '|−⟩').length) },
      ]

    case 'quantum_transmission':
      return [
        { label: 'Sent', value: bits(s.photonsSent) },
        { label: 'Received', value: bits(s.photonsReceived) },
        {
          label: 'Intercepted',
          value: bits(s.photons.filter((p) => p.eveIntercepted).length),
          tone: s.attack.active ? 'text-critical' : undefined,
        },
        { label: 'Lost', value: bits(s.photons.filter((p) => p.status === 'lost').length) },
      ]

    case 'bob_basis_generated':
      return [
        { label: 'Rectilinear +', value: bits(s.bobBases.filter((b) => b === 0).length) },
        { label: 'Diagonal ×', value: bits(s.bobBases.filter((b) => b === 1).length) },
      ]

    case 'basis_comparison':
      return [
        { label: 'Bases agreed', value: bits(s.basisMatches.length), tone: 'text-nominal' },
        { label: 'Bases differed', value: bits(s.basisMismatches.length), tone: 'text-ink-mute' },
        {
          label: 'Sifting yield',
          value: s.photons.length
            ? pct(s.basisMatches.length / s.photons.length, 1)
            : '—',
        },
      ]

    case 'sifted_key':
      return [
        { label: 'Sifted length', value: bits(s.aliceSiftedKey.length) },
        {
          label: 'Disagreements',
          value: bits(
            s.aliceSiftedKey.filter((b, i) => b !== s.bobSiftedKey[i]).length,
          ),
          tone: 'text-elevated',
        },
      ]

    case 'qber_sampling':
      return s.qberResult
        ? [
            {
              label: 'QBER',
              value: pct(s.qberResult.qber, 2),
              tone: s.qberResult.exceeds ? 'text-critical' : 'text-nominal',
            },
            { label: 'Sample size', value: bits(s.qberResult.sampleSize) },
            { label: 'Errors found', value: bits(s.qberResult.errors) },
            { label: 'Abort bound', value: pct(s.qberResult.threshold, 1) },
          ]
        : []

    case 'error_correction':
      return [
        { label: 'Into correction', value: bits(s.aliceSiftedKey.length) },
        { label: 'After sampling', value: bits(s.correctedKey.length) },
        {
          label: 'Leak',
          value: s.report ? pct(s.report.leak_fraction, 1) : '—',
          tone: 'text-elevated',
        },
      ]

    case 'privacy_amplification':
      return [
        {
          label: 'Eve information',
          value: s.report ? pct(s.report.eve_information, 1) : '—',
          tone: 'text-critical',
        },
        { label: 'Final key', value: bits(s.report?.secure_key_length ?? 0), tone: 'text-nominal' },
        { label: 'Key rate', value: s.report ? pct(s.report.secure_key_rate, 2) : '—' },
      ]

    case 'encryption':
      return [
        { label: 'Plaintext', value: `${s.plaintext.length} chars` },
        { label: 'Ciphertext', value: s.ciphertext ? `${s.ciphertext.length / 2} bytes` : '—' },
        { label: 'Cipher', value: 'CTR + MAC' },
      ]

    case 'bob_decryption':
      return [
        {
          label: 'Outcome',
          value: s.decryptedText ? 'recovered' : 'refused',
          tone: s.decryptedText ? 'text-nominal' : 'text-critical',
        },
        { label: 'Recovered', value: s.decryptedText ? `${s.decryptedText.length} chars` : '—' },
      ]

    case 'security_verdict':
      return s.verdict
        ? [
            {
              label: 'Verdict',
              value: s.verdict.secure ? 'SECURE' : 'COMPROMISED',
              tone: s.verdict.secure ? 'text-nominal' : 'text-critical',
            },
            { label: 'Threat', value: s.verdict.threatLevel.toUpperCase() },
            { label: 'Key length', value: bits(s.verdict.keyLength) },
            { label: 'Key rate', value: pct(s.verdict.keyRate, 2) },
          ]
        : []

    case 'report_generated':
      return s.report
        ? [
            { label: 'Photons', value: bits(s.report.photon_count) },
            { label: 'QBER', value: pct(s.report.qber, 2) },
            { label: 'Key bits', value: bits(s.report.secure_key_length) },
            { label: 'Seed', value: String(s.report.seed) },
          ]
        : []

    default:
      return []
  }
}
