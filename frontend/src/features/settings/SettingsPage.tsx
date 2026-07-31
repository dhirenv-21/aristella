import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  CheckCircle2,
  Gauge,
  Loader2,
  Monitor,
  Moon,
  RotateCcw,
  Server,
  Sun,
  XCircle,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { FieldError, Input, Label } from '@/components/ui/input'
import { Panel, PanelHeader, Eyebrow } from '@/components/ui/panel'
import { Slider, Switch, Tooltip } from '@/components/ui/controls'
import { Badge } from '@/components/ui/badge'
import { useSettings } from '@/store/SettingsContext'
import { useAuth } from '@/store/AuthContext'
import { useSocket } from '@/store/SocketContext'
import { useSim, selectConnection } from '@/store/useSimulation'
import { api } from '@/lib/api'
import { cn, pct } from '@/lib/utils'

const schema = z.object({
  apiBaseUrl: z.string().trim().url('Enter a full URL, e.g. http://127.0.0.1:8000'),
  wsBaseUrl: z
    .string()
    .trim()
    .regex(/^wss?:\/\/.+/, 'WebSocket URLs start with ws:// or wss://'),
})

type FormValues = z.infer<typeof schema>

export default function SettingsPage() {
  const { settings, update, reset } = useSettings()
  const { can } = useAuth()
  const { retry } = useSocket()
  const connection = useSim(selectConnection)
  const [probe, setProbe] = useState<'idle' | 'testing' | 'ok' | 'fail'>('idle')
  const [probeDetail, setProbeDetail] = useState('')

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    reset: resetForm,
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    values: { apiBaseUrl: settings.apiBaseUrl, wsBaseUrl: settings.wsBaseUrl },
  })

  const onSubmit = (values: FormValues) => {
    update(values)
    resetForm(values)
    toast.success('Endpoints updated', {
      description: 'The live link will reconnect to the new address.',
    })
  }

  const testConnection = async () => {
    setProbe('testing')
    try {
      const health = await api.health()
      setProbe('ok')
      setProbeDetail(`${health.status} · v${health.version}`)
    } catch (error) {
      setProbe('fail')
      setProbeDetail(error instanceof Error ? error.message : 'unreachable')
    }
  }

  const configurable = can('configure')

  return (
    <div className="space-y-4">
      <header>
        <div className="flex items-center gap-2">
          <Gauge className="size-4 text-quantum" />
          <Eyebrow>Console configuration</Eyebrow>
        </div>
        <h1 className="mt-1 text-xl font-semibold tracking-tight text-ink">Settings</h1>
        <p className="mt-1 text-[12.5px] text-ink-mute">
          Stored locally in this browser. Nothing here is sent to the server.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* --- Endpoints ------------------------------------------------ */}
        <Panel>
          <PanelHeader
            icon={<Server className="size-4" />}
            title="Backend endpoints"
            subtitle="Where this console looks for the optical bench"
            actions={
              <Badge
                tone={
                  connection === 'open'
                    ? 'nominal'
                    : connection === 'closed'
                      ? 'critical'
                      : 'elevated'
                }
                dot
                pulse={connection === 'reconnecting' || connection === 'connecting'}
              >
                {connection}
              </Badge>
            }
          />
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 p-5">
            <div>
              <Label htmlFor="apiBaseUrl">REST API base URL</Label>
              <Input
                id="apiBaseUrl"
                className="mt-1.5 font-mono text-[12px]"
                disabled={!configurable}
                {...register('apiBaseUrl')}
              />
              <FieldError>{errors.apiBaseUrl?.message}</FieldError>
            </div>

            <div>
              <Label htmlFor="wsBaseUrl">WebSocket base URL</Label>
              <Input
                id="wsBaseUrl"
                className="mt-1.5 font-mono text-[12px]"
                disabled={!configurable}
                {...register('wsBaseUrl')}
              />
              <FieldError>{errors.wsBaseUrl?.message}</FieldError>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" variant="primary" disabled={!configurable || !isDirty}>
                Apply endpoints
              </Button>
              <Button type="button" variant="outline" onClick={() => void testConnection()}>
                {probe === 'testing' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : probe === 'ok' ? (
                  <CheckCircle2 className="size-4 text-nominal" />
                ) : probe === 'fail' ? (
                  <XCircle className="size-4 text-critical" />
                ) : (
                  <Zap className="size-4" />
                )}
                Test connection
              </Button>
              <Button type="button" variant="ghost" onClick={retry}>
                <RotateCcw className="size-4" />
                Reconnect socket
              </Button>
            </div>

            {probe !== 'idle' && probe !== 'testing' && (
              <p
                className={cn(
                  'text-[11px]',
                  probe === 'ok' ? 'text-nominal' : 'text-critical',
                )}
              >
                {probe === 'ok' ? 'Backend reachable — ' : 'Backend unreachable — '}
                {probeDetail}
              </p>
            )}

            {!configurable && (
              <p className="rounded-lg border border-ink/8 bg-ink/[0.03] px-3 py-2 text-[11px] leading-relaxed text-ink-mute">
                Endpoint changes are made from Alice's console.
              </p>
            )}
          </form>
        </Panel>

        {/* --- Appearance ----------------------------------------------- */}
        <Panel>
          <PanelHeader
            icon={<Monitor className="size-4" />}
            title="Appearance & motion"
            subtitle="Tuned for a dim operations room"
          />
          <div className="space-y-5 p-5">
            <div>
              <Eyebrow>Theme</Eyebrow>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(
                  [
                    { value: 'dark', label: 'Dark', icon: Moon },
                    { value: 'light', label: 'Light', icon: Sun },
                  ] as const
                ).map((option) => {
                  const Icon = option.icon
                  const active = settings.theme === option.value
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => update({ theme: option.value })}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-3 py-2.5 text-[12px] font-medium transition-colors duration-200',
                        active
                          ? 'border-quantum/45 bg-quantum/10 text-quantum-bright'
                          : 'border-ink/8 bg-ink/[0.02] text-ink-mute hover:border-ink/16 hover:text-ink-soft',
                      )}
                    >
                      <Icon className="size-3.5" />
                      {option.label}
                    </button>
                  )
                })}
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-ink-faint">
                The console was designed dark-first; the light theme is provided
                for projector and daylight use.
              </p>
            </div>

            <SettingSlider
              label="Animation speed"
              value={settings.animationSpeed}
              display={`${settings.animationSpeed.toFixed(2)}×`}
              min={0.25}
              max={4}
              step={0.25}
              onChange={(v) => update({ animationSpeed: v })}
              hint="Default playback rate applied when a transmission starts."
            />

            <SettingToggle
              label="Reduce motion"
              description="Damp the ambient wave field and panel transitions."
              checked={settings.reduceMotion}
              onChange={(v) => update({ reduceMotion: v })}
            />

            <SettingToggle
              label="Auto-scroll the event log"
              description="Follow the newest event unless you scroll up to read."
              checked={settings.autoScrollLog}
              onChange={(v) => update({ autoScrollLog: v })}
            />
          </div>
        </Panel>

        {/* --- Simulation defaults --------------------------------------- */}
        <Panel className="lg:col-span-2">
          <PanelHeader
            icon={<Zap className="size-4" />}
            title="Simulation defaults"
            subtitle="Applied to a fresh transmission configuration"
            actions={
              <Button variant="ghost" size="sm" onClick={reset}>
                <RotateCcw className="size-3.5" />
                Restore defaults
              </Button>
            }
          />
          <div className="grid gap-6 p-5 md:grid-cols-3">
            <SettingSlider
              label="Default photon count"
              value={settings.defaultPhotonCount}
              display={settings.defaultPhotonCount.toLocaleString()}
              min={32}
              max={1024}
              step={32}
              onChange={(v) => update({ defaultPhotonCount: v })}
              hint="Longer runs give a tighter QBER estimate and a longer key."
            />
            <SettingSlider
              label="Default channel noise"
              value={settings.defaultNoise}
              display={pct(settings.defaultNoise, 1)}
              min={0}
              max={0.15}
              step={0.005}
              onChange={(v) => update({ defaultNoise: v })}
              hint="Real fibre installations sit around 1–3%."
            />
            <SettingSlider
              label="Default abort threshold"
              value={settings.defaultThreshold}
              display={pct(settings.defaultThreshold, 1)}
              min={0.02}
              max={0.25}
              step={0.005}
              onChange={(v) => update({ defaultThreshold: v })}
              hint="11% is the classic BB84 security bound for one-way reconciliation."
            />
          </div>
        </Panel>
      </div>
    </div>
  )
}

function SettingSlider({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
  hint,
}: {
  label: string
  value: number
  display: string
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  hint: string
}) {
  return (
    <Tooltip content={hint}>
      <div className="cursor-help">
        <div className="mb-2 flex items-baseline justify-between">
          <Eyebrow>{label}</Eyebrow>
          <span className="tabular text-[13px] font-semibold text-ink">{display}</span>
        </div>
        <Slider
          value={[value]}
          onValueChange={([v]) => onChange(v ?? min)}
          min={min}
          max={max}
          step={step}
          aria-label={label}
        />
      </div>
    </Tooltip>
  )
}

function SettingToggle({
  label,
  description,
  checked,
  onChange,
}: {
  label: string
  description: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[12px] font-medium text-ink-soft">{label}</p>
        <p className="mt-0.5 text-[10.5px] leading-relaxed text-ink-faint">
          {description}
        </p>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  )
}
