/**
 * Centralized validation for GPD-4303S channel limits.
 * Never send an invalid command to the PSU.
 */

const CHANNEL_LIMITS = {
  1: { voltageMin: 0, voltageMax: 32, currentMax: 3.2, maxCurrentAt: () => 3.2 },
  2: { voltageMin: 0, voltageMax: 32, currentMax: 3.2, maxCurrentAt: () => 3.2 },
  3: {
    voltageMin: 0,
    voltageMax: 10,
    currentMax: 3,
    maxCurrentAt: (v) => (v <= 5 ? 3 : 1),
  },
  4: { voltageMin: 0, voltageMax: 5, currentMax: 3, maxCurrentAt: () => 3 },
}


function parseChannel(channel) {
  const n = Number(channel)
  if (!Number.isInteger(n) || n < 1 || n > 4) {
    throw new Error(`Invalid channel: ${channel}`)
  }
  return n
}

function getLimits(channel) {
  const ch = parseChannel(channel)
  return CHANNEL_LIMITS[ch]
}

/**
 * Clamp voltage/current into the legal envelope for a channel.
 * If voltage rises into CH3 derated band, current is reduced automatically.
 */
function clampChannelSettings(channel, setVoltage, setCurrent) {
  const spec = getLimits(channel)
  const v = Math.max(spec.voltageMin, Math.min(Number(setVoltage), spec.voltageMax))
  const currentCeiling = spec.maxCurrentAt(v)
  const i = Math.max(0, Math.min(Number(setCurrent), currentCeiling))
  return {
    setVoltage: Number(v.toFixed(3)),
    setCurrent: Number(i.toFixed(3)),
    currentCeiling,
  }
}

function validateVoltage(channel, voltage) {
  const spec = getLimits(channel)
  const v = Number(voltage)
  if (!Number.isFinite(v)) {
    throw new Error('Voltage must be a number')
  }
  if (v < spec.voltageMin || v > spec.voltageMax) {
    throw new Error(`Invalid CH${channel} voltage: must be ${spec.voltageMin}–${spec.voltageMax} V`)
  }
  return Number(v.toFixed(3))
}

function validateCurrent(channel, current, voltageContext) {
  const spec = getLimits(channel)
  const i = Number(current)
  if (!Number.isFinite(i)) {
    throw new Error('Current must be a number')
  }
  if (i < 0) {
    throw new Error('Current must be non-negative')
  }
  const ceiling = voltageContext !== undefined ? spec.maxCurrentAt(Number(voltageContext)) : spec.currentMax
  if (i > ceiling + 0.0001) {
    if (Number(channel) === 3 && Number(voltageContext) > 5) {
      throw new Error('Invalid CH3 current limit: maximum is 1 A above 5 V')
    }
    throw new Error(`Invalid CH${channel} current limit: maximum is ${ceiling} A`)
  }
  return Number(i.toFixed(3))
}

function validateTracking(mode) {
  const normalized = String(mode).toLowerCase()
  const allowed = {
    independent: 'independent',
    series: 'series',
    parallel: 'parallel',
    '0': 'independent',
    '1': 'series',
    '2': 'parallel',
  }
  if (!(normalized in allowed)) {
    throw new Error('Invalid tracking mode: use independent, series, or parallel')
  }
  return allowed[normalized]
}

function trackingToCode(mode) {
  const normalized = validateTracking(mode)
  return { independent: 0, series: 1, parallel: 2 }[normalized]
}

function trackingFromStatus(bits23) {
  // bits 2-3: 01 = Independent, 11 = Series, 10 = Parallel
  if (bits23 === 0b11) return 'series'
  if (bits23 === 0b10) return 'parallel'
  return 'independent'
}

function parseStatusByte(value) {
  const str = typeof value === 'string' ? value.trim() : String(value)
  const byte = (str.length === 8 && /^[01]+$/.test(str) ? parseInt(str, 2) : Number(str)) & 0xff

  if (!Number.isFinite(byte)) {
    throw new Error(`Invalid STATUS? response: ${value}`)
  }

  return {
    ch1Mode: (byte & 0x80) ? 'CV' : 'CC',
    ch2Mode: (byte & 0x40) ? 'CV' : 'CC',
    tracking: trackingFromStatus((byte >> 4) & 0x03),
    beep: Boolean(byte & 0x08),
    output: Boolean(byte & 0x04),
    baudCode: byte & 0x03,
  }
}

function validateMemorySlot(slot) {
  const n = Number(slot)
  if (!Number.isInteger(n) || n < 1 || n > 4) {
    throw new Error('Memory slot must be 1–4')
  }
  return n
}

module.exports = {
  CHANNEL_LIMITS,
  parseChannel,
  getLimits,
  clampChannelSettings,
  validateVoltage,
  validateCurrent,
  validateTracking,
  trackingToCode,
  trackingFromStatus,
  parseStatusByte,
  validateMemorySlot,
}
