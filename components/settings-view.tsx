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
  onConnectManual?: (path: string, baudRate: number) => void
  onDisconnectManual?: () => void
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
  onConnectManual,
  onDisconnectManual,
}: SettingsViewProps) {
  const [connectionInfo, setConnectionInfo] = useState<ConnectionInfo | null>(null)
  const [deviceInfo, setDeviceInfo] = useState<DeviceInfo | null>(null)
  const [ports, setPorts] = useState<{ path: string; manufacturer?: string; serialNumber?: string }[]>([])
  const [selectedPort, setSelectedPort] = useState<string>('')
  const [selectedBaudRate, setSelectedBaudRate] = useState<number>(9600)
  const [connecting, setConnecting] = useState(false)

  useEffect(() => {
    console.log('[Settings] Initializing settings, useLocalDemo:', useLocalDemo)
    if (useLocalDemo) return
    void api.getConnection().then(setConnectionInfo).catch((err) => console.error('[Settings] Connection fetch failed:', err))
    void api.getDevice().then(setDeviceInfo).catch((err) => console.error('[Settings] Device fetch failed:', err))
    loadPorts()
  }, [connected, useLocalDemo])

  const loadPorts = async () => {
    console.log('[Settings] Loading ports, useLocalDemo:', useLocalDemo)
    if (useLocalDemo) {
      setPorts([])
      return
    }
    try {
      console.log('[Settings] Calling getPorts API...')
      const portList = await (api as any).getPorts?.() || []
      console.log('[Settings] Ports received:', portList)
      setPorts(portList)
    } catch (err) {
      console.error('[Settings] Failed to load ports:', err)
    }
  }

  const handleConnect = async () => {
    if (!onConnectManual || !selectedPort) return
    setConnecting(true)
    try {
      await onConnectManual(selectedPort, selectedBaudRate)
    } catch (err) {
      console.error('Connection failed:', err)
      alert(`Connection failed: ${err.message}`)
    } finally {
      setConnecting(false)
    }
  }

  const handleDisconnect = async () => {
    if (!onDisconnectManual) return
    try {
      await onDisconnectManual()
    } catch (err) {
      console.error('Disconnect failed:', err)
      alert(`Disconnect failed: ${err.message}`)
    }
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <section className="rounded-xl border border-border bg-card panel-inset">
        <h2 className="border-b border-border px-4 py-3 font-mono text-sm font-semibold uppercase tracking-widest">
          Instrument
        </h2>
        <Row title="Serial link" desc={useLocalDemo ? 'Frontend demo — no hardware bridge' : 'USB serial to GPD-4303S'}>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs" style={{ color: connected ? 'var(--primary)' : 'var(--destructive)' }}>
              {connected ? 'CONNECTED' : 'OFFLINE'}
            </span>
            {!useLocalDemo && (
              <>
                {!connected ? (
                  <div className="flex flex-col items-end gap-2">
                    {ports.length > 0 ? (
                      <>
                        <div className="flex gap-2">
                          <select
                            value={selectedPort}
                            onChange={(e) => setSelectedPort(e.target.value)}
                            className="rounded border border-border bg-bezel px-2 py-1 text-xs font-mono"
                          >
                            <option value="">Select port...</option>
                            {ports.map((p) => (
                              <option key={p.path} value={p.path}>
                                {p.path}
                                {p.manufacturer ? ` · ${p.manufacturer}` : ''}
                              </option>
                            ))}
                          </select>
                          <select
                            value={selectedBaudRate}
                            onChange={(e) => setSelectedBaudRate(Number(e.target.value))}
                            className="rounded border border-border bg-bezel px-2 py-1 text-xs font-mono"
                          >
                            <option value={115200}>115200</option>
                            <option value={57600}>57600</option>
                            <option value={9600}>9600</option>
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={handleConnect}
                          disabled={!selectedPort || connecting}
                          className="rounded border border-primary bg-primary/10 px-3 py-1 text-xs font-mono uppercase tracking-wider active:bg-primary/20 disabled:opacity-50"
                        >
                          {connecting ? 'Connecting...' : 'Connect'}
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-muted-foreground">No ports available</span>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="rounded border border-border bg-panel-raised px-3 py-1.5 font-mono text-xs uppercase tracking-wider active:bg-secondary"
                  >
                    Disconnect
                  </button>
                )}
              </>
            )}
          </div>
        </Row>
        <Row title="Tracking" desc="TRACK0 independent, TRACK1 series (60 V), TRACK2 parallel (6 A)">
          <select
            value={tracking}
            disabled={!connected}
            onChange={(e) => onSetTracking(e.target.value as 'independent' | 'series' | 'parallel')}
            aria-label="Tracking mode"
            className="h-8 rounded-md border border-border bg-panel px-2 font-mono text-xs uppercase tracking-wide disabled:opacity-50"
          >
            <option value="independent">Independent</option>
            <option value="series">Series · 60 V</option>
            <option value="parallel">Parallel · 6 A</option>
          </select>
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
            ['Baud rate', String(connectionInfo?.baudRate ?? deviceInfo?.baudRate ?? selectedBaudRate)],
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
