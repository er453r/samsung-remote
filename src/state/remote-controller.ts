import type { RemoteAppConfig } from "../config/defaults";
import {
  DIRECTION_TO_KEY,
  REMOTE_KEYS,
  type Direction,
  type RemoteKey,
} from "../protocol/keys";
import type {
  TvWsClient,
  WsConnectionSnapshot,
} from "../transport/ws-client";
import type { StatusPoller } from "./status-poller";
import type { TvStatusSnapshot } from "./tv-status";

export type ActivityKind = "info" | "success" | "error";

export interface ActivityFeedback {
  readonly kind: ActivityKind;
  readonly message: string;
  readonly at: Date;
}

export interface RemoteAppState {
  readonly host: string;
  readonly wsPort: number;
  readonly pollIntervalMs: number;
  readonly status: TvStatusSnapshot;
  readonly ws: WsConnectionSnapshot;
  readonly busyLabel: string | undefined;
  readonly feedback: ActivityFeedback | undefined;
}

export type AppStateListener = (state: RemoteAppState) => void;

export interface RemoteControllerOptions {
  readonly config: RemoteAppConfig;
  readonly poller: StatusPoller;
  readonly wsClient: TvWsClient;
  readonly nowFn?: (() => Date) | undefined;
}

export class RemoteController {
  private host: string;
  private wsPort: number;
  private readonly pollIntervalMs: number;
  private readonly fullOffHoldMs: number;
  private readonly postPowerPollDelayMs: number;
  private readonly poller: StatusPoller;
  private readonly wsClient: TvWsClient;
  private readonly nowFn: () => Date;

  private readonly listeners = new Set<AppStateListener>();
  private unsubscribePoller: (() => void) | null = null;
  private unsubscribeWs: (() => void) | null = null;
  private postPowerTimer: ReturnType<typeof setTimeout> | null = null;

  private statusSnapshot: TvStatusSnapshot;
  private wsSnapshot: WsConnectionSnapshot;
  private busyLabel: string | undefined = undefined;
  private feedback: ActivityFeedback | undefined = undefined;

  public constructor(options: RemoteControllerOptions) {
    this.host = options.config.host;
    this.wsPort = options.config.wsPort;
    this.pollIntervalMs = options.config.pollIntervalMs;
    this.fullOffHoldMs = options.config.fullOffHoldMs;
    this.postPowerPollDelayMs = options.config.postPowerPollDelayMs;
    this.poller = options.poller;
    this.wsClient = options.wsClient;
    this.nowFn = options.nowFn ?? (() => new Date());

    this.statusSnapshot = this.poller.getSnapshot();
    this.wsSnapshot = this.wsClient.getSnapshot();
  }

  public getState(): RemoteAppState {
    return {
      host: this.host,
      wsPort: this.wsPort,
      pollIntervalMs: this.pollIntervalMs,
      status: this.statusSnapshot,
      ws: this.wsSnapshot,
      busyLabel: this.busyLabel,
      feedback: this.feedback,
    };
  }

