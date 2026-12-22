# Corestat

**A modern, cross-platform desktop system information and resource monitor.**

Corestat is an open-source desktop application built with Electron and React, designed to bring detailed hardware specifications, system diagnostics, and real-time resource monitoring together in one clean, responsive interface.

[Download Latest Release](https://github.com/Ankitdhiman0/Corestat/releases/latest) · [Report a Bug](https://github.com/Ankitdhiman0/Corestat/issues) · [Request a Feature](https://github.com/Ankitdhiman0/Corestat/issues)

---

## Overview

Corestat gives you a unified view of your machine's hardware and live performance without clutter:

- **System Overview** — At-a-glance hardware summary, OS details, and real-time resource utilization.
- **Hardware Inspection** — Detailed breakdown of CPU, memory, storage disks, GPU, displays, battery health, audio devices, USB peripherals, and thermal/hardware sensors.
- **Live Process & Network Monitoring** — Inspect running processes with per-process CPU and memory usage, search, sorting, filtering, process termination, and live network interface statistics.
- **Modern Desktop UI** — Dark-themed, sidebar-driven interface with interactive charts, smooth navigation, and responsive layouts.

---

## Screenshots

<!-- Add application screenshots here -->

---

## Downloads

### Latest Release — v1.1.0

All packages are available on the official GitHub release page.

| Platform                                      | Package   | Download                                                                           |
| --------------------------------------------- | --------- | ---------------------------------------------------------------------------------- |
| Windows (64-bit)                              | `.exe`    | [Download Installer](https://github.com/Ankitdhiman0/Corestat/releases/tag/v1.1.0) |
| Linux — Debian / Ubuntu / Linux Mint (64-bit) | `.deb`    | [Download Package](https://github.com/Ankitdhiman0/Corestat/releases/tag/v1.1.0)   |
| Linux — Arch Linux (64-bit)                   | `.pacman` | [Download Package](https://github.com/Ankitdhiman0/Corestat/releases/tag/v1.1.0)   |

[View All Releases](https://github.com/Ankitdhiman0/Corestat/releases)

---

## Installation

### Windows

1. Open the [v1.1.0 release page](https://github.com/Ankitdhiman0/Corestat/releases/tag/v1.1.0).
2. Download `corestat-1.1.0-setup.exe`.
3. Run the installer and follow the setup wizard.

**Note on Windows SmartScreen / Microsoft Edge Warnings**

Corestat is an independent open-source project and its Windows installer is currently unsigned. Because new releases start with low download reputation, Edge or Windows Defender SmartScreen may show a warning:

- **Microsoft Edge:** Hover over the blocked download → click `...` → Keep → Show more → Keep anyway.
- **Windows SmartScreen:** Click More info → Run anyway.

You can verify the integrity of the downloaded file using its SHA-256 checksum below before running it.

### Linux — Debian / Ubuntu / Linux Mint

1. Download `corestat-1.1.0-amd64.deb` from the [GitHub release page](https://github.com/Ankitdhiman0/Corestat/releases/tag/v1.1.0).
2. Open a terminal in the download directory.
3. Install using:

```bash
sudo apt install ./corestat-1.1.0-amd64.deb
```

### Linux — Arch Linux

1. Download `corestat-1.1.0-x64.pacman` from the [GitHub release page](https://github.com/Ankitdhiman0/Corestat/releases/tag/v1.1.0).
2. Open a terminal in the download directory.
3. Install using:

```bash
sudo pacman -U ./corestat-1.1.0-x64.pacman
```

---

## Checksums (SHA-256)

Verify your downloaded files against the official SHA-256 checksums before installation.

| File                        | SHA-256                                                            |
| --------------------------- | ------------------------------------------------------------------ |
| `corestat-1.1.0-setup.exe`  | `2a4be27fdf77763e533ea0e0b053744deeb4710e8176cd1432c074a208583152` |
| `corestat-1.1.0-amd64.deb`  | `e99204fdb5796fe3298faaf87f9758b87c8c7c7b9977d4ca46c9a7b3e55f3f84` |
| `corestat-1.1.0-x64.pacman` | `a9a5e287912f0852bda1411cc8aaf395ccbfc337123f30619e41623acc71819c` |

**Windows (Command Prompt):**

```cmd
certutil -hashfile corestat-1.1.0-setup.exe SHA256
```

**Windows (PowerShell):**

```powershell
Get-FileHash .\corestat-1.1.0-setup.exe -Algorithm SHA256
```

**Linux:**

```bash
sha256sum corestat-1.1.0-amd64.deb
sha256sum corestat-1.1.0-x64.pacman
```

---

## Platform Support

| Platform   | Status                  | Package Format |
| ---------- | ----------------------- | -------------- |
| Windows    | Supported (64-bit)      | `.exe` (NSIS)  |
| Ubuntu     | Supported (64-bit)      | `.deb`         |
| Debian     | Supported (64-bit)      | `.deb`         |
| Linux Mint | Supported (64-bit)      | `.deb`         |
| Arch Linux | Supported (64-bit)      | `.pacman`      |
| macOS      | Not currently supported | —              |

_Note: Available hardware metrics and sensor readings depend on OS permissions and hardware support._

---

## Tech Stack

| Layer              | Technologies                             |
| ------------------ | ---------------------------------------- |
| Desktop Runtime    | Electron, Node.js                        |
| Frontend           | React, React Router, Vite                |
| Styling & Icons    | Tailwind CSS, Lucide React, Simple Icons |
| Data Visualization | Recharts                                 |
| Motion             | GSAP, Lenis                              |
| System Telemetry   | `systeminformation`                      |
| IPC Architecture   | Electron IPC, Sandboxed Preload Bridge   |

---

## Security Architecture

Corestat is built following Electron security best practices:

- **Context Isolation** enabled across renderer windows.
- **Node Integration** disabled in the renderer process.
- **Sandboxed Renderer** with strictly scoped APIs exposed via `contextBridge`.
- **Navigation & Link Hardening** restricting in-app navigation and safely routing external `https:` / `http:` links to the system browser.
- **Content Security Policy (CSP)** enforced on the renderer.

---

## Local Development

### Prerequisites

- [Node.js](https://nodejs.org/)
- npm
- Git

### Setup

```bash
git clone https://github.com/Ankitdhiman0/Corestat.git
cd Corestat
npm install
npm run dev
```

---

## Project Structure

```text
corestat/
├── electron/
│   ├── assets/
│   ├── ipc/
│   │   ├── system.ipc.js
│   │   └── window.ipc.js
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
│   │   ├── usb.service.js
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
├── index.html
├── package.json
├── vite.config.mjs
└── README.md
```

---

## Contributing

Contributions, bug reports, and feature suggestions are always welcome.

Feel free to open an [issue](https://github.com/Ankitdhiman0/Corestat/issues) or submit a pull request.

---

## Author

**Ankit Dhiman**

- GitHub: [@Ankitdhiman0](https://github.com/Ankitdhiman0)
- Website: [ankitt.is-a.dev](https://ankitt.is-a.dev)

---

## License

Corestat is open-source software licensed under the [MIT License](LICENSE).

---

If you find Corestat useful, consider giving the repository a ⭐ on GitHub!
