import type { WsInboundEvent } from "./types";

export const WS_EVENTS = {
  CHANNEL_CONNECT: "ms.channel.connect",
  CHANNEL_UNAUTHORIZED: "ms.channel.unauthorized",
  CHANNEL_TIMEOUT: "ms.channel.timeOut",
  ERROR: "ms.error",
  EDEN_TV_UPDATE: "ed.edenTV.update",
  VOICE_APP_HIDE: "ms.voiceApp.hide",
  REMOTE_TOUCH_ENABLE: "ms.remote.touchEnable",
  REMOTE_TOUCH_DISABLE: "ms.remote.touchDisable",
} as const;

const IGNORED_STARTUP_EVENTS: ReadonlySet<string> = new Set([
  WS_EVENTS.EDEN_TV_UPDATE,
  WS_EVENTS.VOICE_APP_HIDE,
  WS_EVENTS.REMOTE_TOUCH_ENABLE,
  WS_EVENTS.REMOTE_TOUCH_DISABLE,
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readOptionalString(
  record: Record<string, unknown>,
  key: string,
): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

export function isIgnoredStartupEvent(eventName: string): boolean {
  return IGNORED_STARTUP_EVENTS.has(eventName);
}

export function parseWsMessage(rawText: string): WsInboundEvent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("Failed to parse Samsung TV WebSocket message as JSON");
  }

  if (!isRecord(parsed)) {
    throw new Error("Unexpected Samsung TV WebSocket frame: expected JSON object");
  }

  const eventName = readOptionalString(parsed, "event") ?? "*";

  if (isIgnoredStartupEvent(eventName)) {
    return {
      type: "ignored.startup",
      eventName,
      raw: parsed,
    };
  }

  if (eventName === WS_EVENTS.CHANNEL_CONNECT) {
    const data = isRecord(parsed["data"]) ? parsed["data"] : undefined;
    const token = data !== undefined ? readOptionalString(data, "token") : undefined;
    return {
      type: "channel.connect",
      token,
      raw: parsed,
    };
  }

  if (eventName === WS_EVENTS.CHANNEL_UNAUTHORIZED) {
    return {
      type: "channel.unauthorized",
      raw: parsed,
    };
  }

  if (eventName === WS_EVENTS.CHANNEL_TIMEOUT) {
    return {
      type: "channel.timeout",
      raw: parsed,
    };
  }

  if (eventName === WS_EVENTS.ERROR) {
    const data = isRecord(parsed["data"]) ? parsed["data"] : undefined;
    const message =
      (data !== undefined ? readOptionalString(data, "message") : undefined) ??
      "Unknown TV WebSocket error";
    return {
      type: "error",
      message,
      raw: parsed,
    };
  }

  return {
    type: "other",
    eventName,
    raw: parsed,
  };
}
