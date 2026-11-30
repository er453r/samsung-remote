export const REMOTE_CONTROL_ENDPOINT = "samsung.remote.control";

export interface RemoteWsUrlOptions {
  readonly host: string;
  readonly port: number;
  readonly clientName: string;
  readonly token?: string | undefined;
}

export function isSslPort(port: number): boolean {
  return port === 8002;
}

function normalizeHost(host: string): string {
  const trimmed = host.trim();
  if (trimmed.length === 0) {
    throw new Error("TV host cannot be empty");
  }
  const stripped = trimmed.replace(/^\[|\]$/g, "");
  return stripped.includes(":") ? `[${stripped}]` : stripped;
}

/**
 * UTF-8 safe Base64 encoding matching Python samsungtvws `helper.serialize_string`.
 */
export function encodeClientName(name: string): string {
  const bytes = new TextEncoder().encode(name);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/**
 * Builds the HTTPS URL opened in a browser tab so the user can accept
 * the TV's self-signed TLS certificate on port 8002 before using `wss://`.
 * Never fetched via JavaScript.
 */
export function buildTlsTrustUrl(host: string, port = 8002): string {
  const normalizedHost = normalizeHost(host);
  return `https://${normalizedHost}:${String(port)}/api/v2/`;
}

export function buildRemoteWsUrl(options: RemoteWsUrlOptions): string {
  const ssl = isSslPort(options.port);
  const scheme = ssl ? "wss" : "ws";
  const normalizedHost = normalizeHost(options.host);
  const params = new URLSearchParams();
  params.set("name", encodeClientName(options.clientName));

  if (ssl && options.token !== undefined && options.token.length > 0) {
    params.set("token", options.token);
  }

  return `${scheme}://${normalizedHost}:${String(options.port)}/api/v2/channels/${REMOTE_CONTROL_ENDPOINT}?${params.toString()}`;
}
