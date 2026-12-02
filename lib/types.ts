export type ChannelMode = 'CV' | 'CC'

export interface Channel {
  id: number
  label: string
  /** User-programmed target voltage (V) */
  setVoltage: number
  /** User-programmed current limit (A) */
  setCurrent: number
  /** Live measured voltage (V) */
  voltage: number
  /** Live measured current (A) */
  current: number
  output: boolean
  mode: ChannelMode
}

export interface TelemetrySample {
  t: number
  /** measured current per channel (A) */
  current: number[]
  /** measured voltage per channel (V) */
  voltage: number[]
}

export interface Preset {
  id: string
  name: string
  description: string
  /** User-created presets are editable; seeded factory presets are not deletable-by-mistake friendly but still editable */
  builtIn?: boolean
  channels: {
    setVoltage: number
    setCurrent: number
    output: boolean
    mode?: ChannelMode
  }[]
}

export interface HistoryEntry {
  id: string
  time: string
  channel: number | 'ALL'
  event: string
  detail: string
  level: 'info' | 'warn' | 'danger'
}

export const CURRENT_MAX = 3.2 // A — full-scale for the analog ammeter (CH1/CH2 max)
export const VOLTAGE_MAX = 32 // V — GPD-4303S CH1/CH2 rating

/**
 * Per-channel operating envelope. The GPD-4303S has two 0–30 V / 3 A tracking
 * channels plus two auxiliary channels. This model encodes the requested
 * envelopes, including CH3's voltage-dependent current derating.
 */
export interface ChannelLimits {
  voltageMax: number
  /** absolute current ceiling for the channel (used for gauge full scale reference) */
  currentMax: number
  /** the current limit permitted at a given programmed voltage */
  maxCurrentAt: (voltage: number) => number
  /** short human description of the envelope, shown in the UI */
  envelope: string
}

export const CHANNEL_LIMITS: Record<number, ChannelLimits> = {
  1: {
    voltageMax: 32,
    currentMax: 3.2,
    maxCurrentAt: () => 3.2,
    envelope: '0–32 V · 0–3.2 A',
  },
  2: {
    voltageMax: 32,
    currentMax: 3.2,
    maxCurrentAt: () => 3.2,
    envelope: '0–32 V · 0–3.2 A',
  },
  3: {
    voltageMax: 10,
    currentMax: 3,
    // 0–5 V allows up to 3 A; above 5 V (to 10 V) the channel derates to 1 A.
    maxCurrentAt: (v) => (v <= 5 ? 3 : 1),
    envelope: '0–5 V ≤ 3 A · 5–10 V ≤ 1 A',
  },
  4: {
    voltageMax: 5,
    currentMax: 3,
    maxCurrentAt: () => 3,
    envelope: '0–5 V · 0–3 A',
  },
}

/**
 * Clamp a voltage/current pair into a channel's legal envelope. Voltage is
 * clamped first, then the current limit is capped by the max allowed at that
 * voltage — this is what prevents invalid combinations (e.g. CH3 at 8 V / 3 A).
 */
export function clampChannelSettings(
  id: number,
  setVoltage: number,
  setCurrent: number,
): { setVoltage: number; setCurrent: number; currentCeiling: number } {
  const spec = CHANNEL_LIMITS[id] ?? CHANNEL_LIMITS[1]
  const v = Math.max(0, Math.min(setVoltage, spec.voltageMax))
  const currentCeiling = spec.maxCurrentAt(v)
  const i = Math.max(0, Math.min(setCurrent, currentCeiling))
  return {
    setVoltage: Number(v.toFixed(3)),
    setCurrent: Number(i.toFixed(3)),
    currentCeiling,
  }
}
