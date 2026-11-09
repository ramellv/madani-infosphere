"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth, getRoleId, ROLE_ID } from "@/lib/auth";
import { BrandLogo } from "@/components/ui/BrandLogo";

export interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: Array<string | number>;
}

const ALLOWED_REDIRECT_REASONS = new Set([
  "idle_timeout",
  "expired",
  "revoked",
  "account_inactive",
  "logged_out",
  "unauthenticated",
]);

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const {
    user,
    isAuthenticated,
    isLoading,
    authStatus,
    unauthenticatedReason,
    authError,
    retryBootstrap,
  } = useAuth();
  const router = useRouter();

  const isRoleAllowed =
    !allowedRoles ||
    allowedRoles.length === 0 ||
    Boolean(
      user &&
        allowedRoles.some((role) => {
          const currentRoleId = getRoleId(user);

          // Numeric role matching (primary source of truth)
          if (typeof role === "number") {
            return currentRoleId === role;
          }

          // String matching with normalized role ID comparison
          const roleUpper = role.trim().toUpperCase();
          if (roleUpper === "SUPER ADMIN" || roleUpper === "SUPER_ADMIN") {
            return currentRoleId === ROLE_ID.SUPER_ADMIN;
          }
          if (roleUpper === "ADMIN") {
            return currentRoleId === ROLE_ID.ADMIN;
          }
          if (roleUpper === "STAFF") {
            return currentRoleId === ROLE_ID.STAFF;
          }

          // Fallback to literal role_name comparison
          return user.role?.role_name?.trim().toUpperCase() === roleUpper;
        })
    );

  useEffect(() => {
    // Only redirect when initialization is complete and NOT in network error state
    if (!isLoading && authStatus === "UNAUTHENTICATED") {
      const sanitizedReason =
        unauthenticatedReason && ALLOWED_REDIRECT_REASONS.has(unauthenticatedReason)
          ? unauthenticatedReason
          : "unauthenticated";

      router.replace(`/login?reason=${sanitizedReason}`);
    } else if (!isLoading && authStatus === "AUTHENTICATED" && !isRoleAllowed) {
      router.replace("/403");
    }
  }, [isLoading, authStatus, unauthenticatedReason, isRoleAllowed, router]);

  // 1. Initializing / Checking session state
  if (isLoading || authStatus === "INITIALIZING") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen w-full flex flex-col items-center justify-center bg-canvas p-4"
      >
        <div className="flex flex-col items-center gap-4 animate-pulse">
          <BrandLogo size="lg" />
          <div className="flex items-center gap-2 text-sm font-sans text-text-muted">
            <svg
              className="animate-spin h-4 w-4 text-brown"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
            <span>Memeriksa sesi login...</span>
          </div>
        </div>
      </div>
    );
  }

  // 2. Network Error State: Server offline or connectivity failure
  // Retains indeterminate state without logging the user out.
  if (authStatus === "NETWORK_ERROR") {
    return (
      <div
        role="alert"
        aria-live="assertive"
        className="min-h-screen w-full flex flex-col items-center justify-center bg-canvas p-4"
      >
        <div className="w-full max-w-md rounded-xl bg-surface p-6 shadow-md border border-border flex flex-col items-center text-center">
          <div className="h-12 w-12 rounded-full bg-red-100 flex items-center justify-center text-red-600 mb-4">
            <svg
              className="h-6 w-6"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          </div>

          <h2 className="text-lg font-bold text-text-primary mb-2">
            Gagal Terhubung ke Server
          </h2>

          <p className="text-sm text-text-muted mb-6 leading-relaxed">
            {authError ||
              "Terjadi kesalahan saat menghubungkan ke server. Silakan periksa koneksi internet Anda dan coba lagi."}
          </p>

          <div className="flex flex-col sm:flex-row w-full gap-3">
            <button
              type="button"
              onClick={retryBootstrap}
              className="flex-1 px-4 py-2.5 rounded-lg bg-brown text-white font-medium text-sm hover:bg-brown-hover transition-colors shadow-xs"
            >
              Coba Lagi
            </button>
            <button
              type="button"
              onClick={() => router.replace("/login")}
              className="flex-1 px-4 py-2.5 rounded-lg bg-canvas text-text-secondary border border-border font-medium text-sm hover:bg-surface-hover transition-colors"
            >
              Ke Halaman Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 3. Unauthenticated or Unauthorized role: Wait for useEffect redirect
  if (!isAuthenticated || !isRoleAllowed) {
    return null;
  }

  // 4. Authenticated & Authorized: Render protected children
  return <>{children}</>;
}
