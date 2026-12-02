const http = require('http')
const path = require('path')
require('dotenv').config()
const express = require('express')
const { WebSocketServer } = require('ws')
const next = require('next')
const { GPD4303S } = require('./gpd4303s')
const {
  parseChannel,
  clampChannelSettings,
  validateVoltage,
  validateCurrent,
  validateTracking,
  validateMemorySlot,
} = require('./validation')

const dev = process.env.NODE_ENV !== 'production'
const hostname = process.env.HOST || '0.0.0.0'
const port = parseInt(process.env.PORT || '3000', 10)
const demoMode = process.env.DEMO_MODE === '1' || process.env.DEMO_MODE === 'true'
const pollIntervalMs = parseInt(process.env.POLL_INTERVAL_MS || '500', 10)
// Quiet time after the last +/- press before a setpoint command is sent to the device
const setpointDebounceMs = parseInt(process.env.SETPOINT_DEBOUNCE_MS || '400', 10)

const appDir = path.join(__dirname, '..')
const nextApp = next({ dev, dir: appDir })
const handle = nextApp.getRequestHandler()

const driver = new GPD4303S({
  path: process.env.SERIAL_PORT || null,
  baudRate: process.env.SERIAL_BAUD ? parseInt(process.env.SERIAL_BAUD, 10) : 9600,
  debug: process.env.SERIAL_DEBUG === '1',
})

/** @type {import('./gpd4303s').GPD4303S extends { readFullState(): infer R } ? R : never} */
let deviceState = createDemoState(false)
let pollTimer = null
let pollingActive = false
let setpointsInFlight = 0 // device commands currently being sent
let connectError = null

// Debounce timers for each channel (per-user interaction rate)
const debounceTimers = {}
debounceTimers.voltage = {}
debounceTimers.current = {}

/** Debounce a setpoint update for optimal performance. */
function debounceSetpoint(channel, type, callback, delay = 100) {
  const key = `${type}-${channel}`

  // Clear existing timer
  if (debounceTimers[type]?.[channel]) {
    clearTimeout(debounceTimers[type][channel])
  }

  // Set new timer
  debounceTimers[type][channel] = setTimeout(async () => {
    delete debounceTimers[type]?.[channel]
    await callback()
  }, delay)
}

function createDemoState(connected = true) {
  return {
    connected,
    demo: true,
    model: 'GPD-4303S',
    identification: 'GW Instek,GPD-4303S,DEMO,000000',
    port: null,
    baudRate: 9600,
    channels: {
      '1': { setVoltage: 5.0, setCurrent: 1.5, voltage: 0, current: 0, output: false, mode: 'CV' },
      '2': { setVoltage: 12.0, setCurrent: 2.0, voltage: 0, current: 0, output: false, mode: 'CV' },
      '3': { setVoltage: 3.3, setCurrent: 1.0, voltage: 0, current: 0, output: false },
      '4': { setVoltage: 5.0, setCurrent: 0.5, voltage: 0, current: 0, output: false },
    },
    output: false,
    tracking: 'independent',
    beep: false,
  }
}

function mergeState(partial) {
  deviceState = {
    ...deviceState,
    ...partial,
    channels: {
      ...deviceState.channels,
      ...(partial.channels
        ? Object.fromEntries(
            Object.entries(partial.channels).map(([k, v]) => [
              k,
              { ...deviceState.channels[k], ...v },
            ]),
          )
        : {}),
    },
  }
  return deviceState
}

function broadcast(wss, payload) {
  const data = JSON.stringify(payload)
  const clientCount = wss.clients.size
  console.log(`[BROADCAST] Sending to ${clientCount} clients:`, {
    connected: payload.connected,
    demo: payload.demo,
    channelCount: Object.keys(payload.channels || {}).length,
    channels: payload.channels,
  })
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      console.log('[WS] Sending packet to client')
      client.send(data)
    }
  }
}

async function handleDriverError(err, res) {
  const message = err?.message || 'Unknown error'
  if (message.includes('timeout') || message.includes('disconnected')) {
    deviceState = { ...deviceState, connected: false }
  }
  try {
    if (driver.isConnected()) await driver.getError()
  } catch {
    // ignore
  }
  if (res) {
    res.status(400).json({ error: message })
  }
  return message
}

