import type {
  RemoteAppState,
  RemoteController,
} from "../state/remote-controller";
import { buildTlsTrustUrl, isSslPort } from "../protocol/url";
import { getRequiredElement, isEditableTarget } from "./dom";

interface ViewElements {
  readonly tvName: HTMLElement;
  readonly tvModel: HTMLElement;
  readonly hostForm: HTMLFormElement;
  readonly hostInput: HTMLInputElement;
  readonly wsPortSelect: HTMLSelectElement;
  readonly btnRefresh: HTMLButtonElement;
  readonly dotNetwork: HTMLElement;
  readonly labelNetwork: HTMLElement;
  readonly dotPower: HTMLElement;
  readonly labelPower: HTMLElement;
  readonly dotWs: HTMLElement;
  readonly labelWs: HTMLElement;
  readonly btnWsConnect: HTMLButtonElement;
  readonly btnClearToken: HTMLButtonElement;
  readonly labelLastChecked: HTMLElement;
  readonly wsBanner: HTMLElement;
  readonly wsBannerText: HTMLElement;
  readonly wsCertLink: HTMLAnchorElement;
  readonly btnWsRetry: HTMLButtonElement;
  readonly btnPowerToggle: HTMLButtonElement;
  readonly btnPowerFullOff: HTMLButtonElement;
  readonly btnUp: HTMLButtonElement;
  readonly btnDown: HTMLButtonElement;
  readonly btnLeft: HTMLButtonElement;
  readonly btnRight: HTMLButtonElement;
  readonly btnAccept: HTMLButtonElement;
  readonly btnBack: HTMLButtonElement;
  readonly btnHome: HTMLButtonElement;
  readonly btnMenu: HTMLButtonElement;
  readonly btnVolUp: HTMLButtonElement;
  readonly btnVolDown: HTMLButtonElement;
  readonly labelFeedback: HTMLElement;
}

