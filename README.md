# GPD-4303S Controller

A modern web-based control interface for the **GW Instek GPD-4303S 4-channel programmable DC power supply**.

Designed as a responsive, touch-friendly alternative to traditional bench power supply controls, with live measurements and an instrument-grade interface.

## Features

* 4-channel control
* Live voltage, current and power monitoring
* Analog current meters
* Voltage and current setpoints
* CV/CC status monitoring
* Master output control
* Independent, series and parallel tracking modes
* Preset management
* Live telemetry and graphs
* Responsive touchscreen interface
* USB serial communication
* Automatic connection and reconnection
* Demo mode for development without connected hardware

## Channel Specifications

| Channel | Voltage | Current |
| ------- | ------: | ------: |
| CH1     |  0–32 V | 0–3.2 A |
| CH2     |  0–32 V | 0–3.2 A |
| CH3     |   0–5 V |   0–3 A |
| CH3     |  5–10 V |   0–1 A |
| CH4     |   0–5 V |   0–3 A |

Channel limits are automatically enforced by the application.

## Interface

The interface is designed for both desktop and touchscreen use, with:

* Large high-visibility measurements
* Real-time analog ammeters
* Touch-optimized controls
* Clear channel status
* Responsive layouts
* Dark instrument-style design

## Communication

The controller communicates with the GPD-4303S through its USB serial interface.

Default communication:

```text
Baud rate: 9600
Terminator: LF (0x0A)
```

Supported baud rates:

```text
9600
57600
115200
```

The application uses the official GPD-X303S command protocol for configuration and measurement.

## Installation

```bash
git clone <https://github.com/plus1pxl/GPD-x303-Controller>
cd <*directory-path*/GPD-x303-Controller>
npm install
```

## Running

Development (UI, API, and serial link in one process):

```bash
npm run dev
```

Open the URL printed by the server (http://localhost:3000). Do not start a second `next dev` terminal — that serves a page that cannot reach the serial process.

Production:

```bash
npm run build
npm start
```

## Safety

The controller does not automatically enable the power supply output when starting.

The application first reads the current PSU state and requires explicit user action to enable the output.

Always verify voltage and current settings before connecting a load.

## Status

**Active development**

The project is currently being integrated with the physical GPD-4303S hardware.

## License

Private project. All rights reserved.
