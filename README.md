# Corestat

**A modern, cross-platform desktop system information and resource monitor.**

Corestat is an open-source desktop application built with Electron and React, designed to bring detailed hardware specifications, system diagnostics, and real-time resource monitoring together in one clean, responsive interface.

[Download Latest Release](https://github.com/Ankitdhiman0/Corestat/releases/latest) · [Report a Bug](https://github.com/Ankitdhiman0/Corestat/issues) · [Request a Feature](https://github.com/Ankitdhiman0/Corestat/issues)

---

## Overview

Corestat gives you a unified view of your machine's hardware and live performance without clutter:

- **System Overview** — At-a-glance hardware summary, OS details, and real-time resource utilization.
- **Hardware Inspection** — Detailed breakdown of CPU, memory, storage disks, GPU, displays, battery health, audio devices, USB peripherals, and thermal/hardware sensors.
- **Live Process & Network Monitoring** — Inspect running processes with per-process CPU and memory usage, search, sorting, filtering, and live network interface statistics.
- **Modern Desktop UI** — Dark-themed, sidebar-driven interface with interactive charts, smooth navigation, and responsive layouts.

---

## Screenshots

<!-- Add application screenshots here -->

---

## Downloads

### Latest Release — v1.1.0

All packages are available on the official GitHub release page.

| Platform                                      | Package   | Download                                                                |
| --------------------------------------------- | --------- | ----------------------------------------------------------------------- |
| Windows (64-bit)                              | `.exe`    | [Download Installer](https://github.com/Ankitdhiman0/Corestat/releases) |
| Linux — Debian / Ubuntu / Linux Mint (64-bit) | `.deb`    | [Download Package](https://github.com/Ankitdhiman0/Corestat/releases)   |
| Linux — Arch Linux (64-bit)                   | `.pacman` | [Download Package](https://github.com/Ankitdhiman0/Corestat/releases)   |

[View All Releases](https://github.com/Ankitdhiman0/Corestat/releases)

---

## Installation

### Windows

1. Open the [v1.1.0 release page](https://github.com/Ankitdhiman0/Corestat/releases).
2. Download `corestat-1.1.0-setup.exe`.
3. Run the installer and follow the setup wizard.

**Note on Windows SmartScreen / Microsoft Edge Warnings**

Corestat is an independent open-source project and its Windows `.exe` installer is currently unsigned. Because new releases start with low download reputation, Edge or Windows Defender SmartScreen may show a warning:

- **Microsoft Edge:** Hover over the blocked download → click `...` → Keep → Show more → Keep anyway.
- **Windows SmartScreen:** Click More info → Run anyway.

Once published, you can verify the integrity of the downloaded file using its SHA-256 checksum below before running it.

### Linux — Debian / Ubuntu / Linux Mint

1. Download `corestat-1.1.0-amd64.deb` from the [GitHub release page](https://github.com/Ankitdhiman0/Corestat/releases).
2. Open a terminal in the download directory.
3. Install using:

```bash
sudo apt install ./corestat-1.1.0-amd64.deb
```

### Linux — Arch Linux

1. Download `corestat-1.1.0-x64.pacman` from the [GitHub release page](https://github.com/Ankitdhiman0/Corestat/releases).
2. Open a terminal in the download directory.
3. Install using:

```bash
sudo pacman -U ./corestat-1.1.0-x64.pacman
```

---

## Checksums (SHA-256)

Verify your downloaded files against the official SHA-256 checksums before installation.

<!-- Add SHA-256 checksums after building and testing release packages -->

| File                        | SHA-256                                                            |
| --------------------------- | ------------------------------------------------------------------ |
| `corestat-1.1.0-setup.exe`  | `e1a11834a112ad7a7e29c972d322725a548cd7d99c02253943a8c8345713dd90` |
| `corestat-1.1.0-amd64.deb`  | `8e745be9fa73a962d0589b86a1fa73208a54b1915eee22058d6757809f8e31ad` |
| `corestat-1.1.0-x64.pacman` | `42265ed48c12d880ada0be09a84b86c18f24411e82bbfe8cf4d944aa771cd6d4` |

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
| Support Backend    | Cloudflare Workers, Resend               |

---

## Security Architecture

Corestat is built following Electron security best practices:

- **Context Isolation** enabled across renderer windows.
- **Node Integration** disabled in the renderer process.
- **Sandboxed Renderer** with strictly scoped APIs exposed via `contextBridge`.
- **Navigation & Link Hardening** restricting in-app navigation and safely routing external `https:` / `http:` links to the system browser.
- **Content Security Policy (CSP)** enforced on the renderer.
- **Serverless Support Relay** keeping email API keys (`RESEND_API_KEY`) and destination addresses strictly inside Cloudflare Workers rather than bundling credentials in the desktop app.

---

## Support Email Worker (`corestat-email-worker`)

The in-app **Support** page does not bundle any email provider API keys in the Electron binary. Instead, requests are handled by a dedicated **Cloudflare Worker** (`corestat-email-worker/`) backed by **Resend**.

### How It Works

```text
Support Page (React) ──POST /api/email──► Cloudflare Worker ──HTTPS──► Resend API ──► Support Inbox
  (src/utils/email.js)                     (src/index.js)             (RESEND_API_KEY)
```

1. **Client Request (`src/utils/email.js`)** — Submits `{ name, email, category, subject, message }` as JSON to `VITE_WORKER_EMAIL_API_URL`.
2. **Validation & Hardening (`corestat-email-worker/src/index.js`)** — Handles CORS preflight, enforces `POST /api/email`, verifies `application/json`, caps payload size (`15 KB`), and validates/sanitizes all fields and email formatting.
3. **Templating (`corestat-email-worker/src/emailTemplate.js`)** — Escapes all user inputs to prevent HTML injection and builds an HTML + plain-text email with IST timestamp and reply metadata.
4. **Delivery** — Calls `https://api.resend.com/emails` using server-side `env.RESEND_API_KEY`, hardcoded `env.RESEND_FROM` / `env.SUPPORT_TO`, and sets `reply_to` to the user's email address.

### Worker Configuration

Inside `corestat-email-worker/`, configure the following environment variables and secrets:

| Name             | Type     | Description                                                                  |
| ---------------- | -------- | ---------------------------------------------------------------------------- |
| `RESEND_API_KEY` | Secret   | Your Resend API key (`re_...`), stored encrypted via Wrangler or Dashboard.  |
| `RESEND_FROM`    | Variable | Verified sender (e.g. `Corestat Support <onboarding@resend.dev>` or domain). |
| `SUPPORT_TO`     | Variable | Destination inbox email address where support messages are delivered.        |

For local Worker testing, create `corestat-email-worker/.dev.vars` (gitignored):

```env
RESEND_API_KEY=re_your_api_key
RESEND_FROM=Corestat Support <onboarding@resend.dev>
SUPPORT_TO=your-email@example.com
```

### Worker Local Development & Deployment

```bash
cd corestat-email-worker
npm install

# Run locally (http://127.0.0.1:8787/api/email)
npx wrangler dev

# Set production secret on Cloudflare
npx wrangler secret put RESEND_API_KEY

# Deploy Worker
npx wrangler deploy --keep-vars
```

_(Use `--keep-vars` if `RESEND_FROM` and `SUPPORT_TO` are configured in the Cloudflare Dashboard rather than `wrangler.toml`.)_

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
```

_(Optional)_ To connect the Support contact form to your Worker locally, create a `.env` file in the project root (or copy `.env.example`):

```env
VITE_WORKER_EMAIL_API_URL=https://your-worker.workers.dev/api/email
```

Start the desktop app in development mode:

```bash
npm run dev
```

_(For CI/CD builds, set `VITE_WORKER_EMAIL_API_URL` as a GitHub Actions Repository Secret so Vite injects the Worker endpoint at build time.)_

---

## Project Structure

```text
corestat/
├── corestat-email-worker/
│   ├── src/
│   │   ├── emailTemplate.js
│   │   └── index.js
│   ├── package.json
│   ├── package-lock.json
│   └── wrangler.toml
├── electron/
│   ├── assets/
│   │   ├── appx/
│   │   ├── icons/
│   │   └── images/
│   ├── ipc/
│   │   ├── system.ipc.js
│   │   └── window.ipc.js
│   ├── main.js
│   ├── preload.js
│   └── services/
│       ├── audio.service.js
│       ├── battery.service.js
│       ├── cpu.service.js
│       ├── disk.service.js
│       ├── display.service.js
│       ├── gpu.service.js
│       ├── hardware.service.js
│       ├── memory.service.js
│       ├── monitoring.service.js
│       ├── network.service.js
│       ├── os.service.js
│       ├── process.service.js
│       ├── sensor.service.js
│       ├── system.service.js
│       ├── usb.service.js
│       └── window.service.js
├── public/
├── src/
│   ├── components/
│   ├── config/
│   ├── hooks/
│   ├── layouts/
│   ├── LogoFile/
│   ├── pages/
│   ├── utils/
│   │   └── email.js
│   ├── App.jsx
│   ├── index.css
│   └── main.jsx
├── index.html
├── LICENSE
├── package.json
├── package-lock.json
├── Privacy.md
├── README.md
└── vite.config.mjs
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
