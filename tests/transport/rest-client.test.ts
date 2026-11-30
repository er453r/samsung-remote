import { describe, expect, it, vi } from "vitest";
import { BrowserTvRestClient } from "../../src/transport/rest-client";

describe("transport/rest-client", () => {
  it("returns parsed device info on HTTP 200", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: "uuid:1",
          name: "Living Room TV",
          device: {
            modelName: "QE65LS03BAUXXH",
            PowerState: "on",
            TokenAuthSupport: "true",
            FrameTVSupport: "true",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const client = new BrowserTvRestClient({
      timeoutMs: 3000,
      fetchFn: fetchMock,
    });
    const result = await client.getDeviceInfo("192.168.1.4", 8001);

    expect(fetchMock).toHaveBeenCalledWith(
      "http://192.168.1.4:8001/api/v2/",
      expect.objectContaining({ method: "GET", cache: "no-store" }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.device.powerState).toBe("on");
      expect(result.device.name).toBe("Living Room TV");
    }
  });

  it("returns network failure when fetch rejects", async () => {
    const client = new BrowserTvRestClient({
      timeoutMs: 3000,
      fetchFn: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    const result = await client.getDeviceInfo("192.168.1.4", 8001);

    expect(result).toEqual({
      ok: false,
      reason: "network",
      message: "Failed to fetch",
    });
  });

  it("returns http_error on non-2xx responses", async () => {
    const client = new BrowserTvRestClient({
      timeoutMs: 3000,
      fetchFn: async () => new Response("nope", { status: 503 }),
    });
    const result = await client.getDeviceInfo("192.168.1.4", 8001);

    expect(result).toEqual({
      ok: false,
      reason: "http_error",
      message: "TV returned HTTP 503",
    });
  });
});
