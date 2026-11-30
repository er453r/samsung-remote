import type { RemoteKey } from "./keys";

export type RemoteKeyAction = "Click" | "Press" | "Release";

export interface SendRemoteKeyParams {
  readonly Cmd: RemoteKeyAction;
  readonly DataOfCmd: RemoteKey;
  readonly Option: "false";
  readonly TypeOfRemote: "SendRemoteKey";
}

export interface RemoteControlCommand {
  readonly method: "ms.remote.control";
  readonly params: SendRemoteKeyParams;
}

export type RawPowerState = "on" | "standby" | string;

export interface TvDeviceInfo {
  readonly id: string;
  readonly name: string;
  readonly modelName: string;
  readonly os: string | undefined;
  readonly powerState: RawPowerState | undefined;
  readonly tokenAuthSupport: boolean;
  readonly frameTvSupport: boolean;
  readonly networkType: string | undefined;
  readonly wifiMac: string | undefined;
  readonly version: string | undefined;
}

export interface WsChannelConnectEvent {
  readonly type: "channel.connect";
  readonly token: string | undefined;
  readonly raw: Record<string, unknown>;
}

export interface WsChannelUnauthorizedEvent {
  readonly type: "channel.unauthorized";
  readonly raw: Record<string, unknown>;
}

export interface WsErrorEvent {
  readonly type: "error";
  readonly message: string;
  readonly raw: Record<string, unknown>;
}

export interface WsIgnoredStartupEvent {
  readonly type: "ignored.startup";
  readonly eventName: string;
  readonly raw: Record<string, unknown>;
}

export interface WsOtherEvent {
  readonly type: "other";
  readonly eventName: string;
  readonly raw: Record<string, unknown>;
}

export type WsInboundEvent =
  | WsChannelConnectEvent
  | WsChannelUnauthorizedEvent
  | WsErrorEvent
  | WsIgnoredStartupEvent
  | WsOtherEvent;
