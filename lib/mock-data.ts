import type { Channel, Preset } from './types'

export const CHANNEL_ACCENT: Record<number, string> = {
  1: 'oklch(0.78 0.15 158)',
  2: 'oklch(0.7 0.13 230)',
  3: 'oklch(0.82 0.15 75)',
  4: 'oklch(0.72 0.16 300)',
}

// Every entry below sits inside its channel's legal envelope (see CHANNEL_LIMITS).
export const initialChannels: Channel[] = [
  { id: 1, label: 'CH 1', setVoltage: 5.0, setCurrent: 1.5, voltage: 0, current: 0, output: false, mode: 'CV' },
  { id: 2, label: 'CH 2', setVoltage: 12.0, setCurrent: 2.0, voltage: 0, current: 0, output: false, mode: 'CV' },
  { id: 3, label: 'CH 3', setVoltage: 3.3, setCurrent: 1.0, voltage: 0, current: 0, output: false, mode: 'CV' },
  { id: 4, label: 'CH 4', setVoltage: 5.0, setCurrent: 0.5, voltage: 0, current: 0, output: false, mode: 'CV' },
]

// Factory presets. All values sit inside each channel's legal envelope
// (CH3 derates to 1 A above 5 V; CH4 is capped at 5 V).
export const defaultPresets: Preset[] = [
  {
    id: 'p1',
    name: 'Logic Bench',
    description: '3.3V / 5V rails for MCU + peripherals',
    builtIn: true,
    channels: [
      { setVoltage: 5.0, setCurrent: 1.5, output: true, mode: 'CV' },
      { setVoltage: 3.3, setCurrent: 1.0, output: true, mode: 'CV' },
      { setVoltage: 1.8, setCurrent: 0.5, output: true, mode: 'CV' },
      { setVoltage: 5.0, setCurrent: 0.5, output: false, mode: 'CV' },
    ],
  },
  {
    id: 'p2',
    name: 'Motor Driver',
    description: '12V / 24V power stage with current headroom',
    builtIn: true,
    channels: [
      { setVoltage: 24.0, setCurrent: 3.0, output: true, mode: 'CC' },
      { setVoltage: 12.0, setCurrent: 2.0, output: true, mode: 'CV' },
      { setVoltage: 5.0, setCurrent: 1.0, output: true, mode: 'CV' },
      { setVoltage: 5.0, setCurrent: 0.5, output: false, mode: 'CV' },
    ],
  },
  {
    id: 'p3',
    name: 'Battery Charge',
    description: 'CC/CV profile for a single Li-ion cell string',
    builtIn: true,
    channels: [
      { setVoltage: 8.4, setCurrent: 1.0, output: true, mode: 'CC' },
      { setVoltage: 4.2, setCurrent: 0.5, output: true, mode: 'CV' },
      { setVoltage: 0.0, setCurrent: 0.0, output: false, mode: 'CV' },
      { setVoltage: 0.0, setCurrent: 0.0, output: false, mode: 'CV' },
    ],
  },
  {
    id: 'p4',
    name: 'All Off',
    description: 'Safe idle — every output disabled',
    builtIn: true,
    channels: [
      { setVoltage: 0.0, setCurrent: 0.0, output: false, mode: 'CV' },
      { setVoltage: 0.0, setCurrent: 0.0, output: false, mode: 'CV' },
      { setVoltage: 0.0, setCurrent: 0.0, output: false, mode: 'CV' },
      { setVoltage: 0.0, setCurrent: 0.0, output: false, mode: 'CV' },
    ],
  },
]
