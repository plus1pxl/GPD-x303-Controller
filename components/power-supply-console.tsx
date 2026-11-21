'use client'

import { Activity, ChevronDown } from 'lucide-react'
import { useRef, useState } from 'react'
import { BottomNav, type View } from './bottom-nav'
import { ChannelPanel } from './channel-panel'
import { HistoryView } from './history-view'
import { PresetsView } from './presets-view'
import { SettingsView } from './settings-view'
import { StatusBar } from './status-bar'
import { TelemetryGraph } from './telemetry-graph'
import { CHANNEL_ACCENT } from '@/lib/mock-data'
import { usePowerSupply } from '@/lib/use-power-supply'

export function PowerSupplyConsole() {
  const ps = usePowerSupply()
  const [view, setView] = useState<View>('dashboard')
  const [telemetryOpen, setTelemetryOpen] = useState(false)
  const telemetryRef = useRef<HTMLDivElement>(null)

  const activeChannels = ps.anyOutputOn ? ps.channels.filter((c) => c.output).length : 0

  const openTelemetry = () => {
    setView('dashboard')
    setTelemetryOpen(true)
    requestAnimationFrame(() => {
      telemetryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <StatusBar
        connected={ps.connected}
        totalPower={ps.totalPower}
        activeChannels={ps.anyOutputOn ? ps.channels.length : 0}
        onEmergencyOff={ps.emergencyOff}
        onToggleConnection={() => void ps.reconnect()}
        onOpenTelemetry={openTelemetry}
      />

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-4 sm:py-6">
        {view === 'dashboard' && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {ps.channels.map((channel) => (
                <ChannelPanel
                  key={channel.id}
                  channel={channel}
                  accent={CHANNEL_ACCENT[channel.id]}
                  masterOutput={ps.anyOutputOn}
                  onSet={(patch) => void ps.setChannel(channel.id, patch)}
                  onToggleOutput={() => ps.toggleOutput()}
                />
              ))}
            </div>

            {/* Live telemetry — collapsible, accessible from the dashboard */}
            <div ref={telemetryRef} className="scroll-mt-24">
              <button
                type="button"
                onClick={() => setTelemetryOpen((o) => !o)}
                aria-expanded={telemetryOpen}
                className="flex h-12 w-full items-center justify-between rounded-lg border border-border bg-card px-4 panel-inset active:bg-secondary"
              >
                <span className="flex items-center gap-2 font-mono text-sm font-semibold uppercase tracking-widest">
                  <Activity className="h-5 w-5 text-primary" />
                  Live Telemetry Graph
                </span>
                <ChevronDown
                  className="h-5 w-5 text-muted-foreground transition-transform"
                  style={{ transform: telemetryOpen ? 'rotate(180deg)' : 'none' }}
                />
              </button>
              {telemetryOpen && (
                <div className="mt-4">
                  <TelemetryGraph telemetry={ps.telemetry} channels={ps.channels} />
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'history' && <HistoryView history={ps.history} />}
        {view === 'presets' && (
          <PresetsView
            presets={ps.presets}
            channels={ps.channels}
            onApply={ps.applyPreset}
            onSave={ps.savePreset}
            onUpdate={ps.updatePreset}
            onRename={ps.renamePreset}
            onDuplicate={ps.duplicatePreset}
            onDelete={ps.deletePreset}
          />
        )}
        {view === 'settings' && (
          <SettingsView
            connected={ps.connected}
            tracking={ps.tracking}
            beep={ps.beep}
            useLocalDemo={ps.useLocalDemo}
            onReconnect={() => void ps.reconnect()}
            onSetTracking={ps.setTrackingMode}
            onSetBeep={ps.setBeepEnabled}
            onConnectManual={ps.connectManual}
            onDisconnectManual={ps.disconnectManual}
          />
        )}
      </main>

      <BottomNav view={view} onChange={setView} />
    </div>
  )
}
