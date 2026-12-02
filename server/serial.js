const { SerialPort } = require('serialport')

const DEFAULT_BAUD = 9600
const COMMAND_TIMEOUT_MS = 1000  // Reduced from 3000ms due to observed timeouts
const INTER_COMMAND_DELAY_MS = 100  // Increased from 50ms for device response time

class SerialConnection {
  /**
   * @param {{ path?: string, baudRate?: number, debug?: boolean }} options
   */
  constructor(options = {}) {
    this.path = options.path ?? null
    this.baudRate = options.baudRate ?? DEFAULT_BAUD
    this.debug = options.debug ?? process.env.SERIAL_DEBUG === '1'
    this.verbose = options.verbose ?? process.env.SERIAL_VERBOSE === '1'
    this.port = null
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

      // SCPI responses end with CR (and may include LF for multiline data)
      // SCPI responses end with CR (and may include LF for multiline data)
      // Use standard regex or newline/cr delimiter for robust SCPI parsing
      // Where ReadlineParser is initialized in server/serial.js:
      let rxBuffer = ''
      this.port.on('data', (chunk) => {
        if (this.verbose) console.log(`[${Date.now()}] [RAW CHUNK]`, JSON.stringify(chunk.toString('utf8')))
        rxBuffer += chunk.toString('utf8')
        const lines = rxBuffer.split(/\r\n|\r|\n/)
        rxBuffer = lines.pop()

        for (const line of lines) {
          const trimmed = line.trim()
          if (!trimmed) continue
          if (this.debug) console.log('[RX]', trimmed)
          const pending = this._pendingResponse
          if (pending) {
            if (pending.expectedLines > 1) {
              // Multi-line mode: keep collecting until we have every line
              pending.lines.push(trimmed)
              if (pending.lines.length >= pending.expectedLines) {
                this._pendingResponse = null
                pending.resolve(pending.lines)
              }
            } else {
              this._pendingResponse = null
              pending.resolve(trimmed)
            }
          }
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

  async sendCommand(command, expectResponse = false, timeoutMs = COMMAND_TIMEOUT_MS, expectedLines = 1) {
    return this._enqueue(async () => {
      if (!this.isConnected()) {
        throw new Error('Serial device disconnected')
      }

      // SCPI protocol: commands end with LF, queries end with CR+LF
    const cmdWithCrLf = command.endsWith('\r\n')
        ? command
        : `${command.replace(/[\r\n]+$/, '')}\r\n`

      if (this.verbose) {
        console.log(`[${Date.now()}] [TX] ${command} (expectResponse=${expectResponse})`)
      } else if (this.debug) {
        console.log(`[TX] ${command}`)
      }

        const responsePromise = expectResponse
        ? new Promise((resolve, reject) => {
            const pump = setInterval(() => {}, 10)
            const timer = setTimeout(() => {
              clearInterval(pump)
              if (this._pendingResponse) {
                const pending = this._pendingResponse
                this._pendingResponse = null
                const got = pending.expectedLines > 1 ? ` (got ${pending.lines.length}/${pending.expectedLines} lines)` : ''
                pending.reject(new Error(`Serial timeout on command: ${command}${got}`))
              }
            }, timeoutMs)

            this._pendingResponse = {
              expectedLines,
              lines: [],
              resolve: (value) => {
                clearInterval(pump)
                clearTimeout(timer)
                resolve(value)
              },
              reject: (err) => {
                clearInterval(pump)
                clearTimeout(timer)
                reject(err)
              },
            }
          })
        : Promise.resolve(undefined)

      await new Promise((resolve, reject) => {
        this.port.write(cmdWithCrLf, (err) => {
          if (err) reject(new Error(err.message))
          else resolve()
        })
      })

      const result = expectResponse ? await responsePromise : undefined
      const delayMs = command.trim().toUpperCase() === 'REMOTE' ? 350 : INTER_COMMAND_DELAY_MS
      await new Promise((r) => setTimeout(r, delayMs))
      return result
    })
  }

  /**
   * Send one transmission containing several queries and collect `expectedLines`
   * response lines (the device answers each query with its own CR/LF line).
   * @returns {Promise<string[]>}
   */
  async queryLines(command, expectedLines, timeoutMs = COMMAND_TIMEOUT_MS) {
    return this.sendCommand(command, true, timeoutMs, expectedLines)
  }

  async query(command, timeoutMs = COMMAND_TIMEOUT_MS) {
    return this.sendCommand(command, true, timeoutMs).then(async (response) => {
      // For bulk queries, we need all response lines, not just the first
      // Collect all buffered lines before returning
      const allResponses = [response].filter(Boolean)

      while (this._pendingResponse) {
        await new Promise((resolve) => setTimeout(resolve, 10))
      }

      // Now read all queued responses from buffer
      // (This is a simplified approach - in production we'd need a more robust buffer)
      return allResponses.join('\n')
    })
  }
}

module.exports = { SerialConnection, DEFAULT_BAUD, COMMAND_TIMEOUT_MS }