import { isSslPort } from "../protocol/url";
import type { TvWsClient } from "../transport/ws-client";
import {
  createInitialTvStatus,
  deriveTvStatusFromWs,
  type TvStatusSnapshot,
} from "./tv-status";

export type TvStatusListener = (snapshot: TvStatusSnapshot) => void;

export interface StatusPollerOptions {
  readonly wsClient: TvWsClient;
  readonly intervalMs: number;
  readonly probeTimeoutMs: number;
  readonly nowFn?: (() => Date) | undefined;
}

export interface PollOptions {
  readonly forceConnect?: boolean | undefined;
}

export class StatusPoller {
  private readonly wsClient: TvWsClient;
  private readonly intervalMs: number;
  private readonly probeTimeoutMs: number;
  private readonly nowFn: () => Date;

  private timer: ReturnType<typeof setInterval> | null = null;
  private unsubscribeWs: (() => void) | null = null;
  private inFlight = false;
  private generation = 0;
  private snapshot: TvStatusSnapshot = createInitialTvStatus();
  private readonly listeners = new Set<TvStatusListener>();

  public constructor(options: StatusPollerOptions) {
    this.wsClient = options.wsClient;
    this.intervalMs = options.intervalMs;
    this.probeTimeoutMs = options.probeTimeoutMs;
    this.nowFn = options.nowFn ?? (() => new Date());
  }

  public getSnapshot(): TvStatusSnapshot {
    return this.snapshot;
  }

  public subscribe(listener: TvStatusListener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public start(): void {
    if (this.unsubscribeWs === null) {
      let firstEmission = true;
      this.unsubscribeWs = this.wsClient.subscribe((ws) => {
        if (firstEmission) {
          firstEmission = false;
          if (this.requiresPairing(ws.hasToken)) {
            this.emit(
              deriveTvStatusFromWs(
                ws,
                this.wsClient.isOpen(),
                this.snapshot.lastCheckedAt,
                true,
              ),
            );
          }
          return;
        }
        const checkedAt =
          ws.status === "connected" ||
          ws.status === "disconnected" ||
          ws.status === "error" ||
          ws.status === "unauthorized"
            ? this.nowFn()
            : this.snapshot.lastCheckedAt;
        this.emit(
          deriveTvStatusFromWs(
            ws,
            this.wsClient.isOpen(),
            checkedAt,
            this.requiresPairing(ws.hasToken),
          ),
        );
      });
    }

    if (this.timer !== null) {
      return;
    }
    void this.pollNow();
    this.timer = setInterval(() => {
      void this.pollNow();
    }, this.intervalMs);
  }

  public stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.unsubscribeWs?.();
    this.unsubscribeWs = null;
    this.generation += 1;
    this.inFlight = false;
  }

  public resetTarget(): void {
    this.generation += 1;
    this.inFlight = false;
    const ws = this.wsClient.getSnapshot();
    const requiresPairing = this.requiresPairing(ws.hasToken);
    this.emit(
      requiresPairing
        ? deriveTvStatusFromWs(ws, this.wsClient.isOpen(), undefined, true)
        : createInitialTvStatus(),
    );
    if (this.timer !== null && !requiresPairing) {
      void this.pollNow();
    }
  }

  public async pollNow(options?: PollOptions): Promise<TvStatusSnapshot> {
    if (this.inFlight) {
      return this.snapshot;
    }

    const forceConnect = options?.forceConnect ?? false;
    const ws = this.wsClient.getSnapshot();
    const requiresPairing = this.requiresPairing(ws.hasToken);

    if (this.wsClient.isOpen()) {
      const next = deriveTvStatusFromWs(ws, true, this.nowFn(), requiresPairing);
      this.emit(next);
      return next;
    }

    if (!forceConnect) {
      if (requiresPairing) {
        const next = deriveTvStatusFromWs(
          ws,
          false,
          this.snapshot.lastCheckedAt,
          true,
        );
        this.emit(next);
        return next;
      }
      if (ws.status === "unauthorized") {
        return this.snapshot;
      }
    }

    const requestGeneration = this.generation;
    this.inFlight = true;
    try {
      const timeoutMs = requiresPairing ? undefined : this.probeTimeoutMs;
      await this.wsClient.connect(timeoutMs);
    } catch {
      // Failure details are captured on wsClient snapshot.
    } finally {
      if (requestGeneration === this.generation) {
        this.inFlight = false;
      }
    }

    if (requestGeneration !== this.generation) {
      return this.snapshot;
    }

    const latestWs = this.wsClient.getSnapshot();
    const next = deriveTvStatusFromWs(
      latestWs,
      this.wsClient.isOpen(),
      this.nowFn(),
      this.requiresPairing(latestWs.hasToken),
    );
    this.emit(next);
    return next;
  }

  private requiresPairing(hasToken: boolean): boolean {
    return isSslPort(this.wsClient.getTarget().port) && !hasToken;
  }

  private emit(next: TvStatusSnapshot): void {
    this.snapshot = next;
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }
}
