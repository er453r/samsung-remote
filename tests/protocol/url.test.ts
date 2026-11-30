import { describe, expect, it } from "vitest";
import {
  buildRemoteWsUrl,
  buildTlsTrustUrl,
  encodeClientName,
  isSslPort,
} from "../../src/protocol/url";

describe("protocol/url", () => {
  it("detects SSL port 8002 only", () => {
    expect(isSslPort(8002)).toBe(true);
    expect(isSslPort(8001)).toBe(false);
  });

  it("encodes client names to base64 including UTF-8", () => {
    expect(encodeClientName("SamsungTvRemote")).toBe("U2Ftc3VuZ1R2UmVtb3Rl");
    expect(encodeClientName("Salon TV")).toBe("U2Fsb24gVFY=");
  });

  it("builds HTTPS certificate trust URL for port 8002", () => {
    expect(buildTlsTrustUrl("192.168.1.4")).toBe(
      "https://192.168.1.4:8002/api/v2/",
    );
    expect(buildTlsTrustUrl("192.168.1.4", 8002)).toBe(
      "https://192.168.1.4:8002/api/v2/",
    );
  });

  it("builds WSS URLs with token on port 8002 and omits token on 8001", () => {
    expect(
      buildRemoteWsUrl({
        host: "192.168.1.4",
        port: 8002,
        clientName: "SamsungWebRemote",
        token: "12345678",
      }),
    ).toBe(
      "wss://192.168.1.4:8002/api/v2/channels/samsung.remote.control?name=U2Ftc3VuZ1dlYlJlbW90ZQ%3D%3D&token=12345678",
    );

    expect(
      buildRemoteWsUrl({
        host: "192.168.1.4",
        port: 8001,
        clientName: "SamsungWebRemote",
        token: "12345678",
      }),
    ).toBe(
      "ws://192.168.1.4:8001/api/v2/channels/samsung.remote.control?name=U2Ftc3VuZ1dlYlJlbW90ZQ%3D%3D",
    );
  });

  it("throws on empty host", () => {
    expect(() => buildTlsTrustUrl("   ")).toThrow("TV host cannot be empty");
    expect(() =>
      buildRemoteWsUrl({
        host: "   ",
        port: 8002,
        clientName: "SamsungWebRemote",
      }),
    ).toThrow("TV host cannot be empty");
  });
});
