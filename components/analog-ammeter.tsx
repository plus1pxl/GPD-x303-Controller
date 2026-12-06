'use client'

import { useId, useEffect, useState } from 'react'
import { CURRENT_MAX } from '@/lib/types'

interface AnalogAmmeterProps {
  /** Live measured current (A) */
  value: number
  /** Programmed current limit (A) */
  limit: number
  accent: string
  active: boolean
  /** Scale end. Parallel tracking uses 6 A; each channel is otherwise 3.2 A. */
  fullScale?: number
}

const CX = 100
const CY = 112
const R = 86
const START_ANGLE = 165 
const END_ANGLE = 15 
const SWEEP = START_ANGLE - END_ANGLE

function polar(r: number, angleDeg: number) {
  const a = (angleDeg * Math.PI) / 180
  return {
    x: Number((CX + r * Math.cos(a)).toFixed(3)),
    y: Number((CY - r * Math.sin(a)).toFixed(3)),
  }
}

function valueToAngle(v: number, fullScale: number) {
  const f = Math.max(0, Math.min(v / fullScale, 1))
  return START_ANGLE - f * SWEEP
}

function arcPath(fromValue: number, toValue: number, radius: number, fullScale: number) {
  const a0 = valueToAngle(fromValue, fullScale)
  const a1 = valueToAngle(toValue, fullScale)
  const p0 = polar(radius, a0)
  const p1 = polar(radius, a1)
  const largeArc = Math.abs(a0 - a1) > 180 ? 1 : 0
  return `M ${p0.x.toFixed(3)} ${p0.y.toFixed(3)} A ${radius} ${radius} 0 ${largeArc} 1 ${p1.x.toFixed(3)} ${p1.y.toFixed(3)}`
}

export function AnalogAmmeter({ value, limit, accent, active, fullScale = CURRENT_MAX }: AnalogAmmeterProps) {
  const gradientId = useId()
  const glowId = useId()

  const targetValue = active ? value : 0
  const targetAngle = valueToAngle(targetValue, fullScale)
  const targetRotation = 90 - targetAngle

  // Local state for smooth spring/lerp interpolation
  const [currentRotation, setCurrentRotation] = useState(targetRotation)

  useEffect(() => {
    let animationFrameId: number

    function update() {
      setCurrentRotation((prev) => {
        const diff = targetRotation - prev
        // If close enough, snap to target to save CPU
        if (Math.abs(diff) < 0.01) return targetRotation
        // Damping factor: 0.15 creates a heavy, realistic mechanical needle movement
        return prev + diff * 0.15
      })
      animationFrameId = requestAnimationFrame(update)
    }

    animationFrameId = requestAnimationFrame(update)
    return () => cancelAnimationFrame(animationFrameId)
  }, [targetRotation])

  const majors = Array.from({ length: 7 }, (_, i) => Number((i * (fullScale / 6)).toFixed(2)))
  const minors = Array.from({ length: 31 }, (_, i) => Number((i * (fullScale / 30)).toFixed(3))).filter(
    (v) => !majors.some((m) => Math.abs(m - v) < fullScale / 200),
  )

  const nearLimit = active && limit > 0 && value >= limit * 0.9
  const overSoft = active && limit > 0 && value >= limit * 0.98
  const needleColor = overSoft ? 'var(--danger)' : nearLimit ? 'var(--cc)' : accent

  const limitAngle = valueToAngle(limit, fullScale)
  const limitOuter = polar(R + 6, limitAngle)
  const limitInner = polar(R - 16, limitAngle)

  return (
    <svg
      viewBox="0 0 200 132"
      className="w-full"
      role="img"
      aria-label={`Ammeter reading ${value.toFixed(3)} amps of ${fullScale} amps full scale`}
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="oklch(0.26 0.01 250)" />
          <stop offset="100%" stopColor="oklch(0.15 0.008 250)" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="90%" r="70%">
          <stop offset="0%" stopColor={accent} stopOpacity="0.16" />
          <stop offset="100%" stopColor={accent} stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Meter face */}
      <path
        d={`M 4 128 L 4 40 A 96 96 0 0 1 196 40 L 196 128 Z`}
        fill={`url(#${gradientId})`}
        stroke="oklch(0.32 0.008 250)"
        strokeWidth="1"
      />
      {active && <rect x="4" y="24" width="192" height="104" fill={`url(#${glowId})`} />}

      {/* Scale arc */}
      <path
        d={arcPath(0, fullScale, R, fullScale)}
        fill="none"
        stroke="oklch(0.4 0.008 250)"
        strokeWidth="1.5"
      />

      {limit < fullScale && (
        <path
          d={arcPath(limit, fullScale, R, fullScale)}
          fill="none"
          stroke="var(--danger)"
          strokeOpacity="0.7"
          strokeWidth="4"
          strokeLinecap="butt"
        />
      )}
      {active && (
        <path
          d={arcPath(0, Math.min(value, limit), R, fullScale)}
          fill="none"
          stroke={needleColor}
          strokeWidth="4"
          strokeLinecap="round"
        />
      )}

      {minors.map((v) => {
        const a = valueToAngle(v, fullScale)
        const p1 = polar(R - 3, a)
        const p2 = polar(R - 9, a)
        return (
          <line
            key={`min-${v}`}
            x1={p1.x}
            y1={p1.y}
            x2={p2.x}
            y2={p2.y}
            stroke="oklch(0.55 0.008 250)"
            strokeWidth="1"
          />
        )
      })}

      {majors.map((v) => {
        const a = valueToAngle(v, fullScale)
        const p1 = polar(R - 2, a)
        const p2 = polar(R - 13, a)
        const label = polar(R - 25, a)
        const beyond = v > limit
        return (
          <g key={`maj-${v}`}>
            <line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={beyond ? 'var(--danger)' : 'oklch(0.8 0.008 250)'}
              strokeWidth="2"
            />
            <text
              x={label.x}
              y={label.y + 3}
              textAnchor="middle"
              className="font-mono"
              fontSize="9"
              fill={beyond ? 'var(--danger)' : 'oklch(0.72 0.008 250)'}
            >
              {v.toFixed(1)}
            </text>
          </g>
        )
      })}

      {limit < fullScale && (
        <line
          x1={limitOuter.x}
          y1={limitOuter.y}
          x2={limitInner.x}
          y2={limitInner.y}
          stroke="var(--danger)"
          strokeWidth="1.5"
          strokeDasharray="2 2"
        />
      )}

      <text
        x={CX}
        y={CY - 34}
        textAnchor="middle"
        className="font-mono"
        fontSize="8"
        letterSpacing="1.5"
        fill="oklch(0.6 0.008 250)"
      >
        AMPERES DC
      </text>

      {/* Needle driven by smooth frame-by-frame interpolation */}
      <g
        style={{
          transform: `rotate(${currentRotation}deg)`,
          transformOrigin: `${CX}px ${CY}px`,
        }}
      >
        <line
          x1={CX}
          y1={CY}
          x2={CX}
          y2={CY - (R - 6)}
          stroke={needleColor}
          strokeWidth="2"
          strokeLinecap="round"
        />
        <line x1={CX} y1={CY} x2={CX} y2={CY + 12} stroke={needleColor} strokeWidth="3" strokeLinecap="round" />
      </g>

      <circle cx={CX} cy={CY} r="7" fill="oklch(0.3 0.01 250)" stroke="oklch(0.5 0.008 250)" strokeWidth="1" />
      <circle cx={CX} cy={CY} r="2.5" fill={needleColor} />
    </svg>
  )
}
