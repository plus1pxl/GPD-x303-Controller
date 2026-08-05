import type { Channel, ChannelMode } from './types'

export interface DeviceState {
  connected: boolean
  demo?: boolean
  model: string
  identification?: string
  port?: string | null
  baudRate?: number
  channels: Record<
    string,
    {
      setVoltage: number
      setCurrent: number
      voltage: number
      current: number
      output: boolean
      mode?: ChannelMode
    }
  >
  output: boolean
  tracking: 'independent' | 'series' | 'parallel'
  beep: boolean
  error?: string
}

export interface ConnectionInfo {
  connected: boolean
  demo: boolean
  port: string | null
  baudRate: number
  error: string | null
  availablePorts: {
    path: string
    manufacturer?: string
    serialNumber?: string
  }[]
}

export interface DeviceInfo {
  model: string
  identification?: string
  port?: string | null
  baudRate?: number
  demo?: boolean
}

const API_BASE = ''

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(body.error || res.statusText || 'Request failed')
  }
  return body as T
}

export function deviceStateToChannels(state: DeviceState): Channel[] {
  return [1, 2, 3, 4].map((id) => {
    const ch = state.channels[String(id)] ?? {
      setVoltage: 0,
      setCurrent: 0,
      voltage: 0,
      current: 0,
      output: state.output,
      mode: 'CV' as ChannelMode,
    }
    return {
      id,
      label: `CH ${id}`,
      setVoltage: ch.setVoltage,
      setCurrent: ch.setCurrent,
      voltage: ch.voltage,
      current: ch.current,
      output: state.output,
      mode: ch.mode ?? 'CV',
    }
  })
}

export const api = {
  getStatus: () => apiFetch<DeviceState>('/api/status'),
  getConnection: () => apiFetch<ConnectionInfo>('/api/connection'),
  getDevice: () => apiFetch<DeviceInfo>('/api/device'),
  reconnect: () => apiFetch<DeviceState>('/api/reconnect', { method: 'POST' }),

  setVoltage: (channel: number, voltage: number) =>
    apiFetch<{ setVoltage: number; setCurrent?: number }>(`/api/channel/${channel}/voltage`, {
      method: 'POST',
      body: JSON.stringify({ voltage }),
    }),

  setCurrent: (channel: number, current: number) =>
    apiFetch<{ setCurrent: number }>(`/api/channel/${channel}/current`, {
      method: 'POST',
      body: JSON.stringify({ current }),
    }),

  setOutput: (enabled: boolean) =>
    apiFetch<{ output: boolean }>('/api/output', {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    }),

  setTracking: (mode: 'independent' | 'series' | 'parallel') =>
    apiFetch<{ tracking: string }>('/api/tracking', {
      method: 'POST',
      body: JSON.stringify({ mode }),
    }),

  setBeep: (enabled: boolean) =>
    apiFetch<{ beep: boolean }>('/api/beep', {
      method: 'POST',
      body: JSON.stringify({ enabled }),
    }),

  saveMemory: (slot: number) =>
    apiFetch<{ slot: number; saved: boolean }>('/api/memory/save', {
      method: 'POST',
      body: JSON.stringify({ slot }),
    }),

  recallMemory: (slot: number) =>
    apiFetch<{ slot: number; recalled: boolean }>('/api/memory/recall', {
      method: 'POST',
      body: JSON.stringify({ slot }),
    }),
}

export function createDeviceWebSocket(onMessage: (state: DeviceState) => void, onConnectionChange: (connected: boolean) => void) {
  let ws: WebSocket | null = null
  let closed = false
  let retryTimer: ReturnType<typeof setTimeout> | null = null

  const connect = () => {
    if (closed) return
    const protocol = typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss' : 'ws'
    const host = typeof window !== 'undefined' ? window.location.host : 'localhost:3000'
    ws = new WebSocket(`${protocol}://${host}/ws`)

    ws.onopen = () => onConnectionChange(true)

    ws.onmessage = (event) => {
      try {
        onMessage(JSON.parse(event.data) as DeviceState)
      } catch {
        // ignore malformed payloads
      }
    }

    ws.onclose = () => {
      onConnectionChange(false)
      if (!closed) {
        retryTimer = setTimeout(connect, 2000)
      }
    }

    ws.onerror = () => {
      ws?.close()
    }
  }

  connect()

  return () => {
    closed = true
    if (retryTimer) clearTimeout(retryTimer)
    ws?.close()
  }
}

export function isFrontendDemoMode() {
  return process.env.NEXT_PUBLIC_DEMO_MODE === '1' || process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
}
