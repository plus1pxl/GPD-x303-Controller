'use client'

import { useEffect, useState } from 'react'
import { api, type ConnectionInfo, type DeviceInfo } from '@/lib/api-client'

interface SettingsViewProps {
  connected: boolean
  tracking: 'independent' | 'series' | 'parallel'
  beep: boolean
  useLocalDemo: boolean
  onReconnect: () => void
  onSetTracking: (mode: 'independent' | 'series' | 'parallel') => void
  onSetBeep: (enabled: boolean) => void
}

function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="relative h-8 w-14 shrink-0 rounded-full border border-border transition-colors disabled:opacity-50"
      style={{ background: checked ? 'var(--primary)' : 'var(--bezel)' }}
    >
      <span
        className="absolute top-1 h-5 w-5 rounded-full bg-foreground transition-all"
        style={{ left: checked ? '2rem' : '0.25rem' }}
      />
    </button>
  )
}

function Row({
  title,
  desc,
  children,
}: {
  title: string
  desc: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-4 last:border-0">
      <div>
        <div className="font-mono text-sm">{title}</div>
        <div className="text-xs text-muted-foreground">{desc}</div>
      </div>
      {children}
    </div>
  )
}

export function SettingsView({
  connected,
  tracking,
  beep,
  useLocalDemo,
  onReconnect,
  onSetTracking,
  onSetBeep,
}: SettingsViewProps) {
  const [connectionInfo, setConnectionInfo] = useState<ConnectionInfo | null>(null)
  const [deviceInfo, setDeviceInfo] = useState<DeviceInfo | null>(null)

  useEffect(() => {
    if (useLocalDemo) return
    void api.getConnection().then(setConnectionInfo).catch(() => {})
    void api.getDevice().then(setDeviceInfo).catch(() => {})
  }, [connected, useLocalDemo])

  const trackingOn = tracking === 'series' || tracking === 'parallel'

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <section className="rounded-xl border border-border bg-card panel-inset">
        <h2 className="border-b border-border px-4 py-3 font-mono text-sm font-semibold uppercase tracking-widest">
          Instrument
        </h2>
        <Row title="Serial link" desc={useLocalDemo ? 'Frontend demo — no hardware bridge' : 'USB serial to GPD-4303S'}>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground">{connected ? 'CONNECTED' : 'OFFLINE'}</span>
            {!useLocalDemo && (
              <button
                type="button"
                onClick={onReconnect}
                className="rounded-md border border-border bg-panel-raised px-3 py-1.5 font-mono text-xs uppercase tracking-wider active:bg-secondary"
              >
                Reconnect
              </button>
            )}
          </div>
        </Row>
        <Row title="Series tracking" desc="Gang CH1 + CH2 (TRACK command)">
          <Toggle
            checked={trackingOn}
            onChange={(v) => onSetTracking(v ? 'series' : 'independent')}
            label="Series tracking"
            disabled={!connected}
          />
        </Row>
        <Row title="Tracking mode" desc="Current TRACK setting from STATUS?">
          <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{tracking}</span>
        </Row>
      </section>

      <section className="rounded-xl border border-border bg-card panel-inset">
        <h2 className="border-b border-border px-4 py-3 font-mono text-sm font-semibold uppercase tracking-widest">
          Console
        </h2>
        <Row title="Audible alerts" desc="Instrument beeper (BEEP command)">
          <Toggle checked={beep} onChange={onSetBeep} label="Audible alerts" disabled={!connected} />
        </Row>
      </section>

      <section className="rounded-xl border border-border bg-card p-4 panel-inset">
        <h2 className="mb-3 font-mono text-sm font-semibold uppercase tracking-widest">Device</h2>
        <dl className="grid grid-cols-2 gap-3 font-mono text-xs">
          {[
            ['Model', deviceInfo?.model ?? 'GPD-4303S'],
            ['IDN', deviceInfo?.identification ?? (useLocalDemo ? 'Demo mode' : '—')],
            ['Serial port', connectionInfo?.port ?? deviceInfo?.port ?? '—'],
            ['Baud rate', String(connectionInfo?.baudRate ?? deviceInfo?.baudRate ?? '9600')],
          ].map(([k, v]) => (
            <div key={k} className="rounded-md border border-border bg-bezel px-3 py-2 panel-inset">
              <dt className="text-[10px] uppercase tracking-widest text-muted-foreground">{k}</dt>
              <dd className="break-all tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {connectionInfo?.availablePorts && connectionInfo.availablePorts.length > 0 && (
          <div className="mt-4">
            <h3 className="mb-2 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              Available ports
            </h3>
            <ul className="space-y-1 font-mono text-xs text-muted-foreground">
              {connectionInfo.availablePorts.map((p) => (
                <li key={p.path} className="rounded border border-border bg-bezel px-2 py-1 panel-inset">
                  {p.path}
                  {p.manufacturer ? ` · ${p.manufacturer}` : ''}
                </li>
              ))}
            </ul>
          </div>
        )}
        {connectionInfo?.error && (
          <p className="mt-3 font-mono text-xs text-destructive">{connectionInfo.error}</p>
        )}
      </section>
    </div>
  )
}
