require('dotenv').config()
const { SerialPort } = require('serialport')
const readline = require('readline')

console.log('=== Serial Port Debug ===')
console.log('Environment check:')
console.log('- DEMO_MODE:', process.env.DEMO_MODE)
console.log('- SERIAL_PORT:', process.env.SERIAL_PORT)
console.log('- SERIAL_BAUD:', process.env.SERIAL_BAUD)
console.log('- NODE_ENV:', process.env.NODE_ENV)

console.log('\nAvailable ports:')
SerialPort.list()
  .then((ports) => {
    if (ports.length === 0) {
      console.log('  No serial ports found!')
    } else {
      console.log(`  Found ${ports.length} port(s):`)
      ports.forEach((p, i) => {
        console.log(`\n  ${i + 1}. ${p.path}`)
        console.log(`     Manufacturer: ${p.manufacturer || 'N/A'}`)
        console.log(`     Serial: ${p.serialNumber || 'N/A'}`)
        console.log(`     VID: ${p.vendorId || 'N/A'}  PID: ${p.productId || 'N/A'}`)
      })
    }
    console.log('\n=== End of debug ===')
    process.exit(0)
  })
  .catch((err) => {
    console.error('Error listing ports:', err.message)
    console.log('\n=== End of debug ===')
    process.exit(1)
  })