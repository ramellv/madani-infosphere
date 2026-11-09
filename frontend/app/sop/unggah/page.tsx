"use client";

import React, { useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth, isAdminEquivalent, isStaff } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import { DocumentForm } from "@/components/documents";
import { Button } from "@/components/ui";

interface SopSectionMeta {
  sectionId: number;
  title: string;
  shortTitle: string;
  description: string;
}

const VALID_SOP_SECTIONS: Record<number, SopSectionMeta> = {
  8: {
    sectionId: 8,
    title: "SOP Keuangan",
    shortTitle: "Keuangan",
    description:
      "Standar operasional prosedur pengelolaan anggaran, pencairan dana, pengadaan, dan pelaporan keuangan yayasan.",
  },
  9: {
    sectionId: 9,
    title: "SOP HRGA",
    shortTitle: "HR & GA",
    description:
      "Panduan manajemen sumber daya manusia, tata kelola fasilitas kantor, inventaris umum, dan administrasi operasional.",
  },
  10: {
    sectionId: 10,
    title: "SOP Komunikasi",
    shortTitle: "Komunikasi",
    description:
      "Pedoman identitas merek, protokoler publikasi media, siaran pers, dan alur komunikasi eksternal yayasan.",
  },
};

const VALID_SECTION_IDS = Object.keys(VALID_SOP_SECTIONS).map(Number);

function UploadSopContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, logout, isLoading: isAuthLoading } = useAuth();

  const sectionParam = searchParams.get("section");
  const parsedSectionId = sectionParam ? parseInt(sectionParam, 10) : null;
  const isValidSection =
    parsedSectionId !== null &&
    !isNaN(parsedSectionId) &&
    VALID_SECTION_IDS.includes(parsedSectionId);

  const activeMeta = isValidSection && parsedSectionId ? VALID_SOP_SECTIONS[parsedSectionId] : null;

  // Evaluate user upload permission matching backend permissions matrix:
  // - Admin & Super Admin: universal access
  // - Staff (role_id === 2):
  //     Div 5 (Keuangan) -> Section 8
  //     Div 6 (GA) & Div 8 (HR) -> Section 9
  //     Div 7 (Komunikasi) -> Section 10
  const isAuthorized = useMemo(() => {
    if (!user || !isValidSection || !parsedSectionId) return false;
    if (isAdminEquivalent(user)) return true; // Admin & Super Admin
    if (isStaff(user) && user.division?.division_id) {
      const divId = user.division.division_id;
      if (divId === 5 && parsedSectionId === 8) return true;
      if ((divId === 6 || divId === 8) && parsedSectionId === 9) return true;
      if (divId === 7 && parsedSectionId === 10) return true;
    }
    return false;
  }, [user, isValidSection, parsedSectionId]);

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

        <main className="flex-1 py-8">
          <PageContainer className="flex flex-col gap-6">
            {/* Breadcrumb Navigation */}
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-2 text-xs font-sans text-text-muted"
            >
              <Link
                href="/sop"
                className="hover:text-primary-dark transition-colors font-medium"
              >
                SOP &amp; Guidelines
              </Link>
              <span className="text-gray-400 select-none" aria-hidden="true">
                ›
              </span>
              {activeMeta ? (
                <Link
                  href={`/sop?section=${activeMeta.sectionId}`}
                  className="hover:text-primary-dark transition-colors font-medium"
                >
                  {activeMeta.shortTitle}
                </Link>
              ) : (
                <span>Bagian SOP</span>
              )}
              <span className="text-gray-400 select-none" aria-hidden="true">
                ›
              </span>
              <span className="text-text-primary font-semibold">
                Unggah SOP
              </span>
            </nav>

            {/* CASE 1: Auth Loading */}
            {isAuthLoading ? (
              <div className="min-h-[300px] flex items-center justify-center">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs text-text-muted font-medium">
                    Memverifikasi hak akses pengguna...
                  </span>
                </div>
              </div>
            ) : !isValidSection ? (
              /* CASE 2: Invalid or Missing Section Parameter */
              <div className="bg-white rounded-2xl p-8 sm:p-10 border border-border-default/80 shadow-xs max-w-2xl mx-auto w-full text-center my-6">
                <div className="w-14 h-14 rounded-full bg-amber-50 text-amber-700 flex items-center justify-center mx-auto mb-4 border border-amber-200">
                  <svg
                    className="w-7 h-7"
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
                <h2 className="font-heading font-bold text-xl sm:text-2xl text-text-primary mb-2">
                  Bagian SOP Tidak Valid atau Belum Ditentukan
                </h2>
                <p className="font-sans text-sm text-text-muted mb-6 leading-relaxed max-w-md mx-auto">
                  Alur unggah dokumen SOP mewajibkan penentuan bagian operasional yang valid (Keuangan, HRGA, atau Komunikasi).
                </p>

                <div className="bg-gray-50 border border-border-default/60 rounded-xl p-4 mb-6 text-left max-w-md mx-auto">
                  <p className="text-xs font-semibold text-text-primary mb-2">
                    Pilih salah satu bagian SOP tujuan:
                  </p>
                  <div className="flex flex-col gap-2">
                    {VALID_SECTION_IDS.map((secId) => {
                      const item = VALID_SOP_SECTIONS[secId];
                      return (
                        <button
                          key={secId}
                          type="button"
                          onClick={() => router.push(`/sop/unggah?section=${secId}`)}
                          className="flex items-center justify-between p-2.5 rounded-lg bg-white border border-border-default hover:border-primary/60 hover:bg-[#F2F7E9] text-left transition-colors cursor-pointer group"
                        >
                          <div>
                            <p className="text-xs font-semibold text-text-primary group-hover:text-primary-dark">
                              {item.title}
                            </p>
                            <p className="text-[11px] text-text-muted">
                              ID Seksi: {item.sectionId}
                            </p>
                          </div>
                          <span className="text-xs font-medium text-primary-dark">
                            Pilih &rarr;
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => router.push("/sop")}
                >
                  Kembali ke SOP &amp; Guidelines
                </Button>
              </div>
            ) : !isAuthorized ? (
              /* CASE 3: Access Denied / 403 Forbidden */
              <div className="bg-white rounded-2xl p-8 sm:p-10 border border-border-default/80 shadow-xs max-w-2xl mx-auto w-full text-center my-6">
                <div className="w-14 h-14 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-4 border border-red-200">
                  <svg
                    className="w-7 h-7"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                    />
                  </svg>
                </div>
                <h2 className="font-heading font-bold text-xl sm:text-2xl text-text-primary mb-2">
                  Akses Ditolak (403)
                </h2>
                <p className="font-sans text-sm text-text-muted mb-6 leading-relaxed max-w-md mx-auto">
                  Anda tidak memiliki kewenangan untuk mengunggah dokumen pada seksi{" "}
                  <strong className="text-text-primary font-semibold">
                    {activeMeta?.title || "SOP"}
                  </strong>
                  .
                </p>

                <div className="bg-gray-50 border border-border-default/70 rounded-xl p-4 text-xs text-text-muted mb-6 text-left max-w-md mx-auto space-y-1.5">
                  <p>
                    <strong className="text-text-primary font-medium">Peran Anda:</strong>{" "}
                    {user?.role.role_name || "-"}
                  </p>
                  <p>
                    <strong className="text-text-primary font-medium">Divisi Anda:</strong>{" "}
                    {user?.division?.division_name || "Tidak terafiliasi divisi SOP"}
                  </p>
                  <p className="text-gray-500 pt-2 border-t border-border-default/60 mt-2 leading-relaxed">
                    Sesuai kebijakan tata kelola sistem, pengunggahan dokumen SOP dibatasi ketat bagi Divisi Keuangan (SOP Keuangan), Divisi HRGA (SOP HRGA), dan Divisi Komunikasi (SOP Komunikasi).
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => router.push(`/sop?section=${parsedSectionId}`)}
                  >
                    Lihat Dokumen {activeMeta?.shortTitle}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => router.push("/sop")}
                  >
                    Kembali ke SOP &amp; Guidelines
                  </Button>
                </div>
              </div>
            ) : activeMeta ? (
              /* CASE 4: Authorized & Valid Section -> Render DocumentForm */
              <>
                {/* Page Header */}
                <div className="flex flex-col gap-1 pb-2 border-b border-border-default/60">
                  <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                    Unggah {activeMeta.title}
                  </h1>
                  <p className="font-sans text-sm text-text-muted mt-1 max-w-2xl leading-relaxed">
                    Tambahkan dokumen regulasi, standar operasional prosedur, atau petunjuk teknis ke dalam{" "}
                    <span className="font-semibold text-text-primary">
                      {activeMeta.title}
                    </span>
                    .
                  </p>
                </div>

                {/* Upload Form Card */}
                <div className="mt-2 w-full">
                  <DocumentForm
                    mode="upload"
                    module="sop"
                    initialSectionId={parsedSectionId}
                    onCancel={() => {
                      router.push(`/sop?section=${parsedSectionId}`);
                    }}
                  />
                </div>
              </>
            ) : null}
          </PageContainer>
        </main>

        <Footer />
      </div>
    </ProtectedRoute>
  );
}

export default function UploadSopPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-canvas">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-text-muted font-medium">
              Memuat formulir unggah SOP...
            </span>
          </div>
        </div>
      }
    >
      <UploadSopContent />
    </Suspense>
  );
}
