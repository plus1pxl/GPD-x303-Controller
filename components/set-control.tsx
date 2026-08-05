'use client'

import { Minus, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'

interface SetControlProps {
  label: string
  unit: string
  value: number
  min: number
  max: number
  step: number
  accent: string
  onChange: (value: number) => void
}

function clampFmt(v: number, min: number, max: number, step: number) {
  const clamped = Math.max(min, Math.min(v, max))
  const decimals = step < 1 ? (step < 0.1 ? 2 : 1) : 1
  return Number(clamped.toFixed(decimals))
}

export function SetControl({ label, unit, value, min, max, step, accent, onChange }: SetControlProps) {
  const [draft, setDraft] = useState(value.toString())

  useEffect(() => {
    setDraft(value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 1))
  }, [value, step])

  const commit = (v: number) => onChange(clampFmt(v, min, max, step))
  const pct = ((value - min) / (max - min)) * 100

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
          {label}
        </span>
        <span className="font-mono text-[10px] text-muted-foreground">
          {min}–{max} {unit}
        </span>
      </div>

      <div className="flex items-stretch gap-2">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          onClick={() => commit(value - step)}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-border bg-panel-raised text-foreground panel-inset active:bg-secondary"
        >
          <Minus className="h-5 w-5" />
        </button>

        <div className="relative flex flex-1 items-center rounded-md border border-border bg-bezel panel-inset">
          <input
            inputMode="decimal"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => {
              const parsed = Number.parseFloat(draft)
              if (Number.isFinite(parsed)) commit(parsed)
              else setDraft(value.toString())
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
            }}
            className="w-full bg-transparent px-3 text-center font-mono text-2xl tabular-nums text-foreground outline-none focus:ring-2 focus:ring-ring rounded-md"
            aria-label={`${label} value in ${unit}`}
          />
          <span className="pr-3 font-mono text-sm text-muted-foreground">{unit}</span>
        </div>

        <button
          type="button"
          aria-label={`Increase ${label}`}
          onClick={() => commit(value + step)}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-border bg-panel-raised text-foreground panel-inset active:bg-secondary"
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>

      <div className="px-1 pt-1">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => commit(Number.parseFloat(e.target.value))}
          aria-label={`${label} slider`}
          className="ps-slider h-3 w-full cursor-pointer appearance-none rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
          style={
            {
              background: `linear-gradient(to right, ${accent} 0%, ${accent} ${pct}%, var(--bezel) ${pct}%, var(--bezel) 100%)`,
              '--thumb': accent,
            } as React.CSSProperties
          }
        />
      </div>
    </div>
  )
}