function simulateDemoTelemetry(state) {
  if (!state.output) {
    return Object.fromEntries(
      Object.entries(state.channels).map(([k, ch]) => [k, { ...ch, voltage: 0, current: 0, output: false }]),
    )
  }
  return Object.fromEntries(
    Object.entries(state.channels).map(([k, ch]) => {
      const load = [0.85, 0.97, 0.35, 0.6][Number(k) - 1] ?? 0.5
      const mode = ch.mode ?? 'CV'
      if (mode === 'CC') {
        return {
          ...ch,
          output: true,
          current: ch.setCurrent,
          voltage: Number((ch.setVoltage * 0.92).toFixed(3)),
        }
      }
      const current = Math.min(ch.setCurrent, ch.setCurrent * load + (Math.random() - 0.5) * 0.02)
      return {
        ...ch,
        output: true,
        voltage: ch.setVoltage,
        current: Number(Math.max(0, current).toFixed(3)),
      }
    }),
  )
}

/** Setpoints are only polled once, so after a failed command re-read them to undo the optimistic UI value. */
async function resyncSetpoints() {
  try {
    if (driver.isConnected()) mergeState({ channels: await driver.pollSetpoints() })
  } catch (err) {
    console.warn('[API] Could not resync setpoints:', err.message)
  }
}

function hasPendingSetpoints() {
  return (
    setpointsInFlight > 0 ||
    Object.keys(debounceTimers.voltage).length > 0 ||
    Object.keys(debounceTimers.current).length > 0
  )
}

/** (Re)start the countdown to the next poll. Called after every setpoint command too,
 *  so the next poll always happens a full poll interval after the last command. */
function schedulePoll(wss, delay = pollIntervalMs) {
  if (!pollingActive) return
  if (pollTimer) clearTimeout(pollTimer)
  pollTimer = setTimeout(() => runPoll(wss), delay)
}

async function runPoll(wss) {
  pollTimer = null
  try {
    if (demoMode) {
      mergeState({ channels: simulateDemoTelemetry(deviceState) })
      broadcast(wss, deviceState)
      return
    }
    // Don't poll while the user is still adjusting or a command is on the wire
    if (!driver.isConnected() || hasPendingSetpoints()) return

    console.log('[POLL] Calling driver.pollMeasurements()')
    // Measurements only: setpoints were read once on connect and are kept locally
    const measurements = await driver.pollMeasurements()
    mergeState(measurements)
    broadcast(wss, deviceState)
    console.log('[POLL] State broadcast complete')
  } catch (err) {
    connectError = err.message
    mergeState({ connected: false, error: err.message })
    broadcast(wss, deviceState)
  } finally {
    // A setpoint command may already have scheduled a later poll; don't override it
    if (!pollTimer) schedulePoll(wss)
  }
}

function startPolling(wss) {
  pollingActive = true
  console.log(`[APP] Starting polling every ${pollIntervalMs}ms`)
  schedulePoll(wss)
}

async function initializeDevice(wss) {
  if (demoMode) {
    deviceState = createDemoState(true)
    connectError = null
    broadcast(wss, deviceState)
    return
  }

  console.log('[INIT] Attempting connection...')
  try {
    const result = await driver.autoConnect(process.env.SERIAL_PORT || undefined)
    console.log('[INIT] Connected successfully:', result)
    const full = await driver.readFullState()
    console.log('[INIT] Read full state:', full)
    deviceState = {
      ...full,
      connected: true,
      demo: false,
      port: result.path,
      baudRate: result.baudRate,
      identification: result.identification,
    }
    connectError = null
    broadcast(wss, deviceState)
  } catch (err) {
    console.error('[INIT] Connection failed, switching to demo mode:', err.message)
    console.log('[INIT] Fallback to demo mode for UI testing')
    connectError = err.message
    deviceState = createDemoState(true)
    deviceState.error = `Serial error: ${err.message}. Running in demo mode.`
    broadcast(wss, deviceState)
  }
}

