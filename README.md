# Corestat

**A cross-platform desktop system monitor built with Electron and React.**

Corestat is a desktop application designed to provide detailed information about your computer's hardware, operating system, and system resources through a clean, modern interface.

It aims to bring essential system information and real-time resource monitoring together in one place, with support for Linux and Windows.

## Features

### System Overview

- System information at a glance.
- Hardware and operating system details.
- Live resource monitoring.

### Hardware Information

- Processor details and CPU usage.
- Memory information and usage.
- Storage devices and disk information.
- Graphics and GPU information.
- Display information.
- Battery status and health details.
- Audio devices and configuration.
- Connected USB devices.
- Hardware sensors and temperatures.

### System Monitoring

- Running process information.
- CPU and memory usage per process.
- Process search, sorting, and filtering.
- Network information and statistics.
- Real-time system resource updates.

### Application

- Modern dark interface.
- Sidebar-based navigation.
- Responsive dashboard layout.
- Cross-platform desktop architecture.

## Tech Stack

**Frontend**

- React
- Vite
- Tailwind CSS
- Lucide React
- Recharts

**Desktop**

- Electron
- Electron IPC
- Electron Preload API

**System Information**

- systeminformation (Node.js library)

**Development Tools**

- Node.js
- npm
- Git & GitHub

## Project Structure

```text
corestat/
├── electron/
│   ├── ipc/
│   │   └── system.ipc.js
│   ├── services/
│   │   ├── audio.service.js
│   │   ├── battery.service.js
│   │   ├── cpu.service.js
│   │   ├── disk.service.js
│   │   ├── display.service.js
│   │   ├── gpu.service.js
│   │   ├── hardware.service.js
│   │   ├── memory.service.js
│   │   ├── monitoring.service.js
│   │   ├── network.service.js
│   │   ├── os.service.js
│   │   ├── process.service.js
│   │   ├── sensor.service.js
│   │   ├── system.service.js
│   │   └── usb.service.js
│   ├── main.js
│   └── preload.js
├── public/
├── src/
│   ├── components/
│   │   ├── global/
│   │   ├── overview/
│   │   └── wireframes/
│   ├── config/
│   ├── hooks/
│   ├── layouts/
│   ├── pages/
│   ├── utils/
│   ├── App.jsx
│   ├── index.css
│   └── main.jsx
├── index.html
├── package.json
├── vite.config.mjs
└── README.md
```

## Getting Started

### Prerequisites

Make sure you have installed:

- Node.js
- npm
- Git

### Installation

Clone the repository:

```bash
git clone https://github.com/Ankitdhiman0/corestat.git
```

Navigate to the project directory:

```bash
cd corestat
```

Install dependencies:

```bash
npm install
```

### Run in Development

```bash
npm run dev
```

### Build the Application

```bash
npm run build
```

> Build and packaging commands may vary depending on the configured Electron Builder scripts.

## Security

Corestat uses Electron's process separation architecture:

- Context isolation enabled.
- Node integration disabled in the renderer.
- Preload scripts for controlled API exposure.
- IPC communication between the renderer and main process.

## Platform Support

| Platform | Status                   |
| -------- | ------------------------ |
| Linux    | In development           |
| Windows  | Planned / in development |
| macOS    | Planned                  |

Platform-specific hardware information and monitoring capabilities may vary.

## Project Status

Corestat is currently under active development. Features, UI components, and platform support are being improved.

## Author

**Ankit Dhiman**

- GitHub: [@Ankitdhiman0](https://github.com/Ankitdhiman0)

## License

License information will be added later.

```

```
