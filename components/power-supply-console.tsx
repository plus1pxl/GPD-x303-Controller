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
import { viewChannel } from '@/lib/tracking'
import { usePowerSupply } from '@/lib/use-power-supply'

export function PowerSupplyConsole() {
  const ps = usePowerSupply()
  const [view, setView] = useState<View>('dashboard')
  const [telemetryOpen, setTelemetryOpen] = useState(false)
  const telemetryRef = useRef<HTMLDivElement>(null)

  const [mobileActiveTab, setMobileActiveTab] = useState<number>(0)


  const ch1 = ps.channels.find((c) => c.id === 1)
  const ch2 = ps.channels.find((c) => c.id === 2)
  const ch3 = ps.channels.find((c) => c.id === 3)
  const ch4 = ps.channels.find((c) => c.id === 4)
  // Reorder channel references and tabs to match physical order: 4, 2, 1, 3
  const channelTabs = [
    { label: 'CH 4', channel: ch4 },
    { label: 'CH 2', channel: ch2 },
    { label: 'CH 1', channel: ch1 },
    { label: 'CH 3', channel: ch3 },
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
        outputState={ps.outputState}
        tracking={ps.tracking}
        onTrackingChange={(mode) => void ps.setTrackingMode(mode)}
        onToggleoutputState={() => ps.toggleOutput()}
        onEmergencyOff={ps.emergencyOff}
        onToggleConnection={() => void ps.reconnect()}
        onOpenTelemetry={openTelemetry}
      />

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-4 sm:py-6">
        {view === 'dashboard' && (
          <div className="flex flex-col gap-4">
            {/* Mobile Portrait Tab Switcher (Shows 1 channel at a time) */}
            <div className="flex rounded-lg border border-border bg-card p-1 md:hidden">
              {channelTabs.map((tab, idx) => (
                <button
                  key={tab.label}
                  type="button"
                  onClick={() => setMobileActiveTab(idx)}
                  className={`flex-1 py-2 font-mono text-xs font-bold uppercase transition-colors rounded-md ${
                    mobileActiveTab === idx
                      ? 'bg-primary text-primary-foreground shadow'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Responsive Grid: 
                - On mobile (< 768px): Only shows the currently selected tab's channel.
                - On tablet/desktop (>= 768px): Shows all 4 independent channels side-by-side.
            */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              {channelTabs.map((tab, idx) => {
                if (!tab.channel) return null
                const isMobileVisible = mobileActiveTab === idx
                const view = viewChannel(tab.channel, ps.channels, ps.tracking)
                return (
                  <div
                    key={tab.label}
                    className={`${isMobileVisible ? 'block' : 'hidden'} md:block`}
                  >
                  <ChannelPanel
                    channel={view.channel}
                    accent={CHANNEL_ACCENT[tab.channel.id]}
                    outputState={ps.outputState}
                    effectiveMode={view.channel.mode} // <-- Fix: use view.channel.mode here
                    disabled={view.disabled}
                    voltageMax={view.voltageMax}
                    currentMax={view.currentMax}
                    maxCurrentAt={view.maxCurrentAt}
                    envelope={view.envelope}
                    ammeterFullScale={view.ammeterFullScale}
                    onSet={(patch) => void ps.setChannel(tab.channel!.id, patch)}
                  />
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
                  <TelemetryGraph telemetry={ps.telemetry} channels={ps.channels} tracking={ps.tracking} />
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