"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth, isStaff } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import { DocumentForm } from "@/components/documents";
import { sectionApi } from "@/lib/api-client";
import type { Section } from "@/types";

function UploadDocumentContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, logout } = useAuth();

  const sectionParam = searchParams.get("section");
  const initialSectionId = sectionParam ? parseInt(sectionParam, 10) : null;

  const [sections, setSections] = useState<Section[]>([]);
  const isStaffUser = isStaff(user);

  useEffect(() => {
    let isMounted = true;
    async function loadSections() {
      try {
        const data = await sectionApi.getSections("program");
        if (isMounted) setSections(data);
      } catch {
        // Handled within form
      }
    }
    loadSections();
    return () => {
      isMounted = false;
    };
  }, []);

  const activeSection = useMemo(() => {
    if (initialSectionId) {
      const match = sections.find((s) => s.section_id === initialSectionId);
      if (match) return match;
    }
    if (isStaffUser && user?.division?.section_id) {
      const match = sections.find((s) => s.section_id === user.division.section_id);
      if (match) return match;
    }
    return sections[0] || null;
  }, [sections, initialSectionId, isStaffUser, user]);

  const sectionName = activeSection?.section_name || "Program";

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
            {/* Breadcrumb Navigation matching Mockup */}
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-2 text-xs font-sans text-text-muted"
            >
              <Link
                href="/program"
                className="hover:text-primary-dark transition-colors font-medium"
              >
                Program
              </Link>
              <span className="text-gray-400 select-none" aria-hidden="true">
                ›
              </span>
              {activeSection ? (
                <Link
                  href={`/program?section=${activeSection.section_id}`}
                  className="hover:text-primary-dark transition-colors font-medium"
                >
                  {activeSection.section_name}
                </Link>
              ) : (
                <span>Program</span>
              )}
              <span className="text-gray-400 select-none" aria-hidden="true">
                ›
              </span>
              <span
                className="text-primary-dark font-semibold select-none"
                aria-current="page"
              >
                Unggah Dokumen
              </span>
            </nav>

            {/* Page Header */}
            <div className="flex flex-col gap-1 pb-2 border-b border-border-default/60">
              <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                Unggah Dokumen {sectionName !== "Program" ? sectionName : ""}
              </h1>
              <p className="font-sans text-sm text-text-muted mt-1 leading-relaxed">
                Unggah dokumen baru ke dalam direktori program{" "}
                {sectionName !== "Program" ? sectionName : "kerja"}.
              </p>
            </div>

            {/* Upload Form Card */}
            <div className="mt-2 w-full">
              <DocumentForm
                mode="upload"
                module="program"
                initialSectionId={activeSection?.section_id ?? initialSectionId}
                onCancel={() => {
                  if (activeSection) {
                    router.push(`/program?section=${activeSection.section_id}`);
                  } else {
                    router.push("/program");
                  }
                }}
                onSuccess={(result) => {
                  const targetSec = "section_id" in result ? result.section_id : activeSection?.section_id;
                  router.push(`/program?section=${targetSec}&uploaded=true`);
                }}
              />
            </div>
          </PageContainer>
        </main>

        <Footer />
      </div>
    </ProtectedRoute>
  );
}

export default function UploadDocumentPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-canvas">
          <div className="w-8 h-8 rounded-full border-4 border-primary border-t-transparent animate-spin" />
        </div>
      }
    >
      <UploadDocumentContent />
    </Suspense>
  );
}
