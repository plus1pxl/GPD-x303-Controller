'use client'

import { Activity, OctagonX, Wifi, WifiOff } from 'lucide-react'

interface StatusBarProps {
  connected: boolean
  totalPower: number
  activeChannels: number
  onEmergencyOff: () => void
  onToggleConnection: () => void
  onOpenTelemetry: () => void
}

export function StatusBar({
  connected,
  totalPower,
  activeChannels,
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

        <div className="ml-auto flex items-center gap-3">
          {/* Total power */}
          <div className="flex h-10 items-center gap-3 rounded-md border border-border bg-bezel px-4 panel-inset">
            <div className="leading-none">
              <span className="font-mono text-[9px] uppercase tracking-widest text-muted-foreground">
                Total Output
              </span>
              <div className="flex items-baseline gap-1">
                <span className="font-mono text-xl font-medium tabular-nums text-readout readout-glow">
                  {totalPower.toFixed(2)}
                </span>
                <span className="font-mono text-xs text-muted-foreground">W</span>
              </div>
            </div>
            <span className="font-mono text-[10px] text-muted-foreground">
              {activeChannels > 0 ? 'MASTER ON' : 'ALL OFF'}
            </span>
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

          {/* Emergency OFF */}
          <button
            type="button"
            onClick={onEmergencyOff}
            className="flex h-12 items-center gap-2 rounded-md border-2 border-destructive/70 bg-destructive/15 px-4 font-mono text-sm font-bold uppercase tracking-widest text-destructive active:bg-destructive active:text-destructive-foreground"
          >
            <OctagonX className="h-5 w-5" />
            <span className="hidden sm:inline">Emergency Off</span>
            <span className="sm:hidden">Off</span>
          </button>
        </div>
      </div>
    </header>
  )
}
