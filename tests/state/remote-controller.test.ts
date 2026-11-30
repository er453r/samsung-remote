import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONFIG } from "../../src/config/defaults";
import { REMOTE_KEYS } from "../../src/protocol/keys";
import { RemoteController } from "../../src/state/remote-controller";
import { StatusPoller } from "../../src/state/status-poller";
import { deriveTvStatusFromWs } from "../../src/state/tv-status";
import type {
  TvWsClient,
  WsConnectionSnapshot,
  WsStateListener,
} from "../../src/transport/ws-client";

interface MockWsClient extends TvWsClient {
  connect: ReturnType<typeof vi.fn>;
  sendKey: ReturnType<typeof vi.fn>;
  holdKey: ReturnType<typeof vi.fn>;
  setTarget: ReturnType<typeof vi.fn>;
  setState(next: Partial<WsConnectionSnapshot>, open?: boolean): void;
  setPort(port: number): void;
}

function createMockWsClient(initial?: {
  host?: string;
  port?: number;
  hasToken?: boolean;
  status?: WsConnectionSnapshot["status"];
  open?: boolean;
}): MockWsClient {
  let host = initial?.host ?? "192.168.1.4";
  let port = initial?.port ?? 8002;
  let open = initial?.open ?? false;
  let snapshot: WsConnectionSnapshot = {
    status: initial?.status ?? "disconnected",
    hasToken: initial?.hasToken ?? false,
    errorMessage: undefined,
    likelyTlsCertificateError: false,
  };
  const listeners = new Set<WsStateListener>();

  const emit = (): void => {
    for (const listener of listeners) {
      listener(snapshot);
    }
  };

  const client: MockWsClient = {
    getSnapshot: () => snapshot,
    getTarget: () => ({ host, port }),
    isOpen: () => open,
    subscribe: (listener) => {
      listeners.add(listener);
      listener(snapshot);
      return () => {
        listeners.delete(listener);
      };
    },
    setTarget: vi.fn((nextHost: string, nextPort: number) => {
      host = nextHost;
      port = nextPort;
      open = false;
      snapshot = {
        ...snapshot,
        status: "disconnected",
        errorMessage: undefined,
        likelyTlsCertificateError: false,
      };
      emit();
    }),
    connect: vi.fn(async () => {
      open = true;
      snapshot = {
        status: "connected",
        hasToken: true,
        errorMessage: undefined,
        likelyTlsCertificateError: false,
      };
      emit();
    }),
    disconnect: vi.fn(() => {
      open = false;
      snapshot = {
        ...snapshot,
        status: "disconnected",
      };
      emit();
    }),
    clearToken: vi.fn(() => {
      open = false;
      snapshot = {
        status: "disconnected",
        hasToken: false,
        errorMessage: undefined,
        likelyTlsCertificateError: false,
      };
      emit();
    }),
    sendKey: vi.fn(async () => undefined),
    holdKey: vi.fn(async () => undefined),
    setState(next, nextOpen) {
      if (nextOpen !== undefined) {
        open = nextOpen;
      }
      snapshot = { ...snapshot, ...next };
      emit();
    },
    setPort(nextPort) {
      port = nextPort;
    },
  };

  return client;
}

