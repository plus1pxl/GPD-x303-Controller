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
  const [mobileActiveGroup, setMobileActiveGroup] = useState<0 | 1>(0)
  const telemetryRef = useRef<HTMLDivElement>(null)

  const ch1 = ps.channels.find((c) => c.id === 1)
  const ch2 = ps.channels.find((c) => c.id === 2)
  const ch3 = ps.channels.find((c) => c.id === 3)
  const ch4 = ps.channels.find((c) => c.id === 4)

  // Instrument physical grouping & order: [CH4 & CH2] and [CH1 & CH3]
  const channelGroups = [
    {
      id: 0,
      label: 'Group A (CH 4 & 2)',
      channels: [ch4, ch2].filter(Boolean),
      sharedMode: ch2?.mode ?? 'CV',
    },
    {
      id: 1,
      label: 'Group B (CH 1 & 3)',
      channels: [ch1, ch3].filter(Boolean),
      sharedMode: ch1?.mode ?? 'CV',
    },
  ]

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
        masterOutput={ps.masterOutput}
        onToggleMasterOutput={() => ps.toggleOutput()}
        onEmergencyOff={ps.emergencyOff}
        onToggleConnection={() => void ps.reconnect()}
        onOpenTelemetry={openTelemetry}
      />

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-4 sm:py-6">
        {view === 'dashboard' && (
          <div className="flex flex-col gap-4">
            {/* 
              - Phone portrait (< 768px in portrait): Show 1 or 2 channels at a time with touch-optimized group selector tabs
              - Tablet landscape & Desktop (>= 768px or landscape): All 4 channels appear on a single page in a 4-column layout (2 groups side-by-side)
            */}
            
            {/* Mobile Portrait Group Switcher (Shows 1 group / 2 channels at a time) */}
            <div className="flex rounded-lg border border-border bg-card p-1 md:hidden">
              {channelGroups.map((group, idx) => (
                <button
                  key={group.label}
                  type="button"
                  onClick={() => setMobileActiveGroup(idx as 0 | 1)}
                  className={`flex-1 py-2 font-mono text-xs font-bold uppercase transition-colors rounded-md ${
                    mobileActiveGroup === idx
                      ? 'bg-primary text-primary-foreground shadow'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {group.label}
                </button>
              ))}
            </div>

            {/* Responsive Grid: 
                - Hidden / shown dynamically for mobile portrait vs tablet landscape/desktop
            */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-2">
              {channelGroups.map((group, groupIdx) => {
                const isMobileVisible = mobileActiveGroup === groupIdx
                return (
                  <div
                    key={group.label}
                    className={`grid-cols-1 gap-3 rounded-2xl border border-border/80 bg-card/40 p-2.5 sm:grid-cols-2 ${
                      isMobileVisible ? 'grid md:grid' : 'hidden md:grid'
                    }`}
                  >
                    {group.channels.map((channel) => (
                      <ChannelPanel
                        key={channel!.id}
                        channel={channel!}
                        accent={CHANNEL_ACCENT[channel!.id]}
                        masterOutput={ps.masterOutput}
                        effectiveMode={group.sharedMode}
                        onSet={(patch) => void ps.setChannel(channel!.id, patch)}
                      />
                    ))}
                  </div>
                )
              })}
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