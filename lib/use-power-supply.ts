'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  api,
  createDeviceWebSocket,
  deviceStateToChannels,
  isFrontendDemoMode,
  type DeviceState,
} from './api-client'
import { CURRENT_MAX, clampChannelSettings } from './types'
import type { Channel, HistoryEntry, Preset, TelemetrySample } from './types'
import { defaultPresets, initialChannels } from './mock-data'

const MAX_SAMPLES = 120
const PRESETS_KEY = 'gpd4303s.presets.v1'

function nowStamp() {
  return new Date().toLocaleTimeString('en-GB', { hour12: false })
}

function makeHistory(
  channel: number | 'ALL',
  event: string,
  detail: string,
  level: HistoryEntry['level'] = 'info',
): HistoryEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    time: nowStamp(),
    channel,
    event,
    detail,
    level,
  }
}

function uid(prefix = 'p') {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

function stepMeasurement(ch: Channel, masterOutputOn: boolean): Channel {
  if (!masterOutputOn) {
    return { ...ch, voltage: 0, current: 0 }
  }

  const nominalLoad = [0.85, 0.97, 0.35, 0.6][(ch.id - 1) % 4]

  if (ch.mode === 'CC') {
    const current = Math.min(ch.setCurrent, CURRENT_MAX)
    const voltage = ch.setVoltage * (0.9 + Math.random() * 0.05)
    return {
      ...ch,
      current: Number(current.toFixed(3)),
      voltage: Number(voltage.toFixed(3)),
    }
  }

  const target = ch.setCurrent * nominalLoad
  const jitter = (Math.random() - 0.5) * 0.06
  let current = ch.current + (target - ch.current) * 0.25 + jitter
  current = Math.max(0, Math.min(current, ch.setCurrent, CURRENT_MAX))

  return {
    ...ch,
    current: Number(current.toFixed(3)),
    voltage: Number(ch.setVoltage.toFixed(3)),
  }
}

function normalizePreset(preset: Preset): Preset {
  return {
    ...preset,
    channels: preset.channels.map((c, i) => {
      const { setVoltage, setCurrent } = clampChannelSettings(i + 1, c.setVoltage, c.setCurrent)
      return { setVoltage, setCurrent, output: c.output, mode: c.mode ?? 'CV' }
    }),
  }
}

function applyDeviceState(state: DeviceState, prev: Channel[]): Channel[] {
  return deviceStateToChannels(state).map((ch) => {
    const existing = prev.find((c) => c.id === ch.id)
    return {
      ...ch,
      // Preserve label; CH3/CH4 have no mode from hardware
      mode: ch.id <= 2 ? (ch.mode ?? existing?.mode ?? 'CV') : (existing?.mode ?? 'CV'),
    }
  })
}

export function usePowerSupply() {
  const useLocalDemo = isFrontendDemoMode()
  const [channels, setChannels] = useState<Channel[]>(initialChannels)
  const [telemetry, setTelemetry] = useState<TelemetrySample[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([
    makeHistory('ALL', 'Session started', useLocalDemo ? 'Demo mode — no hardware bridge' : 'Connecting to GPD-4303S…', 'info'),
  ])
  const [connected, setConnected] = useState(false)
  const [wsConnected, setWsConnected] = useState(false)
  const [masterOutput, setMasterOutputState] = useState(false)
  const [tracking, setTracking] = useState<'independent' | 'series' | 'parallel'>('independent')
  const [beep, setBeep] = useState(false)
  const [presets, setPresets] = useState<Preset[]>(defaultPresets)
  const channelsRef = useRef(channels)
  channelsRef.current = channels

  const log = useCallback((entry: HistoryEntry) => {
    setHistory((h) => [entry, ...h].slice(0, 60))
  }, [])

  const handleApiError = useCallback(
    (err: unknown, context: string) => {
      const message = err instanceof Error ? err.message : String(err)
      log(makeHistory('ALL', context, message, 'warn'))
    },
    [log],
  )

  // Hydrate persisted presets.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(PRESETS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as Preset[]
        if (Array.isArray(parsed) && parsed.length > 0) {
          setPresets(parsed.map(normalizePreset))
        }
      }
    } catch {
      // ignore corrupt storage
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(PRESETS_KEY, JSON.stringify(presets))
    } catch {
      // non-fatal
    }
  }, [presets])

  // WebSocket + hardware bridge (skipped in pure frontend demo mode).
  useEffect(() => {
    console.log('[usePowerSupply] useLocalDemo:', useLocalDemo, 'env:', process.env.NEXT_PUBLIC_DEMO_MODE)
    if (useLocalDemo) return

    api.getStatus()
      .then((state) => {
        setConnected(state.connected)
        setTracking(state.tracking)
        setBeep(state.beep)
        setChannels((prev) => applyDeviceState(state, prev))
      })
      .catch((err) => handleApiError(err, 'Backend unreachable'))

    const dispose = createDeviceWebSocket(
      (state) => {
        console.log('[usePowerSupply WS callback] State received:', state)
        setConnected(state.connected)
        setTracking(state.tracking)
        setBeep(state.beep)
        setChannels((prev) => {
          const next = applyDeviceState(state, prev)
          console.log('[usePowerSupply WS callback] Channels updated:', next)
          return next
        })
        setTelemetry((t) => {
          const next = applyDeviceState(state, channelsRef.current)
          const sample: TelemetrySample = {
            t: Date.now(),
            current: next.map((c) => c.current),
            voltage: next.map((c) => c.voltage),
          }
          return [...t, sample].slice(-MAX_SAMPLES)
        })
      },
      setWsConnected,
    )

    return dispose
  }, [useLocalDemo, handleApiError])

  // Local demo telemetry loop.