  public subscribe(listener: AppStateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public start(): void {
    if (this.unsubscribePoller === null) {
      this.unsubscribePoller = this.poller.subscribe((status) => {
        this.statusSnapshot = status;
        this.emit();
      });
    }

    if (this.unsubscribeWs === null) {
      this.unsubscribeWs = this.wsClient.subscribe((ws) => {
        this.wsSnapshot = ws;
        this.emit();
      });
    }

    this.poller.start();
  }

  public stop(): void {
    this.poller.stop();
    this.wsClient.disconnect();
    if (this.postPowerTimer !== null) {
      clearTimeout(this.postPowerTimer);
      this.postPowerTimer = null;
    }
    this.unsubscribePoller?.();
    this.unsubscribePoller = null;
    this.unsubscribeWs?.();
    this.unsubscribeWs = null;
  }

  public updateHost(rawHost: string): void {
    const trimmed = rawHost.trim();
    if (trimmed.length === 0) {
      this.setFeedback("error", "Please enter a valid TV IP address or hostname.");
      return;
    }
    if (trimmed === this.host) {
      void this.refreshStatus();
      return;
    }
    this.host = trimmed;
    this.wsClient.setTarget(this.host, this.wsPort);
    this.poller.resetTarget();
    this.setFeedback("info", `Switched target TV to ${this.host}:${String(this.wsPort)}`);
  }

  public updateWsPort(port: number): void {
    if (port !== 8001 && port !== 8002) {
      this.setFeedback("error", "WebSocket port must be 8002 (WSS) or 8001 (WS).");
      return;
    }
    if (port === this.wsPort) {
      return;
    }
    this.wsPort = port;
    this.wsClient.setTarget(this.host, this.wsPort);
    this.poller.resetTarget();
    const scheme = port === 8002 ? "WSS" : "WS";
    this.setFeedback("info", `Switched WebSocket port to ${String(port)} (${scheme}).`);
  }

  public async refreshStatus(): Promise<void> {
    await this.poller.pollNow({ forceConnect: true });
  }

  public async reconnectWs(): Promise<void> {
    await this.runCommand("Connecting to TV…", async () => {
      await this.wsClient.connect();
      this.setFeedback("success", "Connected to TV WebSocket remote.");
    });
  }

  public clearToken(): void {
    this.wsClient.clearToken();
    this.poller.resetTarget();
    this.setFeedback("info", "Cleared saved pairing token for this TV.");
  }

  public async powerToggle(): Promise<void> {
    await this.runCommand("Sending Power…", async () => {
      await this.wsClient.sendKey(REMOTE_KEYS.POWER, "Click");
      this.setFeedback("success", "Sent Power (KEY_POWER).");
      this.schedulePostPowerRefresh();
    });
  }

  public async powerOffFull(): Promise<void> {
    const seconds = (this.fullOffHoldMs / 1000).toFixed(0);
    await this.runCommand(`Holding Power (${seconds}s)…`, async () => {
      await this.wsClient.holdKey(REMOTE_KEYS.POWER, this.fullOffHoldMs);
      this.setFeedback(
        "success",
        `Sent Full Power Off (KEY_POWER held ${seconds}s).`,
      );
      this.schedulePostPowerRefresh();
    });
  }

  public async sendDirection(direction: Direction): Promise<void> {
    const key = DIRECTION_TO_KEY[direction];
    await this.sendSimpleKey(key, `D-Pad ${direction.toUpperCase()}`);
  }

  public async accept(): Promise<void> {
    await this.sendSimpleKey(REMOTE_KEYS.ENTER, "Accept");
  }

  public async back(): Promise<void> {
    await this.sendSimpleKey(REMOTE_KEYS.RETURN, "Back");
  }

  public async volumeUp(): Promise<void> {
    await this.sendSimpleKey(REMOTE_KEYS.VOLUME_UP, "Volume Up");
  }

  public async volumeDown(): Promise<void> {
    await this.sendSimpleKey(REMOTE_KEYS.VOLUME_DOWN, "Volume Down");
  }

  public async quickMenu(): Promise<void> {
    await this.sendSimpleKey(REMOTE_KEYS.QUICK_MENU, "Quick Settings");
  }

  public async home(): Promise<void> {
    await this.sendSimpleKey(REMOTE_KEYS.HOME, "Home");
  }

  private async sendSimpleKey(key: RemoteKey, label: string): Promise<void> {
    await this.runCommand(`Sending ${label}…`, async () => {
      await this.wsClient.sendKey(key, "Click");
      this.setFeedback("success", `Sent ${label} (${key}).`);
    });
  }

  private async runCommand(
    label: string,
    action: () => Promise<void>,
  ): Promise<void> {
    if (this.busyLabel !== undefined) {
      return;
    }
    this.busyLabel = label;
    this.emit();
    try {
      await action();
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Failed to send command to TV";
      this.setFeedback("error", message);
    } finally {
      this.busyLabel = undefined;
      this.emit();
    }
  }

  private schedulePostPowerRefresh(): void {
    if (this.postPowerTimer !== null) {
      clearTimeout(this.postPowerTimer);
    }
    this.postPowerTimer = setTimeout(() => {
      this.postPowerTimer = null;
      void this.poller.pollNow();
    }, this.postPowerPollDelayMs);
  }

  private setFeedback(kind: ActivityKind, message: string): void {
    this.feedback = {
      kind,
      message,
      at: this.nowFn(),
    };
    this.emit();
  }

  private emit(): void {
    const state = this.getState();
    for (const listener of this.listeners) {
      listener(state);
    }
  }
}