function queryElements(): ViewElements {
  return {
    tvName: getRequiredElement("tv-name", HTMLElement),
    tvModel: getRequiredElement("tv-model", HTMLElement),
    hostForm: getRequiredElement("host-form", HTMLFormElement),
    hostInput: getRequiredElement("host-input", HTMLInputElement),
    wsPortSelect: getRequiredElement("ws-port-select", HTMLSelectElement),
    btnRefresh: getRequiredElement("btn-refresh", HTMLButtonElement),
    dotNetwork: getRequiredElement("dot-network", HTMLElement),
    labelNetwork: getRequiredElement("label-network", HTMLElement),
    dotPower: getRequiredElement("dot-power", HTMLElement),
    labelPower: getRequiredElement("label-power", HTMLElement),
    dotWs: getRequiredElement("dot-ws", HTMLElement),
    labelWs: getRequiredElement("label-ws", HTMLElement),
    btnWsConnect: getRequiredElement("btn-ws-connect", HTMLButtonElement),
    btnClearToken: getRequiredElement("btn-clear-token", HTMLButtonElement),
    labelLastChecked: getRequiredElement("label-last-checked", HTMLElement),
    wsBanner: getRequiredElement("ws-banner", HTMLElement),
    wsBannerText: getRequiredElement("ws-banner-text", HTMLElement),
    wsCertLink: getRequiredElement("ws-cert-link", HTMLAnchorElement),
    btnWsRetry: getRequiredElement("btn-ws-retry", HTMLButtonElement),
    btnPowerToggle: getRequiredElement("btn-power-toggle", HTMLButtonElement),
    btnPowerFullOff: getRequiredElement("btn-power-full-off", HTMLButtonElement),
    btnUp: getRequiredElement("btn-up", HTMLButtonElement),
    btnDown: getRequiredElement("btn-down", HTMLButtonElement),
    btnLeft: getRequiredElement("btn-left", HTMLButtonElement),
    btnRight: getRequiredElement("btn-right", HTMLButtonElement),
    btnAccept: getRequiredElement("btn-accept", HTMLButtonElement),
    btnBack: getRequiredElement("btn-back", HTMLButtonElement),
    btnHome: getRequiredElement("btn-home", HTMLButtonElement),
    btnMenu: getRequiredElement("btn-menu", HTMLButtonElement),
    btnVolUp: getRequiredElement("btn-vol-up", HTMLButtonElement),
    btnVolDown: getRequiredElement("btn-vol-down", HTMLButtonElement),
    labelFeedback: getRequiredElement("label-feedback", HTMLElement),
  };
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export class RemoteView {
  private readonly controller: RemoteController;
  private readonly el: ViewElements;
  private unsubscribe: (() => void) | null = null;
  private readonly handleKeyDownBound: (event: KeyboardEvent) => void;

  public constructor(controller: RemoteController) {
    this.controller = controller;
    this.el = queryElements();
    this.handleKeyDownBound = (event) => {
      this.handleKeyDown(event);
    };
  }

  public mount(): void {
    this.bindEvents();
    this.unsubscribe = this.controller.subscribe((state) => {
      this.render(state);
    });
    window.addEventListener("keydown", this.handleKeyDownBound);
  }

  public unmount(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    window.removeEventListener("keydown", this.handleKeyDownBound);
  }

  private bindEvents(): void {
    this.el.hostForm.addEventListener("submit", (event) => {
      event.preventDefault();
      this.controller.updateHost(this.el.hostInput.value);
    });

    this.el.wsPortSelect.addEventListener("change", () => {
      const parsed = Number.parseInt(this.el.wsPortSelect.value, 10);
      this.controller.updateWsPort(parsed);
    });

    this.el.btnRefresh.addEventListener("click", () => {
      void this.controller.refreshStatus();
    });

    this.el.btnWsConnect.addEventListener("click", () => {
      void this.controller.reconnectWs();
    });

    this.el.btnWsRetry.addEventListener("click", () => {
      void this.controller.reconnectWs();
    });

    this.el.btnClearToken.addEventListener("click", () => {
      this.controller.clearToken();
    });

    this.el.btnPowerToggle.addEventListener("click", () => {
      void this.controller.powerToggle();
    });

    this.el.btnPowerFullOff.addEventListener("click", () => {
      void this.controller.powerOffFull();
    });

    this.el.btnUp.addEventListener("click", () => {
      void this.controller.sendDirection("up");
    });

    this.el.btnDown.addEventListener("click", () => {
      void this.controller.sendDirection("down");
    });

    this.el.btnLeft.addEventListener("click", () => {
      void this.controller.sendDirection("left");
    });

    this.el.btnRight.addEventListener("click", () => {
      void this.controller.sendDirection("right");
    });

    this.el.btnAccept.addEventListener("click", () => {
      void this.controller.accept();
    });

    this.el.btnBack.addEventListener("click", () => {
      void this.controller.back();
    });

    this.el.btnHome.addEventListener("click", () => {
      void this.controller.home();
    });

    this.el.btnMenu.addEventListener("click", () => {
      void this.controller.quickMenu();
    });

    this.el.btnVolUp.addEventListener("click", () => {
      void this.controller.volumeUp();
    });

    this.el.btnVolDown.addEventListener("click", () => {
      void this.controller.volumeDown();
    });
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (isEditableTarget(event.target)) {
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    switch (event.key) {
      case "ArrowUp":
        event.preventDefault();
        void this.controller.sendDirection("up");
        break;
      case "ArrowDown":
        event.preventDefault();
        void this.controller.sendDirection("down");
        break;
      case "ArrowLeft":
        event.preventDefault();
        void this.controller.sendDirection("left");
        break;
      case "ArrowRight":
        event.preventDefault();
        void this.controller.sendDirection("right");
        break;
      case "Enter":
        event.preventDefault();
        void this.controller.accept();
        break;
      case "Escape":
      case "Backspace":
        event.preventDefault();
        void this.controller.back();
        break;
      case "+":
      case "=":
        event.preventDefault();
        void this.controller.volumeUp();
        break;
      case "-":
      case "_":
        event.preventDefault();
        void this.controller.volumeDown();
        break;
      case "h":
      case "H":
        event.preventDefault();
        void this.controller.home();
        break;
      case "q":
      case "Q":
        event.preventDefault();
        void this.controller.quickMenu();
        break;
      default:
        break;
    }
  }

  private render(state: RemoteAppState): void {
    this.renderHeader(state);
    this.renderStatusBadges(state);
    this.renderWsStatus(state);
    this.renderButtons(state);
    this.renderFeedback(state);
  }

  private renderHeader(state: RemoteAppState): void {
    this.el.tvName.textContent = "Samsung Smart TV";
    const scheme = isSslPort(state.wsPort) ? "wss" : "ws";
    this.el.tvModel.textContent = `${scheme}://${state.host}:${String(state.wsPort)}`;

    if (document.activeElement !== this.el.hostInput) {
      this.el.hostInput.value = state.host;
    }
    if (document.activeElement !== this.el.wsPortSelect) {
      this.el.wsPortSelect.value = String(state.wsPort);
    }

    const seconds = Math.round(state.pollIntervalMs / 1000);
    if (state.status.network === "unpaired") {
      this.el.labelLastChecked.textContent =
        "Click Connect or any button to pair · auto-checks every 5s once paired";
    } else if (state.status.lastCheckedAt !== undefined) {
      this.el.labelLastChecked.textContent = `WS checked ${formatTime(state.status.lastCheckedAt)} · every ${String(seconds)}s`;
    } else {
      this.el.labelLastChecked.textContent = `Checking WebSocket every ${String(seconds)}s…`;
    }
  }

  private renderStatusBadges(state: RemoteAppState): void {
    switch (state.status.network) {
      case "online":
        this.el.dotNetwork.className = "h-2.5 w-2.5 rounded-full bg-emerald-400";
        this.el.labelNetwork.className = "text-sm font-semibold text-emerald-300";
        this.el.labelNetwork.textContent = "Open";
        break;
      case "offline":
        this.el.dotNetwork.className = "h-2.5 w-2.5 rounded-full bg-rose-500";
        this.el.labelNetwork.className = "text-sm font-semibold text-rose-300";
        this.el.labelNetwork.textContent = "Unavailable";
        break;
      case "unpaired":
        this.el.dotNetwork.className = "h-2.5 w-2.5 rounded-full bg-slate-500";
        this.el.labelNetwork.className = "text-sm font-semibold text-slate-300";
        this.el.labelNetwork.textContent = "Not Paired";
        break;
      case "checking":
        this.el.dotNetwork.className =
          "h-2.5 w-2.5 rounded-full bg-amber-400 animate-pulse";
        this.el.labelNetwork.className = "text-sm font-semibold text-amber-300";
        this.el.labelNetwork.textContent = "Checking…";
        break;
    }

    switch (state.status.power) {
      case "on":
        this.el.dotPower.className = "h-2.5 w-2.5 rounded-full bg-sky-400";
        this.el.labelPower.className = "text-sm font-semibold text-sky-300";
        this.el.labelPower.textContent = "On";
        break;
      case "off":
        this.el.dotPower.className = "h-2.5 w-2.5 rounded-full bg-slate-500";
        this.el.labelPower.className = "text-sm font-semibold text-slate-300";
        this.el.labelPower.textContent = "Off";
        break;
      case "unknown":
        this.el.dotPower.className = "h-2.5 w-2.5 rounded-full bg-slate-600";
        this.el.labelPower.className = "text-sm font-semibold text-slate-400";
        this.el.labelPower.textContent = "Unknown";
        break;
    }
  }

  private renderWsStatus(state: RemoteAppState): void {
    const { ws } = state;
    this.el.btnClearToken.classList.toggle("hidden", !ws.hasToken);
    this.el.btnWsConnect.textContent =
      ws.status === "connected" ? "Connected" : "Connect";
    this.el.btnWsConnect.disabled =
      ws.status === "connected" || state.busyLabel !== undefined;

    switch (ws.status) {
      case "connected":
        this.el.dotWs.className = "h-2 w-2 shrink-0 rounded-full bg-emerald-400";
        this.el.labelWs.textContent = `Remote WS: Connected (:${String(state.wsPort)})`;
        break;
      case "connecting":
        this.el.dotWs.className =
          "h-2 w-2 shrink-0 rounded-full bg-amber-400 animate-pulse";
        this.el.labelWs.textContent = "Remote WS: Connecting…";
        break;
      case "awaiting_approval":
        this.el.dotWs.className =
          "h-2 w-2 shrink-0 rounded-full bg-sky-400 animate-pulse";
        this.el.labelWs.textContent = "Remote WS: Approve on TV…";
        break;
      case "unauthorized":
        this.el.dotWs.className = "h-2 w-2 shrink-0 rounded-full bg-rose-500";
        this.el.labelWs.textContent = "Remote WS: Denied on TV";
        break;
      case "error":
        this.el.dotWs.className = "h-2 w-2 shrink-0 rounded-full bg-rose-500";
        this.el.labelWs.textContent = "Remote WS: Unavailable";
        break;
      case "disconnected":
        this.el.dotWs.className = "h-2 w-2 shrink-0 rounded-full bg-slate-500";
        this.el.labelWs.textContent = ws.hasToken
          ? "Remote WS: Disconnected (paired)"
          : "Remote WS: Ready (connects on click)";
        break;
    }

    const showBanner =
      ws.status === "awaiting_approval" ||
      ws.status === "unauthorized" ||
      ws.status === "error";

    this.el.wsBanner.classList.toggle("hidden", !showBanner);

    if (showBanner) {
      if (ws.status === "awaiting_approval") {
        this.el.wsBannerText.textContent =
          "Check your TV screen and select Allow to pair this remote.";
      } else {
        this.el.wsBannerText.textContent =
          ws.errorMessage ?? "Unable to connect to the TV WebSocket API.";
      }

      const showCertLink =
        isSslPort(state.wsPort) &&
        (ws.likelyTlsCertificateError ||
          (ws.status === "error" &&
            (ws.errorMessage?.toLowerCase().includes("certificate") ?? false)));
      this.el.wsCertLink.classList.toggle("hidden", !showCertLink);
      if (showCertLink) {
        try {
          this.el.wsCertLink.href = buildTlsTrustUrl(state.host, state.wsPort);
        } catch {
          this.el.wsCertLink.classList.add("hidden");
        }
      }
    }
  }

  private renderButtons(state: RemoteAppState): void {
    const busy = state.busyLabel !== undefined;

    this.el.btnPowerToggle.disabled = busy;
    this.el.btnPowerFullOff.disabled = busy;
    this.el.btnUp.disabled = busy;
    this.el.btnDown.disabled = busy;
    this.el.btnLeft.disabled = busy;
    this.el.btnRight.disabled = busy;
    this.el.btnAccept.disabled = busy;
    this.el.btnBack.disabled = busy;
    this.el.btnHome.disabled = busy;
    this.el.btnMenu.disabled = busy;
    this.el.btnVolUp.disabled = busy;
    this.el.btnVolDown.disabled = busy;
  }

  private renderFeedback(state: RemoteAppState): void {
    if (state.busyLabel !== undefined) {
      this.el.labelFeedback.className = "text-xs font-medium text-sky-300";
      this.el.labelFeedback.textContent = state.busyLabel;
      return;
    }

    if (state.feedback !== undefined) {
      switch (state.feedback.kind) {
        case "success":
          this.el.labelFeedback.className = "text-xs text-emerald-300";
          break;
        case "error":
          this.el.labelFeedback.className = "text-xs text-rose-300";
          break;
        case "info":
          this.el.labelFeedback.className = "text-xs text-slate-300";
          break;
      }
      this.el.labelFeedback.textContent = `${state.feedback.message} (${formatTime(state.feedback.at)})`;
      return;
    }

    if (state.status.network === "offline" && state.status.errorMessage !== undefined) {
      this.el.labelFeedback.className = "text-xs text-rose-300";
      this.el.labelFeedback.textContent = state.status.errorMessage;
      return;
    }

    this.el.labelFeedback.className = "text-xs text-slate-400";
    this.el.labelFeedback.textContent =
      "Ready. WebSocket status updates every 5 seconds once paired.";
  }
}
