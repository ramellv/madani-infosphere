"use client";

import React, { useState } from "react";
import {
  Button,
  TextField,
  PasswordField,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  InlineAlert,
  Badge,
  EmptyState,
  ConfirmDialog,
  BrandLogo,
} from "@/components/ui";
import { TopNavbar, PageContainer, Footer } from "@/components/layout";
import { DocumentDetailModal } from "@/components/documents";

export default function DesignSystemShowcasePage() {
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);
  const [isProcessLoading, setIsProcessLoading] = useState(false);
  const [textInputVal, setTextInputVal] = useState("user@example.com");
  const [passwordVal, setPasswordVal] = useState("ContohSandi123!");
  const [showAlert, setShowAlert] = useState(true);

  const sampleUser = {
    name: "Pengguna Demo",
    email: "demo@example.com",
    role: "ADMIN" as const,
  };

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-text-primary">
      {/* 1. Top Navbar */}
      <TopNavbar
        user={sampleUser}
        onLogoutClick={() => setIsLogoutModalOpen(true)}
      />

      {/* 2. Main Page Content */}
      <main className="flex-1 py-10">
        <PageContainer maxWidth="full" className="flex flex-col gap-10">
          {/* Header Banner */}
          <div className="bg-white rounded-2xl p-6 sm:p-8 border border-border-default shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <Badge variant="admin">DEVELOPMENT</Badge>
                <Badge variant="primary">DESIGN SYSTEM SHOWCASE</Badge>
              </div>
              <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                Madani Infosphere Design Foundation
              </h1>
              <p className="font-sans text-sm sm:text-base text-text-muted mt-1 max-w-2xl leading-relaxed">
                Katalog verifikasi visual token desain, tipografi Sora &amp; Open Sans, serta komponen UI
                yang siap digunakan untuk seluruh modul Madani Infosphere.
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <Button
                variant="outline"
                id="btn-test-doc-modal"
                onClick={() => setIsDocModalOpen(true)}
              >
                Tes Modal Dokumen
              </Button>
              <Button
                variant="outline"
                onClick={() => setIsLogoutModalOpen(true)}
              >
                Tes Dialog Keluar
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setIsProcessLoading(true);
                  setTimeout(() => setIsProcessLoading(false), 2000);
                }}
                isLoading={isProcessLoading}
              >
                Simpan Perubahan
              </Button>
            </div>
          </div>

          {/* Alert Demonstration */}
          {showAlert && (
            <InlineAlert
              variant="info"
              title="Informasi Lingkungan Desain"
              onClose={() => setShowAlert(false)}
            >
              Komponen berikut dibangun menggunakan standar WCAG 2.1 AA, token warna resmi (#88AE41, #E4FFD2, #805433, #FFFFFF, #F8FBEF), serta semantic accessibility.
            </InlineAlert>
          )}

          {/* Section: Color Tokens & Typography */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Color Tokens */}
            <Card>
              <CardHeader>
                <CardTitle>Palet &amp; Token Warna Resmi</CardTitle>
                <CardDescription>
                  Warna inti Yayasan Madani Berkelanjutan sesuai dokumen design-system.md
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="flex flex-col p-3 rounded-lg border border-gray-100 bg-gray-50/50">
                    <div className="h-12 w-full rounded-md bg-brown shadow-2xs mb-2 flex items-end p-1.5">
                      <span className="text-[10px] text-white font-mono">#805433</span>
                    </div>
                    <span className="text-xs font-semibold text-text-primary">Action Brown</span>
                    <span className="text-[10px] text-text-muted">Tombol primer &amp; aksen</span>
                  </div>

                  <div className="flex flex-col p-3 rounded-lg border border-gray-100 bg-gray-50/50">
                    <div className="h-12 w-full rounded-md bg-primary shadow-2xs mb-2 flex items-end p-1.5">
                      <span className="text-[10px] text-white font-mono">#88AE41</span>
                    </div>
                    <span className="text-xs font-semibold text-text-primary">Brand Primary</span>
                    <span className="text-[10px] text-text-muted">Hijau daun brand</span>
                  </div>

                  <div className="flex flex-col p-3 rounded-lg border border-gray-100 bg-gray-50/50">
                    <div className="h-12 w-full rounded-md bg-primary-light border border-primary/20 shadow-2xs mb-2 flex items-end p-1.5">
                      <span className="text-[10px] text-primary-dark font-mono">#E4FFD2</span>
                    </div>
                    <span className="text-xs font-semibold text-text-primary">Primary Light</span>
                    <span className="text-[10px] text-text-muted">Kartu sorotan / tint</span>
                  </div>

                  <div className="flex flex-col p-3 rounded-lg border border-gray-100 bg-gray-50/50">
                    <div className="h-12 w-full rounded-md bg-canvas border border-gray-200 shadow-2xs mb-2 flex items-end p-1.5">
                      <span className="text-[10px] text-text-muted font-mono">#F8FBEF</span>
                    </div>
                    <span className="text-xs font-semibold text-text-primary">Organic Canvas</span>
                    <span className="text-[10px] text-text-muted">Latar belakang halaman</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Typography */}
            <Card>
              <CardHeader>
                <CardTitle>Tipografi Terpadu</CardTitle>
                <CardDescription>
                  Sora untuk Heading / Display, Open Sans untuk Teks Isi / Kontrol
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <div className="p-3 rounded-lg bg-[#FAFDF4] border border-[#E4EBD6]">
                  <p className="text-xs font-mono text-text-muted mb-1">Font Sora (Headings)</p>
                  <p className="font-heading font-bold text-xl text-brown">
                    Selamat Datang di Madani Infosphere
                  </p>
                  <p className="font-heading font-semibold text-sm text-text-primary mt-1">
                    Heading 2: Ringkasan Dokumen &amp; Aktivitas Terkini
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-gray-50 border border-gray-100">
                  <p className="text-xs font-mono text-text-muted mb-1">Font Open Sans (Body &amp; Controls)</p>
                  <p className="font-sans text-sm text-text-primary leading-relaxed">
                    Sistem Enterprise Content Management dan Knowledge Management System internal
                    Yayasan Madani Berkelanjutan dirancang untuk kemudahan kolaborasi dokumen.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Section: Official Logo & Brand Assets */}
          <Card>
            <CardHeader>
              <CardTitle>Logo Resmi Yayasan Madani Berkelanjutan</CardTitle>
              <CardDescription>
                Aset logo yang digunakan pada navbar, form autentikasi, dan footer
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="flex flex-col items-center justify-center p-6 rounded-xl bg-white border border-border-default text-center gap-2">
                  <span className="text-xs text-text-muted font-mono mb-2">Ukuran Standar (Navbar)</span>
                  <BrandLogo size="md" />
                </div>
                <div className="flex flex-col items-center justify-center p-6 rounded-xl bg-white border border-border-default text-center gap-2">
                  <span className="text-xs text-text-muted font-mono mb-2">Ukuran Besar (Login Hero)</span>
                  <BrandLogo size="lg" withLabel={false} />
                  <span className="text-[11px] text-text-muted">Hanya Logo (Tanpa Label Infosphere)</span>
                </div>
                <div className="flex flex-col items-center justify-center p-6 rounded-xl bg-white border border-border-default text-center gap-2">
                  <span className="text-xs text-text-muted font-mono mb-2">Ukuran Kompak (Footer)</span>
                  <BrandLogo size="sm" />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Section: Buttons */}
          <Card>
            <CardHeader>
              <CardTitle>Varian Tombol (Button System)</CardTitle>
              <CardDescription>
                Tombol memiliki varian primer cokelat (#805433), sekunder hijau muda, outline, dan bahaya/danger
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap items-center gap-4">
                <Button variant="primary">Primary Button</Button>
                <Button variant="secondary">Secondary Button</Button>
                <Button variant="outline">Outline Button</Button>
                <Button variant="danger">Danger Button</Button>
                <Button variant="ghost">Ghost Button</Button>
                <Button variant="primary" disabled>Disabled State</Button>
                <Button variant="primary" isLoading>Loading State</Button>
              </div>

              <div className="flex flex-wrap items-center gap-4 mt-4 pt-4 border-t border-gray-100">
                <span className="text-xs text-text-muted font-mono">Ukuran:</span>
                <Button variant="primary" size="sm">Ukuran Kecil (sm)</Button>
                <Button variant="primary" size="md">Ukuran Standar (md)</Button>
                <Button variant="primary" size="lg">Ukuran Besar (lg)</Button>
              </div>
            </CardContent>
          </Card>

          {/* Section: Form Fields & Inputs */}
          <Card>
            <CardHeader>
              <CardTitle>Formulir &amp; Field Input</CardTitle>
              <CardDescription>
                Mendukung label, placeholder, helper text, error state, dan toggle visibilitas kata sandi
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {/* Standard input with icon */}
                <TextField
                  label="Email atau Username"
                  required
                  placeholder="Masukkan email atau username"
                  value={textInputVal}
                  onChange={(e) => setTextInputVal(e.target.value)}
                  helperText="Contoh input teks dengan format email"
                  leftIcon={
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth="2"
                        d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                      />
                    </svg>
                  }
                />

                {/* Password input with toggle */}
                <PasswordField
                  label="Kata Sandi"
                  required
                  placeholder="Masukkan kata sandi"
                  value={passwordVal}
                  onChange={(e) => setPasswordVal(e.target.value)}
                  helperText="Minimal 8 karakter"
                />

                {/* Error input */}
                <TextField
                  label="Field dengan Status Galat"
                  required
                  placeholder="Format keliru"
                  defaultValue="user@invalid"
                  errorMessage="Kombinasi email atau kata sandi tidak valid"
                />
              </div>
            </CardContent>
            <CardFooter>
              <span className="text-xs text-text-muted">Semua field formulir mematuhi standar aksesibilitas WCAG 2.1 AA.</span>
              <Button variant="ghost" size="sm" onClick={() => { setTextInputVal(""); setPasswordVal(""); }}>
                Reset Form
              </Button>
            </CardFooter>
          </Card>

          {/* Section: Badges & Inline Alerts */}
          <Card>
            <CardHeader>
              <CardTitle>Status Badges &amp; Banner Notifikasi</CardTitle>
              <CardDescription>
                Indikator status pill dan feedback visual langsung (InlineAlert)
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center gap-3">
                <Badge variant="admin">ADMIN</Badge>
                <Badge variant="primary">PROGRAM</Badge>
                <Badge variant="success">INDEXED / AKTIF</Badge>
                <Badge variant="warning">PENDING</Badge>
                <Badge variant="error">FAILED</Badge>
                <Badge variant="info">INFO</Badge>
                <Badge variant="neutral">DRAFT</Badge>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <InlineAlert variant="error" title="Gagal Masuk">
                  Kredensial yang Anda masukkan salah. Silakan periksa kembali.
                </InlineAlert>
                <InlineAlert variant="success" title="Dokumen Berhasil Diunggah">
                  Laporan Evaluasi Tahunan telah tersimpan di repositori.
                </InlineAlert>
              </div>
            </CardContent>
          </Card>

          {/* Section: Empty State Container */}
          <Card>
            <CardHeader>
              <CardTitle>Empty State (Pola Berulang)</CardTitle>
              <CardDescription>
                Komponen empty state untuk halaman tanpa data
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="border border-dashed border-gray-200 rounded-xl bg-gray-50/40 p-4">
                <EmptyState
                  title="Belum Ada Dokumen Tersedia"
                  description="Belum ada dokumen yang diunggah atau dibagikan ke dalam sistem. Mulai tambahkan dokumen pertama."
                  action={
                    <Button variant="primary" size="sm">
                      Unggah Dokumen Baru
                    </Button>
                  }
                />
              </div>
            </CardContent>
          </Card>
        </PageContainer>
      </main>

      {/* 3. Reusable ConfirmDialog (Contoh Logout Confirmation Dialog) */}
      <ConfirmDialog
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={() => {
          setIsLogoutModalOpen(false);
          alert("Aksi logout terkonfirmasi (UI Demo)");
        }}
        title="Konfirmasi Keluar"
        description="Apakah Anda yakin ingin keluar dari akun Anda di Madani Infosphere? Semua draf dokumen yang belum tersimpan mungkin akan hilang."
        confirmText="Ya, Keluar"
        cancelText="Batal"
        confirmVariant="danger"
        confirmIcon={
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
            />
          </svg>
        }
      >
        {/* User preview snippet inside modal */}
        <div className="mx-auto my-3 max-w-sm rounded-xl border border-gray-100 bg-[#F9FBF6] p-3 flex items-center gap-3">
          <div className="relative w-10 h-10 rounded-full bg-primary-light text-primary-dark font-heading font-bold flex items-center justify-center text-sm border border-primary/30 shrink-0">
            PD
            <span
              className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 border-2 border-white rounded-full"
              aria-hidden="true"
            />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-heading font-semibold text-xs sm:text-sm text-text-primary truncate">
                {sampleUser.name}
              </span>
              <Badge variant="admin" size="sm" className="text-[9px]">
                {sampleUser.role}
              </Badge>
            </div>
            <p className="text-[11px] text-text-muted truncate">{sampleUser.email}</p>
          </div>
        </div>
      </ConfirmDialog>

      <DocumentDetailModal
        isOpen={isDocModalOpen}
        onClose={() => setIsDocModalOpen(false)}
        documentId={355}
      />

      {/* 4. Footer */}
      <Footer />
    </div>
  );
}
