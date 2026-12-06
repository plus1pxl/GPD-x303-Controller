'use client'

import { useState } from 'react'
import { CHANNEL_ACCENT } from '@/lib/mock-data'
import { CURRENT_MAX, VOLTAGE_MAX } from '@/lib/types'
import type { Channel, TelemetrySample } from '@/lib/types'
import { PARALLEL_CURRENT_MAX, SERIES_VOLTAGE_MAX, type TrackingMode } from '@/lib/tracking'

interface TelemetryGraphProps {
  telemetry: TelemetrySample[]
  channels: Channel[]
  tracking: TrackingMode
}

type Metric = 'current' | 'voltage'

const W = 800
const H = 320
const PAD_L = 44
const PAD_R = 16
const PAD_T = 16
const PAD_B = 28

export function TelemetryGraph({ telemetry, channels, tracking }: TelemetryGraphProps) {
  const [metric, setMetric] = useState<Metric>('current')
  const [visible, setVisible] = useState<Record<number, boolean>>({ 1: true, 2: true, 3: true, 4: true })

  const ganged = tracking !== 'independent'
  const max =
    metric === 'current'
      ? tracking === 'parallel'
        ? PARALLEL_CURRENT_MAX
        : CURRENT_MAX
      : tracking === 'series'
        ? SERIES_VOLTAGE_MAX
        : VOLTAGE_MAX
  const plotW = W - PAD_L - PAD_R
  const plotH = H - PAD_T - PAD_B
  const n = telemetry.length

  const x = (i: number) => PAD_L + (n <= 1 ? plotW : (i / (n - 1)) * plotW)
  const y = (v: number) => PAD_T + plotH - (v / max) * plotH

  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((f) => Number((f * max).toFixed(2)))

  function pathFor(chIndex: number) {
    if (n < 2) return ''
    return telemetry
      .map((s, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(s[metric][chIndex]).toFixed(1)}`)
      .join(' ')
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 panel-inset">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-mono text-sm font-semibold uppercase tracking-widest">
            Live Telemetry
          </h2>
          <p className="font-mono text-[10px] text-muted-foreground">
            Rolling {telemetry.length}-sample window · 0.5 s cadence
          </p>
        </div>
        <div className="flex rounded-md border border-border bg-bezel p-1 panel-inset">
          {(['current', 'voltage'] as Metric[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMetric(m)}
              className={`h-9 rounded px-4 font-mono text-xs uppercase tracking-widest transition-colors ${
                metric === m ? 'bg-secondary text-foreground' : 'text-muted-foreground'
              }`}
            >
              {m === 'current' ? 'Current' : 'Voltage'}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-border bg-bezel p-2 panel-inset">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`${metric} over time chart`}>
          {gridLines.map((g) => (
            <g key={g}>
              <line
                x1={PAD_L}
                y1={y(g)}
                x2={W - PAD_R}
                y2={y(g)}
                stroke="var(--grid)"
                strokeWidth="1"
                strokeDasharray={g === 0 ? undefined : '3 4'}
              />
              <text x={PAD_L - 8} y={y(g) + 3} textAnchor="end" className="font-mono" fontSize="11" fill="oklch(0.6 0.008 250)">
                {metric === 'current' ? g.toFixed(2) : g.toFixed(0)}
              </text>
            </g>
          ))}
          <text
            x={12}
            y={PAD_T + plotH / 2}
            className="font-mono"
            fontSize="10"
            fill="oklch(0.6 0.008 250)"
            transform={`rotate(-90 12 ${PAD_T + plotH / 2})`}
            textAnchor="middle"
          >
            {metric === 'current' ? 'AMPERES' : 'VOLTS'}
          </text>

          {channels.map((c, i) =>
            visible[c.id] && !(ganged && c.id === 2) ? (
              <path
                key={c.id}
                d={pathFor(i)}
                fill="none"
                stroke={CHANNEL_ACCENT[c.id]}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ) : null,
          )}
          {n === 0 && (
            <text x={W / 2} y={H / 2} textAnchor="middle" className="font-mono" fontSize="13" fill="oklch(0.5 0.008 250)">
              Awaiting samples…
            </text>
          )}
        </svg>
      </div>

      {/* Legend / series toggles */}
      <div className="flex flex-wrap gap-2">
        {channels.map((c) => {
          const slaved = ganged && c.id === 2
          return (
          <button
            key={c.id}
            type="button"
            disabled={slaved}
            onClick={() => setVisible((v) => ({ ...v, [c.id]: !v[c.id] }))}
            className={`flex h-9 items-center gap-2 rounded-md border px-3 font-mono text-xs transition-opacity ${
              slaved
                ? 'cursor-not-allowed border-border/50 bg-transparent opacity-40'
                : visible[c.id]
                  ? 'border-border bg-panel'
                  : 'border-border/50 bg-transparent opacity-40'
            }`}
            aria-pressed={visible[c.id] && !slaved}
          >
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: CHANNEL_ACCENT[c.id] }} aria-hidden />
            {slaved ? `${c.label} in CH1` : c.label}
          </button>
          )
        })}
      </div>
    </div>
  )
}