describe("state/tv-status & status-poller & remote-controller (WS-only)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("derives TV online/offline and power on/off states from WebSocket snapshots", () => {
    const now = new Date("2026-12-01T00:00:00Z");

    const openStatus = deriveTvStatusFromWs(
      {
        status: "connected",
        hasToken: true,
        errorMessage: undefined,
        likelyTlsCertificateError: false,
      },
      true,
      now,
      false,
    );
    expect(openStatus.network).toBe("online");
    expect(openStatus.power).toBe("on");

    const unavailableStatus = deriveTvStatusFromWs(
      {
        status: "error",
        hasToken: true,
        errorMessage: "TV WebSocket unreachable (timed out)",
        likelyTlsCertificateError: false,
      },
      false,
      now,
      false,
    );
    expect(unavailableStatus.network).toBe("offline");
    expect(unavailableStatus.power).toBe("off");

    const tlsCertStatus = deriveTvStatusFromWs(
      {
        status: "error",
        hasToken: false,
        errorMessage: "WebSocket TLS handshake failed",
        likelyTlsCertificateError: true,
      },
      false,
      now,
      true,
    );
    expect(tlsCertStatus.network).toBe("offline");
    expect(tlsCertStatus.power).toBe("unknown");

    const unpairedStatus = deriveTvStatusFromWs(
      {
        status: "disconnected",
        hasToken: false,
        errorMessage: undefined,
        likelyTlsCertificateError: false,
      },
      false,
      undefined,
      true,
    );
    expect(unpairedStatus.network).toBe("unpaired");
    expect(unpairedStatus.power).toBe("unknown");
  });

  it("does not auto-connect in the background when unpaired on port 8002, preventing pairing spam", async () => {
    vi.useFakeTimers();
    const wsClient = createMockWsClient({ port: 8002, hasToken: false });
    const poller = new StatusPoller({
      wsClient,
      intervalMs: 5000,
      probeTimeoutMs: 3000,
    });

    poller.start();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(wsClient.connect).not.toHaveBeenCalled();
    expect(poller.getSnapshot().network).toBe("unpaired");
    expect(poller.getSnapshot().power).toBe("unknown");

    // Explicit manual refresh DOES initiate connection
    await poller.pollNow({ forceConnect: true });
    expect(wsClient.connect).toHaveBeenCalledTimes(1);
    expect(poller.getSnapshot().network).toBe("online");
    expect(poller.getSnapshot().power).toBe("on");

    poller.stop();
  });

  it("checks WebSocket availability every 5 seconds when paired and tracks TV going off and back on", async () => {
    vi.useFakeTimers();
    const wsClient = createMockWsClient({ port: 8002, hasToken: true });

    let tvReachable = false;
    wsClient.connect.mockImplementation(async () => {
      if (!tvReachable) {
        wsClient.setState(
          {
            status: "error",
            errorMessage: "TV WebSocket unreachable (timed out)",
            likelyTlsCertificateError: false,
          },
          false,
        );
        throw new Error("TV WebSocket unreachable (timed out)");
      }
      wsClient.setState(
        {
          status: "connected",
          hasToken: true,
          errorMessage: undefined,
          likelyTlsCertificateError: false,
        },
        true,
      );
    });

    const poller = new StatusPoller({
      wsClient,
      intervalMs: 5000,
      probeTimeoutMs: 3000,
    });

    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(wsClient.connect).toHaveBeenCalledWith(3000);
    expect(poller.getSnapshot().network).toBe("offline");
    expect(poller.getSnapshot().power).toBe("off");

    // TV turns on -> next 5s interval detects WS open
    tvReachable = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(poller.getSnapshot().network).toBe("online");
    expect(poller.getSnapshot().power).toBe("on");

    // While WS remains open, interval does not reconnect redundantly
    const callsAfterOnline = wsClient.connect.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(wsClient.connect).toHaveBeenCalledTimes(callsAfterOnline);
    expect(poller.getSnapshot().power).toBe("on");

    // TV closes WebSocket when powered off -> immediately reflects off
    wsClient.setState({ status: "disconnected" }, false);
    expect(poller.getSnapshot().network).toBe("offline");
    expect(poller.getSnapshot().power).toBe("off");

    poller.stop();
  });

  it("dispatches power toggle, full off, navigation, volume, and port changes without offline lockouts", async () => {
    vi.useFakeTimers();
    const wsClient = createMockWsClient({ port: 8002, hasToken: false });
    const poller = new StatusPoller({
      wsClient,
      intervalMs: 5000,
      probeTimeoutMs: 3000,
    });
    const controller = new RemoteController({
      config: DEFAULT_CONFIG,
      poller,
      wsClient,
    });

    controller.start();
    await vi.advanceTimersByTimeAsync(0);

    // Even before WS is open (unpaired/offline), buttons are NOT blocked and dispatch via WS
    await controller.powerToggle();
    expect(wsClient.sendKey).toHaveBeenCalledWith(REMOTE_KEYS.POWER, "Click");

    await controller.powerOffFull();
    expect(wsClient.holdKey).toHaveBeenCalledWith(REMOTE_KEYS.POWER, 3000);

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

    // Switching WS port updates wsClient target without REST
    controller.updateWsPort(8001);
    expect(wsClient.setTarget).toHaveBeenCalledWith("192.168.1.4", 8001);
    expect(controller.getState().wsPort).toBe(8001);

    controller.stop();
  });

  it("surfaces WebSocket errors as error feedback when a key send fails", async () => {
    const wsClient = createMockWsClient({ port: 8002, hasToken: true });
    wsClient.sendKey.mockRejectedValueOnce(new Error("TV WebSocket unreachable"));
    const poller = new StatusPoller({
      wsClient,
      intervalMs: 5000,
      probeTimeoutMs: 3000,
    });
    const controller = new RemoteController({
      config: DEFAULT_CONFIG,
      poller,
      wsClient,
    });

    await controller.volumeUp();
    expect(controller.getState().feedback?.kind).toBe("error");
    expect(controller.getState().feedback?.message).toBe(
      "TV WebSocket unreachable",
    );
  });
});