useEffect(() => {
    if (!useLocalDemo || !connected) return
    const timer = setInterval(() => {
      setChannels((prev) => {
        const next = prev.map((ch) => stepMeasurement(ch, masterOutput))
        setTelemetry((t) => {
          const sample: TelemetrySample = {
            t: Date.now(),
            current: next.map((c) => c.current),
            voltage: next.map((c) => c.voltage),
          }
          return [...t, sample].slice(-MAX_SAMPLES)
        })
        return next
      })
    }, 500)
    return () => clearInterval(timer)
  }, [useLocalDemo, connected, masterOutput])

  // Initial connection status for local demo.
  useEffect(() => {
    console.log('[usePowerSupply] Initial check - useLocalDemo:', useLocalDemo, 'env.NEXT_PUBLIC_DEMO_MODE:', process.env.NEXT_PUBLIC_DEMO_MODE)
    if (useLocalDemo) {
      console.log('[usePowerSupply] Setting connected=true for demo mode')
      setConnected(true)
    }
  }, [useLocalDemo])

  const setChannel = useCallback(
    async (id: number, patch: Partial<Pick<Channel, 'setVoltage' | 'setCurrent'>>) => {
      const c = channelsRef.current.find((ch) => ch.id === id)
      if (!c) return

      const requestedV = patch.setVoltage ?? c.setVoltage
      const requestedI = patch.setCurrent ?? c.setCurrent
      const { setVoltage, setCurrent, currentCeiling } = clampChannelSettings(id, requestedV, requestedI)

      if (useLocalDemo) {
        setChannels((prev) =>
          prev.map((ch) => (ch.id === id ? { ...ch, setVoltage, setCurrent } : ch)),
        )
      } else {
        try {
          if (patch.setVoltage !== undefined) {
            const result = await api.setVoltage(id, setVoltage)
            if (result.setCurrent !== undefined && result.setCurrent < c.setCurrent - 0.001) {
              log(
                makeHistory(
                  id,
                  'Current limit derated',
                  `Capped to ${result.setCurrent.toFixed(3)} A at ${setVoltage.toFixed(3)} V`,
                  'warn',
                ),
              )
            }
          }
          if (patch.setCurrent !== undefined) {
            await api.setCurrent(id, setCurrent)
          }
        } catch (err) {
          handleApiError(err, 'Set channel failed')
          return
        }
      }

      if (patch.setVoltage !== undefined) {
        log(makeHistory(id, 'Set voltage', `${setVoltage.toFixed(3)} V`))
      }
      if (patch.setCurrent !== undefined) {
        const rejected = requestedI > currentCeiling + 0.001
        log(
          makeHistory(
            id,
            'Set current limit',
            rejected
              ? `${setCurrent.toFixed(3)} A (max ${currentCeiling.toFixed(3)} A at ${setVoltage.toFixed(3)} V)`
              : `${setCurrent.toFixed(3)} A`,
            rejected ? 'warn' : 'info',
          ),
        )
      }
    },
    [useLocalDemo, log, handleApiError],
  )
  
  
  const setMasterOutput = useCallback(
    async (enabled: boolean) => {
      // Optimistically update local state immediately for instant UI feedback
      setMasterOutputState(enabled)
      setChannels((prev) =>
        prev.map((c) => ({
          ...c,
          output: enabled,
        }))
      )

      if (!useLocalDemo) {
        try {
          await api.setOutput(enabled)
        } catch (err) {
          handleApiError(err, 'Output control failed')
          // Revert local state on error
          setMasterOutputState(!enabled)
          setChannels((prev) =>
            prev.map((c) => ({
              ...c,
              output: !enabled,
            }))
          )
          return
        }
      }
      
      log(
        makeHistory(
          'ALL',
          enabled ? 'Output enabled' : 'Output disabled',
          `Master output ${enabled ? 'ON' : 'OFF'}`,
          enabled ? 'info' : 'warn',
        ),
      )
    },
    [useLocalDemo, log, handleApiError],
  )

  const toggleOutput = useCallback(() => {
    void setMasterOutput(!masterOutput)
  }, [masterOutput, setMasterOutput])

  const emergencyOff = useCallback(() => {
    void setMasterOutput(false)
    log(makeHistory('ALL', 'EMERGENCY OFF', 'All outputs disabled by operator', 'danger'))
  }, [setMasterOutput, log])

  const applyPreset = useCallback(
    async (preset: Preset) => {
      const safe = normalizePreset(preset)

      if (useLocalDemo) {
        setChannels((prev) =>
          prev.map((c, i) => {
            const p = safe.channels[i]
            if (!p) return c
            return {
              ...c,
              setVoltage: p.setVoltage,
              setCurrent: p.setCurrent,
              // Presets do not auto-enable output on hardware; keep local output state too.
              output: c.output,
              mode: p.mode ?? c.mode,
            }
          }),
        )
      } else {
        try {
          for (let i = 0; i < 4; i++) {
            const p = safe.channels[i]
            if (!p) continue
            const ch = i + 1
            await api.setVoltage(ch, p.setVoltage)
            await api.setCurrent(ch, p.setCurrent)
          }
        } catch (err) {
          handleApiError(err, 'Preset load failed')
          return
        }
      }

      log(makeHistory('ALL', 'Preset loaded', `${preset.name} (setpoints only)`, 'info'))
    },
    [useLocalDemo, log, handleApiError],
  )

  const savePreset = useCallback(
    (name: string, description = 'Saved from current settings') => {
      const snapshot: Preset = {
        id: uid(),
        name: name.trim() || 'Untitled Preset',
        description,
        builtIn: false,
        channels: channelsRef.current.map((c) => ({
          setVoltage: c.setVoltage,
          setCurrent: c.setCurrent,
          output: c.output,
          mode: c.mode,
        })),
      }
      setPresets((prev) => [snapshot, ...prev])
      log(makeHistory('ALL', 'Preset saved', snapshot.name, 'info'))
    },
    [log],
  )

  const updatePreset = useCallback(
    (id: string) => {
      setPresets((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                channels: channelsRef.current.map((c) => ({
                  setVoltage: c.setVoltage,
                  setCurrent: c.setCurrent,
                  output: c.output,
                  mode: c.mode,
                })),
              }
            : p,
        ),
      )
      const name = presets.find((p) => p.id === id)?.name ?? id
      log(makeHistory('ALL', 'Preset updated', name, 'info'))
    },
    [log, presets],
  )

  const renamePreset = useCallback(
    (id: string, name: string, description?: string) => {
      setPresets((prev) =>
        prev.map((p) =>
          p.id === id
            ? { ...p, name: name.trim() || p.name, description: description ?? p.description }
            : p,
        ),
      )
      log(makeHistory('ALL', 'Preset renamed', name, 'info'))
    },
    [log],
  )

  const duplicatePreset = useCallback(
    (id: string) => {
      setPresets((prev) => {
        const src = prev.find((p) => p.id === id)
        if (!src) return prev
        const copy: Preset = {
          ...src,
          id: uid(),
          name: `${src.name} Copy`,
          builtIn: false,
          channels: src.channels.map((c) => ({ ...c })),
        }
        const idx = prev.findIndex((p) => p.id === id)
        const next = [...prev]
        next.splice(idx + 1, 0, copy)
        return next
      })
      log(makeHistory('ALL', 'Preset duplicated', id, 'info'))
    },
    [log],
  )

  const deletePreset = useCallback(
    (id: string) => {
      setPresets((prev) => {
        const name = prev.find((p) => p.id === id)?.name ?? id
        log(makeHistory('ALL', 'Preset deleted', name, 'warn'))
        return prev.filter((p) => p.id !== id)
      })
    },
    [log],
  )

  const reconnect = useCallback(async () => {
    if (useLocalDemo) {
      setConnected(true)
      log(makeHistory('ALL', 'Link restored', 'Demo mode active', 'info'))
      return
    }
    try {
      await api.reconnect()
      log(makeHistory('ALL', 'Link restored', 'Reconnected to instrument', 'info'))
    } catch (err) {
      handleApiError(err, 'Reconnect failed')
    }
  }, [useLocalDemo, log, handleApiError])

  const connectManual = useCallback(async (path: string, baudRate: number) => {
    if (useLocalDemo) {
      log(makeHistory('ALL', 'Connection failed', 'Manual connect not available in demo mode', 'danger'))
      throw new Error('Manual connect not available in demo mode')
    }
    try {
      log(makeHistory('ALL', 'Manual connect', `Connecting to ${path} @ ${baudRate} bps`, 'info'))
      const state = await api.connectManual(path, baudRate)
      setConnected(state.connected)
      log(makeHistory('ALL', 'Connected', `Successfully connected to ${path}`, 'info'))
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      handleApiError(err, 'Connection failed')
      throw err
    }
  }, [useLocalDemo, log, handleApiError])

  const disconnectManual = useCallback(async () => {
    if (useLocalDemo) {
      log(makeHistory('ALL', 'Disconnected', 'Demo mode - no hardware', 'info'))
      setConnected(false)
      return
    }
    try {
      const state = await api.disconnectManual()
      setConnected(state.connected)
      log(makeHistory('ALL', 'Disconnected', 'Manual disconnect from port', 'info'))
    } catch (err) {
      handleApiError(err, 'Disconnect failed')
      throw err
    }
  }, [useLocalDemo, log, handleApiError])

  const setTrackingMode = useCallback(
    async (mode: 'independent' | 'series' | 'parallel') => {
      if (useLocalDemo) {
        setTracking(mode)
      } else {
        try {
          await api.setTracking(mode)
        } catch (err) {
          handleApiError(err, 'Tracking change failed')
          return
        }
      }
      log(makeHistory('ALL', 'Tracking changed', mode, 'info'))
    },
    [useLocalDemo, log, handleApiError],
  )

  const setBeepEnabled = useCallback(
    async (enabled: boolean) => {
      if (useLocalDemo) {
        setBeep(enabled)
      } else {
        try {
          await api.setBeep(enabled)
        } catch (err) {
          handleApiError(err, 'Beep change failed')
          return
        }
      }
      log(makeHistory('ALL', 'Beep', enabled ? 'ON' : 'OFF', 'info'))
    },
    [useLocalDemo, log, handleApiError],
  )

  const totalPower = channels.reduce((sum, c) => sum + (masterOutput ? c.voltage * c.current : 0), 0)

  return {
    channels,
    telemetry,
    history,
    connected,
    wsConnected,
    tracking,
    beep,
    presets,
    totalPower,
    masterOutput,
    useLocalDemo,
    setChannel,
    toggleOutput,
    setMasterOutput,
    emergencyOff,
    applyPreset,
    savePreset,
    updatePreset,
    renamePreset,
    duplicatePreset,
    deletePreset,
    reconnect,
    connectManual,
    disconnectManual,
    setTrackingMode,
    setBeepEnabled,
  }
}

export type PowerSupplyController = ReturnType<typeof usePowerSupply>
