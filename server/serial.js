const { SerialPort } = require('serialport')
const { ReadlineParser } = require('@serialport/parser-readline')

const DEFAULT_BAUD = 9600
const COMMAND_TIMEOUT_MS = 3000
const INTER_COMMAND_DELAY_MS = 50

class SerialConnection {
  /**
   * @param {{ path?: string, baudRate?: number, debug?: boolean }} options
   */
  constructor(options = {}) {
    this.path = options.path ?? null
    this.baudRate = options.baudRate ?? DEFAULT_BAUD
    this.debug = options.debug ?? process.env.SERIAL_DEBUG === '1'
    this.port = null
    this.parser = null
    this.queue = Promise.resolve()
    this._connected = false
    this._pendingResponse = null
    this._reconnectTimer = null
    this._shouldReconnect = true
    this._manualDisconnect = false
  }

  isConnected() {
    return this._connected && this.port?.isOpen === true
  }

  async listPorts() {
    return SerialPort.list()
  }

  async connect(path, baudRate = this.baudRate) {
    if (path) this.path = path
    if (baudRate) this.baudRate = baudRate
    if (!this.path) {
      throw new Error('No serial port configured')
    }

    await this.disconnect(false)

    this._manualDisconnect = false
    this._shouldReconnect = true

    return new Promise((resolve, reject) => {
      this.port = new SerialPort({
        path: this.path,
        baudRate: this.baudRate,
        autoOpen: false,
        dataBits: 8,
        parity: 'none',
        stopBits: 1,
      })

      this.parser = this.port.pipe(new ReadlineParser({ delimiter: '\n', includeDelimiter: false }))

      this.parser.on('data', (line) => {
        const trimmed = String(line).replace(/\r$/, '').trim()
        if (this.debug) console.log('[RX]', trimmed)
        if (this._pendingResponse) {
          const { resolve: res } = this._pendingResponse
          this._pendingResponse = null
          res(trimmed)
        }
      })

      this.port.on('error', (err) => {
        if (this.debug) console.error('[SERIAL ERROR]', err.message)
        this._handleDisconnect(err.message)
      })

      this.port.on('close', () => {
        this._connected = false
        if (!this._manualDisconnect && this._shouldReconnect) {
          this._scheduleReconnect()
        }
      })

      this.port.open((err) => {
        if (err) {
          this._connected = false
          reject(new Error(`Failed to open ${this.path}: ${err.message}`))
          return
        }
        this._connected = true
        if (this.debug) console.log(`[SERIAL] Connected ${this.path} @ ${this.baudRate}`)
        resolve()
      })
    })
  }

  async disconnect(manual = true) {
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer)
      this._reconnectTimer = null
    }
    if (manual) {
      this._manualDisconnect = true
      this._shouldReconnect = false
    }

    if (this._pendingResponse) {
      const { reject } = this._pendingResponse
      this._pendingResponse = null
      reject(new Error('Serial device disconnected'))
    }

    if (this.port?.isOpen) {
      await new Promise((resolve) => {
        this.port.close(() => resolve())
      })
    }

    this.port = null
    this.parser = null
    this._connected = false
  }

  _scheduleReconnect() {
    if (this._reconnectTimer || !this.path) return
    this._reconnectTimer = setTimeout(async () => {
      this._reconnectTimer = null
      if (this._manualDisconnect || !this._shouldReconnect) return
      try {
        await this.connect()
      } catch (err) {
        if (this.debug) console.error('[SERIAL] Reconnect failed:', err.message)
        this._scheduleReconnect()
      }
    }, 3000)
  }

  _handleDisconnect(reason) {
    this._connected = false
    if (this._pendingResponse) {
      const { reject } = this._pendingResponse
      this._pendingResponse = null
      reject(new Error(reason || 'Serial device disconnected'))
    }
  }

  _enqueue(fn) {
    const run = this.queue.then(fn)
    this.queue = run.catch(() => {})
    return run
  }

  async sendCommand(command, expectResponse = false, timeoutMs = COMMAND_TIMEOUT_MS) {
    return this._enqueue(async () => {
      if (!this.isConnected()) {
        throw new Error('Serial device disconnected')
      }

      const cmd = command.endsWith('\n') ? command : `${command}\n`
      if (this.debug) console.log('[TX]', command.trim())

      const responsePromise = expectResponse
        ? new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
              if (this._pendingResponse) {
                this._pendingResponse = null
                reject(new Error('Serial timeout'))
              }
            }, timeoutMs)
            this._pendingResponse = {
              resolve: (value) => {
                clearTimeout(timer)
                resolve(value)
              },
              reject: (err) => {
                clearTimeout(timer)
                reject(err)
              },
            }
          })
        : Promise.resolve(undefined)

      await new Promise((resolve, reject) => {
        this.port.write(cmd, (err) => {
          if (err) reject(new Error(err.message))
          else this.port.drain((drainErr) => (drainErr ? reject(new Error(drainErr.message)) : resolve()))
        })
      })

      const result = expectResponse ? await responsePromise : undefined
      await new Promise((r) => setTimeout(r, INTER_COMMAND_DELAY_MS))
      return result
    })
  }

  async query(command, timeoutMs = COMMAND_TIMEOUT_MS) {
    return this.sendCommand(command, true, timeoutMs)
  }
}

module.exports = { SerialConnection, DEFAULT_BAUD, COMMAND_TIMEOUT_MS }
