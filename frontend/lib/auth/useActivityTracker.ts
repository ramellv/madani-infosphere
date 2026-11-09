"use client";

import { useEffect, useRef, useCallback } from "react";
import {
  authApi,
  getLastServerContact,
  recordServerContact,
  notifyUnauthorized,
} from "@/lib/api-client";
import {
  broadcastSessionMessage,
  subscribeSessionMessages,
  type SessionSyncMessage,
} from "@/lib/auth/session-sync";

export const LOCAL_STORAGE_LAST_ACTIVE_KEY = "madani_last_active_at";

// Timing Parameters
export const LOCAL_ACTIVITY_THROTTLE_MS = 10_000; // 10 seconds
export const PHYSICAL_ACTIVITY_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
export const SERVER_SYNC_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
export const ABSOLUTE_IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const HEARTBEAT_TICK_MS = 5_000; // 5 seconds precision for silent background tracking

/**
 * Initializes physical activity timestamp for a brand new login session.
 * Must only be called on genuine successful credentials login.
 */
export function initializeSessionActivity(timestamp = Date.now()): void {
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(LOCAL_STORAGE_LAST_ACTIVE_KEY, String(timestamp));
    } catch {
      // Ignore storage errors
    }
  }
}

/**
 * Clears session activity timestamps on logout / session termination
 * to prevent stale state from contaminating subsequent login attempts.
 */
export function clearSessionActivity(): void {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_STORAGE_LAST_ACTIVE_KEY);
      localStorage.removeItem("madani_last_server_contact");
    } catch {
      // Ignore storage errors
    }
  }
}

export interface ActivityTrackerOptions {
  isAuthenticated: boolean;
  onSessionTerminated: (reason: string) => void;
}

export interface ActivityTrackerResult {
  handleSessionTerminated: (reason: string) => void;
  resetActivityTracker: (timestamp?: number) => void;
}

