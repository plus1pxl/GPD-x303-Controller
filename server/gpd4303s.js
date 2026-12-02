const { SerialConnection } = require('./serial')
const {
  parseChannel,
  clampChannelSettings,
  validateVoltage,
  validateCurrent,
  trackingToCode,
  parseStatusByte,
  validateMemorySlot,
} = require('./validation')

const BAUD_RATES = [9600, 57600, 115200]
const IDN_PATTERN = /GPD-4303S/i

const CHANNELS = [1, 2, 3, 4]

// Read once on connect (and after memory recall): setpoints
// Response order == command order: VSET1-4, ISET1-4
const SETPOINT_COMMANDS = [
  ...CHANNELS.map((ch) => `VSET${ch}?`),
  ...CHANNELS.map((ch) => `ISET${ch}?`),
]

// Read on every poll: measurements (STATUS? is sent separately)
// Response order == command order: VOUT1-4, IOUT1-4
const MEASUREMENT_COMMANDS = [
  ...CHANNELS.map((ch) => `VOUT${ch}?`),
  ...CHANNELS.map((ch) => `IOUT${ch}?`),
]

function parseNumericLines(lines, expected) {
  const values = lines.map((line) => Number.parseFloat(String(line).replace(/[^0-9.\-]/g, '')))
  if (values.length < expected || values.some((v) => Number.isNaN(v))) {
    throw new Error(`Expected ${expected} numeric values, got ${JSON.stringify(lines)}`)
  }
  return values
}

/** Parse the 8 setpoint response lines (VSET1-4, ISET1-4). */
function parseSetpoints(lines) {
  const v = parseNumericLines(lines, SETPOINT_COMMANDS.length)
  const channels = {}
  CHANNELS.forEach((ch, i) => {
    channels[String(ch)] = { setVoltage: v[i], setCurrent: v[4 + i] }
  })
  return channels
}

/** Parse STATUS? plus the 8 measurement response lines (VOUT1-4, IOUT1-4). */
function parseMeasurements(statusRaw, lines) {
  const status = parseStatusByte(String(statusRaw).replace(/[^01]/g, '').slice(-8))
  const v = parseNumericLines(lines, MEASUREMENT_COMMANDS.length)
  const channels = {}
  CHANNELS.forEach((ch, i) => {
    channels[String(ch)] = {
      voltage: v[i],
      current: v[4 + i],
      output: status.output,
      mode: ch === 1 ? status.ch1Mode : ch === 2 ? status.ch2Mode : undefined,
    }
  })
  return { output: status.output, tracking: status.tracking, beep: status.beep, channels }
}

class GPD4303S {
  /**
   * @param {{ path?: string, baudRate?: number, debug?: boolean }} options
   */
  constructor(options = {}) {
    this.serial = new SerialConnection(options)
    this.model = 'GPD-4303S'
    this.identification = null
    this.lastError = null
  }

  isConnected() {
    return this.serial.isConnected()
  }

  async listPorts() {
    return this.serial.listPorts()
  }

async connect(path, baudRate) {
    await this.serial.connect(path, baudRate)
    try {
      await new Promise((resolve) => setTimeout(resolve, 250))
      
      // Send REMOTE on connection
      await this.setRemote()
      
      const idn = await this.identify()
      if (!IDN_PATTERN.test(idn)) {
        await this.serial.disconnect(true)
        throw new Error(`Device on ${path} is not a GPD-4303S (${idn})`)
      }
      this.identification = idn
      return idn
    } catch (err) {
      await this.serial.disconnect(true)
      throw err
    }
  }

  async disconnect() {
    try {
      if (this.serial.isConnected()) {
        // Send LOCAL on intentional disconnect
        await this.setLocal()
      }
    } catch {
      // best effort
    }
    await this.serial.disconnect(true)
  }

async autoConnect(preferredPath) {
    const targetPath = preferredPath || process.env.SERIAL_PORT
    if (targetPath) {
      console.log(`[AUTO-CONNECT] Attempting ${targetPath} with baud rates: ${BAUD_RATES.join(', ')}`)
      for (const baud of BAUD_RATES) {
        try {
          console.log(`[AUTO-CONNECT] Trying baud rate ${baud}`)
          const idn = await this.connect(targetPath, baud)
          console.log(`[AUTO-CONNECT] SUCCESS! IDN: ${idn}`)
          return { path: targetPath, baudRate: baud, identification: idn }
        } catch (err) {
          console.log(`[AUTO-CONNECT] Failed at ${baud}: ${err.message}`)
          // Ensure port is fully closed before retry
          try { await this.serial.disconnect(true) } catch {}
        }
      }
      throw new Error(`Could not connect to GPD-4303S on ${targetPath}`)
    }

    const ports = await this.listPorts()
    for (const portInfo of ports) {
      for (const baud of BAUD_RATES) {
        try {
          const idn = await this.connect(portInfo.path, baud)
          return { path: portInfo.path, baudRate: baud, identification: idn }
        } catch {
          try { await this.serial.disconnect(true) } catch {}
        }
      }
    }
    throw new Error('No GPD-4303S found on available serial ports')
  }

  async sendCommand(command) {
    return this.serial.sendCommand(command, false)
  }

  async query(command, timeoutMs) {
    return this.serial.query(command, timeoutMs)
  }

