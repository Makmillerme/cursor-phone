/** Client snapshot of CLI auth — paints launcher before /api/setup returns. */

const KEY = "cursor-mobile:auth-cache";

export type AuthCache = {
  loggedIn: boolean;
  email: string | null;
  version: string | null;
  installed: boolean;
  containerAcknowledged: boolean;
  at: number;
};

export function readAuthCache(): AuthCache | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthCache;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      loggedIn: Boolean(parsed.loggedIn && parsed.email),
      email: typeof parsed.email === "string" ? parsed.email : null,
      version: typeof parsed.version === "string" ? parsed.version : null,
      installed: Boolean(parsed.installed),
      containerAcknowledged: Boolean(parsed.containerAcknowledged),
      at: typeof parsed.at === "number" ? parsed.at : 0,
    };
  } catch {
    return null;
  }
}

export function writeAuthCache(next: Omit<AuthCache, "at"> & { at?: number }) {
  if (typeof window === "undefined") return;
  try {
    const snap: AuthCache = {
      loggedIn: Boolean(next.loggedIn && next.email),
      email: next.email ?? null,
      version: next.version ?? null,
      installed: Boolean(next.installed),
      containerAcknowledged: Boolean(next.containerAcknowledged),
      at: next.at ?? Date.now(),
    };
    window.localStorage.setItem(KEY, JSON.stringify(snap));
  } catch {
    /* private mode */
  }
}

export function clearAuthCache() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
