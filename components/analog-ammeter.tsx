'use client'

import { useId } from 'react'
import { CURRENT_MAX } from '@/lib/types'

interface AnalogAmmeterProps {
  /** Live measured current (A) */
  value: number
  /** Programmed current limit (A) */
  limit: number
  accent: string
  active: boolean
}

const CX = 100
const CY = 112
const R = 86
const START_ANGLE = 165 // value = 0
const END_ANGLE = 15 // value = CURRENT_MAX
const SWEEP = START_ANGLE - END_ANGLE

/** Polar point on the gauge arc (SVG coords, arc sits on top).
 *  Rounded to 3 decimals so server and client serialize identical strings. */
function polar(r: number, angleDeg: number) {
  const a = (angleDeg * Math.PI) / 180
  return {
    x: Number((CX + r * Math.cos(a)).toFixed(3)),
    y: Number((CY - r * Math.sin(a)).toFixed(3)),
  }
}

function valueToAngle(v: number) {
  const f = Math.max(0, Math.min(v / CURRENT_MAX, 1))
  return START_ANGLE - f * SWEEP
}

/** Arc path between two current values along the scale radius. */
function arcPath(fromValue: number, toValue: number, radius: number) {
  const a0 = valueToAngle(fromValue)
  const a1 = valueToAngle(toValue)
  const p0 = polar(radius, a0)
  const p1 = polar(radius, a1)
  const largeArc = Math.abs(a0 - a1) > 180 ? 1 : 0
  // Sweep flag 1 => clockwise in SVG's y-down space (left → right along the top)
  return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`
}

export function AnalogAmmeter({ value, limit, accent, active }: AnalogAmmeterProps) {
  const gradientId = useId()
  const glowId = useId()

  const majors = Array.from({ length: 7 }, (_, i) => Number((i * (CURRENT_MAX / 6)).toFixed(1)))
  const minors = Array.from({ length: 31 }, (_, i) => i * 0.1).filter(
    (v) => Math.abs((v * 2) % 1) > 0.001, // skip positions that coincide with majors
  )

  const needleAngle = valueToAngle(active ? value : 0)
  const needleRotation = 90 - needleAngle // 0 => straight up

  const nearLimit = active && limit > 0 && value >= limit * 0.9
  const overSoft = active && limit > 0 && value >= limit * 0.98
  const needleColor = overSoft ? 'var(--danger)' : nearLimit ? 'var(--cc)' : accent

  const limitAngle = valueToAngle(limit)
  const limitOuter = polar(R + 6, limitAngle)
  const limitInner = polar(R - 16, limitAngle)

  return (
    <svg
      viewBox="0 0 200 132"
      className="w-full"
      role="img"
      aria-label={`Ammeter reading ${value.toFixed(2)} amps of ${CURRENT_MAX} amps full scale`}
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
        d={arcPath(0, CURRENT_MAX, R)}
        fill="none"
        stroke="oklch(0.4 0.008 250)"
        strokeWidth="1.5"
      />

      {/* Danger band beyond the programmed limit */}
      {limit < CURRENT_MAX && (
        <path
          d={arcPath(limit, CURRENT_MAX, R)}
          fill="none"
          stroke="var(--danger)"
          strokeOpacity="0.7"
          strokeWidth="4"
          strokeLinecap="butt"
        />
      )}
      {/* Nominal operating band up to the limit */}
      {active && (
        <path
          d={arcPath(0, Math.min(value, limit), R)}
          fill="none"
          stroke={needleColor}
          strokeWidth="4"
          strokeLinecap="round"
          style={{ transition: 'stroke 200ms linear' }}
        />
      )}

      {/* Minor ticks */}
      {minors.map((v) => {
        const a = valueToAngle(v)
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

      {/* Major ticks + labels */}
      {majors.map((v) => {
        const a = valueToAngle(v)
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

      {/* Limit marker */}
      {limit < CURRENT_MAX && (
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

      {/* Unit label */}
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

      {/* Needle */}
      <g
        style={{
          transform: `rotate(${needleRotation}deg)`,
          transformOrigin: `${CX}px ${CY}px`,
          transition: 'transform 420ms cubic-bezier(0.34, 1.56, 0.64, 1)',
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
          style={{ transition: 'stroke 200ms linear' }}
        />
        {/* counterweight */}
        <line x1={CX} y1={CY} x2={CX} y2={CY + 12} stroke={needleColor} strokeWidth="3" strokeLinecap="round" />
      </g>

      {/* Hub */}
      <circle cx={CX} cy={CY} r="7" fill="oklch(0.3 0.01 250)" stroke="oklch(0.5 0.008 250)" strokeWidth="1" />
      <circle cx={CX} cy={CY} r="2.5" fill={needleColor} />
    </svg>
  )
}
