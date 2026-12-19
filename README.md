# Corestat

**A modern, cross-platform desktop system monitor.**

Corestat is an open-source desktop application built with Electron and React, designed to bring detailed hardware information, system statistics, and real-time resource monitoring into one clean, modern interface.

Monitor your system, explore hardware specifications, inspect running processes, and keep track of system resources — all from one place.

[**Download for Linux & Windows**](https://github.com/Ankitdhiman0/corestat/releases/latest) · [Report a Bug](https://github.com/Ankitdhiman0/corestat/issues) · [Request a Feature](https://github.com/Ankitdhiman0/corestat/issues)

---

## Downloads

Get the latest version of Corestat for your desktop.

### Latest Release — v1.0.0

| Platform         | Package         | Download                                                                                               |
| ---------------- | --------------- | ------------------------------------------------------------------------------------------------------ |
| Linux (64-bit)   | `.deb` · 108 MB | [Download](https://github.com/Ankitdhiman0/Corestat/releases/download/v1.0.0/corestat-1.0.0-amd64.deb) |
| Windows (64-bit) | `.exe` · 128 MB | [Download](https://github.com/Ankitdhiman0/Corestat/releases/download/v1.0.0/corestat-1.0.0-setup.exe) |

### Installation

**Linux (Debian / Ubuntu)**

Download the `.deb` package and install it:

```bash
sudo apt install ./corestat-1.0.0-amd64.deb
```

**Windows**

Download the `.exe` installer, run it, and follow the installation wizard.

### Checksums (SHA-256)

Verify your downloaded files using these SHA-256 checksums.

| File           | SHA-256                                                            |
| -------------- | ------------------------------------------------------------------ |
| Linux `.deb`   | `16eb16c9bf6d906ae97552cc546118250f1f8945362a91cfc6e751a8e91aea67` |
| Windows `.exe` | `a41f398d8fcbac5e97a881d4feb94f1e29c774d33c2cc184e4c2586f01c14a6c` |

**Verify on Linux:**

```bash
sha256sum corestat-1.0.0-amd64.deb
```

**Verify on Windows (Command Prompt):**

```cmd
certutil -hashfile corestat-1.0.0-setup.exe SHA256
```

### Previous Releases

Find previous versions, release notes, and additional downloads on the [GitHub Releases page](https://github.com/Ankitdhiman0/Corestat/releases).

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
