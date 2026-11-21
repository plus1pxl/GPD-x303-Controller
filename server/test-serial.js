// test-serial.js (run in terminal: node test-serial.js)
const { SerialPort } = require('serialport')
const port = new SerialPort({ path: 'COM9', baudRate: 9600 })
port.on('data', (d) => console.log(Date.now(), 'RX:', JSON.stringify(d.toString())))
port.on('open', () => {
  console.log(Date.now(), 'OPEN')
  port.write('REMOTE\r\n')
  setTimeout(() => { console.log(Date.now(), 'TX *IDN?'); port.write('*IDN?\r\n') }, 500)
})