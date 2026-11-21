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

  async query(command) {
    return this.serial.query(command)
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

  async getStatus() {
    try {
      const raw = await this.query('STATUS?', 2000) // Faster timeout during initial connect
      return parseStatusByte(raw)
    } catch (err) {
      console.warn('[getStatus] Timeout, assuming status available')
      return { output: false, tracking: 'independent', beep: false, ch1Mode: 'CV', ch2Mode: 'CV' }
    }
  }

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

  /** Read full device state (settings + measurements + status). */
  async readFullState() {
    let status
    try {
      status = await this.getStatus()
    } catch (err) {
      console.warn('[GPD4303S] Could not read status:', err.message)
      return { error: await this.getError() }
    }

    const channels = {}

    for (let ch = 1; ch <= 4; ch++) {
      let setVoltage, setCurrent, voltage, current

      // Try each query with error handling
      try {
        setVoltage = await this.getVoltageSetting(ch)
      } catch (err) { console.warn(`[CH${ch}] VSET? failed:`, err.message) }

      try {
        setCurrent = await this.getCurrentSetting(ch)
      } catch (err) { console.warn(`[CH${ch}] ISET? failed:`, err.message) }

      try {
        voltage = await this.getOutputVoltage(ch)
      } catch (err) { console.warn(`[CH${ch}] VOUT? failed:`, err.message) }

      try {
        current = await this.getOutputCurrent(ch)
      } catch (err) { console.warn(`[CH${ch}] IOUT? failed:`, err.message) }

      const entry = {
        setVoltage: setVoltage !== undefined ? Number(setVoltage.toFixed(2)) : 0,
        setCurrent: setCurrent !== undefined ? Number(setCurrent.toFixed(3)) : 0,
        voltage: voltage !== undefined ? Number(voltage.toFixed(3)) : 0,
        current: current !== undefined ? Number(current.toFixed(3)) : 0,
        output: status.output,
      }
      if (ch === 1) entry.mode = status.ch1Mode
      if (ch === 2) entry.mode = status.ch2Mode
      channels[String(ch)] = entry
    }

    return {
      connected: true,
      model: this.model,
      identification: this.identification,
      port: this.serial.path,
      baudRate: this.serial.baudRate,
      channels,
      output: status.output,
      tracking: status.tracking,
      beep: status.beep,
    }
  }

  /** Poll live telemetry sequentially (VOUT/IOUT + STATUS). */
  async pollTelemetry() {
    const status = await this.getStatus()
    const channels = {}

    for (let ch = 1; ch <= 4; ch++) {
      const voltage = await this.getOutputVoltage(ch)
      const current = await this.getOutputCurrent(ch)
      const entry = {
        voltage: Number(voltage.toFixed(3)),
        current: Number(current.toFixed(3)),
        output: status.output,
      }
      if (ch === 1) entry.mode = status.ch1Mode
      if (ch === 2) entry.mode = status.ch2Mode
      channels[String(ch)] = entry
    }

    return {
      connected: true,
      channels,
      output: status.output,
      tracking: status.tracking,
      beep: status.beep,
    }
  }
}

module.exports = { GPD4303S, BAUD_RATES }
