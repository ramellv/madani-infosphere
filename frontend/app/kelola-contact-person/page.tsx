"use client";

import React from "react";
import Link from "next/link";
import { useAuth, ROLE_ID } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import { ContactDirectory } from "@/components/contacts";

export default function KelolaContactPersonPage() {
  const { user, logout } = useAuth();

  return (
    <ProtectedRoute allowedRoles={[ROLE_ID.STAFF, ROLE_ID.ADMIN, ROLE_ID.SUPER_ADMIN]}>
      <div className="min-h-screen flex flex-col bg-canvas">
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

        <main className="flex-1 py-8">
          <PageContainer>
            {/* Breadcrumb Navigation */}
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-2 text-xs text-text-muted mb-6"
            >
              <Link
                href="/dashboard"
                className="hover:text-primary transition-colors duration-150"
              >
                Dashboard
              </Link>
              <span>/</span>
              <Link
                href="/knowledge-center?tab=kontak"
                className="hover:text-primary transition-colors duration-150"
              >
                Direktori Kontak
              </Link>
              <span>/</span>
              <span className="text-text-primary font-medium" aria-current="page">
                Kelola Contact Person
              </span>
            </nav>

            {/* Reusable ContactDirectory Component with Standalone Header & Admin Controls */}
            <ContactDirectory isAdmin={true} showHeader={true} />
          </PageContainer>
        </main>

        <Footer />
      </div>
    </ProtectedRoute>
  );
}
