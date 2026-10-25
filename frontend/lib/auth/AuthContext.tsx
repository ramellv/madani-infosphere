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

export interface AuthContextType extends AuthState {
  login: (credentials: LoginCredentials) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const isAuthenticated = Boolean(user);

  /**
   * Centralized unauthorized handler triggered by API client on HTTP 401.
   * Immediately clears local user state and in-memory token.
   */
  const handleUnauthorized = useCallback(() => {
    setUser(null);
    setInMemoryAccessToken(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleUnauthorized);

    const onUnauthorizedEvent = () => {
      handleUnauthorized();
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
   * Validates authentication on initial mount or page refresh:
   * 1. Attempt GET /api/auth/me (validates existing access_token cookie)
   * 2. If valid, user is authenticated
   * 3. If invalid/expired/missing (401), user is unauthenticated (no auto-refresh)
   */
  useEffect(() => {
    let isMounted = true;

    async function initializeAuth() {
      try {
        const meUser = await authApi.getMe();
        if (isMounted) {
          setUser(meUser);
        }
      } catch {
        // Access token missing, expired, or invalid. Auto-refresh is disabled.
        if (isMounted) {
          setUser(null);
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
  }, []);

  /**
   * Log in user with credentials
   */
  const login = useCallback(async (credentials: LoginCredentials): Promise<AuthUser> => {
    const { user: loggedInUser } = await authApi.login(credentials);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  /**
   * Log out user and clear local session state
   */
  const logout = useCallback(async (): Promise<void> => {
    try {
      await authApi.logout();
    } catch (err) {
      // Idempotent: even if network error occurs, clear client state
      console.warn("[Auth] Logout request warning:", err instanceof ApiClientError ? err.message : err);
    } finally {
      setUser(null);
      setInMemoryAccessToken(null);
    }
  }, []);

  /**
   * Session refresh method (deprecated: auto-refresh disabled per requirements)
   */
  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    setUser(null);
    setInMemoryAccessToken(null);
    return null;
  }, []);

  const value = useMemo(
    () => ({
      user,
      isLoading,
      isAuthenticated,
      login,
      logout,
      refreshSession,
    }),
    [user, isLoading, isAuthenticated, login, logout, refreshSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
