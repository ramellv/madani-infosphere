"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import { DocumentForm } from "@/components/documents";
import { sectionApi } from "@/lib/api-client";
import type { Section } from "@/types";

function UploadKnowledgeCenterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, logout } = useAuth();

  const sectionParam = searchParams.get("section");
  const initialSectionId = sectionParam ? parseInt(sectionParam, 10) : null;

  const [sections, setSections] = useState<Section[]>([]);

  useEffect(() => {
    let isMounted = true;
    async function loadSections() {
      try {
        const data = await sectionApi.getSections("knowledge_center");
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
    return sections[0] || null;
  }, [sections, initialSectionId]);

  const sectionName = activeSection?.section_name || "Knowledge Center";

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
                href="/knowledge-center"
                className="hover:text-primary-dark transition-colors font-medium"
              >
                Knowledge Center
              </Link>
              <span className="text-gray-400 select-none" aria-hidden="true">
                ›
              </span>
              {activeSection ? (
                <Link
                  href={`/knowledge-center?section=${activeSection.section_id}`}
                  className="hover:text-primary-dark transition-colors font-medium"
                >
                  {activeSection.section_name}
                </Link>
              ) : (
                <span>Kategori</span>
              )}
              <span className="text-gray-400 select-none" aria-hidden="true">
                ›
              </span>
              <span className="text-text-primary font-semibold">
                Unggah Dokumen
              </span>
            </nav>

            {/* Page Header */}
            <div className="flex flex-col gap-1 pb-2 border-b border-border-default/60">
              <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                Unggah Dokumen Knowledge Center
              </h1>
              <p className="font-sans text-sm text-text-muted mt-1 max-w-2xl leading-relaxed">
                Tambahkan publikasi riset, media komunikasi, atau dokumen kajian ke dalam repositori{" "}
                <span className="font-medium text-text-primary">
                  {sectionName !== "Knowledge Center" ? sectionName : "Knowledge Center"}
                </span>
                .
              </p>
            </div>

            {/* Upload Form Card */}
            <div className="mt-2 w-full">
              <DocumentForm
                mode="upload"
                module="knowledge_center"
                initialSectionId={activeSection?.section_id ?? initialSectionId}
                onCancel={() => {
                  if (activeSection) {
                    router.push(`/knowledge-center?section=${activeSection.section_id}`);
                  } else {
                    router.push("/knowledge-center");
                  }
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

export default function UploadKnowledgeCenterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-canvas">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-text-muted font-medium">
              Memuat formulir unggah...
            </span>
          </div>
        </div>
      }
    >
      <UploadKnowledgeCenterContent />
    </Suspense>
  );
}
