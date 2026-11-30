export interface TokenStore {
  getToken(host: string): string | undefined;
  setToken(host: string, token: string): void;
  clearToken(host: string): void;
}

const STORAGE_PREFIX = "samsung-web-remote:token:";

function makeKey(host: string): string {
  return `${STORAGE_PREFIX}${host.trim().toLowerCase()}`;
}

export class LocalStorageTokenStore implements TokenStore {
  private readonly fallback = new Map<string, string>();

  public getToken(host: string): string | undefined {
    const key = makeKey(host);
    try {
      const stored = window.localStorage.getItem(key);
      return stored !== null && stored.length > 0 ? stored : undefined;
    } catch {
      return this.fallback.get(key);
    }
  }

  public setToken(host: string, token: string): void {
    const key = makeKey(host);
    this.fallback.set(key, token);
    try {
      window.localStorage.setItem(key, token);
    } catch {
      // Ignore storage quota / privacy mode errors and keep in-memory fallback.
    }
  }

  public clearToken(host: string): void {
    const key = makeKey(host);
    this.fallback.delete(key);
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage errors.
    }
  }
}

export class MemoryTokenStore implements TokenStore {
  private readonly tokens = new Map<string, string>();

  public getToken(host: string): string | undefined {
    return this.tokens.get(makeKey(host));
  }

  public setToken(host: string, token: string): void {
    this.tokens.set(makeKey(host), token);
  }

  public clearToken(host: string): void {
    this.tokens.delete(makeKey(host));
  }
}
