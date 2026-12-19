# Corestat

**A modern, cross-platform desktop system monitor.**

Corestat is an open-source desktop application built with Electron and React, designed to bring detailed hardware information, system statistics, and real-time resource monitoring into one clean, modern interface.

Monitor your system, explore hardware specifications, inspect running processes, and keep track of system resources — all from one place.

[**Download for Linux & Windows**](https://github.com/Ankitdhiman0/corestat/releases/latest) · [Report a Bug](https://github.com/Ankitdhiman0/corestat/issues) · [Request a Feature](https://github.com/Ankitdhiman0/corestat/issues)

---

## Downloads

Get the latest version of Corestat from GitHub Releases.

| Platform         | Package | Download                                                                         |
| ---------------- | ------- | -------------------------------------------------------------------------------- |
| Linux (64-bit)   | `.deb`  | [Download for Linux](https://github.com/Ankitdhiman0/corestat/releases/latest)   |
| Windows (64-bit) | `.exe`  | [Download for Windows](https://github.com/Ankitdhiman0/corestat/releases/latest) |

**Installation**

- **Linux:** Download the `.deb` package and install it using your package manager or run `sudo apt install ./corestat-1.0.0-amd64.deb`.
- **Windows:** Download and run the `.exe` installer, then follow the installation wizard.

> Visit [GitHub Releases](https://github.com/Ankitdhiman0/corestat/releases) to find the latest installers and previous versions.

---

## Features

### System Overview

- System information at a glance.
- Hardware and operating system details.
- Live system resource monitoring.

### Hardware Information

- Processor specifications and CPU utilization.
- Memory capacity and usage.
- Storage devices and disk information.
- Graphics and GPU information.
- Display specifications.
- Battery status and health information.
- Audio devices and configuration.
- Connected USB devices.
- Hardware sensors and temperature readings.

### System Monitoring

- Running process information.
- Per-process CPU and memory usage.
- Process search, sorting, and filtering.
- Network information and statistics.
- Real-time resource updates.

### User Interface

- Modern dark interface.
- Sidebar-based navigation.
- Responsive dashboard layout.
- Interactive charts and visualizations.
- Smooth navigation and animations.

---

## Screenshots

<!-- Add application screenshots here -->

---

## Tech Stack

| Category           | Technologies              |
| ------------------ | ------------------------- |
| Frontend           | React, Vite               |
| Styling            | Tailwind CSS              |
| Icons              | Lucide React              |
| Charts             | Recharts                  |
| Desktop Framework  | Electron                  |
| System Information | systeminformation         |
| Communication      | Electron IPC, Preload API |
| Development        | Node.js, npm, Git         |

---

## Getting Started

### Prerequisites

Make sure you have the following installed:

- Node.js
- npm
- Git

### Clone the Repository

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

### Build the Frontend

```bash
npm run build
```

### Package the Desktop Application

Build for Linux:

```bash
npm run dist:linux
```

Build for Windows:

```bash
npm run dist:windows
```

Packaged application files are generated in the `release/` directory.

---

## Project Structure

```text
corestat/
├── electron/
│   ├── ipc/
│   │   └── system.ipc.js
│   │   └── windows.ipc.js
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
│   │   └── window.service.js
│   ├── main.js
│   └── preload.js
├── public/
├── src/
│   ├── components/
│   ├── config/
│   ├── hooks/
│   ├── layouts/
│   ├── pages/
│   ├── utils/
│   ├── App.jsx
│   ├── index.css
│   └── main.jsx
├── electron/assets/
├── index.html
├── package.json
├── vite.config.mjs
└── README.md
```

---

## Security

Corestat follows Electron security best practices:

- Context isolation enabled.
- Node integration disabled in the renderer.
- Sandboxed renderer process.
- Preload scripts for controlled API exposure.
- IPC communication between the renderer and main process.

---

## Platform Support

| Platform | Availability               |
| -------- | -------------------------- |
| Linux    | Available (.deb)           |
| Windows  | Available (.exe installer) |
| macOS    | Not currently supported    |

Hardware information and monitoring capabilities may vary depending on the operating system and hardware.

---

## Project Status

Corestat is actively under development. New features, improvements, and platform-specific enhancements are being worked on.

Contributions, bug reports, and feature suggestions are welcome.

---

## Author

**Ankit Dhiman**

- GitHub: [@Ankitdhiman0](https://github.com/Ankitdhiman0)
- Portfolio: [ankitt.is-a.dev](https://ankitt.is-a.dev)

---

## License

This project is licensed under the [MIT License](LICENSE).

---

**If you find Corestat useful, consider giving the repository a ⭐ on GitHub!**
