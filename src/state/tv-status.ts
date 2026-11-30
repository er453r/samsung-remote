import type { RawPowerState, TvDeviceInfo } from "../protocol/types";
import type { RestDeviceInfoResult } from "../transport/rest-client";

export type TvNetworkStatus = "checking" | "online" | "offline";
export type TvPowerStatus = "on" | "off" | "unknown";

export interface TvStatusSnapshot {
  readonly network: TvNetworkStatus;
  readonly power: TvPowerStatus;
  readonly rawPowerState: RawPowerState | undefined;
  readonly device: TvDeviceInfo | undefined;
  readonly lastCheckedAt: Date | undefined;
  readonly errorMessage: string | undefined;
}

export function createInitialTvStatus(): TvStatusSnapshot {
  return {
    network: "checking",
    power: "unknown",
    rawPowerState: undefined,
    device: undefined,
    lastCheckedAt: undefined,
    errorMessage: undefined,
  };
}

export function derivePowerStatus(
  rawPowerState: RawPowerState | undefined,
): TvPowerStatus {
  if (rawPowerState === undefined) {
    return "unknown";
  }
  const normalized = rawPowerState.trim().toLowerCase();
  if (normalized === "on") {
    return "on";
  }
  if (normalized === "standby" || normalized === "off") {
    return "off";
  }
  return "unknown";
}

export function deriveTvStatusFromRestResult(
  result: RestDeviceInfoResult,
  checkedAt: Date,
  previousDevice?: TvDeviceInfo | undefined,
): TvStatusSnapshot {
  if (result.ok) {
    return {
      network: "online",
      power: derivePowerStatus(result.device.powerState),
      rawPowerState: result.device.powerState,
      device: result.device,
      lastCheckedAt: checkedAt,
      errorMessage: undefined,
    };
  }

  return {
    network: "offline",
    power: "unknown",
    rawPowerState: undefined,
    device: previousDevice,
    lastCheckedAt: checkedAt,
    errorMessage: result.message,
  };
}
