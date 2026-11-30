import "./styles.css";

import { DEFAULT_CONFIG } from "./config/defaults";
import { RemoteController } from "./state/remote-controller";
import { StatusPoller } from "./state/status-poller";
import { BrowserTvRestClient } from "./transport/rest-client";
import { LocalStorageTokenStore } from "./transport/token-storage";
import { BrowserTvWsClient } from "./transport/ws-client";
import { RemoteView } from "./ui/remote-view";

function bootstrap(): void {
  const tokenStore = new LocalStorageTokenStore();
  const restClient = new BrowserTvRestClient({
    timeoutMs: DEFAULT_CONFIG.restTimeoutMs,
  });
  const wsClient = new BrowserTvWsClient({
    host: DEFAULT_CONFIG.host,
    port: DEFAULT_CONFIG.wsPort,
    clientName: DEFAULT_CONFIG.clientName,
    connectTimeoutMs: DEFAULT_CONFIG.wsConnectTimeoutMs,
    tokenStore,
  });
  const poller = new StatusPoller({
    restClient,
    host: DEFAULT_CONFIG.host,
    port: DEFAULT_CONFIG.restPort,
    intervalMs: DEFAULT_CONFIG.pollIntervalMs,
  });
  const controller = new RemoteController({
    config: DEFAULT_CONFIG,
    poller,
    wsClient,
  });

  const view = new RemoteView(controller);
  view.mount();
  controller.start();

  window.addEventListener("beforeunload", () => {
    controller.stop();
    view.unmount();
  });
}

bootstrap();
