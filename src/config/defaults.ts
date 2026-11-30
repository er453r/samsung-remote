export interface RemoteAppConfig {
  readonly host: string;
  readonly wsPort: number;
  readonly clientName: string;
  readonly pollIntervalMs: number;
  readonly wsConnectTimeoutMs: number;
  readonly wsProbeTimeoutMs: number;
  readonly fullOffHoldMs: number;
  readonly postPowerPollDelayMs: number;
}

export const DEFAULT_CONFIG: RemoteAppConfig = {
  host: "192.168.1.4",
  wsPort: 8002,
  clientName: "SamsungWebRemote",
  pollIntervalMs: 5_000,
  wsConnectTimeoutMs: 10_000,
  wsProbeTimeoutMs: 3_000,
  fullOffHoldMs: 3_000,
  postPowerPollDelayMs: 1_200,
} as const;
