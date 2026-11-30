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

export interface WsChannelConnectEvent {
  readonly type: "channel.connect";
  readonly token: string | undefined;
  readonly raw: Record<string, unknown>;
}

export interface WsChannelUnauthorizedEvent {
  readonly type: "channel.unauthorized";
  readonly raw: Record<string, unknown>;
}

export interface WsChannelTimeoutEvent {
  readonly type: "channel.timeout";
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
  | WsChannelTimeoutEvent
  | WsErrorEvent
  | WsIgnoredStartupEvent
  | WsOtherEvent;
