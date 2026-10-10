"use client";

import React from "react";
import { useAuth } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import { Card, EmptyState, Badge } from "@/components/ui";

export default function KelolaSistemPage() {
  const { user, logout } = useAuth();

  return (
    <ProtectedRoute allowedRoles={["Admin"]}>
      <div className="min-h-screen flex flex-col bg-canvas text-text-primary">
        <TopNavbar
          user={
            user
              ? {
                  name: user.full_name,
                  email: user.email,
                  role: user.role.role_name.toUpperCase(),
                }
              : null
          }
          onLogoutClick={async () => {
            await logout();
          }}
        />

        <main className="flex-1 py-8">
          <PageContainer className="flex flex-col gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border-default/60">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Badge variant="admin">ADMINISTRATOR</Badge>
                </div>
                <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                  Kelola Sistem
                </h1>
                <p className="font-sans text-sm text-text-muted mt-1">
                  Pengelolaan pengguna, hak akses peran, kategori, tag dokumen, dan konfigurasi sistem.
                </p>
              </div>
            </div>

            <Card>
              <EmptyState
                title="Modul Kelola Sistem"
                description="Fitur manajemen pengguna, hak akses peran, kategori & tag dokumen, serta konfigurasi sistem sedang dalam tahap persiapan modul administrasi."
              />
            </Card>
          </PageContainer>
        </main>

        <Footer />
      </div>
    </ProtectedRoute>
  );
}
