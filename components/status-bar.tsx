'use client'

import { Activity, Power, Wifi, WifiOff } from 'lucide-react'
import type { TrackingMode } from '@/lib/tracking'

interface StatusBarProps {
  connected: boolean
  totalPower: number
  outputState: boolean
  tracking: TrackingMode
  onTrackingChange: (mode: TrackingMode) => void
  onToggleoutputState: () => void
  onEmergencyOff: () => void
  onToggleConnection: () => void
  onOpenTelemetry: () => void
}

export function StatusBar({
  connected,
  totalPower,
  outputState,
  tracking,
  onTrackingChange,
  onToggleoutputState,
  onEmergencyOff,
  onToggleConnection,
  onOpenTelemetry,
}: StatusBarProps) {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-3 px-4 py-3 sm:gap-4">
        {/* Identity */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md border border-border bg-panel-raised panel-inset">
            <span className="font-mono text-xs font-bold text-primary">GW</span>
          </div>
          <div className="leading-tight">
            <h1 className="font-mono text-sm font-semibold tracking-wide">GPD-4303S</h1>
            <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              Programmable DC Supply
            </p>
          </div>
        </div>

        {/* Connection */}
        <button
          type="button"
          onClick={onToggleConnection}
          className="flex h-10 items-center gap-2 rounded-md border border-border bg-panel px-3 panel-inset active:bg-secondary"
          aria-label={connected ? 'Connected — tap to disconnect (LOCAL)' : 'Disconnected — tap to connect (REMOTE)'}
        >
          {connected ? (
            <Wifi className="h-4 w-4 text-primary" />
          ) : (
            <WifiOff className="h-4 w-4 text-destructive" />
          )}
          <span className="hidden font-mono text-xs sm:inline">
            {connected ? 'REMOTE (LOCAL)' : 'CONNECT (REMOTE)'}
          </span>
          <span
            className="h-2 w-2 rounded-full"
            style={{
              background: connected ? 'var(--primary)' : 'var(--destructive)',
              boxShadow: connected ? '0 0 8px var(--primary)' : 'none',
            }}
            aria-hidden
          />
        </button>

        <label className="flex h-10 items-center gap-2 rounded-md border border-border bg-panel px-3 panel-inset">
          <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Track</span>
          <select
            value={tracking}
            onChange={(e) => onTrackingChange(e.target.value as TrackingMode)}
            aria-label="Tracking mode"
            className="h-8 bg-transparent font-mono text-xs uppercase tracking-wide text-foreground outline-none"
          >
            <option value="independent">Independent</option>
            <option value="series">Series · 60 V</option>
            <option value="parallel">Parallel · 6 A</option>
          </select>
        </label>

        {/* Master Output Toggle (Persistent across all pages) */}
        <button
          type="button"
          onClick={onToggleoutputState}
          aria-pressed={outputState}
          className={`flex h-10 items-center gap-2 rounded-md border px-4 font-mono text-xs font-bold uppercase tracking-widest transition-colors ${
            outputState
              ? 'border-emerald-500/50 bg-emerald-600 text-white shadow-[0_0_12px_rgba(16,185,129,0.4)]'
              : 'border-red-500/50 bg-red-600 text-white shadow-[0_0_12px_rgba(239,68,68,0.4)]'
          }`}
        >
          <Power className="h-4 w-4" />
          <span>{outputState ? 'OUTPUT IS ON' : 'OUTPUT IS OFF'}</span>
        </button>

        <div className="ml-auto flex items-center gap-3">
          {/* Total power */}
          <div className="flex h-10 items-center gap-3 rounded-md border border-border bg-bezel px-4 panel-inset">
            <div className="leading-none">
              <span className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
                Total Output
              </span>
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-xl font-medium tabular-nums text-readout readout-glow">
                  {totalPower.toFixed(3)}
                </span>
                <span className="font-mono text-xs text-muted-foreground">W</span>
              </div>
            </div>
          </div>

          {/* Telemetry quick-open */}
          <button
            type="button"
            onClick={onOpenTelemetry}
            className="hidden h-10 items-center gap-2 rounded-md border border-border bg-panel px-3 panel-inset active:bg-secondary sm:flex"
            aria-label="Open live telemetry graph"
          >
            <Activity className="h-4 w-4 text-primary" />
            <span className="font-mono text-xs">Telemetry</span>
          </button>
        </div>
      </div>
    </header>
  )
}