"use client";

import React from "react";
import Image from "next/image";
import { useAuth } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import { Card, EmptyState, Badge } from "@/components/ui";

export default function DashboardPage() {
  const { user, logout } = useAuth();

  return (
    <ProtectedRoute>
      <div className="min-h-screen flex flex-col bg-canvas text-text-primary">
        {/* Top Navbar with authenticated user identity */}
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

        {/* Dashboard Shell Content */}
        <main className="flex-1 py-8">
          <PageContainer className="flex flex-col gap-8">
            {/* Hero Welcome Banner with bg-header decorative photo */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#5E8728] via-[#6D9730] to-[#7BA639] text-white p-6 sm:p-10 shadow-sm flex flex-col md:flex-row items-center justify-between gap-6 min-h-[190px]">
              {/* Right Decorative Image (~25% width) with natural organic alpha-fade transition */}
              <div
                className="absolute right-0 top-0 bottom-0 hidden sm:block sm:w-[32%] lg:w-[25%] pointer-events-none select-none overflow-hidden"
                aria-hidden="true"
                style={{
                  maskImage:
                    "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.3) 25%, rgba(0,0,0,0.85) 60%, black 100%)",
                  WebkitMaskImage:
                    "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.3) 25%, rgba(0,0,0,0.85) 60%, black 100%)",
                }}
              >
                <Image
                  src="/bg-header.jpg"
                  alt="Lansekap Gambut dan Komunitas Madani"
                  fill
                  priority
                  sizes="(max-width: 1024px) 32vw, 25vw"
                  className="object-cover object-right"
                />
              </div>

              {/* Left Content: Welcome typography and user badges (focus on text) */}
              <div className="relative z-10 max-w-2xl">
                <div className="flex items-center gap-2 mb-3">
                  <Badge
                    variant="primary"
                    className="bg-white/20 text-white border-white/30 text-[10px] backdrop-blur-xs"
                  >
                    {user?.division?.division_name || "Yayasan Madani Berkelanjutan"}
                  </Badge>
                  <Badge variant="admin" className="text-[10px] backdrop-blur-xs">
                    {user?.role?.role_name || "User"}
                  </Badge>
                </div>
                <h1 className="font-heading font-bold text-2xl sm:text-3xl lg:text-4xl leading-tight drop-shadow-xs">
                  Selamat Datang, {user?.full_name || "Sobat Madani"}!
                </h1>
                <p className="font-sans text-sm sm:text-base text-white/95 mt-2 leading-relaxed max-w-xl lg:max-w-2xl text-pretty drop-shadow-xs">
                  Dapatkan beragam pengetahuan dan informasi terpadu terkait kerja-kerja MADANI
                  berkelanjutan yang dapat mendukung kinerja&nbsp;Anda.
                </p>
              </div>
            </div>

            {/* Dashboard Placeholder Card */}
            <Card>
              <EmptyState
                title="Dashboard Berhasil Terautentikasi"
                description={`Anda berhasil masuk sebagai ${user?.full_name} (${user?.email}) dengan peran ${user?.role?.role_name}. Fitur dan metrik dokumen akan diintegrasikan pada modul berikutnya.`}
              />
            </Card>
          </PageContainer>
        </main>

        {/* Application Footer */}
        <Footer />
      </div>
    </ProtectedRoute>
  );
}
