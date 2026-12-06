import { CHANNEL_LIMITS } from './types'
import type { Channel, TelemetrySample } from './types'

export type TrackingMode = 'independent' | 'series' | 'parallel'

/** Series tracking stacks CH1 + CH2: 2 × 30 V. */
export const SERIES_VOLTAGE_MAX = 60
/** Parallel tracking sums CH1 + CH2 current: 2 × 3 A. */
export const PARALLEL_CURRENT_MAX = 6

export function combinedSample(
  channels: Channel[],
  tracking: TrackingMode,
): Pick<TelemetrySample, 'voltage' | 'current'> {
  const byId = new Map(channels.map((c) => [c.id, c]))
  const ordered = [1, 2, 3, 4].map((id) => byId.get(id))
  const voltage = ordered.map((c) => c?.voltage ?? 0)
  const current = ordered.map((c) => c?.current ?? 0)
  const ch1 = byId.get(1)
  const ch2 = byId.get(2)
  if (!ch1 || !ch2 || tracking === 'independent') return { voltage, current }

  if (tracking === 'series') {
    voltage[0] = ch1.voltage + ch2.voltage
    voltage[1] = 0
    current[1] = 0
    return { voltage, current }
  }

  current[0] = ch1.current + ch2.current
  current[1] = 0
  voltage[1] = 0
  return { voltage, current }
}

export interface ChannelView {
  channel: Channel
  disabled: boolean
  voltageMax: number
  currentMax: number
  maxCurrentAt: (voltage: number) => number
  envelope: string
  ammeterFullScale: number
}

export function viewChannel(channel: Channel, channels: Channel[], tracking: TrackingMode): ChannelView {
  const spec = CHANNEL_LIMITS[channel.id] ?? CHANNEL_LIMITS[1]
  const base: ChannelView = {
    channel,
    disabled: false,
    voltageMax: spec.voltageMax,
    currentMax: spec.currentMax,
    maxCurrentAt: spec.maxCurrentAt,
    envelope: spec.envelope,
    ammeterFullScale: spec.currentMax,
  }

  if (tracking === 'independent' || (channel.id !== 1 && channel.id !== 2)) return base

  if (channel.id === 2) {
    return {
      ...base,
      disabled: true,
      envelope: tracking === 'series' ? 'Series · follows CH1' : 'Parallel · follows CH1',
    }
  }

  const partner = channels.find((c) => c.id === 2)
  const combinedMode = channel.mode === 'CC' || partner?.mode === 'CC' ? 'CC' : 'CV'

  if (tracking === 'series') {
    return {
      ...base,
      channel: {
        ...channel,
        voltage: channel.voltage + (partner?.voltage ?? 0),
        setVoltage: channel.setVoltage * 2,
        mode: combinedMode,
      },
      voltageMax: SERIES_VOLTAGE_MAX,
      envelope: `SERIES · 0–${SERIES_VOLTAGE_MAX} V · 0–${spec.currentMax} A`,
    }
  }

  return {
    ...base,
    channel: {
      ...channel,
      current: channel.current + (partner?.current ?? 0),
      setCurrent: channel.setCurrent * 2,
      mode: combinedMode,
    },
    currentMax: PARALLEL_CURRENT_MAX,
    maxCurrentAt: () => PARALLEL_CURRENT_MAX,
    ammeterFullScale: PARALLEL_CURRENT_MAX,
    envelope: `PARALLEL · 0–${spec.voltageMax} V · 0–${PARALLEL_CURRENT_MAX} A`,
  }
}
