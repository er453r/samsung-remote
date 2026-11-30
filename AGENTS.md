# AGENTS.md — Engineering Guide & Architectural Insights

This repository is a zero-backend, single-file browser remote control for Samsung Tizen Smart TVs, inspired by the Python library [**xchwarze/samsung-tv-ws-api**](https://github.com/xchwarze/samsung-tv-ws-api).

---

## 1. Core Architectural Constraint: WebSocket-Only (No REST)

> **Do NOT re-introduce browser `fetch()` / HTTP REST calls to the TV's `/api/v2/` endpoint.**

- **Why REST is intentionally excluded:** When deployed to any non-localhost origin (e.g., behind Nginx/Docker or on a LAN/HTTPS host), browsers block `fetch("http://<tv>:8001/api/v2/")` due to **CORS** (Samsung TVs omit `Access-Control-Allow-Origin`), **Private Network Access (PNA)**, and/or **Mixed Content** (HTTPS page → HTTP `:8001`).
- **Why WebSockets work:** Browser `WebSocket` connections (`wss://<tv>:8002/...` or `ws://<tv>:8001/...`) are not subject to CORS. Once the user accepts the TV's self-signed TLS certificate on port `8002` in their browser, `wss://` works reliably from non-localhost deployments.
- **Certificate trust link exception:** [`buildTlsTrustUrl`](src/protocol/url.ts) builds `https://<host>:8002/api/v2/` **strictly** for an `<a target="_blank">` link so the user can open a browser tab and trust the self-signed certificate. Never fetch this URL from JavaScript.
- **No button lockouts:** Never disable remote or power buttons based on an `"offline"` or `"unpaired"` status. Only disable controls while an action is actively in flight (`busyLabel !== undefined`). Pressing any button should attempt to connect/send over WebSocket directly and surface real WebSocket errors in feedback.

---

## 2. Samsung Tizen WebSocket Protocol Reference

Protocol semantics mirror [`xchwarze/samsung-tv-ws-api`](https://github.com/xchwarze/samsung-tv-ws-api) (`samsungtvws/connection.py`, `remote.py`, `event.py`):

### Connection URLs
- **Modern Tizen TVs (2018+, TLS + token auth, default port `8002`):**
  ```text
  wss://<host>:8002/api/v2/channels/samsung.remote.control?name=<BASE64_CLIENT_NAME>[&token=<TOKEN>]
  ```
- **Legacy Tizen TVs (2016–2017, non-TLS, port `8001`):**
  ```text
  ws://<host>:8001/api/v2/channels/samsung.remote.control?name=<BASE64_CLIENT_NAME>
  ```
- Client name encoding uses UTF-8-safe Base64 ([`encodeClientName`](src/protocol/url.ts)), matching `helper.serialize_string` in `samsungtvws`.
- Omit `token` on port `8001` or when no token is saved yet.

### Handshake & Inbound Events (`src/protocol/events.ts`)
- **Ignored startup events** (keep waiting for handshake completion):
  - `ed.edenTV.update`
  - `ms.voiceApp.hide`
  - `ms.remote.touchEnable`
  - `ms.remote.touchDisable`
- **Terminal / actionable events:**
  - `ms.channel.connect` → handshake succeeded; persist `data.token` per host in [`TokenStore`](src/transport/token-storage.ts) if present.
  - `ms.channel.unauthorized` → user denied pairing on TV screen; transition to `"unauthorized"` and pause automatic background retries.
  - `ms.channel.timeOut` → TV firmware handshake timeout; reject cleanly.
  - `ms.error` → surface `data.message`.

### Remote Key Commands (`src/protocol/commands.ts`, `src/protocol/keys.ts`)
All key presses send JSON over the open `samsung.remote.control` WebSocket:
```json
{
  "method": "ms.remote.control",
  "params": {
    "Cmd": "Click",
    "DataOfCmd": "KEY_POWER",
    "Option": "false",
    "TypeOfRemote": "SendRemoteKey"
  }
}
```
- **Click:** `Cmd: "Click"`
- **Long Press / Hold** (e.g., 3s Full Power Off for Samsung *The Frame* TVs): `Cmd: "Press"` → sleep `fullOffHoldMs` (`3000` ms) → `Cmd: "Release"` in a `finally` block (matching `SendRemoteKey.hold` in `samsungtvws`).

### Known Samsung Tizen Protocol Caveats (Important!)
1. **No `PowerState` in WebSocket:** `ms.channel.connect` only returns `{ id, clients, token }` — there is no `samsung.remote.control` query for `PowerState` or device metadata. In this app, power/availability status is derived from whether the WebSocket is open (`On` / `Open`) or unavailable (`Off` / `Unavailable`), checked every 5 seconds by [`StatusPoller`](src/state/status-poller.ts).
2. **Standby / Art Mode behavior:** Modern Tizen TVs (including *The Frame* in Art Mode) may keep the WebSocket daemon alive during network standby and only drop it in deep sleep.
3. **No discrete power keys:** Most Tizen TVs (2016+) ignore `KEY_POWERON` / `KEY_POWEROFF` over WebSocket. Only `KEY_POWER` (toggle) and 3-second `KEY_POWER` hold (full off) are reliable.
4. **No browser Wake-on-LAN:** Waking a TV from deep offline requires a UDP WoL magic packet, which browser JS cannot send directly.
5. **Avoid pairing-popup spam:** Never auto-connect on a background timer when port `8002` has no saved token (`!hasToken`). Doing so pops up an "Allow" modal on the TV every 5 seconds. Wait for an explicit user action (`Connect`, `Refresh`, or any remote key), and once paired, auto-monitor on the 5s interval.
6. **Paired vs. Unpaired TLS errors:** A pre-open WebSocket failure on port `8002` is flagged as `likelyTlsCertificateError: true` only when `!hasSavedToken`. When already paired, a pre-open failure usually means the TV is powered off/unreachable and must NOT permanently halt periodic reconnection probes.

---

## 3. Codebase Layering & File Map

Keep strict unidirectional dependencies between layers:

```text
src/
├── config/defaults.ts          # RemoteAppConfig & DEFAULT_CONFIG (host, wsPort, timeouts, intervals)
├── protocol/                   # Pure, browser-agnostic Samsung protocol definitions (no I/O)
│   ├── keys.ts                 # REMOTE_KEYS, RemoteKey, Direction, DIRECTION_TO_KEY
│   ├── types.ts                # Command payloads & discriminated WsInboundEvent union
│   ├── commands.ts             # buildRemoteKeyCommand, serializeCommand
│   ├── events.ts               # WS_EVENTS, parseWsMessage, isIgnoredStartupEvent
│   └── url.ts                  # buildRemoteWsUrl, buildTlsTrustUrl, encodeClientName, isSslPort
├── transport/                  # Browser I/O adapters with injected seams for Node unit tests
│   ├── token-storage.ts        # TokenStore, LocalStorageTokenStore, MemoryTokenStore
│   └── ws-client.ts            # TvWsClient, BrowserTvWsClient, WebSocketLike, WebSocketFactory
├── state/                      # Pure state derivation, WS interval polling, app controller
│   ├── tv-status.ts            # TvStatusSnapshot, deriveTvStatusFromWs
│   ├── status-poller.ts        # StatusPoller (5s WS open/availability check + live WS subscription)
│   └── remote-controller.ts    # RemoteController, RemoteAppState, command orchestration
├── ui/                         # Thin DOM binding & rendering layer
│   ├── dom.ts                  # getRequiredElement (runtime instanceof check), isEditableTarget
│   └── remote-view.ts          # RemoteView (mounts DOM listeners, keyboard shortcuts, renders state)
├── styles.css                  # Tailwind CSS v4 entrypoint (@import "tailwindcss";)
└── main.ts                     # Composition root & beforeunload cleanup
```

### Testability Seam Rules
Vitest runs in the **`node`** environment ([`vitest.config.ts`](vitest.config.ts)), not jsdom:
- Keep `protocol/`, `transport/`, and `state/` free of direct `window` / `document` globals (or guard/inject them cleanly as in `LocalStorageTokenStore` and `BrowserTvWsClientOptions`).
- Inject `webSocketFactory`, `sleepFn`, `tokenStore`, and `nowFn` so tests remain fast, deterministic, and fake-timer-friendly (`vi.useFakeTimers()`).

---

## 4. Strict Type-Safe TypeScript Standards

[`tsconfig.json`](tsconfig.json) enforces maximal TypeScript strictness. **Every change must satisfy all of these without relaxing compiler options:**

- `strict: true`
- `noUncheckedIndexedAccess: true`
- `exactOptionalPropertyTypes: true`
- `noImplicitOverride: true`
- `noImplicitReturns: true`
- `noFallthroughCasesInSwitch: true`
- `noUnusedLocals: true`
- `noUnusedParameters: true`
- `verbatimModuleSyntax: true`
- `isolatedModules: true`

### Mandatory Coding Rules
1. **No `any` — ever.** Use `unknown` at I/O boundaries (JSON parsing, `catch (error: unknown)`, WebSocket `MessageEvent<unknown>`) and narrow via explicit type guards (e.g., `isRecord`, `typeof`, `instanceof`).
2. **No unsafe type assertions (`as Foo`) or non-null assertions (`!`).** Prefer runtime narrowing (`getRequiredElement(id, HTMLButtonElement)`) and explicit checks over assertions.
3. **Immutable data models.** Mark interface properties and collections `readonly` (`readonly status: ...`, `Readonly<Record<...>>`, `ReadonlySet<string>`). Emit fresh snapshot objects instead of mutating state in place.
4. **Discriminated unions + exhaustive handling.** Model protocol events (`WsInboundEvent`) and finite UI states (`WsConnectionStatus`, `TvNetworkStatus`, `TvPowerStatus`) as closed string literal unions / discriminated unions. Handle every branch explicitly.
5. **Respect `exactOptionalPropertyTypes`.** When an optional property may explicitly receive `undefined`, type it as `prop?: T | undefined`.
6. **Respect `verbatimModuleSyntax`.** Always use `import type` (or inline `type` specifiers) for type-only imports.
7. **Explicit public method return types and accessibility modifiers** (`public` / `private`) consistent with existing classes.
8. **Respect `noUncheckedIndexedAccess`.** Always handle `undefined` when indexing arrays or records.

---

## 5. Development, Build & Verification Workflow

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Vite dev server |
| `npm run typecheck` | Run `tsc --noEmit` with all strict flags |
| `npm test` | Run Vitest suite (`tests/**/*.test.ts`) |
| `npm run build` | Typecheck + build single-file `dist/index.html` (`vite-plugin-singlefile`) |
| `npm run preview` | Preview built bundle locally |

### Packaging & Deployment
- [`vite.config.ts`](vite.config.ts) uses `vite-plugin-singlefile` to inline all JS and Tailwind CSS into a single `dist/index.html`.
- [`Dockerfile`](Dockerfile) builds `dist/index.html` in a `node:22-alpine` stage and serves it from `nginx:alpine-slim` using [`nginx.conf`](nginx.conf).

### Required Verification Checklist Before Completing Any Task
1. Run `npm run typecheck && npm test && npm run build` and verify all three succeed with zero errors/warnings.
2. Confirm no REST / `fetch()` calls to the TV were introduced.
3. Update or add unit tests under `tests/` covering any changed protocol, transport, or state behavior.
4. If DOM element IDs change in [`index.html`](index.html), verify [`queryElements()`](src/ui/remote-view.ts) in [`src/ui/remote-view.ts`](src/ui/remote-view.ts) matches every ID and element constructor exactly.
