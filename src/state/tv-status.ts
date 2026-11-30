import type { WsConnectionSnapshot } from "../transport/ws-client";

export type TvNetworkStatus = "checking" | "online" | "offline" | "unpaired";
export type TvPowerStatus = "on" | "off" | "unknown";

export interface TvStatusSnapshot {
  readonly network: TvNetworkStatus;
  readonly power: TvPowerStatus;
  readonly lastCheckedAt: Date | undefined;
  readonly errorMessage: string | undefined;
}

export function createInitialTvStatus(): TvStatusSnapshot {
  return {
    network: "checking",
    power: "unknown",
    lastCheckedAt: undefined,
    errorMessage: undefined,
  };
}

export function deriveTvStatusFromWs(
  ws: WsConnectionSnapshot,
  isOpen: boolean,
  checkedAt: Date | undefined,
  requiresPairing: boolean,
): TvStatusSnapshot {
  if (isOpen || ws.status === "connected") {
    return {
      network: "online",
      power: "on",
      lastCheckedAt: checkedAt,
      errorMessage: undefined,
    };
  }

  if (ws.status === "connecting" || ws.status === "awaiting_approval") {
    return {
      network: "checking",
      power: "unknown",
      lastCheckedAt: checkedAt,
      errorMessage: undefined,
    };
  }

  if (ws.status === "unauthorized") {
    return {
      network: "offline",
      power: "unknown",
      lastCheckedAt: checkedAt,
      errorMessage: ws.errorMessage,
    };
  }

  if (ws.status === "error") {
    return {
      network: "offline",
      power: ws.likelyTlsCertificateError ? "unknown" : "off",
      lastCheckedAt: checkedAt,
      errorMessage: ws.errorMessage,
    };
  }

  if (requiresPairing) {
    return {
      network: "unpaired",
      power: "unknown",
      lastCheckedAt: checkedAt,
      errorMessage: undefined,
    };
  }

  return {
    network: "offline",
    power: "off",
    lastCheckedAt: checkedAt,
    errorMessage: undefined,
  };
}
