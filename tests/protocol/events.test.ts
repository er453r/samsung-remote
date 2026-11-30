import { describe, expect, it } from "vitest";
import {
  isIgnoredStartupEvent,
  parseWsMessage,
} from "../../src/protocol/events";

describe("protocol/events", () => {
  it("parses ms.channel.connect with token", () => {
    const event = parseWsMessage(
      JSON.stringify({
        event: "ms.channel.connect",
        data: { token: "99887766", id: "abc" },
      }),
    );
    expect(event.type).toBe("channel.connect");
    if (event.type === "channel.connect") {
      expect(event.token).toBe("99887766");
    }
  });

  it("parses ms.channel.unauthorized, ms.channel.timeOut, and ms.error", () => {
    const unauth = parseWsMessage(
      JSON.stringify({ event: "ms.channel.unauthorized", from: "host" }),
    );
    expect(unauth.type).toBe("channel.unauthorized");

    const timeout = parseWsMessage(
      JSON.stringify({ event: "ms.channel.timeOut" }),
    );
    expect(timeout.type).toBe("channel.timeout");

    const err = parseWsMessage(
      JSON.stringify({
        event: "ms.error",
        data: { message: "unrecognized method value" },
      }),
    );
    expect(err.type).toBe("error");
    if (err.type === "error") {
      expect(err.message).toBe("unrecognized method value");
    }
  });

  it("identifies ignored startup events", () => {
    expect(isIgnoredStartupEvent("ed.edenTV.update")).toBe(true);
    expect(isIgnoredStartupEvent("ms.voiceApp.hide")).toBe(true);
    expect(isIgnoredStartupEvent("ms.channel.connect")).toBe(false);

    const parsed = parseWsMessage(JSON.stringify({ event: "ms.voiceApp.hide" }));
    expect(parsed.type).toBe("ignored.startup");
  });
});