  async queryLines(command, expectedLines, timeoutMs) {
    return this.serial.queryLines(command, expectedLines, timeoutMs)
  }

  async identify() {
    return this.query('*IDN?')
  }

  async setRemote() {
    await this.sendCommand('REMOTE')
  }

  async setLocal() {
    await this.sendCommand('LOCAL')
  }

  async getError() {
    const raw = await this.query('ERR?')
    this.lastError = raw
    return raw
  }
/* 
  async getStatus() {
    try {
      const raw = await this.query('STATUS?', 2000) // Faster timeout during initial connect
      return parseStatusByte(raw)
    } catch (err) {
      console.warn('[getStatus] Timeout, assuming status available')
      return { output: false, tracking: 'independent', beep: false, ch1Mode: 'CV', ch2Mode: 'CV' }
    }
  }
 */
  async setVoltage(channel, voltage) {
    const ch = parseChannel(channel)
    const v = validateVoltage(ch, voltage)
    await this.sendCommand(`VSET${ch}:${v.toFixed(2)}`)
    return v
  }

  async getVoltageSetting(channel) {
    const ch = parseChannel(channel)
    const raw = await this.query(`VSET${ch}?`)
    return Number.parseFloat(raw)
  }

  async setCurrent(channel, current, voltageContext) {
    const ch = parseChannel(channel)
    const vCtx = voltageContext ?? (await this.getVoltageSetting(ch))
    const i = validateCurrent(ch, current, vCtx)
    await this.sendCommand(`ISET${ch}:${i.toFixed(3)}`)
    return i
  }

  async getCurrentSetting(channel) {
    const ch = parseChannel(channel)
    const raw = await this.query(`ISET${ch}?`)
    return Number.parseFloat(raw)
  }

  /**
   * Set voltage with automatic CH3 current derating when needed.
   */
  async setVoltageSafe(channel, voltage, currentSetting) {
    const ch = parseChannel(channel)
    const v = validateVoltage(ch, voltage)
    let current = currentSetting
    if (current === undefined) {
      current = await this.getCurrentSetting(ch)
    }
    const { setVoltage, setCurrent } = clampChannelSettings(ch, v, current)
    if (ch === 3 && setCurrent < current - 0.0001) {
      await this.setCurrent(ch, setCurrent, setVoltage)
    }
    await this.setVoltage(ch, setVoltage)
    return { setVoltage, setCurrent }
  }

  async getOutputVoltage(channel) {
    const ch = parseChannel(channel)
    const raw = await this.query(`VOUT${ch}?`)
    return Number.parseFloat(raw)
  }

  async getOutputCurrent(channel) {
    const ch = parseChannel(channel)
    const raw = await this.query(`IOUT${ch}?`)
    return Number.parseFloat(raw)
  }

  async setOutput(enabled) {
    await this.sendCommand(`OUT${enabled ? 1 : 0}`)
    return Boolean(enabled)
  }

  async setTracking(mode) {
    const code = trackingToCode(mode)
    await this.sendCommand(`TRACK${code}`)
    return mode
  }

  async setBeep(enabled) {
    await this.sendCommand(`BEEP${enabled ? 1 : 0}`)
    return Boolean(enabled)
  }

  async saveMemory(slot) {
    const s = validateMemorySlot(slot)
    await this.sendCommand(`SAV${s}`)
    return s
  }

  async recallMemory(slot) {
    const s = validateMemorySlot(slot)
    await this.sendCommand(`RCL${s}`)
    return s
  }

  /** Poll 1: setpoints (VSET/ISET, all channels). Run on connect and after memory recall. */
  async pollSetpoints() {
    const lines = await this.queryLines(SETPOINT_COMMANDS.join('\r'), SETPOINT_COMMANDS.length, 3000)
    return parseSetpoints(lines)
  }

  /** Poll 2: STATUS? plus measurements (VOUT/IOUT, all channels). Run on every poll tick. */
  async pollMeasurements() {
    const statusRaw = await this.query('STATUS?', 1000)
    const lines = await this.queryLines(MEASUREMENT_COMMANDS.join('\r'), MEASUREMENT_COMMANDS.length, 3000)
    return { connected: true, demo: false, ...parseMeasurements(statusRaw, lines) }
  }

  /** Full state read used by index.js after connect / memory recall: both polls, merged. */
  async readFullState() {
    const setpoints = await this.pollSetpoints()
    const measurements = await this.pollMeasurements()
    const channels = {}
    for (const ch of CHANNELS) {
      channels[String(ch)] = { ...setpoints[String(ch)], ...measurements.channels[String(ch)] }
    }
    return { ...measurements, channels }
  }

  /** Store setpoint locally for immediate UI feedback (without round-trip). */
  cacheSetpoint(channel, voltage, current) {
    const ch = parseChannel(channel)
    if (this.serial._lastSetVoltage) {
      this.serial._lastSetVoltage[ch] = voltage
    } else {
      this.serial._lastSetVoltage = { [ch]: voltage }
    }
    if (this.serial._lastSetCurrent) {
      this.serial._lastSetCurrent[ch] = current
    } else {
      this.serial._lastSetCurrent = { [ch]: current }
    }
  }
}

module.exports = { GPD4303S, BAUD_RATES, parseSetpoints, parseMeasurements }