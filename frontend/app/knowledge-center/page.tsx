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

export default function KnowledgeCenterPage() {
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
                  <Badge variant="primary">KNOWLEDGE BASE</Badge>
                </div>
                <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                  Knowledge Center
                </h1>
                <p className="font-sans text-sm text-text-muted mt-1">
                  Pusat publikasi riset, media, dan materi pengetahuan Yayasan Madani Berkelanjutan.
                </p>
              </div>
            </div>

            <Card>
              <EmptyState
                title="Modul Knowledge Center"
                description="Koleksi riset, publikasi, dan materi pengetahuan sedang dalam tahap pengembangan dan akan tersedia pada modul berikutnya."
              />
            </Card>
          </PageContainer>
        </main>

        <Footer />
      </div>
    </ProtectedRoute>
  );
}
