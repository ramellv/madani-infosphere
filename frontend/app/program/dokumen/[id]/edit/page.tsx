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

function EditDocumentContent() {
  const router = useRouter();
  const params = useParams();
  const { user, logout } = useAuth();

  const idParam = params?.id as string;
  const documentId = idParam ? parseInt(idParam, 10) : null;
  const isInvalidId = !documentId || isNaN(documentId);

  const [document, setDocument] = useState<DocumentItem | null>(null);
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
        const data = await documentApi.getDocumentById(documentId!);
        if (isMounted) setDocument(data);
      } catch (err) {
        if (!isMounted) return;
        setFetchError(
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat dokumen untuk disunting. Dokumen mungkin tidak ditemukan."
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

  // Authorization check
  const isAuthorized = useMemo(() => {
    if (!user || !document) return false;
    if (isAdminEquivalent(user)) return true; // Admin & Super Admin
    if (isStaff(user)) {
      // Staff: must be owner within division section
      const isUploader = user.user_id === document.uploader.user_id;
      const isAuthorizedSection =
        user.division?.section_id !== undefined && user.division?.section_id !== null
          ? user.division.section_id === document.section.section_id
          : (user.division?.division_name?.toLowerCase() || "").includes(
              document.section.section_name.toLowerCase()
            );
      return Boolean(isUploader && isAuthorizedSection);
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
              className="flex items-center gap-2 text-xs font-sans text-text-muted flex-wrap"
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
              {document ? (
                <Link
                  href={`/program?section=${document.section.section_id}`}
                  className="hover:text-primary-dark transition-colors font-medium"
                >
                  {document.section.section_name}
                </Link>
              ) : (
                <span>Program</span>
              )}
              <span className="text-gray-400 select-none" aria-hidden="true">
                ›
              </span>
              {document && (
                <>
                  <Link
                    href={`/program/dokumen/${document.document_id}`}
                    className="hover:text-primary-dark transition-colors font-medium truncate max-w-xs"
                  >
                    {document.title}
                  </Link>
                  <span className="text-gray-400 select-none" aria-hidden="true">
                    ›
                  </span>
                </>
              )}
              <span
                className="text-primary-dark font-semibold select-none"
                aria-current="page"
              >
                Edit Dokumen
              </span>
            </nav>

            {/* Header */}
            <div className="flex flex-col gap-1 pb-2 border-b border-border-default/60">
              <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                Edit Informasi Dokumen
              </h1>
              <p className="font-sans text-sm text-text-muted mt-1 leading-relaxed">
                Perbarui informasi dokumen{" "}
                {document ? `"${document.title}"` : ""}.
              </p>
            </div>

            {/* Error or Loading */}
            {isLoading && (
              <div className="bg-white rounded-2xl p-10 border border-border-default/80 animate-pulse w-full h-96" />
            )}

            {error && (
              <InlineAlert variant="error" title="Gagal Memuat Dokumen">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-1">
                  <span>{error}</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => router.push("/program")}
                  >
                    Kembali ke Program
                  </Button>
                </div>
              </InlineAlert>
            )}

            {!isLoading && document && !isAuthorized && (
              <InlineAlert
                variant="error"
                title="Akses Ditolak (403)"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-1">
                  <span>
                    Anda tidak memiliki hak untuk menyunting informasi dokumen ini.
                    Hanya pengunggah asli di divisi berwenang atau Admin yang diizinkan.
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => router.push(`/program/dokumen/${document.document_id}`)}
                  >
                    Kembali ke Detail Dokumen
                  </Button>
                </div>
              </InlineAlert>
            )}

            {/* Form */}
            {!isLoading && document && isAuthorized && (
              <div className="mt-2 w-full">
                <DocumentForm
                  mode="edit"
                  module="program"
                  initialSectionId={document.section.section_id}
                  document={document}
                  onCancel={() => {
                    router.push(`/program/dokumen/${document.document_id}`);
                  }}
                  onSuccess={() => {
                    router.push(`/program/dokumen/${document.document_id}?updated=true`);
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

export default function EditDocumentPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-canvas">
          <div className="w-8 h-8 rounded-full border-4 border-primary border-t-transparent animate-spin" />
        </div>
      }
    >
      <EditDocumentContent />
    </Suspense>
  );
}
