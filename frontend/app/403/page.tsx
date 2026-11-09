"use client";

import React from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import { Card, Button } from "@/components/ui";

export default function ForbiddenPage() {
  const { user, logout } = useAuth();

  return (
    <ProtectedRoute>
      <div className="min-h-screen flex flex-col bg-canvas text-text-primary">
        <TopNavbar
          user={
            user
              ? {
                  name: user.full_name,
                  email: user.email,
                  role: user.role.role_name.toUpperCase(),
                  roleId: user.role.role_id,
                }
              : null
          }
          onLogoutClick={async () => {
            await logout();
          }}
        />

        <main className="flex-1 py-12 flex items-center justify-center">
          <PageContainer maxWidth="md" className="flex flex-col items-center">
            <Card className="w-full text-center p-8 sm:p-10 flex flex-col items-center">
              {/* Shield Alert Icon */}
              <div className="w-16 h-16 rounded-full bg-red-50 border border-red-200 flex items-center justify-center mb-6 text-error">
                <svg
                  className="w-8 h-8"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                </svg>
              </div>

              <span className="font-heading font-bold text-5xl text-brown mb-2">403</span>
              <h1 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary tracking-tight mb-2">
                Akses Ditolak
              </h1>
              <p className="font-sans text-sm sm:text-base text-text-muted max-w-sm mb-8 leading-relaxed">
                Anda tidak memiliki izin untuk membuka halaman ini.
              </p>

              <Link href="/dashboard" className="w-full sm:w-auto">
                <Button variant="primary" size="md" className="w-full sm:w-auto px-6">
                  Kembali ke Dashboard
                </Button>
              </Link>
            </Card>
          </PageContainer>
        </main>

        <Footer />
      </div>
    </ProtectedRoute>
  );
}
