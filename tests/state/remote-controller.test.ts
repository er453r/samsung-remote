import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG } from "../../src/config/defaults";
import { REMOTE_KEYS } from "../../src/protocol/keys";
import { RemoteController } from "../../src/state/remote-controller";
import { StatusPoller } from "../../src/state/status-poller";
import {
  derivePowerStatus,
  deriveTvStatusFromRestResult,
} from "../../src/state/tv-status";
import type {
  RestDeviceInfoResult,
  TvRestClient,
} from "../../src/transport/rest-client";
import type {
  TvWsClient,
  WsConnectionSnapshot,
  WsStateListener,
} from "../../src/transport/ws-client";

function createMockWsClient(): TvWsClient & {
  sendKey: ReturnType<typeof vi.fn>;
  holdKey: ReturnType<typeof vi.fn>;
} {
  const listeners = new Set<WsStateListener>();
  const snapshot: WsConnectionSnapshot = {
    status: "disconnected",
    hasToken: false,
    errorMessage: undefined,
    likelyTlsCertificateError: false,
  };
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      listener(snapshot);
      return () => {
        listeners.delete(listener);
      };
    },
    setTarget: vi.fn(),
    connect: vi.fn(async () => undefined),
    disconnect: vi.fn(),
    clearToken: vi.fn(),
    sendKey: vi.fn(async () => undefined),
    holdKey: vi.fn(async () => undefined),
  };
}

