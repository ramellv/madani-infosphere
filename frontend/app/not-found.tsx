"use client";

import React from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import {
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import { Card, Button } from "@/components/ui";

export default function NotFound() {
  const { user, isAuthenticated, logout } = useAuth();

  // If authenticated: direct to /dashboard; if unauthenticated: direct to /login
  const targetHref = isAuthenticated ? "/dashboard" : "/login";
  const buttonLabel = isAuthenticated
    ? "Kembali ke Dashboard"
    : "Kembali ke Halaman Masuk";

  return (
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
        navItems={user ? undefined : []}
        onLogoutClick={async () => {
          await logout();
        }}
      />

      <main className="flex-1 py-12 flex items-center justify-center">
        <PageContainer maxWidth="md" className="flex flex-col items-center">
          <Card className="w-full text-center p-8 sm:p-10 flex flex-col items-center">
            {/* Search/Not Found Icon */}
            <div className="w-16 h-16 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mb-6 text-amber-700">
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
                  d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 4h.01"
                />
              </svg>
            </div>

            <span className="font-heading font-bold text-5xl text-brown mb-2">404</span>
            <h1 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary tracking-tight mb-2">
              Halaman Tidak Ditemukan
            </h1>
            <p className="font-sans text-sm sm:text-base text-text-muted max-w-sm mb-8 leading-relaxed">
              Halaman atau sumber daya yang Anda cari tidak tersedia, telah dipindahkan, atau alamat URL yang dimasukkan salah.
            </p>

            <Link href={targetHref} className="w-full sm:w-auto">
              <Button variant="primary" size="md" className="w-full sm:w-auto px-6">
                {buttonLabel}
              </Button>
            </Link>
          </Card>
        </PageContainer>
      </main>

      <Footer />
    </div>
  );
}

