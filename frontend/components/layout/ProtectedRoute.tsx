"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { BrandLogo } from "@/components/ui/BrandLogo";

export interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: string[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  const isRoleAllowed =
    !allowedRoles ||
    allowedRoles.length === 0 ||
    Boolean(
      user &&
        allowedRoles.some(
          (role) => role.toUpperCase() === user.role?.role_name?.toUpperCase()
        )
    );

  useEffect(() => {
    if (!isLoading) {
      if (!isAuthenticated) {
        router.replace("/login");
      } else if (!isRoleAllowed) {
        router.replace("/403");
      }
    }
  }, [isLoading, isAuthenticated, isRoleAllowed, router]);

  if (isLoading) {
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

  if (!isAuthenticated || !isRoleAllowed) {
    return null; // Will redirect via useEffect
  }

  return <>{children}</>;
}
