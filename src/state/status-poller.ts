import type { TvRestClient } from "../transport/rest-client";
import {
  createInitialTvStatus,
  deriveTvStatusFromRestResult,
  type TvStatusSnapshot,
} from "./tv-status";

export type TvStatusListener = (snapshot: TvStatusSnapshot) => void;

export interface StatusPollerOptions {
  readonly restClient: TvRestClient;
  readonly host: string;
  readonly port: number;
  readonly intervalMs: number;
  readonly nowFn?: (() => Date) | undefined;
}

export class StatusPoller {
  private readonly restClient: TvRestClient;
  private host: string;
  private port: number;
  private readonly intervalMs: number;
  private readonly nowFn: () => Date;

  private timer: ReturnType<typeof setInterval> | null = null;
  private inFlight = false;
  private generation = 0;
  private snapshot: TvStatusSnapshot = createInitialTvStatus();
  private readonly listeners = new Set<TvStatusListener>();

  public constructor(options: StatusPollerOptions) {
    this.restClient = options.restClient;
    this.host = options.host;
    this.port = options.port;
    this.intervalMs = options.intervalMs;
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
    this.generation += 1;
    this.inFlight = false;
  }

  public setTarget(host: string, port: number): void {
    const trimmed = host.trim();
    if (trimmed === this.host && port === this.port) {
      return;
    }
    this.host = trimmed;
    this.port = port;
    this.generation += 1;
    this.inFlight = false;
    this.emit(createInitialTvStatus());
    if (this.timer !== null) {
      void this.pollNow();
    }
  }

  public async pollNow(): Promise<TvStatusSnapshot> {
    if (this.inFlight) {
      return this.snapshot;
    }

    const requestGeneration = this.generation;
    this.inFlight = true;
    try {
      const result = await this.restClient.getDeviceInfo(this.host, this.port);
      if (requestGeneration !== this.generation) {
        return this.snapshot;
      }
      const next = deriveTvStatusFromRestResult(
        result,
        this.nowFn(),
        this.snapshot.device,
      );
      this.emit(next);
      return next;
    } finally {
      if (requestGeneration === this.generation) {
        this.inFlight = false;
      }
    }
  }

  private emit(next: TvStatusSnapshot): void {
    this.snapshot = next;
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }
}
