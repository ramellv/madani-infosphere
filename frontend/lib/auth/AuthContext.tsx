"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import type { AuthUser, LoginCredentials, AuthState } from "@/types";
import {
  authApi,
  ApiClientError,
  setUnauthorizedHandler,
  setInMemoryAccessToken,
} from "@/lib/api-client";
import {
  useActivityTracker,
  clearSessionActivity,
} from "@/lib/auth/useActivityTracker";

export type AuthStatus =
  | "INITIALIZING"
  | "AUTHENTICATED"
  | "UNAUTHENTICATED"
  | "NETWORK_ERROR";

export interface AuthContextType extends AuthState {
  authStatus: AuthStatus;
  unauthenticatedReason: string | null;
  authError: string | null;
  retryBootstrap: () => void;
  login: (credentials: LoginCredentials) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>("INITIALIZING");
  const [unauthenticatedReason, setUnauthenticatedReason] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [bootstrapTrigger, setBootstrapTrigger] = useState<number>(0);

  const isAuthenticated = Boolean(user && authStatus === "AUTHENTICATED");

  const retryBootstrap = useCallback(() => {
    setBootstrapTrigger((prev) => prev + 1);
  }, []);

  /**
   * Centralized unauthorized handler triggered by API client or session timeout.
   */
  const handleUnauthorized = useCallback((reason?: string) => {
    clearSessionActivity();
    setUser(null);
    setInMemoryAccessToken(null);
    setAuthStatus("UNAUTHENTICATED");
    if (reason) {
      setUnauthenticatedReason(reason);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((reason) => {
      handleUnauthorized(reason);
    });

    const onUnauthorizedEvent = (event: Event) => {
      const customEvt = event as CustomEvent<{ reason?: string }>;
      handleUnauthorized(customEvt.detail?.reason);
    };

    if (typeof window !== "undefined") {
      window.addEventListener("auth:unauthorized", onUnauthorizedEvent);
    }

    return () => {
      setUnauthorizedHandler(null);
      if (typeof window !== "undefined") {
        window.removeEventListener("auth:unauthorized", onUnauthorizedEvent);
      }
    };
  }, [handleUnauthorized]);

  /**
   * Two-Stage Authentication Bootstrap:
   * 1. Stage 1: Call GET /api/auth/me to check active access_token cookie.
   * 2. Stage 2: If access_token missing/expired (401 UNAUTHENTICATED or TOKEN_EXPIRED),
   *    call POST /api/auth/refresh once to recover session using HttpOnly refresh_token cookie.
   * 3. If refresh succeeds: Re-call GET /api/auth/me and establish AUTHENTICATED state.
   * 4. If refresh fails with SESSION_INVALID / ACCOUNT_INACTIVE: establish UNAUTHENTICATED with exact reason.
   * 5. If network drops or 5xx: establish NETWORK_ERROR (never clear session credentials).
   */
  useEffect(() => {
    let isMounted = true;

    async function initializeAuth() {
      setIsLoading(true);
      setAuthStatus("INITIALIZING");
      setAuthError(null);

      try {
        // Stage 1: Try getMe() as bootstrap probe (suppresses unauthorized broadcast to avoid killing other active tabs)
        const meUser = await authApi.getMe({ isBootstrapProbe: true });
        if (isMounted) {
          setUser(meUser);
          setAuthStatus("AUTHENTICATED");
          setUnauthenticatedReason(null);
        }
      } catch (err) {
        if (err instanceof ApiClientError) {
          // Network Error or Server 5xx: DO NOT mark unauthenticated!
          if (err.code === "NETWORK_ERROR" || err.status >= 500) {
            if (isMounted) {
              setAuthStatus("NETWORK_ERROR");
              setAuthError(err.message);
            }
            return;
          }

          // Account deactivated: terminate immediately without refresh
          if (err.status === 403 || err.code === "ACCOUNT_INACTIVE") {
            if (isMounted) {
              setUser(null);
              setUnauthenticatedReason("account_inactive");
              setAuthStatus("UNAUTHENTICATED");
            }
            setInMemoryAccessToken(null);
            return;
          }

          // Stage 2: Attempt silent refresh once for 401 UNAUTHENTICATED / TOKEN_EXPIRED
          if (err.status === 401) {
            try {
              await authApi.refresh();
              const refreshedUser = await authApi.getMe();
              if (isMounted) {
                setUser(refreshedUser);
                setAuthStatus("AUTHENTICATED");
                setUnauthenticatedReason(null);
              }
              return;
            } catch (refreshErr) {
              if (refreshErr instanceof ApiClientError) {
                // If refresh failed due to offline/5xx, enter NETWORK_ERROR
                if (refreshErr.code === "NETWORK_ERROR" || refreshErr.status >= 500) {
                  if (isMounted) {
                    setAuthStatus("NETWORK_ERROR");
                    setAuthError(refreshErr.message);
                  }
                  return;
                }

                // Disambiguate refresh failure reason
                let reason = "expired";
                if (/tidak ada aktivitas selama 30 menit/i.test(refreshErr.message)) {
                  reason = "idle_timeout";
                } else if (/telah dicabut/i.test(refreshErr.message)) {
                  reason = "revoked";
                } else if (refreshErr.status === 403 || refreshErr.code === "ACCOUNT_INACTIVE") {
                  reason = "account_inactive";
                }

                if (isMounted) {
                  setUser(null);
                  setUnauthenticatedReason(reason);
                  setAuthStatus("UNAUTHENTICATED");
                }
                setInMemoryAccessToken(null);
                return;
              }
            }
          }
        }

        // Generic fallback unauthenticated
        if (isMounted) {
          setUser(null);
          setUnauthenticatedReason("unauthenticated");
          setAuthStatus("UNAUTHENTICATED");
        }
        setInMemoryAccessToken(null);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    initializeAuth();

    return () => {
      isMounted = false;
    };
  }, [bootstrapTrigger]);

  const handleSessionTerminatedCallback = useCallback(
    (reason: string) => {
      handleUnauthorized(reason);
    },
    [handleUnauthorized]
  );

  /**
   * Mounts the ActivityTracker hook for silent background session activity monitoring.
   */
  const { resetActivityTracker } = useActivityTracker({
    isAuthenticated,
    onSessionTerminated: handleSessionTerminatedCallback,
  });

  /**
   * Log in user with credentials.
   */
  const login = useCallback(
    async (credentials: LoginCredentials): Promise<AuthUser> => {
      const { user: loggedInUser } = await authApi.login(credentials);
      const loginTimestamp = Date.now();
      resetActivityTracker(loginTimestamp);
      setUser(loggedInUser);
      setAuthStatus("AUTHENTICATED");
      setUnauthenticatedReason(null);
      return loggedInUser;
    },
    [resetActivityTracker]
  );

  /**
   * Log out user and broadcast to other tabs.
   */
  const logout = useCallback(async (): Promise<void> => {
    try {
      await authApi.logout();
    } catch (err) {
      console.warn(
        "[Auth] Logout request warning:",
        err instanceof ApiClientError ? err.message : err
      );
    } finally {
      clearSessionActivity();
      setUser(null);
      setInMemoryAccessToken(null);
      setAuthStatus("UNAUTHENTICATED");
      setUnauthenticatedReason("logged_out");
    }
  }, []);

  /**
   * Explicit session refresh method.
   */
  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const { user: refreshedUser } = await authApi.refresh();
      setUser(refreshedUser);
      setAuthStatus("AUTHENTICATED");
      setUnauthenticatedReason(null);
      return refreshedUser;
    } catch (err) {
      let reason = "expired";
      if (err instanceof ApiClientError && /tidak ada aktivitas selama 30 menit/i.test(err.message)) {
        reason = "idle_timeout";
      }
      handleUnauthorized(reason);
      return null;
    }
  }, [handleUnauthorized]);

  const value = useMemo(
    () => ({
      user,
      isLoading,
      isAuthenticated,
      authStatus,
      unauthenticatedReason,
      authError,
      retryBootstrap,
      login,
      logout,
      refreshSession,
    }),
    [
      user,
      isLoading,
      isAuthenticated,
      authStatus,
      unauthenticatedReason,
      authError,
      retryBootstrap,
      login,
      logout,
      refreshSession,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
