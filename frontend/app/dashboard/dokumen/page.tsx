"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import {
  Card,
  EmptyState,
  Button,
  Pagination,
  InlineAlert,
} from "@/components/ui";
import {
  dashboardApi,
  documentApi,
  ApiClientError,
} from "@/lib/api-client";
import { getModuleBadgeConfig } from "@/lib/document-utils";
import type {
  DocumentItem,
  DocumentModule,
  DocumentPagination,
  RecentDocumentItem,
} from "@/types";

const PAGE_LIMIT = 10;

function formatIndonesianDate(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}

function getDocumentDetailPath(doc: {
  document_id: number;
  module: DocumentModule;
  detail_path?: string;
}): string {
  if (doc.detail_path) return doc.detail_path;
  if (doc.module === "knowledge_center") {
    return `/knowledge-center/dokumen/${doc.document_id}`;
  }
  if (doc.module === "sop") {
    return `/sop/dokumen/${doc.document_id}`;
  }
  return `/program/dokumen/${doc.document_id}`;
}

export default function RecentDocumentsPage() {
  const { user, logout } = useAuth();

  const [documents, setDocuments] = useState<RecentDocumentItem[]>([]);
  const [pagination, setPagination] = useState<DocumentPagination | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [retryTrigger, setRetryTrigger] = useState<number>(0);
  const [downloadingDocId, setDownloadingDocId] = useState<number | null>(null);

  useEffect(() => {
    let isMounted = true;
    let isCorrectingPage = false;

    async function loadRecentDocuments() {
      setIsLoading(true);
      setError(null);

      try {
        const res = await dashboardApi.getRecentDocuments({
          page: currentPage,
          limit: PAGE_LIMIT,
        });

        if (!isMounted) return;

        const totalPages = res.pagination?.total_pages ?? 0;

        // Kasus 1: Tidak ada dokumen dalam 30 hari terakhir (total_pages === 0)
        if (totalPages === 0) {
          setDocuments([]);
          setPagination(res.pagination || null);
          if (currentPage !== 1) {
            isCorrectingPage = true;
            setCurrentPage(1);
          }
          return;
        }

        // Kasus 2: Halaman aktif melebihi total_pages terbaru (mis. data berkurang)
        if (currentPage > totalPages) {
          isCorrectingPage = true;
          setCurrentPage(totalPages);
          return;
        }

        setDocuments(res.items || []);
        setPagination(res.pagination || null);
      } catch (err) {
        if (!isMounted) return;
        const msg =
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat daftar dokumen terbaru.";
        setError(msg);
      } finally {
        if (isMounted && !isCorrectingPage) {
          setIsLoading(false);
        }
      }
    }

    loadRecentDocuments();

    return () => {
      isMounted = false;
    };
  }, [currentPage, retryTrigger]);

  const handlePageChange = (newPage: number) => {
    if (
      newPage === currentPage ||
      newPage < 1 ||
      (pagination && pagination.total_pages > 0 && newPage > pagination.total_pages)
    ) {
      return;
    }
    setCurrentPage(newPage);
  };

  const handleRetry = () => {
    setRetryTrigger((prev) => prev + 1);
  };

  const handleDownload = async (doc: DocumentItem, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      setDownloadingDocId(doc.document_id);
      await documentApi.downloadDocument(doc.document_id, doc.file_name);
    } catch {
      alert("Gagal mengunduh berkas dokumen.");
    } finally {
      setDownloadingDocId(null);
    }
  };

  return (
    <ProtectedRoute>
      <div className="min-h-screen flex flex-col bg-canvas text-text-primary">
        {/* Top Navbar */}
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

        {/* Main Content */}
        <main className="flex-1 py-6 sm:py-8">
          <PageContainer>
            <div className="space-y-6">
              {/* Breadcrumb / Back Link */}
              <div>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text-primary font-medium transition-colors"
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M10 19l-7-7m0 0l7-7m-7 7h18"
                    />
                  </svg>
                  Kembali ke Dashboard
                </Link>
              </div>

              {/* Page Title Header */}
              <div className="bg-white rounded-2xl p-6 border border-border-default/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-heading font-bold text-text-primary">
                    Dokumen Terbaru
                  </h1>
                  <p className="text-sm text-text-muted mt-1 leading-relaxed max-w-2xl">
                    Daftar seluruh dokumen aktif lintas modul yang diunggah dalam 30 hari terakhir.
                  </p>
                </div>

                {!isLoading && !error && pagination && (
                  <div className="shrink-0 self-start sm:self-center">
                    <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#F8FBF0] text-[#366B14] border border-[#E4EBD6]">
                      Total {pagination.total_items} Dokumen
                    </span>
                  </div>
                )}
              </div>

              {/* Main List Section */}
              <Card className="p-6 flex flex-col gap-5">
                {error ? (
                  <InlineAlert variant="error" title="Gagal Memuat Dokumen">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-1">
                      <span>{error}</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleRetry}
                      >
                        Coba Lagi
                      </Button>
                    </div>
                  </InlineAlert>
                ) : isLoading ? (
                  <div className="space-y-4 py-2" aria-busy="true" aria-label="Memuat dokumen terbaru">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <div
                        key={n}
                        className="p-4 rounded-xl border border-border-default/60 flex items-start gap-4 animate-pulse"
                      >
                        <div className="w-10 h-10 rounded-lg bg-gray-200 shrink-0" />
                        <div className="flex-1 space-y-2">
                          <div className="h-4 bg-gray-200 rounded w-3/4" />
                          <div className="h-3.5 bg-gray-200 rounded w-28" />
                          <div className="h-3 bg-gray-200 rounded w-1/2" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : documents.length === 0 ? (
                  <div className="py-8">
                    <EmptyState
                      title="Belum Ada Dokumen Tersedia"
                      description="Belum ada dokumen baru yang diunggah dalam 30 hari terakhir."
                    />
                  </div>
                ) : (
                  <>
                    <div className="divide-y divide-border-default/60">
                      {documents.map((doc) => {
                        const detailHref = getDocumentDetailPath(doc);
                        const isDownloading = downloadingDocId === doc.document_id;
                        const moduleBadge = getModuleBadgeConfig(doc.module);

                        return (
                          <div
                            key={doc.document_id}
                            className="group py-4.5 first:pt-2 last:pb-2 flex items-start justify-between gap-4 transition-colors hover:bg-gray-50/70 rounded-xl px-3"
                          >
                            <div className="flex items-start gap-3.5 min-w-0 flex-1">
                              {/* Document File Icon */}
                              <div
                                className="w-10 h-10 rounded-xl bg-gray-100 text-text-muted flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-[#E4FFD2]/80 group-hover:text-[#366B14] transition-colors"
                                aria-hidden="true"
                              >
                                <svg
                                  className="w-5 h-5"
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"
                                  />
                                </svg>
                              </div>

                              {/* Document Info: 1. Title -> 2. Module Badge -> 3. Description & Metadata */}
                              <div className="min-w-0 flex-1">
                                <Link
                                  href={detailHref}
                                  className="block font-heading font-semibold text-base text-text-primary group-hover:text-[#805534] transition-colors hover:underline truncate"
                                  title={doc.title}
                                >
                                  {doc.title}
                                </Link>

                                <div className="mt-1 mb-1.5 flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${moduleBadge.className}`}
                                  >
                                    {moduleBadge.label}
                                  </span>
                                </div>

                                {doc.description && (
                                  <p className="text-xs text-text-muted line-clamp-1 mb-1.5 leading-relaxed">
                                    {doc.description}
                                  </p>
                                )}

                                <div className="flex items-center gap-2 text-[11px] text-text-muted flex-wrap">
                                  <span>
                                    Diunggah oleh{" "}
                                    <strong className="font-medium text-text-primary">
                                      {doc.uploader.full_name}
                                    </strong>
                                  </span>
                                  <span>•</span>
                                  <span>{formatIndonesianDate(doc.created_at)}</span>
                                  {doc.category?.category_name && (
                                    <>
                                      <span>•</span>
                                      <span className="text-text-primary font-medium">
                                        {doc.category.category_name}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Right Action Buttons */}
                            <div className="flex items-center gap-2 shrink-0 self-center">
                              {doc.source_type === "google_drive" && doc.external_url ? (
                                <a
                                  href={doc.external_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="h-8 px-2.5 text-xs text-blue-700 hover:text-blue-800 hover:bg-blue-50 rounded-lg transition-colors inline-flex items-center gap-1 font-semibold"
                                  title="Buka di Google Drive"
                                >
                                  <span>Buka di Google Drive</span>
                                </a>
                              ) : (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 px-2.5 text-xs text-text-muted hover:text-primary"
                                  disabled={isDownloading}
                                  onClick={(e) => handleDownload(doc, e)}
                                  aria-label={`Unduh ${doc.file_name || "dokumen"}`}
                                >
                                  {isDownloading ? "..." : "Unduh"}
                                </Button>
                              )}

                              <Link
                                href={detailHref}
                                className="inline-flex items-center justify-center h-8 px-3 rounded-lg text-xs font-semibold bg-[#805534] text-white hover:bg-[#684328] transition-colors"
                              >
                                Detail
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {pagination && pagination.total_pages > 1 && (
                      <div className="pt-4 border-t border-border-default/60 flex justify-center">
                        <Pagination
                          page={currentPage}
                          totalPages={pagination.total_pages}
                          onPageChange={handlePageChange}
                        />
                      </div>
                    )}
                  </>
                )}
              </Card>
            </div>
          </PageContainer>
        </main>

        {/* Application Footer */}
        <Footer />
      </div>
    </ProtectedRoute>
  );
}

