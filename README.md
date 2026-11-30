# Samsung TV Web Remote

A lightweight, single-file browser remote control for **Samsung Tizen Smart TVs**, communicating purely over **WebSockets** with zero backend dependencies.

Inspired by [**xchwarze/samsung-tv-ws-api**](https://github.com/xchwarze/samsung-tv-ws-api).

---

## Features

- **WebSocket-Only Transport** — Works from both `localhost` and non-localhost / Docker / HTTPS deployments without running into TV REST CORS or mixed-content blocks.
- **Live Status & Power Monitoring** — Checks every 5 seconds whether the TV WebSocket is open (`On`) or unavailable (`Off`) once paired, updating immediately when the TV disconnects.
- **Power Controls** — Standard **Power** toggle (`KEY_POWER`) and **Full Off (3s)** hold (powers Samsung *The Frame* TVs completely off instead of entering Art Mode).
- **Full Navigation & Volume** — D-Pad, Accept, Back, Home, Quick Settings, and Volume Up/Down with full keyboard shortcut support.
- **Automatic Token Persistence** — Saves the pairing token per TV IP in `localStorage` so you only approve the connection on your TV once.
- **Port `8002` (WSS) & `8001` (WS)** — Defaults to secure port `8002` for 2018+ TVs, with a port selector for older 2016–2017 models.
- **Single-File Build & Docker Ready** — Bundles into a single `dist/index.html` and ships with a lightweight Nginx `Dockerfile`.

---

## Quick Start

### Local Development
```bash
npm install
npm run dev
```

### Production Build (Single-File Bundle)
```bash
npm run build
# Output: dist/index.html
```

### Docker (Nginx)
```bash
docker build -t samsung-tv-web-remote .
docker run -p 8080:80 samsung-tv-web-remote
```

Then open `http://<your-host>:8080` in a browser on the same local network as your TV.

---

## First-Time TV Setup (Port 8002)

Modern Samsung TVs (2018+) serve the WebSocket API over `wss://` on port `8002` using a self-signed certificate and token authentication:

1. **Enter your TV's IP address** (default `192.168.1.4`) and click **Set IP**.
2. **Trust the TV's self-signed certificate:** Click **Connect**. If the banner shows **Trust TV Certificate (Port 8002) ↗**, open the link in a new tab, accept the browser's security warning, close that tab, and click **Retry Connection**.
3. **Approve on the TV:** Select **Allow** on the prompt shown on your TV screen. The pairing token is saved in `localStorage` automatically, and 5-second WebSocket status checks will start automatically.

> **Older Samsung TVs (2016–2017):** Switch the port selector next to the IP field from `8002` to `8001` (`ws://`, no TLS certificate or token required).

---

## Keyboard Shortcuts

| Key | Action |
| :--- | :--- |
| `Arrow Keys` | D-Pad Up / Down / Left / Right |
| `Enter` | Accept (`KEY_ENTER`) |
| `Esc` / `Backspace` | Back (`KEY_RETURN`) |
| `+` / `=` | Volume Up (`KEY_VOLUP`) |
| `-` / `_` | Volume Down (`KEY_VOLDOWN`) |
| `H` | Home (`KEY_HOME`) |
| `Q` | Quick Settings (`KEY_MORE`) |

---

## Notes & Limitations

- **Power status is inferred from WebSocket availability:** Samsung's `samsung.remote.control` WebSocket does not expose a separate `PowerState` field. If a TV keeps its WebSocket server alive during network standby (or *The Frame* Art Mode), it will still appear as open/on until it enters deep sleep.
- **Deep offline wake-up:** Turning a TV on from deep sleep (when its WebSocket server is unreachable) requires Wake-on-LAN (UDP magic packet), which browsers cannot send directly.

---

## Scripts

```bash
npm run dev        # Start Vite dev server
npm run typecheck  # Strict TypeScript check (tsc --noEmit)
npm test           # Run Vitest unit tests
npm run build      # Typecheck + build single-file dist/index.html
```

For architecture notes, protocol details, and strict TypeScript guidelines, see [AGENTS.md](./AGENTS.md).
