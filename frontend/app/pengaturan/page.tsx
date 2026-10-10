"use client";

import React from "react";
import { useAuth } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, Badge } from "@/components/ui";

export default function PengaturanPage() {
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
                  <Badge variant="primary">AKUN SAYA</Badge>
                </div>
                <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                  Pengaturan
                </h1>
                <p className="font-sans text-sm text-text-muted mt-1">
                  Informasi profil dan pengaturan akun pengguna.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <Card>
                <CardHeader>
                  <CardTitle>Profil Pengguna</CardTitle>
                  <CardDescription>Informasi identitas akun yang terdaftar dalam sistem</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <div>
                    <span className="text-xs font-medium text-text-muted">Nama Lengkap</span>
                    <p className="text-base font-semibold text-text-primary mt-0.5">
                      {user?.full_name || "-"}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs font-medium text-text-muted">Email</span>
                    <p className="text-sm font-sans text-text-primary mt-0.5">
                      {user?.email || "-"}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs font-medium text-text-muted">Divisi</span>
                    <p className="text-sm font-sans text-text-primary mt-0.5">
                      {user?.division?.division_name || "Yayasan Madani Berkelanjutan"}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs font-medium text-text-muted">Peran (Role)</span>
                    <div className="mt-1">
                      <Badge variant="admin">
                        {user?.role?.role_name || "Staff"}
                      </Badge>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Keamanan Akun</CardTitle>
                  <CardDescription>Preferensi kata sandi dan autentikasi</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-text-muted leading-relaxed">
                    Penggantian kata sandi dan manajemen preferensi keamanan mandiri akan diaktifkan pada pengembangan modul profil selanjutnya. Untuk pembaruan mendesak, silakan hubungi Admin IT.
                  </p>
                </CardContent>
              </Card>
            </div>
          </PageContainer>
        </main>

        <Footer />
      </div>
    </ProtectedRoute>
  );
}
