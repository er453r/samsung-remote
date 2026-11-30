export interface RemoteAppConfig {
  readonly host: string;
  readonly restPort: number;
  readonly wsPort: number;
  readonly clientName: string;
  readonly pollIntervalMs: number;
  readonly restTimeoutMs: number;
  readonly wsConnectTimeoutMs: number;
  readonly fullOffHoldMs: number;
  readonly postPowerPollDelayMs: number;
}

export const DEFAULT_CONFIG: RemoteAppConfig = {
  host: "192.168.1.4",
  restPort: 8001,
  wsPort: 8002,
  clientName: "SamsungWebRemote",
  pollIntervalMs: 5_000,
  restTimeoutMs: 3_000,
  wsConnectTimeoutMs: 10_000,
  fullOffHoldMs: 3_000,
  postPowerPollDelayMs: 1_200,
} as const;