describe("state/tv-status & status-poller & remote-controller", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("derives power states accurately", () => {
    expect(derivePowerStatus("on")).toBe("on");
    expect(derivePowerStatus("standby")).toBe("off");
    expect(derivePowerStatus("off")).toBe("off");
    expect(derivePowerStatus(undefined)).toBe("unknown");

    const now = new Date("2026-11-30T16:00:00Z");
    const onlineStandby = deriveTvStatusFromRestResult(
      {
        ok: true,
        device: {
          id: "1",
          name: "Samsung The Frame 65",
          modelName: "QE65LS03BAUXXH",
          os: "Tizen",
          powerState: "standby",
          tokenAuthSupport: true,
          frameTvSupport: true,
          networkType: "wired",
          wifiMac: undefined,
          version: "2.0.25",
        },
      },
      now,
    );
    expect(onlineStandby.network).toBe("online");
    expect(onlineStandby.power).toBe("off");

    const offline = deriveTvStatusFromRestResult(
      { ok: false, reason: "timeout", message: "Timed out" },
      now,
    );
    expect(offline.network).toBe("offline");
    expect(offline.power).toBe("unknown");
  });

  it("polls every 5 seconds without overlapping in-flight requests", async () => {
    vi.useFakeTimers();
    let callCount = 0;
    const restClient: TvRestClient = {
      getDeviceInfo: vi.fn(async (): Promise<RestDeviceInfoResult> => {
        callCount += 1;
        return {
          ok: true,
          device: {
            id: "1",
            name: "Samsung The Frame 65",
            modelName: "QE65LS03BAUXXH",
            os: "Tizen",
            powerState: callCount === 1 ? "standby" : "on",
            tokenAuthSupport: true,
            frameTvSupport: true,
            networkType: "wired",
            wifiMac: undefined,
            version: "2.0.25",
          },
        };
      }),
    };

    const poller = new StatusPoller({
      restClient,
      host: "192.168.1.4",
      port: 8001,
      intervalMs: 5000,
    });

    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(callCount).toBe(1);
    expect(poller.getSnapshot().power).toBe("off");

    await vi.advanceTimersByTimeAsync(5000);
    expect(callCount).toBe(2);
    expect(poller.getSnapshot().power).toBe("on");

    poller.stop();
  });

  it("guards separate powerOn/powerOffStandby and dispatches powerToggle, fullOff, d-pad, accept, and back", async () => {
    vi.useFakeTimers();
    let powerState = "standby";
    const restClient: TvRestClient = {
      getDeviceInfo: vi.fn(async (): Promise<RestDeviceInfoResult> => ({
        ok: true,
        device: {
          id: "1",
          name: "Samsung The Frame 65",
          modelName: "QE65LS03BAUXXH",
          os: "Tizen",
          powerState,
          tokenAuthSupport: true,
          frameTvSupport: true,
          networkType: "wired",
          wifiMac: undefined,
          version: "2.0.25",
        },
      })),
    };

    const wsClient = createMockWsClient();
    const poller = new StatusPoller({
      restClient,
      host: "192.168.1.4",
      port: 8001,
      intervalMs: 5000,
    });
    const controller = new RemoteController({
      config: DEFAULT_CONFIG,
      poller,
      wsClient,
    });

    controller.start();
    await vi.advanceTimersByTimeAsync(0);

    // Already in standby -> powerOffStandby is guarded (no WS send)
    await controller.powerOffStandby();
    expect(wsClient.sendKey).not.toHaveBeenCalled();

    // Turn on works from standby
    await controller.powerOn();
    expect(wsClient.sendKey).toHaveBeenCalledWith(REMOTE_KEYS.POWER, "Click");

    // Simulate TV now on after post-power poll
    powerState = "on";
    await vi.advanceTimersByTimeAsync(DEFAULT_CONFIG.postPowerPollDelayMs);
    expect(controller.getState().status.power).toBe("on");

    // Now powerOn is guarded, powerOffStandby works
    wsClient.sendKey.mockClear();
    await controller.powerOn();
    expect(wsClient.sendKey).not.toHaveBeenCalled();

    await controller.powerOffStandby();
    expect(wsClient.sendKey).toHaveBeenCalledWith(REMOTE_KEYS.POWER, "Click");

    // Power Toggle & Full Off 3s hold
    wsClient.sendKey.mockClear();
    await controller.powerToggle();
    expect(wsClient.sendKey).toHaveBeenCalledWith(REMOTE_KEYS.POWER, "Click");

    await controller.powerOffFull();
    expect(wsClient.holdKey).toHaveBeenCalledWith(REMOTE_KEYS.POWER, 3000);

    // D-pad, Accept, Back
    wsClient.sendKey.mockClear();
    await controller.sendDirection("up");
    await controller.sendDirection("down");
    await controller.sendDirection("left");
    await controller.sendDirection("right");
    await controller.accept();
    await controller.back();
    await controller.volumeUp();
    await controller.volumeDown();
    await controller.quickMenu();
    await controller.home();

    expect(wsClient.sendKey.mock.calls).toEqual([
      [REMOTE_KEYS.UP, "Click"],
      [REMOTE_KEYS.DOWN, "Click"],
      [REMOTE_KEYS.LEFT, "Click"],
      [REMOTE_KEYS.RIGHT, "Click"],
      [REMOTE_KEYS.ENTER, "Click"],
      [REMOTE_KEYS.RETURN, "Click"],
      ["KEY_VOLUP", "Click"],
      ["KEY_VOLDOWN", "Click"],
      ["KEY_MORE", "Click"],
      ["KEY_HOME", "Click"],
    ]);

    controller.stop();
  });

  it("does not send volume, quick menu, or home keys when the TV is offline", async () => {
    vi.useFakeTimers();
    const restClient: TvRestClient = {
      getDeviceInfo: vi.fn(
        async (): Promise<RestDeviceInfoResult> => ({
          ok: false,
          reason: "timeout",
          message: "Timed out",
        }),
      ),
    };
    const wsClient = createMockWsClient();
    const poller = new StatusPoller({
      restClient,
      host: "192.168.1.4",
      port: 8001,
      intervalMs: 5000,
    });
    const controller = new RemoteController({
      config: DEFAULT_CONFIG,
      poller,
      wsClient,
    });

    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState().status.network).toBe("offline");

    await controller.volumeUp();
    await controller.volumeDown();
    await controller.quickMenu();
    await controller.home();

    expect(wsClient.sendKey).not.toHaveBeenCalled();
    expect(controller.getState().feedback?.kind).toBe("error");

    controller.stop();
  });
});
