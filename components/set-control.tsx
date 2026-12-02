'use client'

import React from 'react'
import { Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

interface SetControlProps {
  label: string
  unit: string
  value: number
  min: number
  max: number
  step: number
  accent: string
  onChange: (value: number) => void
  onLiveChange?: (value: number) => void
}

const STEPS = [0.1, 0.01, 0.001]

function clampFmt(v: number, min: number, max: number) {
  const clamped = Math.max(min, Math.min(v, max))
  return Number(clamped.toFixed(3))
}

function SetControlComponent({ label, unit, value, min, max, accent, onChange, onLiveChange }: SetControlProps) {
  const [currentStep, setCurrentStep] = useState<number>(0.01)
  const [draft, setDraft] = useState(value.toFixed(3))

  const holdingRef = useRef<'inc' | 'dec' | null>(null)
  const timerRef = useRef<NodeJS.Timeout | null>(null)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)
  const pendingValueRef = useRef<number>(value)

  useEffect(() => {
    if (!holdingRef.current) {
      pendingValueRef.current = value
      setDraft(value.toFixed(3))
    }
  }, [value])

  const commit = (v: number) => onChange(clampFmt(v, min, max))
  const displayValue = holdingRef.current ? pendingValueRef.current : value
  const pct = ((displayValue - min) / (max - min)) * 100

  const getHoldInterval = () => {
    if (currentStep === 0.001) return 40
    if (currentStep === 0.01) return 80
    return 150
  }


  const stepLocal = (direction: 'inc' | 'dec') => {
    const current = pendingValueRef.current
    const sign = direction === 'inc' ? 1 : -1
    const next = clampFmt(current + sign * currentStep, min, max)

    pendingValueRef.current = next
    setDraft(next.toFixed(3))

    onLiveChange?.(next)
  }

  const startHolding = (direction: 'inc' | 'dec') => {
    holdingRef.current = direction
    stepLocal(direction)

    timerRef.current = setTimeout(() => {
      intervalRef.current = setInterval(() => {
        if (holdingRef.current) {
          stepLocal(holdingRef.current)
        }
      }, getHoldInterval())
    }, 300)
  }

const stopHolding = useCallback(() => {
    if (holdingRef.current) {
      holdingRef.current = null
      commit(pendingValueRef.current)
    }
    if (timerRef.current) clearTimeout(timerRef.current)
    if (intervalRef.current) clearInterval(intervalRef.current)
  }, [min, max, onChange])

  useEffect(() => {
    window.addEventListener('mouseup', stopHolding)
    window.addEventListener('touchend', stopHolding)
    return () => {
      window.removeEventListener('mouseup', stopHolding)
      window.removeEventListener('touchend', stopHolding)
      stopHolding()
    }
  }, [stopHolding])

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
          {label}
        </span>
        
        <div className="flex items-center gap-2">
          {/* Step Selector Buttons (.1, .01, .001) */}
          <div className="flex items-center gap-0.5 rounded bg-bezel p-0.5 border border-border">
            {STEPS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setCurrentStep(s)}
                className={`px-1.5 py-0.5 font-mono text-[9px] font-bold rounded transition-colors ${
                  currentStep === s
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
                title={`Step increment: ${s}`}
              >
                {s === 0.1 ? '.1' : s === 0.01 ? '.01' : '.001'}
              </button>
            ))}
          </div>

          <span className="font-mono text-[10px] text-muted-foreground">
            {min}–{max} {unit}
          </span>
        </div>
      </div>

      <div className="flex items-stretch gap-2">
        <button
          type="button"
          aria-label={`Decrease ${label}`}
          onMouseDown={() => startHolding('dec')}
          onTouchStart={() => startHolding('dec')}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-border bg-panel-raised text-foreground panel-inset active:bg-secondary touch-manipulation"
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
              else setDraft(value.toFixed(3))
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
          onMouseDown={() => startHolding('inc')}
          onTouchStart={() => startHolding('inc')}
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-border bg-panel-raised text-foreground panel-inset active:bg-secondary touch-manipulation"
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>

      <div className="px-1 pt-1">
        <input
          type="range"
          min={min}
          max={max}
          step={currentStep}
          value={displayValue}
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

export const SetControl = React.memo(SetControlComponent, (prevProps, nextProps) => {
  return (
    prevProps.value === nextProps.value &&
    prevProps.min === nextProps.min &&
    prevProps.max === nextProps.max &&
    prevProps.step === nextProps.step &&
    prevProps.accent === nextProps.accent &&
    prevProps.label === nextProps.label
  )
})