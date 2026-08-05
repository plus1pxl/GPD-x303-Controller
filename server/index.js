const http = require('http')
const path = require('path')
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
const pollIntervalMs = parseInt(process.env.POLL_INTERVAL_MS || '400', 10)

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
let connectError = null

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
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(data)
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

function startPolling(wss) {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = setInterval(async () => {
    if (demoMode) {
      mergeState({ channels: simulateDemoTelemetry(deviceState) })
      broadcast(wss, deviceState)
      return
    }
    if (!driver.isConnected()) return
    try {
      const telemetry = await driver.pollTelemetry()
      mergeState(telemetry)
      broadcast(wss, deviceState)
    } catch (err) {
      connectError = err.message
      mergeState({ connected: false, error: err.message })
      broadcast(wss, deviceState)
    }
  }, pollIntervalMs)
}

async function initializeDevice(wss) {
  if (demoMode) {
    deviceState = createDemoState(true)
    connectError = null
    broadcast(wss, deviceState)
    return
  }

  try {
    const result = await driver.autoConnect(process.env.SERIAL_PORT || undefined)
    const full = await driver.readFullState()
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
    connectError = err.message
    deviceState = { ...createDemoState(false), connected: false, demo: false, error: err.message }
    broadcast(wss, deviceState)
  }
}

function buildApiRouter(wss) {
  const api = express.Router()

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
      const { voltage } = req.body ?? {}
      if (demoMode) {
        const current = deviceState.channels[String(ch)].setCurrent
        const { setVoltage, setCurrent } = clampChannelSettings(ch, voltage, current)
        mergeState({
          channels: { [String(ch)]: { setVoltage, setCurrent } },
        })
        broadcast(wss, deviceState)
        return res.json({ setVoltage, setCurrent })
      }

      const currentSetting = deviceState.channels[String(ch)].setCurrent
      const result = await driver.setVoltageSafe(ch, voltage, currentSetting)
      mergeState({
        channels: { [String(ch)]: { setVoltage: result.setVoltage, setCurrent: result.setCurrent } },
      })
      broadcast(wss, deviceState)
      res.json(result)
    } catch (err) {
      await handleDriverError(err, res)
    }
  })

  api.post('/channel/:channel/current', async (req, res) => {
    try {
      const ch = parseChannel(req.params.channel)
      const { current } = req.body ?? {}
      const voltageContext = deviceState.channels[String(ch)].setVoltage

      if (demoMode) {
        const i = validateCurrent(ch, current, voltageContext)
        mergeState({ channels: { [String(ch)]: { setCurrent: i } } })
        broadcast(wss, deviceState)
        return res.json({ setCurrent: i })
      }

      const setCurrent = await driver.setCurrent(ch, current, voltageContext)
      mergeState({ channels: { [String(ch)]: { setCurrent } } })
      broadcast(wss, deviceState)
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
  const wss = new WebSocketServer({ server, path: '/ws' })

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify(deviceState))
    ws.on('error', () => {})
  })

  expressApp.use('/api', buildApiRouter(wss))

  expressApp.all('*', (req, res) => handle(req, res))

  server.listen(port, hostname, async () => {
    console.log(`> GPD-4303S interface ready on http://${hostname === '0.0.0.0' ? 'localhost' : hostname}:${port}`)
    if (demoMode) console.log('> DEMO_MODE enabled — no serial connection attempted')
    else console.log('> Attempting GPD-4303S serial connection…')
    await initializeDevice(wss)
    startPolling(wss)
  })

  const shutdown = async () => {
    if (pollTimer) clearInterval(pollTimer)
    try {
      await driver.disconnect()
    } catch {
      // ignore
    }
    server.close(() => process.exit(0))
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
})
