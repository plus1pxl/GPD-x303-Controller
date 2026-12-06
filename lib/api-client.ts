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
    const rawChannels = state.channels ?? {}
    const ch = rawChannels[String(id)] || rawChannels[`ch${id}`] || rawChannels[id] || {
      setVoltage: 0,
      setCurrent: 0,
      voltage: 0,
      current: 0,
      mode: 'CV' as ChannelMode,
    }

    const current = Number(ch.current ?? 0)
    const setCurrent = Number(ch.setCurrent ?? 0)
    // CC if current equals set current (within 1mA tolerance), otherwise CV
    const mode = current <= setCurrent ? 'CV' : 'CC'

    return {
      id,
      label: `CH ${id}`,
      setVoltage: ch.setVoltage,
      setCurrent,
      voltage: ch.voltage,
      current,
      mode,
    }
  })
}

export const api = {
  getStatus: () => apiFetch<DeviceState>('/api/status'),
  getConnection: () => apiFetch<ConnectionInfo>('/api/connection'),
  getDevice: () => apiFetch<DeviceInfo>('/api/device'),
  reconnect: () => apiFetch<DeviceState>('/api/reconnect', { method: 'POST' }),
  getPorts: () => apiFetch<any[]>('/api/ports'),
  connectManual: (path: string, baudRate: number) =>
    apiFetch<DeviceState>('/api/connect', {
      method: 'POST',
      body: JSON.stringify({ path, baudRate }),
    }),
  disconnectManual: () => apiFetch<DeviceState>('/api/disconnect', { method: 'POST' }),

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
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const url = `${protocol}://${window.location.host}/ws`
    console.log('[WS] Connecting to:', url)
    ws = new WebSocket(url)
    ws.binaryType = 'arraybuffer'

    ws.onopen = () => {
      console.log('[WS] Connected')
      onConnectionChange(true)
    }

    ws.onerror = (err) => {
      console.error('[WS] Error event:', err)
      // Use optional chaining on ws properties if ws might be null/closed
      console.error('[WS] ws.url:', ws?.url)
      console.error('[WS] ws.readyState:', ws?.readyState)
      console.error('[WS] ws.bufferedAmount:', ws?.bufferedAmount)
      console.error('[WS] Full Error Details:', err)
      console.error('[WS] target:', err.target)
      console.error('[WS] type:', err.type)
      console.error('[WS] timeStamp:', err.timeStamp)
    }

    ws.onmessage = (event) => {
      try {
        const state = JSON.parse(event.data) as DeviceState
        console.log('[WS] Received state:', state.connected, state.channels)
        onMessage(state)
      } catch (err) {
        console.error('[WS] Parse error:', err)
      }
    }

    ws.onclose = () => {
      console.log('[WS] Closed')
      onConnectionChange(false)
      if (!closed) {
        console.log('[WS] Retrying connection in 2s...')
        retryTimer = setTimeout(connect, 2000)
      }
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
