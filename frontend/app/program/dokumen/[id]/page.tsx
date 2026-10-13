"use client";

import React, { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import {
  Button,
  Badge,
  InlineAlert,
  ConfirmDialog,
} from "@/components/ui";
import { documentApi, ApiClientError } from "@/lib/api-client";
import type { DocumentItem, DocumentIndexStatus } from "@/types";

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatIndonesianDate(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}

function getIndexStatusBadge(status: DocumentIndexStatus) {
  switch (status) {
    case "indexed":
      return (
        <Badge
          variant="success"
          size="sm"
          className="bg-green-100 text-[#2E7D32] border-green-200"
        >
          Terindeks
        </Badge>
      );
    case "pending":
      return (
        <Badge
          variant="warning"
          size="sm"
          className="bg-amber-50 text-amber-800 border-amber-200"
        >
          Menunggu Indeks
        </Badge>
      );
    case "no_text":
      return (
        <Badge variant="neutral" size="sm">
          Non-Teks
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="error" size="sm">
          Gagal Indeks
        </Badge>
      );
    default:
      return null;
  }
}

function DocumentDetailContent() {
  const router = useRouter();
  const params = useParams();
  const searchParams = useSearchParams();
  const { user, logout } = useAuth();

  const idParam = params?.id as string;
  const documentId = idParam ? parseInt(idParam, 10) : null;
  const isInvalidId = !documentId || isNaN(documentId);

  const [document, setDocument] = useState<DocumentItem | null>(null);
  const [isLoading, setIsLoading] = useState(!isInvalidId);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const error = isInvalidId ? "ID dokumen tidak valid." : fetchError;

  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [updateSuccess, setUpdateSuccess] = useState<boolean>(() => {
    return searchParams.get("updated") === "true";
  });

  // Auto-dismiss update success
  useEffect(() => {
    if (!updateSuccess) return;
    const timer = setTimeout(() => {
      setUpdateSuccess(false);
    }, 5000);
    return () => clearTimeout(timer);
  }, [updateSuccess]);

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
            : "Gagal memuat informasi dokumen. Dokumen mungkin tidak ditemukan."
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

  // Edit permission check
  const canEdit = useMemo(() => {
    if (!user || !document) return false;
    if (user.role.role_id === 1) return true; // Admin
    if (user.role.role_id === 2) {
      // Staff: owner within division section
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

  // Download action
  const handleDownload = async () => {
    if (!document || isDownloading) return;
    try {
      setIsDownloading(true);
      setDownloadError(null);
      await documentApi.downloadDocument(document.document_id, document.file_name);
    } catch (err) {
      setDownloadError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengunduh berkas fisik dokumen."
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const isAdmin = user?.role?.role_id === 1;
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDelete = async () => {
    if (!document || isDeleting) return;
    try {
      setIsDeleting(true);
      setDeleteError(null);
      await documentApi.deleteDocument(document.document_id);
      setIsDeleteDialogOpen(false);
      router.push(`/program?section=${document.section.section_id}&deleted=true`);
    } catch (err) {
      setDeleteError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal menghapus dokumen. Terjadi kesalahan pada server."
      );
      setIsDeleting(false);
    }
  };

  const fileExtension = document
    ? document.file_name.split(".").pop()?.toUpperCase() || "BERKAS"
    : "BERKAS";

  const uploaderInitial =
    document?.uploader.full_name?.charAt(0).toUpperCase() || "M";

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
            {/* Breadcrumb Navigation matching Mockup */}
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
              <span
                className="text-primary-dark font-semibold select-none truncate max-w-xs sm:max-w-md"
                aria-current="page"
              >
                {document ? document.title : "Detail Dokumen"}
              </span>
            </nav>

            {/* Success / Error Alerts */}
            {updateSuccess && (
              <InlineAlert
                variant="success"
                title="Berhasil Diperbarui"
                onClose={() => setUpdateSuccess(false)}
              >
                Metadata dokumen berhasil diperbarui.
              </InlineAlert>
            )}

            {downloadError && (
              <InlineAlert
                variant="error"
                title="Gagal Mengunduh"
                onClose={() => setDownloadError(null)}
              >
                {downloadError}
              </InlineAlert>
            )}

            {error && (
              <InlineAlert variant="error" title="Dokumen Tidak Ditemukan">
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

            {/* Loading Skeleton */}
            {isLoading && (
              <div className="flex flex-col gap-6 animate-pulse">
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  <div className="lg:col-span-2 bg-white rounded-2xl p-8 border border-border-default/80 h-64" />
                  <div className="bg-white rounded-2xl p-6 border border-border-default/80 h-64" />
                </div>
                <div className="bg-white rounded-2xl p-8 border border-border-default/80 h-96" />
                <div className="bg-white rounded-2xl p-8 border border-border-default/80 h-40" />
              </div>
            )}

            {/* Document Content when Loaded */}
            {!isLoading && document && (
              <div className="flex flex-col gap-6">
                {/* 1. Top Section: Main Card (Left) + Informasi Tambahan (Right) */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                  {/* Left Column: Title & Key Metadata Card */}
                  <div className="lg:col-span-2 bg-white rounded-2xl p-6 sm:p-8 border border-border-default/80 shadow-xs flex flex-col justify-between">
                    <div>
                      {/* Badges: Category, Tags, Index Status */}
                      <div className="flex items-center gap-2 flex-wrap mb-3.5">
                        <Badge
                          variant="neutral"
                          size="sm"
                          className="bg-[#EAF3DC] text-[#366B14] font-semibold border-[#DCE8CC]"
                        >
                          {document.category.category_name}
                        </Badge>

                        {document.tags.map((tag) => (
                          <Badge
                            key={tag.tag_id}
                            variant="primary"
                            size="sm"
                            className="lowercase"
                          >
                            #{tag.tag_name}
                          </Badge>
                        ))}

                        {getIndexStatusBadge(document.index_status)}
                      </div>

                      {/* Main Document Title */}
                      <h1 className="font-heading font-bold text-2xl sm:text-3xl text-text-primary tracking-tight leading-snug mb-4">
                        {document.title}
                      </h1>

                      {/* Metadata Line with Icons matching Mockup */}
                      <div className="flex items-center gap-4 sm:gap-6 flex-wrap text-xs sm:text-sm text-text-muted">
                        <div className="flex items-center gap-1.5">
                          <svg className="w-4 h-4 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                          </svg>
                          <span>Diunggah oleh: <strong className="text-text-primary font-medium">{document.uploader.full_name}</strong></span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <svg className="w-4 h-4 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                          <span>{formatIndonesianDate(document.created_at)}</span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <svg className="w-4 h-4 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.5L19 7.5V19a2 2 0 01-2 2z" />
                          </svg>
                          <span>{fileExtension} ({formatFileSize(document.file_size)})</span>
                        </div>
                      </div>
                    </div>

                    {/* Actions Row matching Mockup */}
                    <div className="pt-6 mt-6 border-t border-border-default/60 flex items-center gap-3 flex-wrap">
                      <Button
                        variant="primary"
                        size="md"
                        onClick={handleDownload}
                        disabled={isDownloading}
                        className="bg-[#366B14] hover:bg-[#2E5124] text-white border-transparent"
                        leftIcon={
                          isDownloading ? (
                            <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                            </svg>
                          ) : (
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                            </svg>
                          )
                        }
                      >
                        {isDownloading ? "Mengunduh Berkas..." : "Unduh Dokumen"}
                      </Button>

                      {canEdit && (
                        <Button
                          variant="outline"
                          size="md"
                          onClick={() => router.push(`/program/dokumen/${document.document_id}/edit`)}
                          leftIcon={
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                          }
                        >
                          Edit Dokumen
                        </Button>
                      )}

                      {isAdmin && (
                        <Button
                          type="button"
                          variant="outline"
                          size="md"
                          onClick={() => setIsDeleteDialogOpen(true)}
                          className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700 hover:border-red-300"
                          leftIcon={
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          }
                        >
                          Hapus Dokumen
                        </Button>
                      )}

                      {document.references_link && (
                        <a
                          href={document.references_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold border border-border-default/80 text-text-primary hover:bg-gray-50 transition-colors"
                        >
                          <svg className="w-4 h-4 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                          </svg>
                          <span>Tautan Referensi</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Right Column: Informasi Tambahan Card matching Mockup */}
                  <div className="bg-white rounded-2xl p-6 border border-border-default/80 shadow-xs flex flex-col gap-4">
                    <h2 className="font-heading font-bold text-base text-text-primary pb-3 border-b border-border-default/60">
                      Informasi Tambahan
                    </h2>

                    <div>
                      <p className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-1">
                        Kategori Program
                      </p>
                      <p className="text-sm font-semibold text-text-primary">
                        {document.section.section_name}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-border-default/40">
                      <p className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-2.5">
                        Narahubung Dokumen (PIC)
                      </p>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-[#EAF3DC] text-[#366B14] font-bold text-sm flex items-center justify-center shrink-0 border border-[#DCE8CC]">
                            {uploaderInitial}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-text-primary truncate">
                              {document.uploader.full_name}
                            </p>
                            <p className="text-xs text-text-muted truncate">
                              {document.uploader.division_name}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-border-default/40 flex items-center justify-between text-xs text-text-muted">
                      <span>Tahun Dokumen:</span>
                      <strong className="text-text-primary font-semibold">{document.year}</strong>
                    </div>
                  </div>
                </div>

                {/* 2. Middle Section: Pratinjau Dokumen Card matching Mockup */}
                <div className="bg-white rounded-2xl p-6 sm:p-8 border border-border-default/80 shadow-xs flex flex-col gap-4">
                  <div className="flex items-center justify-between pb-2 border-b border-border-default/60">
                    <h2 className="font-heading font-bold text-lg text-text-primary">
                      Pratinjau Dokumen
                    </h2>

                    <button
                      type="button"
                      onClick={handleDownload}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted hover:text-primary-dark transition-colors"
                      title="Unduh Berkas Lengkap"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                      </svg>
                      <span>Penuh</span>
                    </button>
                  </div>

                  {/* Pratinjau Frame */}
                  <div className="bg-[#FAF8F5] rounded-xl p-6 sm:p-12 flex flex-col items-center justify-center border border-border-default/50 min-h-[360px] text-center">
                    <div className="w-16 h-16 rounded-2xl bg-white shadow-xs border border-border-default/80 flex items-center justify-center text-primary-dark mb-4">
                      <svg className="w-8 h-8 text-[#366B14]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.5L19 7.5V19a2 2 0 01-2 2z" />
                      </svg>
                    </div>

                    <h3 className="font-heading font-bold text-base text-text-primary max-w-md truncate">
                      {document.file_name}
                    </h3>
                    <p className="font-sans text-xs text-text-muted mt-1 max-w-sm">
                      Format berkas {fileExtension} berukuran {formatFileSize(document.file_size)}.
                    </p>

                    <div className="mt-5">
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={handleDownload}
                        disabled={isDownloading}
                        className="bg-[#366B14] hover:bg-[#2E5124] text-white"
                        leftIcon={
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                        }
                      >
                        Unduh Berkas untuk Membaca
                      </Button>
                    </div>

                    {/* Pagination Mock Indicator */}
                    <div className="mt-8 inline-flex items-center gap-4 px-4 py-1.5 rounded-full bg-white border border-border-default/60 shadow-2xs text-xs font-medium text-text-muted">
                      <span>‹</span>
                      <span>Halaman 1 / 1</span>
                      <span>›</span>
                    </div>
                  </div>
                </div>

                {/* 3. Bottom Section: Deskripsi Dokumen Card matching Mockup */}
                <div className="bg-white rounded-2xl p-6 sm:p-8 border border-border-default/80 shadow-xs flex flex-col gap-3">
                  <h2 className="font-heading font-bold text-lg text-text-primary pb-2 border-b border-border-default/60">
                    Deskripsi Dokumen
                  </h2>

                  <p className="font-sans text-sm text-text-muted leading-relaxed whitespace-pre-line">
                    {document.description || "Tidak ada deskripsi singkat untuk dokumen ini."}
                  </p>

                  {document.references_link && (
                    <div className="mt-4 pt-4 border-t border-border-default/40">
                      <p className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-1">
                        Tautan Referensi Eksternal
                      </p>
                      <a
                        href={document.references_link}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-primary-dark font-medium underline break-all hover:text-primary transition-colors inline-flex items-center gap-1"
                      >
                        <span>{document.references_link}</span>
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                        </svg>
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Confirm Delete Dialog (Admin Only) */}
            {isAdmin && document && (
              <ConfirmDialog
                isOpen={isDeleteDialogOpen}
                onClose={() => {
                  if (!isDeleting) setIsDeleteDialogOpen(false);
                }}
                onConfirm={handleDelete}
                title="Hapus Dokumen"
                description={`Apakah Anda yakin ingin menghapus dokumen "${document.title}"? Seluruh metadata, relasi tag, dan berkas fisik akan dihapus permanen.`}
                confirmText="Ya, Hapus Dokumen"
                cancelText="Batal"
                confirmVariant="danger"
                isLoading={isDeleting}
              >
                {deleteError && (
                  <div className="mt-3">
                    <InlineAlert variant="error" title="Gagal Menghapus">
                      {deleteError}
                    </InlineAlert>
                  </div>
                )}
              </ConfirmDialog>
            )}
          </PageContainer>
        </main>

        <Footer />
      </div>
    </ProtectedRoute>
  );
}

export default function DocumentDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-canvas">
          <div className="w-8 h-8 rounded-full border-4 border-primary border-t-transparent animate-spin" />
        </div>
      }
    >
      <DocumentDetailContent />
    </Suspense>
  );
}
