"use client";

/**
 * session-sync.ts
 * Cross-tab communication and concurrency coordination for active sessions.
 *
 * Security Requirements:
 * - NEVER store access tokens or refresh tokens in localStorage, sessionStorage, or BroadcastChannel.
 * - Broadcasts only non-credential coordination messages: ACTIVITY, TOKEN_REFRESHED, LOGOUT,
 *   and SESSION_INVALID.
 * - Prevents refresh stampedes across concurrent tabs using Web Locks API with resilient timestamp fallback.
 */

export type SessionSyncMessageType =
  | "ACTIVITY"
  | "TOKEN_REFRESHED"
  | "LOGOUT"
  | "SESSION_INVALID";

export interface SessionSyncMessage {
  type: SessionSyncMessageType;
  timestamp: number;
  reason?: string;
}

const BROADCAST_CHANNEL_NAME = "madani_session_sync";
const STORAGE_SYNC_KEY = "madani_sync_event";
const REFRESH_LOCK_KEY = "madani_refresh_lock_ts";
const REFRESH_LOCK_TIMEOUT_MS = 10_000; // 10s timeout to recover from tab crashes

let broadcastChannelInstance: BroadcastChannel | null = null;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (!broadcastChannelInstance && typeof BroadcastChannel !== "undefined") {
    try {
      broadcastChannelInstance = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    } catch {
      broadcastChannelInstance = null;
    }
  }
  return broadcastChannelInstance;
}

/**
 * Broadcasts a non-credential session event to all other open tabs in the same origin.
 */
export function broadcastSessionMessage(message: SessionSyncMessage): void {
  if (typeof window === "undefined") {
    return;
  }

  // 1. Primary: BroadcastChannel (instant in modern browsers)
  const channel = getBroadcastChannel();
  if (channel) {
    try {
      channel.postMessage(message);
    } catch {
      // Ignore serialization or channel errors
    }
  }

  // 2. Secondary fallback: StorageEvent via localStorage (fires across tabs)
  try {
    localStorage.setItem(STORAGE_SYNC_KEY, JSON.stringify(message));
  } catch {
    // Ignore quota or private-browsing errors
  }
}

/**
 * Subscribes to cross-tab session messages from BroadcastChannel and StorageEvent.
 * Returns an unsubscribe cleanup function.
 */
export function subscribeSessionMessages(
  handler: (message: SessionSyncMessage) => void
): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }

  const channel = getBroadcastChannel();

  const onBroadcastMessage = (event: MessageEvent<SessionSyncMessage>) => {
    if (event && event.data && typeof event.data.type === "string") {
      handler(event.data);
    }
  };

  const onStorageEvent = (event: StorageEvent) => {
    if (event.key === STORAGE_SYNC_KEY && event.newValue) {
      try {
        const parsed = JSON.parse(event.newValue) as SessionSyncMessage;
        if (parsed && typeof parsed.type === "string") {
          handler(parsed);
        }
      } catch {
        // Ignore JSON parse errors
      }
    }
  };

  if (channel) {
    channel.addEventListener("message", onBroadcastMessage);
  }
  window.addEventListener("storage", onStorageEvent);

  return () => {
    if (channel) {
      channel.removeEventListener("message", onBroadcastMessage);
    }
    window.removeEventListener("storage", onStorageEvent);
  };
}

let tabInstanceId = "";
function getTabInstanceId(): string {
  if (!tabInstanceId) {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      tabInstanceId = crypto.randomUUID();
    } else {
      tabInstanceId = `tab_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    }
  }
  return tabInstanceId;
}

/**
 * Coordinates cross-tab token refresh concurrency using Web Locks API when available,
 * with a resilient, polled timestamp lock fallback to prevent concurrent refresh stampedes.
 *
 * Requirements:
 * - Web Locks API: Browser automatically releases lock on tab crash/close.
 * - Fallback: Polling loop with crash recovery (reclaims locks older than 5s).
 * - Safe release: Only the acquiring tab can delete its own lock.
 * - No credentials/tokens stored in lock payload.
 */
export async function withCrossTabRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof window === "undefined") {
    return task();
  }

  // 1. Web Locks API (Preferred, OS/browser managed)
  if (
    typeof navigator !== "undefined" &&
    navigator.locks &&
    typeof navigator.locks.request === "function"
  ) {
    return new Promise<T>((resolve, reject) => {
      navigator.locks
        .request("madani_refresh_lock", async () => {
          try {
            const result = await task();
            resolve(result);
          } catch (err) {
            reject(err);
          }
        })
        .catch(reject);
    });
  }

  // 2. Resilient polling timestamp lock fallback for environments without Web Locks API
  const clientId = getTabInstanceId();
  const startTime = Date.now();
  const MAX_WAIT_MS = 3_000;
  const POLL_INTERVAL_MS = 100;
  const LOCK_TTL_MS = 5_000;

  while (Date.now() - startTime < MAX_WAIT_MS) {
    const existing = localStorage.getItem(REFRESH_LOCK_KEY);
    const now = Date.now();
    let isAvailable = false;

    if (!existing) {
      isAvailable = true;
    } else {
      try {
        const parsed = JSON.parse(existing);
        if (!parsed.expiresAt || now > parsed.expiresAt) {
          // Stale / crashed tab lock recovered
          isAvailable = true;
        }
      } catch {
        isAvailable = true;
      }
    }

    if (isAvailable) {
      const lockPayload = JSON.stringify({
        clientId,
        expiresAt: now + LOCK_TTL_MS,
      });
      localStorage.setItem(REFRESH_LOCK_KEY, lockPayload);

      // Brief delay to detect concurrent race
      await new Promise((r) => setTimeout(r, 20));
      const confirmed = localStorage.getItem(REFRESH_LOCK_KEY);
      let isOurLock = false;
      try {
        if (confirmed && JSON.parse(confirmed).clientId === clientId) {
          isOurLock = true;
        }
      } catch {
        // Lock JSON parse error; retry in next polling iteration
      }

      if (isOurLock) {
        try {
          return await task();
        } finally {
          // Safe cleanup: only remove if still owned by this tab!
          const finalLock = localStorage.getItem(REFRESH_LOCK_KEY);
          if (finalLock) {
            try {
              if (JSON.parse(finalLock).clientId === clientId) {
                localStorage.removeItem(REFRESH_LOCK_KEY);
              }
            } catch {
              localStorage.removeItem(REFRESH_LOCK_KEY);
            }
          }
        }
      }
    }

    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }

  // Fail-open execution if timeout reached so requests are never hung indefinitely
  return task();
}

