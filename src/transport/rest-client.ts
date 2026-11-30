import { parseDeviceInfoResponse } from "../protocol/events";
import type { TvDeviceInfo } from "../protocol/types";
import { buildRestDeviceInfoUrl } from "../protocol/url";

export type RestFailureReason =
  | "timeout"
  | "network"
  | "http_error"
  | "invalid_response";

export interface RestSuccess {
  readonly ok: true;
  readonly device: TvDeviceInfo;
}

export interface RestFailure {
  readonly ok: false;
  readonly reason: RestFailureReason;
  readonly message: string;
}

export type RestDeviceInfoResult = RestSuccess | RestFailure;

export interface TvRestClient {
  getDeviceInfo(host: string, port: number): Promise<RestDeviceInfoResult>;
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface BrowserTvRestClientOptions {
  readonly timeoutMs: number;
  readonly fetchFn?: FetchLike | undefined;
}

export class BrowserTvRestClient implements TvRestClient {
  private readonly timeoutMs: number;
  private readonly fetchFn: FetchLike;

  public constructor(options: BrowserTvRestClientOptions) {
    this.timeoutMs = options.timeoutMs;
    this.fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));
  }

  public async getDeviceInfo(
    host: string,
    port: number,
  ): Promise<RestDeviceInfoResult> {
    let url: string;
    try {
      url = buildRestDeviceInfoUrl(host, port);
    } catch (error: unknown) {
      return {
        ok: false,
        reason: "invalid_response",
        message: error instanceof Error ? error.message : "Invalid TV host",
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await this.fetchFn(url, {
        method: "GET",
        signal: controller.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        return {
          ok: false,
          reason: "http_error",
          message: `TV returned HTTP ${String(response.status)}`,
        };
      }

      const json: unknown = await response.json();
      const device = parseDeviceInfoResponse(json);
      return { ok: true, device };
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return {
          ok: false,
          reason: "timeout",
          message: `Timed out after ${String(this.timeoutMs)}ms`,
        };
      }
      if (error instanceof SyntaxError) {
        return {
          ok: false,
          reason: "invalid_response",
          message: "TV returned invalid JSON",
        };
      }
      if (error instanceof Error && error.message.startsWith("Invalid device info")) {
        return {
          ok: false,
          reason: "invalid_response",
          message: error.message,
        };
      }
      return {
        ok: false,
        reason: "network",
        message: error instanceof Error ? error.message : "TV unreachable",
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