function buildApiRouter(wss) {
  const api = express.Router()

  api.use((req, _res, next) => {
    console.log(`[API] ${req.method} ${req.originalUrl}`)
    next()
  })

  api.get('/status', (_req, res) => {
    res.json(deviceState)
  })

  api.get('/connection', async (_req, res) => {
    const ports = demoMode ? [] : await driver.listPorts().catch(() => [])
    res.json({
      connected: deviceState.connected,
      demo: demoMode,
      port: deviceState.port ?? process.env.SERIAL_PORT ?? null,
      baudRate: deviceState.baudRate ?? parseInt(process.env.SERIAL_BAUD || '9600', 10),
      error: connectError,
      availablePorts: ports.map((p) => ({
        path: p.path,
        manufacturer: p.manufacturer,
        serialNumber: p.serialNumber,
        vendorId: p.vendorId,
        productId: p.productId,
      })),
    })
  })

  api.get('/device', (_req, res) => {
    res.json({
      model: deviceState.model,
      identification: deviceState.identification,
      port: deviceState.port,
      baudRate: deviceState.baudRate,
      demo: demoMode,
    })
  })

  api.post('/reconnect', async (_req, res) => {
    if (demoMode) {
      deviceState = createDemoState(true)
      return res.json(deviceState)
    }
    try {
      await driver.disconnect()
      await initializeDevice(wss)
      res.json(deviceState)
    } catch (err) {
      await handleDriverError(err, res)
    }
  })

  api.get('/ports', async (_req, res) => {
    try {
      console.log('[API/PORTS] Request received, demoMode:', demoMode)
      if (demoMode) {
        console.log('[API/PORTS] Returning empty ports (demo mode)')
        return res.json([])
      }
      console.log('[API/PORTS] Calling driver.listPorts()...')
      const ports = await driver.listPorts()
      console.log('[API/PORTS] Ports from driver:', ports)
      res.json(ports.map((p) => ({
        path: p.path,
        manufacturer: p.manufacturer,
        serialNumber: p.serialNumber,
        vendorId: p.vendorId,
        productId: p.productId,
      })))
    } catch (err) {
      console.error('[API/PORTS] Error:', err)
      res.status(500).json({ error: err.message })
    }
  })

  api.post('/connect', async (req, res) => {
    if (demoMode) {
      return res.status(400).json({ error: 'Cannot connect in demo mode' })
    }
    try {
      const { path, baudRate } = req.body
      if (!path) {
        return res.status(400).json({ error: 'Port path required' })
      }

      // Disconnect current connection
      if (driver.isConnected()) {
        await driver.disconnect()
      }

      console.log(`[MANUAL-CONNECT] Connecting to ${path} @ ${baudRate}`)
      const result = await driver.autoConnect(path, baudRate)
      deviceState = {
        ...await driver.readFullState(),
        connected: true,
        demo: false,
        port: result.path,
        baudRate: result.baudRate,
        identification: result.identification,
      }
      connectError = null
      broadcast(wss, deviceState)

      console.log('[MANUAL-CONNECT] Successfully connected')
      res.json(deviceState)
    } catch (err) {
      console.error('[MANUAL-CONNECT] Connection failed:', err.message)
      await handleDriverError(err, res)
    }
  })

  api.post('/disconnect', async (_req, res) => {
    if (demoMode) {
      return res.json(createDemoState(false))
    }
    try {
      console.log('[MANUAL-DISCONNECT] Disconnecting...')
      await driver.disconnect()
      deviceState = createDemoState(false)
      connectError = null
      broadcast(wss, deviceState)
      console.log('[MANUAL-DISCONNECT] Disconnected')
      res.json(deviceState)
    } catch (err) {
      res.status(500).json({ error: err.message })
    }
  })

  api.get('/channel/:channel', (req, res) => {
    try {
      const ch = String(parseChannel(req.params.channel))
      const channel = deviceState.channels[ch]
      if (!channel) return res.status(404).json({ error: 'Channel not found' })
      res.json({ channel: Number(ch), ...channel })
    } catch (err) {
      res.status(400).json({ error: err.message })
    }
  })

  api.post('/channel/:channel/voltage', async (req, res) => {
    try {
      const ch = parseChannel(req.params.channel)
      const key = String(ch)
      const { voltage } = req.body ?? {}
      console.log(`[API] Setting voltage on CH${ch}: ${voltage}`)
      if (demoMode) {
        const current = deviceState.channels[key].setCurrent
        const { setVoltage, setCurrent } = clampChannelSettings(ch, voltage, current)
        mergeState({
          channels: { [key]: { setVoltage, setCurrent } },
        })
        broadcast(wss, deviceState)
        console.log(`[API] Demo mode - applied voltage ${setVoltage}`)
        return res.json({ setVoltage, setCurrent })
      }

      // Optimistic UI update right away
      const { setVoltage, setCurrent } = clampChannelSettings(ch, voltage, deviceState.channels[key].setCurrent)
      deviceState.channels[key] = { ...deviceState.channels[key], setVoltage, setCurrent }
      broadcast(wss, deviceState)
      console.log(`[API] Optimistic UI update for CH${ch} voltage: ${setVoltage}`)

      // Debounced device command: each press restarts the timer, only the last value is sent
      debounceSetpoint(ch, 'voltage', async () => {
        setpointsInFlight++
        try {
          console.log(`[API] Sending VSET command for CH${ch}: ${voltage}`)
          const result = await driver.setVoltageSafe(ch, voltage, deviceState.channels[key].setCurrent)
          mergeState({
            channels: { [key]: { setVoltage: result.setVoltage, setCurrent: result.setCurrent } },
          })
          broadcast(wss, deviceState)
          console.log(`[API] Confirmed: CH${ch} voltage is now ${result.setVoltage}`)
        } catch (err) {
          console.error(`[API] Device command failed for CH${ch}:`, err.message)
          await handleDriverError(err)
          await resyncSetpoints()
          broadcast(wss, deviceState)
        } finally {
          setpointsInFlight--
          schedulePoll(wss) // next poll = this command + one poll interval
        }
      }, setpointDebounceMs)

      res.json({ setVoltage, setCurrent })
    } catch (err) {
      console.error(`[API] Error setting voltage:`, err.message)
      await handleDriverError(err, res)
    }
  })

  api.post('/channel/:channel/current', async (req, res) => {
    try {
      const ch = parseChannel(req.params.channel)
      const key = String(ch)
      const { current } = req.body ?? {}
      const voltageContext = deviceState.channels[key].setVoltage

      if (demoMode) {
        const i = validateCurrent(ch, current, voltageContext)
        mergeState({ channels: { [key]: { setCurrent: i } } })
        broadcast(wss, deviceState)
        return res.json({ setCurrent: i })
      }

      // Optimistic update first. clampChannelSettings takes (channel, voltage, current).
      const { setCurrent } = clampChannelSettings(ch, voltageContext, current)
      deviceState.channels[key] = { ...deviceState.channels[key], setCurrent }
      broadcast(wss, deviceState)
      console.log(`[API] Optimistic UI update for CH${ch} current: ${setCurrent}`)

      // Debounced device command: only the last value is sent
      debounceSetpoint(ch, 'current', async () => {
        setpointsInFlight++
        try {
          const vCtx = deviceState.channels[key].setVoltage
          const { setCurrent: clampedCurrent } = clampChannelSettings(ch, vCtx, current)
          console.log(`[API] Sending ISET command for CH${ch}: ${clampedCurrent}`)
          const confirmedCurrent = await driver.setCurrent(ch, clampedCurrent, vCtx)
          mergeState({ channels: { [key]: { setCurrent: confirmedCurrent } } })
          broadcast(wss, deviceState)
        } catch (err) {
          console.error(`[API] Device command failed for CH${ch}:`, err.message)
          await handleDriverError(err)
          await resyncSetpoints()
          broadcast(wss, deviceState)
        } finally {
          setpointsInFlight--
          schedulePoll(wss)
        }
      }, setpointDebounceMs)

      res.json({ setCurrent })
    } catch (err) {
      await handleDriverError(err, res)
    }
  })

  api.post('/output', async (req, res) => {
    try {
      const enabled = Boolean(req.body?.enabled)
      if (demoMode) {
        mergeState({
          output: enabled,
          channels: Object.fromEntries(
            ['1', '2', '3', '4'].map((k) => [k, { output: enabled }]),
          ),
        })
        broadcast(wss, deviceState)
        return res.json({ output: enabled })
      }

      await driver.setOutput(enabled)
      mergeState({
        output: enabled,
        channels: Object.fromEntries(
          ['1', '2', '3', '4'].map((k) => [k, { output: enabled }]),
        ),
      })
      broadcast(wss, deviceState)
      res.json({ output: enabled })
    } catch (err) {
      await handleDriverError(err, res)
    }
  })

  api.post('/tracking', async (req, res) => {
    try {
      const mode = validateTracking(req.body?.mode)
      if (demoMode) {
        mergeState({ tracking: mode })
        broadcast(wss, deviceState)
        return res.json({ tracking: mode })
      }
      await driver.setTracking(mode)
      mergeState({ tracking: mode })
      broadcast(wss, deviceState)
      res.json({ tracking: mode })
    } catch (err) {
      await handleDriverError(err, res)
    }
  })

  api.post('/beep', async (req, res) => {
    try {
      const enabled = Boolean(req.body?.enabled)
      if (demoMode) {
        mergeState({ beep: enabled })
        broadcast(wss, deviceState)
        return res.json({ beep: enabled })
      }
      await driver.setBeep(enabled)
      mergeState({ beep: enabled })
      broadcast(wss, deviceState)
      res.json({ beep: enabled })
    } catch (err) {
      await handleDriverError(err, res)
    }
  })

  api.post('/memory/save', async (req, res) => {
    try {
      const slot = validateMemorySlot(req.body?.slot)
      if (demoMode) return res.json({ slot, saved: true })
      await driver.saveMemory(slot)
      res.json({ slot, saved: true })
    } catch (err) {
      await handleDriverError(err, res)
    }
  })

  api.post('/memory/recall', async (req, res) => {
    try {
      const slot = validateMemorySlot(req.body?.slot)
      if (demoMode) return res.json({ slot, recalled: true })
      await driver.recallMemory(slot)
      const full = await driver.readFullState()
      deviceState = { ...deviceState, ...full, connected: true }
      broadcast(wss, deviceState)
      res.json({ slot, recalled: true, state: deviceState })
    } catch (err) {
      await handleDriverError(err, res)
    }
  })

  return api
}

