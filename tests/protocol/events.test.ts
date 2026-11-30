import { describe, expect, it } from "vitest";
import {
  isIgnoredStartupEvent,
  parseDeviceInfoResponse,
  parseWsMessage,
} from "../../src/protocol/events";

describe("protocol/events", () => {
  it("parses actual Samsung The Frame 65 /api/v2/ response", () => {
    const sample = {
      device: {
        FrameTVSupport: "true",
        OS: "Tizen",
        PowerState: "standby",
        TokenAuthSupport: "true",
        modelName: "QE65LS03BAUXXH",
        name: "Samsung The Frame 65",
        networkType: "wired",
        wifiMac: "80:8a:bd:c7:31:1f",
      },
      id: "uuid:7445e27d-f886-40f0-a669-af16368d691f",
      name: "Samsung The Frame 65",
      version: "2.0.25",
    };

    const parsed = parseDeviceInfoResponse(sample);
    expect(parsed).toEqual({
      id: "uuid:7445e27d-f886-40f0-a669-af16368d691f",
      name: "Samsung The Frame 65",
      modelName: "QE65LS03BAUXXH",
      os: "Tizen",
      powerState: "standby",
      tokenAuthSupport: true,
      frameTvSupport: true,
      networkType: "wired",
      wifiMac: "80:8a:bd:c7:31:1f",
      version: "2.0.25",
    });
  });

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

  it("parses ms.channel.unauthorized and ms.error", () => {
    const unauth = parseWsMessage(
      JSON.stringify({ event: "ms.channel.unauthorized", from: "host" }),
    );
    expect(unauth.type).toBe("channel.unauthorized");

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