export function useActivityTracker({
  isAuthenticated,
  onSessionTerminated,
}: ActivityTrackerOptions): ActivityTrackerResult {
  // Timestamps and synchronization refs.
  // Initialized to 0 so unauthenticated or pre-login mount time does NOT artificially age the session.
  const lastPhysicalActivityRef = useRef<number>(0);
  const lastThrottleEventRef = useRef<number>(0);
  const lastHeartbeatTickRef = useRef<number>(Date.now());
  const isSyncingKeepAliveRef = useRef<boolean>(false);

  // Stable ref for termination callback (prevents unneeded re-subscriptions)
  const onSessionTerminatedRef = useRef(onSessionTerminated);
  useEffect(() => {
    onSessionTerminatedRef.current = onSessionTerminated;
  }, [onSessionTerminated]);

  /**
   * Reads the latest physical activity timestamp across all tabs from localStorage.
   */
  const getEffectiveLastActiveTime = useCallback((): number => {
    let crossTabLastActive = 0;
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem(LOCAL_STORAGE_LAST_ACTIVE_KEY);
        if (stored) {
          const parsed = Number(stored);
          if (Number.isFinite(parsed) && parsed > 0) {
            crossTabLastActive = parsed;
          }
        }
      } catch {
        // Ignore storage errors
      }
    }
    return Math.max(lastPhysicalActivityRef.current, crossTabLastActive);
  }, []);

  /**
   * Resets local and shared physical activity timestamp on user interaction.
   */
  const recordPhysicalActivity = useCallback(() => {
    const now = Date.now();
    lastPhysicalActivityRef.current = now;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(LOCAL_STORAGE_LAST_ACTIVE_KEY, String(now));
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const handleSessionTerminated = useCallback((reason: string) => {
    lastPhysicalActivityRef.current = 0;
    clearSessionActivity();
    notifyUnauthorized(reason);
    onSessionTerminatedRef.current(reason);
  }, []);

  /**
   * Initializes or resets activity tracker for a new valid session.
   * Updates in-memory ref, localStorage, and broadcasts to other tabs.
   */
  const resetActivityTracker = useCallback((timestamp = Date.now()) => {
    lastPhysicalActivityRef.current = timestamp;
    lastHeartbeatTickRef.current = timestamp;
    lastThrottleEventRef.current = 0;
    initializeSessionActivity(timestamp);
    recordServerContact();
    broadcastSessionMessage({
      type: "ACTIVITY",
      timestamp,
    });
  }, []);

  /**
   * Physical event listeners on active window (throttled to 10 seconds).
   */
  useEffect(() => {
    if (!isAuthenticated || typeof window === "undefined") {
      return;
    }

    const onPhysicalEvent = () => {
      const now = Date.now();
      const effectiveLastActive = getEffectiveLastActiveTime();

      // Guard: If user returns after >= 30 minutes of total inactivity, DO NOT record activity!
      // The session has already passed the 30-minute idle limit and must be terminated.
      // Only enforce if a positive active baseline was established.
      if (effectiveLastActive > 0 && now - effectiveLastActive >= ABSOLUTE_IDLE_TIMEOUT_MS) {
        handleSessionTerminated("idle_timeout");
        return;
      }

      if (now - lastThrottleEventRef.current < LOCAL_ACTIVITY_THROTTLE_MS) {
        return; // Throttled
      }
      lastThrottleEventRef.current = now;

      recordPhysicalActivity();

      // Broadcast activity to other tabs so their idle timers stay synced
      broadcastSessionMessage({
        type: "ACTIVITY",
        timestamp: now,
      });
    };

    const physicalEvents: Array<keyof WindowEventMap> = [
      "pointerdown",
      "keydown",
      "scroll",
      "touchstart",
    ];

    physicalEvents.forEach((evt) => {
      window.addEventListener(evt, onPhysicalEvent, { passive: true });
    });

    return () => {
      physicalEvents.forEach((evt) => {
        window.removeEventListener(evt, onPhysicalEvent);
      });
    };
  }, [isAuthenticated, getEffectiveLastActiveTime, recordPhysicalActivity, handleSessionTerminated]);

  /**
   * Subscribes to cross-tab session coordination messages.
   */
  useEffect(() => {
    if (!isAuthenticated || typeof window === "undefined") {
      return;
    }

    const unsubscribe = subscribeSessionMessages((msg: SessionSyncMessage) => {
      if (msg.type === "ACTIVITY" && msg.timestamp) {
        // Another tab had physical user interaction; update local memory timestamp
        if (msg.timestamp > lastPhysicalActivityRef.current) {
          lastPhysicalActivityRef.current = msg.timestamp;
        }
      } else if (msg.type === "TOKEN_REFRESHED") {
        // Token was refreshed in another tab
        recordServerContact();
      } else if (msg.type === "LOGOUT" || msg.type === "SESSION_INVALID") {
        // Session terminated on another tab
        handleSessionTerminated(msg.reason || "logged_out");
      }
    });

    return unsubscribe;
  }, [isAuthenticated, handleSessionTerminated]);

  /**
   * Heartbeat evaluation loop:
   * 1. Evaluates inactivity duration across all tabs.
   * 2. Emits proactive keep-alive (only if visible, focused, physically active in last 10m, and no API in last 15m).
   * 3. Terminates session upon reaching 30 minutes of inactivity.
   * 4. Detects system sleep/wake jumps.
   */
  useEffect(() => {
    if (!isAuthenticated || typeof window === "undefined") {
      return;
    }

    const heartbeatInterval = setInterval(async () => {
      const now = Date.now();
      const lastTick = lastHeartbeatTickRef.current;
      lastHeartbeatTickRef.current = now;

      // Detect system sleep/wake (if timer halted for >10 seconds)
      const isWakingFromSleep = now - lastTick > 10_000;

      const effectiveLastActive = getEffectiveLastActiveTime();

      // If no valid activity timestamp recorded yet, do not falsely terminate; wait for backend or interaction
      if (effectiveLastActive <= 0) {
        return;
      }

      const inactivityDuration = now - effectiveLastActive;
      const lastServerContact = getLastServerContact();
      const serverContactDuration = now - lastServerContact;

      // ----------------------------------------------------------------------
      // 1. Proactive Keep-Alive Sync for Active Users
      // ----------------------------------------------------------------------
      // Rules:
      // - Only visible and focused tabs send keep-alive pings (Zero background pings).
      // - Must have recent physical activity in last 10 minutes.
      // - Last server contact must be >= 15 minutes.
      const isVisibleAndFocused =
        document.visibilityState === "visible" &&
        typeof document.hasFocus === "function" &&
        document.hasFocus();

      const hasRecentPhysicalActivity =
        inactivityDuration < PHYSICAL_ACTIVITY_WINDOW_MS;

      const needsServerTouch =
        serverContactDuration >= SERVER_SYNC_INTERVAL_MS ||
        (isWakingFromSleep && hasRecentPhysicalActivity && serverContactDuration >= 10 * 60 * 1000);

      if (
        isVisibleAndFocused &&
        hasRecentPhysicalActivity &&
        needsServerTouch &&
        !isSyncingKeepAliveRef.current
      ) {
        isSyncingKeepAliveRef.current = true;
        try {
          await authApi.getMe();
          recordServerContact();
        } catch (err) {
          // If keep-alive failed due to session idle or invalidation, terminate gracefully.
          // Disambiguate reason: only claim idle_timeout if backend explicitly reported it.
          if (err && typeof err === "object" && (err as { status?: number }).status === 401) {
            const errMsg = String((err as { message?: string }).message || "");
            const reason = /tidak ada aktivitas selama 30 menit/i.test(errMsg)
              ? "idle_timeout"
              : "expired";
            handleSessionTerminated(reason);
            return;
          }
          // Network errors (status 0) and 5xx do NOT terminate session
        } finally {
          isSyncingKeepAliveRef.current = false;
        }
      }

      // ----------------------------------------------------------------------
      // 2. 30-Minute Idle Timeout Enforcement (Silent Background Termination)
      // ----------------------------------------------------------------------
      if (inactivityDuration >= ABSOLUTE_IDLE_TIMEOUT_MS) {
        handleSessionTerminated("idle_timeout");
        return;
      }
    }, HEARTBEAT_TICK_MS);

    // Sleep/wake recovery on visibility / focus changes
    const onVisibilityOrFocusChange = () => {
      if (document.visibilityState === "visible") {
        const effectiveLastActive = getEffectiveLastActiveTime();
        if (effectiveLastActive > 0) {
          const inactivity = Date.now() - effectiveLastActive;
          if (inactivity >= ABSOLUTE_IDLE_TIMEOUT_MS) {
            handleSessionTerminated("idle_timeout");
          }
        }
      }
    };

    document.addEventListener("visibilitychange", onVisibilityOrFocusChange);
    window.addEventListener("focus", onVisibilityOrFocusChange);

    return () => {
      clearInterval(heartbeatInterval);
      document.removeEventListener("visibilitychange", onVisibilityOrFocusChange);
      window.removeEventListener("focus", onVisibilityOrFocusChange);
    };
  }, [
    isAuthenticated,
    getEffectiveLastActiveTime,
    handleSessionTerminated,
  ]);

  return {
    handleSessionTerminated,
    resetActivityTracker,
  };
}
