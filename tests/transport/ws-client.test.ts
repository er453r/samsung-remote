import { describe, expect, it } from "vitest";
import { REMOTE_KEYS } from "../../src/protocol/keys";
import { MemoryTokenStore } from "../../src/transport/token-storage";
import {
  BrowserTvWsClient,
  type WebSocketLike,
} from "../../src/transport/ws-client";

class FakeWebSocket implements WebSocketLike {
  public readyState = 0;
  public onopen: ((event: Event) => void) | null = null;
  public onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  public onerror: ((event: Event) => void) | null = null;
  public onclose: ((event: CloseEvent) => void) | null = null;
  public readonly sent: string[] = [];
  public closed = false;
  public readonly url: string;

  public constructor(url: string) {
    this.url = url;
  }

  public send(data: string): void {
    this.sent.push(data);
  }

  public close(): void {
    this.closed = true;
    this.readyState = 3;
  }

  public triggerOpen(): void {
    this.readyState = 1;
    this.onopen?.(new Event("open"));
  }

  public triggerMessage(payload: unknown): void {
    this.onmessage?.({
      data: JSON.stringify(payload),
    } as MessageEvent<unknown>);
  }

  public triggerError(): void {
    this.onerror?.(new Event("error"));
  }
}

describe("transport/ws-client", () => {
  it("ignores startup events, persists token on ms.channel.connect, and sends keys", async () => {
    const tokenStore = new MemoryTokenStore();
    const sockets: FakeWebSocket[] = [];
    const client = new BrowserTvWsClient({
      host: "192.168.1.4",
      port: 8002,
      clientName: "SamsungWebRemote",
      connectTimeoutMs: 5000,
      tokenStore,
      webSocketFactory: (url) => {
        const ws = new FakeWebSocket(url);
        sockets.push(ws);
        return ws;
      },
      sleepFn: async () => undefined,
    });

    const sendPromise = client.sendKey(REMOTE_KEYS.UP);
    expect(sockets).toHaveLength(1);
    const socket = sockets[0];
    expect(socket).toBeDefined();

    socket?.triggerOpen();
    expect(client.getSnapshot().status).toBe("awaiting_approval");

    socket?.triggerMessage({ event: "ms.voiceApp.hide" });
    expect(client.getSnapshot().status).toBe("awaiting_approval");

    socket?.triggerMessage({
      event: "ms.channel.connect",
      data: { token: "tok-42" },
    });

    await sendPromise;
    expect(tokenStore.getToken("192.168.1.4")).toBe("tok-42");
    expect(client.getSnapshot().status).toBe("connected");
    expect(socket?.sent).toHaveLength(1);
    expect(JSON.parse(socket?.sent[0] ?? "{}")).toEqual({
      method: "ms.remote.control",
      params: {
        Cmd: "Click",
        DataOfCmd: "KEY_UP",
        Option: "false",
        TypeOfRemote: "SendRemoteKey",
      },
    });
  });

  it("sends Press -> sleep -> Release for holdKey", async () => {
    const tokenStore = new MemoryTokenStore();
    tokenStore.setToken("192.168.1.4", "saved-tok");
    let sleptMs = 0;
    let socket: FakeWebSocket | undefined;

    const client = new BrowserTvWsClient({
      host: "192.168.1.4",
      port: 8002,
      clientName: "SamsungWebRemote",
      connectTimeoutMs: 5000,
      tokenStore,
      webSocketFactory: (url) => {
        socket = new FakeWebSocket(url);
        return socket;
      },
      sleepFn: async (ms) => {
        sleptMs = ms;
      },
    });

    const holdPromise = client.holdKey(REMOTE_KEYS.POWER, 3000);
    expect(socket?.url).toContain("token=saved-tok");
    socket?.triggerOpen();
    socket?.triggerMessage({ event: "ms.channel.connect", data: {} });

    await holdPromise;
    expect(sleptMs).toBe(3000);
    expect(socket?.sent).toHaveLength(2);
    expect(JSON.parse(socket?.sent[0] ?? "{}").params.Cmd).toBe("Press");
    expect(JSON.parse(socket?.sent[1] ?? "{}").params.Cmd).toBe("Release");
  });

  it("flags likely TLS certificate error when port 8002 errors before open", async () => {
    let socket: FakeWebSocket | undefined;
    const client = new BrowserTvWsClient({
      host: "192.168.1.4",
      port: 8002,
      clientName: "SamsungWebRemote",
      connectTimeoutMs: 5000,
      tokenStore: new MemoryTokenStore(),
      webSocketFactory: (url) => {
        socket = new FakeWebSocket(url);
        return socket;
      },
    });

    const connectPromise = client.connect();
    socket?.triggerError();

    await expect(connectPromise).rejects.toThrow(/TLS handshake failed/);
    expect(client.getSnapshot().likelyTlsCertificateError).toBe(true);
  });

  it("treats pre-open error when already paired as TV unavailable rather than likelyTlsCertificateError", async () => {
    const tokenStore = new MemoryTokenStore();
    tokenStore.setToken("192.168.1.4", "saved-tok");
    let socket: FakeWebSocket | undefined;
    const client = new BrowserTvWsClient({
      host: "192.168.1.4",
      port: 8002,
      clientName: "SamsungWebRemote",
      connectTimeoutMs: 5000,
      tokenStore,
      webSocketFactory: (url) => {
        socket = new FakeWebSocket(url);
        return socket;
      },
    });

    const connectPromise = client.connect(3000);
    socket?.triggerError();

    await expect(connectPromise).rejects.toThrow(/unavailable/);
    expect(client.getSnapshot().likelyTlsCertificateError).toBe(false);
    expect(client.isOpen()).toBe(false);
  });

  it("handles ms.channel.timeOut during handshake cleanly", async () => {
    let socket: FakeWebSocket | undefined;
    const client = new BrowserTvWsClient({
      host: "192.168.1.4",
      port: 8002,
      clientName: "SamsungWebRemote",
      connectTimeoutMs: 5000,
      tokenStore: new MemoryTokenStore(),
      webSocketFactory: (url) => {
        socket = new FakeWebSocket(url);
        return socket;
      },
    });

    const connectPromise = client.connect();
    socket?.triggerOpen();
    socket?.triggerMessage({ event: "ms.channel.timeOut" });

    await expect(connectPromise).rejects.toThrow(/ms\.channel\.timeOut/);
    expect(client.getSnapshot().status).toBe("error");
    expect(client.isOpen()).toBe(false);
  });
});