nextApp.prepare().then(() => {
  const expressApp = express()
  expressApp.use(express.json())

  const server = http.createServer(expressApp)

  // noServer: the HTTP server must see each upgrade exactly once.
  // Passing `server` makes `ws` attach its own listener, and a second
  // listener then calls handleUpgrade again and drops the socket.
  const wss = new WebSocketServer({ noServer: true })
  const nextUpgrade = nextApp.getUpgradeHandler()

  server.on('upgrade', (request, socket, head) => {
    let pathname = '/'
    try {
      pathname = new URL(request.url || '/', `http://${request.headers.host}`).pathname
    } catch {
      socket.destroy()
      return
    }

    if (pathname === '/ws') {
      console.log('[WS] Upgrade request received')
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request)
      })
      return
    }

    nextUpgrade(request, socket, head)
  })

  expressApp.use('/api', buildApiRouter(wss))

  // Forward remaining requests to Next.js
  expressApp.all('*', (req, res) => {
    console.log('[NEXT] Forwarding to Next.js:', req.url)
    handle(req, res)
  })


  wss.on('connection', (ws) => {
    ws.send(JSON.stringify(deviceState))
    console.log('[WS] Client connected', 'clients:', wss.clients.size)
  })

  server.listen(port, hostname, async () => {
    console.log(`> GPD-4303S interface ready on http://${hostname === '0.0.0.0' ? 'localhost' : hostname}:${port}`)
    if (demoMode) console.log('> DEMO_MODE enabled — no serial connection attempted')
    else console.log('> Attempting GPD-4303S serial connection…')
    await initializeDevice(wss)
    startPolling(wss)
  })

  const shutdown = async () => {
    pollingActive = false
    if (pollTimer) clearTimeout(pollTimer)
    try {
      await driver.disconnect()
    } catch {
      // ignore
    }
    server.close(() => process.exit(0))
  }

  process.on('SIGINT', () => {
   console.log('Shutting down, closing serial port...')
   // e.g. if you have a `port` object from serialport:
   // port.close(() => process.exit(0))
   process.exit(0)
} )
  process.on('SIGTERM', shutdown)
})