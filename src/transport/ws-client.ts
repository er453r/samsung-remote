import { buildRemoteKeyCommand, serializeCommand } from "../protocol/commands";
import { parseWsMessage } from "../protocol/events";
import type { RemoteKey } from "../protocol/keys";
import type { RemoteKeyAction } from "../protocol/types";
import { buildRemoteWsUrl, isSslPort } from "../protocol/url";
import type { TokenStore } from "./token-storage";

export type WsConnectionStatus =
  | "disconnected"
  | "connecting"
  | "awaiting_approval"
  | "connected"
  | "unauthorized"
  | "error";

export interface WsConnectionSnapshot {
  readonly status: WsConnectionStatus;
  readonly hasToken: boolean;
  readonly errorMessage: string | undefined;
  readonly likelyTlsCertificateError: boolean;
}

export type WsStateListener = (snapshot: WsConnectionSnapshot) => void;

export interface WebSocketLike {
  readonly readyState: number;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror: ((event: Event) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface TvWsClient {
  getSnapshot(): WsConnectionSnapshot;
  getTarget(): { readonly host: string; readonly port: number };
  isOpen(): boolean;
  subscribe(listener: WsStateListener): () => void;
  setTarget(host: string, port: number): void;
  connect(timeoutMs?: number): Promise<void>;
  disconnect(): void;
  clearToken(): void;
  sendKey(key: RemoteKey, action?: RemoteKeyAction): Promise<void>;
  holdKey(key: RemoteKey, durationMs: number): Promise<void>;
}

export interface BrowserTvWsClientOptions {
  readonly host: string;
  readonly port: number;
  readonly clientName: string;
  readonly connectTimeoutMs: number;
  readonly tokenStore: TokenStore;
  readonly webSocketFactory?: WebSocketFactory | undefined;
  readonly sleepFn?: ((ms: number) => Promise<void>) | undefined;
}

const WS_OPEN = 1;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export class BrowserTvWsClient implements TvWsClient {
  private host: string;
  private port: number;
  private readonly clientName: string;
  private readonly connectTimeoutMs: number;
  private readonly tokenStore: TokenStore;
  private readonly webSocketFactory: WebSocketFactory;
  private readonly sleepFn: (ms: number) => Promise<void>;

  private socket: WebSocketLike | null = null;
  private connectPromise: Promise<void> | null = null;
  private readonly listeners = new Set<WsStateListener>();
  private snapshot: WsConnectionSnapshot;

  public constructor(options: BrowserTvWsClientOptions) {
    this.host = options.host;
    this.port = options.port;
    this.clientName = options.clientName;
    this.connectTimeoutMs = options.connectTimeoutMs;
    this.tokenStore = options.tokenStore;
    this.webSocketFactory =
      options.webSocketFactory ?? ((url) => new WebSocket(url));
    this.sleepFn = options.sleepFn ?? defaultSleep;
    this.snapshot = {
      status: "disconnected",
      hasToken: this.tokenStore.getToken(this.host) !== undefined,
      errorMessage: undefined,
      likelyTlsCertificateError: false,
    };
  }

  public getSnapshot(): WsConnectionSnapshot {
    return this.snapshot;
  }

  public getTarget(): { readonly host: string; readonly port: number } {
    return { host: this.host, port: this.port };
  }

  public isOpen(): boolean {
    return (
      this.socket !== null &&
      this.socket.readyState === WS_OPEN &&
      this.snapshot.status === "connected"
    );
  }

  public subscribe(listener: WsStateListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public setTarget(host: string, port: number): void {
    const trimmed = host.trim();
    if (trimmed === this.host && port === this.port) {
      return;
    }
    this.disconnect();
    this.host = trimmed;
    this.port = port;
    this.updateSnapshot({
      status: "disconnected",
      hasToken: this.tokenStore.getToken(this.host) !== undefined,
      errorMessage: undefined,
      likelyTlsCertificateError: false,
    });
  }

  public clearToken(): void {
    this.tokenStore.clearToken(this.host);
    this.disconnect();
    this.updateSnapshot({
      status: "disconnected",
      hasToken: false,
      errorMessage: undefined,
      likelyTlsCertificateError: false,
    });
  }

  public disconnect(): void {
    const active = this.socket;
    this.socket = null;
    this.connectPromise = null;
    if (active !== null) {
      active.onopen = null;
      active.onmessage = null;
      active.onerror = null;
      active.onclose = null;
      try {
        active.close();
      } catch {
        // Ignore close errors.
      }
    }
    if (this.snapshot.status !== "disconnected") {
      this.updateSnapshot({
        status: "disconnected",
        hasToken: this.tokenStore.getToken(this.host) !== undefined,
        errorMessage: undefined,
        likelyTlsCertificateError: false,
      });
    }
  }

  public async connect(timeoutMs?: number): Promise<void> {
    if (this.isOpen()) {
      return;
    }
    if (this.connectPromise !== null) {
      return this.connectPromise;
    }

    const effectiveTimeoutMs = timeoutMs ?? this.connectTimeoutMs;
    this.connectPromise = this.openConnection(effectiveTimeoutMs).finally(() => {
      this.connectPromise = null;
    });
    return this.connectPromise;
  }

  public async sendKey(
    key: RemoteKey,
    action: RemoteKeyAction = "Click",
  ): Promise<void> {
    await this.connect();
    const active = this.socket;
    if (active === null || active.readyState !== WS_OPEN) {
      throw new Error("WebSocket connection is not open");
    }
    const payload = serializeCommand(buildRemoteKeyCommand(key, action));
    active.send(payload);
  }

  public async holdKey(key: RemoteKey, durationMs: number): Promise<void> {
    await this.sendKey(key, "Press");
    try {
      await this.sleepFn(durationMs);
    } finally {
      if (this.socket !== null && this.socket.readyState === WS_OPEN) {
        const releasePayload = serializeCommand(
          buildRemoteKeyCommand(key, "Release"),
        );
        this.socket.send(releasePayload);
      }
    }
  }

  private openConnection(timeoutMs: number): Promise<void> {
    this.disconnect();

    const savedToken = this.tokenStore.getToken(this.host);
    const ssl = isSslPort(this.port);
    const hasSavedToken = savedToken !== undefined;

    let url: string;
    try {
      url = buildRemoteWsUrl({
        host: this.host,
        port: this.port,
        clientName: this.clientName,
        token: savedToken,
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Invalid TV WebSocket target";
      this.updateSnapshot({
        status: "error",
        hasToken: hasSavedToken,
        errorMessage: message,
        likelyTlsCertificateError: false,
      });
      return Promise.reject(new Error(message));
    }

    this.updateSnapshot({
      status: "connecting",
      hasToken: hasSavedToken,
      errorMessage: undefined,
      likelyTlsCertificateError: false,
    });

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let opened = false;
      let socket: WebSocketLike;

      try {
        socket = this.webSocketFactory(url);
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : "Failed to create WebSocket";
        this.updateSnapshot({
          status: "error",
          hasToken: hasSavedToken,
          errorMessage: message,
          likelyTlsCertificateError: ssl && !hasSavedToken,
        });
        reject(new Error(message));
        return;
      }

      this.socket = socket;

      const timeoutHandle = setTimeout(() => {
        if (settled) {
          return;
        }
        settled = true;
        this.teardownSocket(socket);
        const message = opened
          ? "Timed out waiting for TV approval on screen"
          : "TV WebSocket unreachable (timed out)";
        this.updateSnapshot({
          status: "error",
          hasToken: this.tokenStore.getToken(this.host) !== undefined,
          errorMessage: message,
          likelyTlsCertificateError: ssl && !opened && !hasSavedToken,
        });
        reject(new Error(message));
      }, timeoutMs);

      const finishResolve = (): void => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeoutHandle);
        resolve();
      };

      const finishReject = (
        status: WsConnectionStatus,
        message: string,
        likelyTlsCertificateError: boolean,
      ): void => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeoutHandle);
        this.teardownSocket(socket);
        this.updateSnapshot({
          status,
          hasToken: this.tokenStore.getToken(this.host) !== undefined,
          errorMessage: message,
          likelyTlsCertificateError,
        });
        reject(new Error(message));
      };

      socket.onopen = () => {
        opened = true;
        if (!settled) {
          this.updateSnapshot({
            status: hasSavedToken ? "connecting" : "awaiting_approval",
            hasToken: hasSavedToken,
            errorMessage: undefined,
            likelyTlsCertificateError: false,
          });
        }
      };

      socket.onmessage = (event) => {
        if (typeof event.data !== "string") {
          return;
        }
        let parsed;
        try {
          parsed = parseWsMessage(event.data);
        } catch (error: unknown) {
          if (!settled) {
            finishReject(
              "error",
              error instanceof Error ? error.message : "Malformed TV message",
              false,
            );
          }
          return;
        }

        if (parsed.type === "ignored.startup") {
          return;
        }

        if (parsed.type === "channel.connect") {
          if (parsed.token !== undefined && parsed.token.length > 0) {
            this.tokenStore.setToken(this.host, parsed.token);
          }
          this.updateSnapshot({
            status: "connected",
            hasToken: this.tokenStore.getToken(this.host) !== undefined,
            errorMessage: undefined,
            likelyTlsCertificateError: false,
          });
          finishResolve();
          return;
        }

        if (parsed.type === "channel.unauthorized") {
          finishReject(
            "unauthorized",
            "Connection denied on TV. Please accept the prompt on your TV screen and retry.",
            false,
          );
          return;
        }

        if (parsed.type === "channel.timeout") {
          finishReject(
            "error",
            "TV WebSocket handshake timed out (ms.channel.timeOut).",
            false,
          );
          return;
        }

        if (parsed.type === "error") {
          if (!settled) {
            finishReject("error", parsed.message, false);
          } else {
            this.updateSnapshot({
              ...this.snapshot,
              errorMessage: parsed.message,
            });
          }
        }
      };

      socket.onerror = () => {
        if (!settled) {
          const likelyTls = ssl && !opened && !hasSavedToken;
          const message = likelyTls
            ? "WebSocket TLS handshake failed. Trust the TV certificate on port 8002 first."
            : ssl && !opened
              ? "TV WebSocket unavailable on port 8002 (TV may be off or certificate needs trust)."
              : "WebSocket connection error";
          finishReject("error", message, likelyTls);
        }
      };

      socket.onclose = () => {
        if (!settled) {
          const likelyTls = ssl && !opened && !hasSavedToken;
          const message = likelyTls
            ? "WebSocket closed before opening (likely untrusted self-signed cert on port 8002)."
            : "TV closed the WebSocket connection";
          finishReject("error", message, likelyTls);
          return;
        }

        if (this.socket === socket) {
          this.socket = null;
          this.updateSnapshot({
            status: "disconnected",
            hasToken: this.tokenStore.getToken(this.host) !== undefined,
            errorMessage: undefined,
            likelyTlsCertificateError: false,
          });
        }
      };
    });
  }

  private teardownSocket(socket: WebSocketLike): void {
    if (this.socket === socket) {
      this.socket = null;
    }
    socket.onopen = null;
    socket.onmessage = null;
    socket.onerror = null;
    socket.onclose = null;
    try {
      socket.close();
    } catch {
      // Ignore close errors.
    }
  }

  private updateSnapshot(next: WsConnectionSnapshot): void {
    this.snapshot = next;
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }
}
