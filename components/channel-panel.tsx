'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { AnalogAmmeter } from './analog-ammeter'
import { DigitalReadout } from './digital-readout'
import { SetControl } from './set-control'
import { CHANNEL_LIMITS } from '@/lib/types'
import type { Channel, ChannelMode } from '@/lib/types'

interface ChannelPanelProps {
  channel: Channel
  accent: string
  onSet: (patch: { setVoltage?: number; setCurrent?: number }) => void
  outputState: boolean
  effectiveMode?: ChannelMode
  disabled?: boolean
  voltageMax?: number
  currentMax?: number
  maxCurrentAt?: (voltage: number) => number
  envelope?: string
  ammeterFullScale?: number
}

export function ChannelPanel({
  channel,
  accent,
  onSet,
  outputState,
  effectiveMode,
  disabled = false,
  voltageMax,
  currentMax,
  maxCurrentAt,
  envelope,
  ammeterFullScale,
}: ChannelPanelProps) {
  const power = outputState ? channel.voltage * channel.current : 0
  const nearLimit = outputState && channel.current >= channel.setCurrent * 0.9
  const displayMode = effectiveMode ?? channel.mode
  const [liveCurrentLimit, setLiveCurrentLimit] = useState(channel.setCurrent)
  const isHoldingRef = useRef(false)
  const spec = CHANNEL_LIMITS[channel.id]
  const voltageLimit = voltageMax ?? spec.voltageMax
  const currentLimit = currentMax ?? spec.currentMax
  const currentCeiling = (maxCurrentAt ?? spec.maxCurrentAt)(channel.setVoltage)
  const derated = currentCeiling < currentLimit

  const handleVoltageChange = useCallback((v: number) => {
    onSet({ setVoltage: v })
  }, [onSet])

const handleCurrentLimitLive = useCallback((v: number) => {
    isHoldingRef.current = true // Lock backend updates during hold
    setLiveCurrentLimit(v)
  }, [])

  const handleCurrentLimitChange = useCallback((v: number) => {
    isHoldingRef.current = false // Release lock on release
    onSet({ setCurrent: v })
  }, [onSet])

  useEffect(() => {
    // Only sync from backend broadcast/poll when NOT actively holding the button
    if (!isHoldingRef.current) {
      setLiveCurrentLimit(channel.setCurrent)
    }
  }, [channel.setCurrent])
  
  return (
    <section
      className={`flex flex-col gap-4 rounded-xl border border-border bg-card p-4 panel-inset ${
        disabled ? 'pointer-events-none opacity-40 grayscale' : ''
      }`}
      style={{ borderTopColor: outputState && !disabled ? accent : undefined }}
      aria-label={`${channel.label} panel`}
      aria-disabled={disabled}
    >
      {/* Header */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            className="h-3 w-3 shrink-0 rounded-full"
            style={{
              background: outputState ? accent : 'oklch(0.35 0.008 250)',
              boxShadow: outputState ? `0 0 8px ${accent}` : 'none',
            }}
            aria-hidden
          />
          <div className="min-w-0">
            <h2 className="font-mono text-lg font-semibold leading-none tracking-wide">{channel.label}</h2>
            <p className="mt-1 truncate font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
              {envelope ?? spec.envelope}
            </p>
          </div>
        </div>

        <ModeBadge mode={displayMode} active={outputState} />
      </header>

      <ModeBanner mode={displayMode} active={outputState} />

      {/* Gauge */}
      <div className="rounded-lg border border-border bg-bezel px-2 pt-2 panel-inset">
        <AnalogAmmeter
          value={channel.current}
          limit={liveCurrentLimit}
          accent={accent}
          active={outputState && !disabled}
          fullScale={ammeterFullScale}
        />
      </div>

      {/* Digital readouts */}
      <div className="grid grid-cols-3 gap-2">
        <DigitalReadout
          value={outputState ? channel.voltage.toFixed(3) : '--.--'}
          unit="V"
          label="Voltage"
          active={outputState}
          tone="primary"
        />
        <DigitalReadout
          value={outputState ? channel.current.toFixed(3) : '--.--'}
          unit="A"
          label="Current"
          active={outputState}
          tone={nearLimit ? 'neutral' : 'primary'}
        />
        <DigitalReadout
          value={outputState ? power.toFixed(3) : '--.--'}
          unit="W"
          label="Power"
          active={outputState}
        />
      </div>

{/* Set controls */}
      <div className="grid gap-4">
        <SetControl
          label="Set Voltage"
          unit="V"
          value={channel.setVoltage}
          min={0}
          max={voltageLimit}
          step={0.1}
          accent={accent}
          onChange={handleVoltageChange}
        />
        <div className="flex flex-col gap-1">
          <SetControl
            label="Current Limit"
            unit="A"
            value={channel.setCurrent}
            min={0}
            max={currentCeiling}
            step={0.05}
            accent={accent}
            onLiveChange={handleCurrentLimitLive}
            onChange={handleCurrentLimitChange}
          />
          {derated && (
            <p className="font-mono text-[10px] leading-tight text-cc">
              Derated to {currentCeiling.toFixed(1)} A max above 5 V
            </p>
          )}
        </div>
      </div>
    </section>
  )
}

function ModeBadge({ mode, active }: { mode: ChannelMode; active: boolean }) {
  const color = mode === 'CV' ? 'var(--cv)' : 'var(--cc)'
  return (
    <div
      className="flex h-10 shrink-0 items-center justify-center rounded-md border border-border bg-bezel px-3 font-mono text-xs font-bold panel-inset"
      style={{
        color: active ? color : 'oklch(0.6 0.008 250)',
        boxShadow: active ? `inset 0 0 0 1px ${color}` : 'none',
      }}
      title={mode === 'CV' ? 'Constant Voltage' : 'Constant Current'}
      aria-label={`Operating mode ${mode}`}
    >
      {mode}
    </div>
  )
}

function ModeBanner({ mode, active }: { mode: ChannelMode; active: boolean }) {
  const color = mode === 'CV' ? 'var(--cv)' : 'var(--cc)'
  const full = mode === 'CV' ? 'Constant Voltage' : 'Constant Current'
  return (
    <div
      className="flex items-center justify-between rounded-md border px-3 py-2"
      style={{
        borderColor: active ? color : 'var(--border)',
        background: active ? `color-mix(in oklch, ${color} 14%, transparent)` : 'var(--bezel)',
      }}
    >
      <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Regulation</span>
      <span
        className="flex items-center gap-2 font-mono text-sm font-bold tracking-wide"
        style={{ color: active ? color : 'oklch(0.5 0.008 250)' }}
      >
        <span
          className="h-2 w-2 rounded-full"
          style={{ background: active ? color : 'oklch(0.4 0.008 250)', boxShadow: active ? `0 0 8px ${color}` : 'none' }}
          aria-hidden
        />
        {mode} · {full}
      </span>
    </div>
  )
}