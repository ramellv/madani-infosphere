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
import { authApi, ApiClientError } from "@/lib/api-client";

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
   * Tries to restore authentication on initial mount or page refresh:
   * 1. Attempt GET /api/auth/me (validates existing access_token cookie)
   * 2. If 401/error, attempt POST /api/auth/refresh (uses HttpOnly refresh_token cookie)
   * 3. If refresh succeeds, user is authenticated
   * 4. If refresh fails, user is unauthenticated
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
        // Access token missing or expired, attempt refresh
        try {
          const { user: refreshedUser } = await authApi.refresh();
          if (isMounted) {
            setUser(refreshedUser);
          }
        } catch {
          if (isMounted) {
            setUser(null);
          }
        }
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
    }
  }, []);

  /**
   * Manually trigger session refresh
   */
  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const { user: refreshedUser } = await authApi.refresh();
      setUser(refreshedUser);
      return refreshedUser;
    } catch {
      setUser(null);
      return null;
    }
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
