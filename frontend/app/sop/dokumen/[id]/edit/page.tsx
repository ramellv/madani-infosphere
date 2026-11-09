"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth, isAdminEquivalent, isStaff } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import { Button, InlineAlert } from "@/components/ui";
import { DocumentForm } from "@/components/documents";
import { documentApi, ApiClientError } from "@/lib/api-client";
import type { DocumentItem } from "@/types";

function EditSopContent() {
  const router = useRouter();
  const params = useParams();
  const { user, logout } = useAuth();

  const idParam = params?.id as string;
  const documentId = idParam ? parseInt(idParam, 10) : null;
  const isInvalidId = !documentId || isNaN(documentId);

  const [document, setDocument] = useState<DocumentItem | null>(null);
  const [crossModuleData, setCrossModuleData] = useState<DocumentItem | null>(null);
  const [isLoading, setIsLoading] = useState(!isInvalidId);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const error = isInvalidId ? "ID dokumen tidak valid." : fetchError;

  // Fetch document by ID
  useEffect(() => {
    if (isInvalidId || !documentId) {
      return;
    }

    let isMounted = true;
    async function loadDetail() {
      try {
        setIsLoading(true);
        setFetchError(null);
        setCrossModuleData(null);
        const data = await documentApi.getDocumentById(documentId!);
        if (!isMounted) return;

        // Cross-module check: Ensure document belongs strictly to SOP
        if (data.module !== "sop") {
          setCrossModuleData(data);
          setFetchError(
            `Dokumen #${data.document_id} bukan bagian dari modul SOP & Guidelines (terdaftar pada modul: ${data.module.toUpperCase()}).`
          );
          return;
        }

        setDocument(data);
      } catch (err) {
        if (!isMounted) return;
        setFetchError(
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat dokumen SOP untuk disunting. Dokumen mungkin tidak ditemukan."
        );
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    loadDetail();

    return () => {
      isMounted = false;
    };
  }, [documentId, isInvalidId]);

  // Authorization check matching backend updateDocument authorization
  const isAuthorized = useMemo(() => {
    if (!user || !document) return false;
    if (isAdminEquivalent(user)) return true; // Admin & Super Admin
    if (isStaff(user)) {
      const isUploader = user.user_id === document.uploader.user_id;
      const divId = user.division?.division_id;
      const secId = document.section.section_id;

      // Staff edit permissions strictly mapped to their division's SOP section:
      // Div 5 -> Section 8 (Keuangan)
      // Div 6 & 8 -> Section 9 (HRGA)
      // Div 7 -> Section 10 (Komunikasi)
      const isAllowedDiv =
        (divId === 5 && secId === 8) ||
        ((divId === 6 || divId === 8) && secId === 9) ||
        (divId === 7 && secId === 10);

      return Boolean(isUploader && isAllowedDiv);
    }
    return false;
  }, [user, document]);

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
              {document ? (
                <Link
                  href={`/sop?section=${document.section.section_id}`}
                  className="hover:text-primary-dark transition-colors font-medium"
                >
                  {document.section.section_name}
                </Link>
              ) : (
                <span>Bagian SOP</span>
              )}
              <span className="text-gray-400 select-none" aria-hidden="true">
                ›
              </span>
              {document ? (
                <Link
                  href={`/sop/dokumen/${document.document_id}`}
                  className="hover:text-primary-dark transition-colors font-medium truncate max-w-[200px]"
                >
                  {document.title}
                </Link>
              ) : (
                <span>Dokumen</span>
              )}
              <span className="text-gray-400 select-none" aria-hidden="true">
                ›
              </span>
              <span className="text-text-primary font-semibold select-none">
                Sunting
              </span>
            </nav>

            {/* Page Header */}
            <div className="flex flex-col gap-1 pb-2 border-b border-border-default/60">
              <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                Sunting Informasi Dokumen SOP
              </h1>
              <p className="font-sans text-sm text-text-muted mt-1 max-w-2xl leading-relaxed">
                Perbarui informasi klasifikasi untuk dokumen{" "}
                <span className="font-medium text-text-primary">
                  {document?.title || "SOP"}
                </span>
                . Berkas dokumen dipertahankan dan tidak dapat diubah.
              </p>
            </div>

            {/* Error if not found or cross-module */}
            {error && (
              <InlineAlert variant="error" title="Gagal Memuat Dokumen">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-1">
                  <span>{error}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    {crossModuleData?.module === "knowledge_center" && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          router.push(`/knowledge-center/dokumen/${crossModuleData.document_id}/edit`)
                        }
                      >
                        Buka di Knowledge Center
                      </Button>
                    )}
                    {crossModuleData?.module === "program" && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          router.push(`/program/dokumen/${crossModuleData.document_id}/edit`)
                        }
                      >
                        Buka di Program
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => router.push("/sop")}
                    >
                      Kembali ke SOP
                    </Button>
                  </div>
                </div>
              </InlineAlert>
            )}

            {/* Loading Skeleton */}
            {isLoading && (
              <div className="bg-white rounded-2xl p-8 border border-border-default/80 shadow-xs animate-pulse flex flex-col gap-6">
                <div className="h-6 w-1/3 bg-gray-200 rounded" />
                <div className="h-10 w-full bg-gray-200 rounded" />
                <div className="h-28 w-full bg-gray-200 rounded" />
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="h-10 bg-gray-200 rounded" />
                  <div className="h-10 bg-gray-200 rounded" />
                  <div className="h-10 bg-gray-200 rounded" />
                </div>
              </div>
            )}

            {/* Unauthorized State */}
            {!isLoading && document && !isAuthorized && (
              <InlineAlert
                variant="error"
                title="Akses Ditolak (403)"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-1">
                  <span>
                    Anda tidak memiliki hak akses untuk menyunting dokumen ini. Staf hanya dapat menyunting dokumen miliknya sendiri yang berada di bawah wewenang divisi operasionalnya (Keuangan, HRGA, atau Komunikasi).
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      router.push(`/sop/dokumen/${document.document_id}`)
                    }
                  >
                    Kembali ke Detail
                  </Button>
                </div>
              </InlineAlert>
            )}

            {/* Form */}
            {!isLoading && document && isAuthorized && (
              <div className="mt-2 w-full">
                <DocumentForm
                  mode="edit"
                  module="sop"
                  initialSectionId={document.section.section_id}
                  document={document}
                  onCancel={() => {
                    router.push(`/sop/dokumen/${document.document_id}`);
                  }}
                  onSuccess={() => {
                    router.push(`/sop/dokumen/${document.document_id}?updated=true`);
                  }}
                />
              </div>
            )}
          </PageContainer>
        </main>

        <Footer />
      </div>
    </ProtectedRoute>
  );
}

export default function EditSopPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-canvas">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-text-muted font-medium">
              Memuat formulir sunting SOP...
            </span>
          </div>
        </div>
      }
    >
      <EditSopContent />
    </Suspense>
  );
}
