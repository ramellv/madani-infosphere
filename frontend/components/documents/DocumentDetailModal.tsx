"use client";

import React, { useState, useEffect } from "react";
import { Modal, Button, Badge, InlineAlert } from "@/components/ui";
import { documentApi, ApiClientError } from "@/lib/api-client";
import type { DocumentItem, DocumentIndexStatus } from "@/types";

export interface DocumentDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  documentId: number | null;
  /**
   * Pre-loaded document item to display immediately while fresh data is fetched.
   */
  initialDocument?: DocumentItem | null;
  /**
   * Callback invoked if the user chooses to edit the document from the detail modal.
   */
  onEdit?: (document: DocumentItem) => void;
  /**
   * Indicates if the current user has permission to edit this document.
   */
  canEdit?: boolean;
}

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

interface DocumentDetailContentProps {
  documentId: number;
  initialDocument?: DocumentItem | null;
  onEdit?: (document: DocumentItem) => void;
  canEdit?: boolean;
  onClose: () => void;
}

function DocumentDetailContent({
  documentId,
  initialDocument,
  onEdit,
  canEdit = false,
  onClose,
}: DocumentDetailContentProps) {
  const [document, setDocument] = useState<DocumentItem | null>(() => {
    if (initialDocument && initialDocument.document_id === documentId) {
      return initialDocument;
    }
    return null;
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    return !(initialDocument && initialDocument.document_id === documentId);
  });
  const [error, setError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function fetchDetail() {
      try {
        const data = await documentApi.getDocumentById(documentId);
        if (isMounted) {
          setDocument(data);
          setError(null);
        }
      } catch (err) {
        if (!isMounted) return;
        const msg =
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat detail metadata dokumen.";
        setError(msg);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    fetchDetail();

    return () => {
      isMounted = false;
    };
  }, [documentId]);

  const handleDownload = async () => {
    if (!document || isDownloading) return;

    try {
      setIsDownloading(true);
      setDownloadError(null);
      await documentApi.downloadDocument(
        document.document_id,
        document.file_name
      );
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengunduh berkas fisik dokumen.";
      setDownloadError(msg);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleEditClick = () => {
    if (!document || !onEdit) return;
    onClose();
    onEdit(document);
  };

  return (
    <div className="flex flex-col gap-5 text-left">
        {/* Alerts */}
        {error && (
          <InlineAlert
            variant="error"
            title="Gagal Memuat Detail"
            onClose={() => setError(null)}
          >
            {error}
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

        {isLoading && !document ? (
          /* Loading Skeleton */
          <div className="flex flex-col gap-4 py-6 animate-pulse">
            <div className="h-6 w-3/4 bg-gray-200 rounded-md" />
            <div className="h-4 w-1/2 bg-gray-200 rounded-md" />
            <div className="h-24 w-full bg-gray-100 rounded-xl" />
            <div className="grid grid-cols-2 gap-3">
              <div className="h-10 bg-gray-100 rounded-md" />
              <div className="h-10 bg-gray-100 rounded-md" />
            </div>
          </div>
        ) : document ? (
          <>
            {/* Header: Badges & Title */}
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <Badge variant="primary" size="sm">
                  {document.section.section_name}
                </Badge>

                <Badge variant="neutral" size="sm">
                  {document.category.category_name}
                </Badge>

                {getIndexStatusBadge(document.index_status)}
              </div>

              <h3 className="font-heading font-bold text-xl sm:text-2xl text-text-primary leading-snug">
                {document.title}
              </h3>
            </div>

            {/* Description Box */}
            <div className="bg-[#FAF8F5] rounded-xl p-4 border border-[#EBE4DC]">
              <h4 className="text-xs font-semibold text-text-muted uppercase tracking-wider mb-1.5">
                Deskripsi Dokumen
              </h4>
              <p className="font-sans text-sm text-text-primary leading-relaxed whitespace-pre-wrap">
                {document.description || "Tidak ada deskripsi singkat untuk dokumen ini."}
              </p>
            </div>

            {/* File Info Box with Quick Download */}
            <div className="rounded-xl border border-border-default/80 bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#EAF3DC] text-[#366B14] flex items-center justify-center shrink-0">
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.5L19 7.5V19a2 2 0 01-2 2z"
                    />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p
                    title={document.file_name}
                    className="text-sm font-bold text-text-primary truncate"
                  >
                    {document.file_name}
                  </p>
                  <p className="text-xs text-text-muted mt-0.5">
                    {formatFileSize(document.file_size)} • {document.file_type || "Berkas"}
                  </p>
                </div>
              </div>

              <Button
                variant="secondary"
                size="sm"
                isLoading={isDownloading}
                disabled={isDownloading}
                onClick={handleDownload}
                leftIcon={
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                    />
                  </svg>
                }
              >
                Unduh Berkas
              </Button>
            </div>

            {/* Metadata Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="bg-gray-50/80 rounded-lg p-3 border border-border-default/60">
                <span className="text-text-muted block font-medium">Tahun Terbit</span>
                <span className="text-text-primary font-bold text-sm mt-0.5 block">
                  {document.year}
                </span>
              </div>

              <div className="bg-gray-50/80 rounded-lg p-3 border border-border-default/60">
                <span className="text-text-muted block font-medium">Pengunggah (PIC)</span>
                <span className="text-text-primary font-bold text-sm mt-0.5 block truncate">
                  {document.uploader.full_name}{" "}
                  <span className="text-text-muted font-normal text-xs">
                    ({document.uploader.division_name})
                  </span>
                </span>
              </div>

              <div className="bg-gray-50/80 rounded-lg p-3 border border-border-default/60">
                <span className="text-text-muted block font-medium">Tanggal Diunggah</span>
                <span className="text-text-primary font-semibold mt-0.5 block">
                  {formatIndonesianDate(document.created_at)}
                </span>
              </div>

              <div className="bg-gray-50/80 rounded-lg p-3 border border-border-default/60">
                <span className="text-text-muted block font-medium">Terakhir Diperbarui</span>
                <span className="text-text-primary font-semibold mt-0.5 block">
                  {formatIndonesianDate(document.updated_at)}
                </span>
              </div>
            </div>

            {/* External Reference Link (if available) */}
            {document.references_link && (
              <div className="flex flex-col gap-1 text-xs">
                <span className="font-semibold text-text-muted">Tautan Referensi:</span>
                <a
                  href={document.references_link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-brown hover:text-brown-hover hover:underline inline-flex items-center gap-1.5 truncate max-w-full font-medium"
                >
                  <svg
                    className="w-3.5 h-3.5 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                    />
                  </svg>
                  <span className="truncate">{document.references_link}</span>
                </a>
              </div>
            )}

            {/* Tags (if available) */}
            {document.tags && document.tags.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-text-muted">
                  Tag Dokumen:
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {document.tags.map((tg) => (
                    <Badge
                      key={tg.tag_id}
                      variant="primary"
                      size="sm"
                      className="lowercase"
                    >
                      #{tg.tag_name}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Footer Actions */}
            <div className="pt-4 mt-2 border-t border-border-default/60 flex items-center justify-between gap-3">
              <Button variant="outline" size="md" onClick={onClose}>
                Tutup
              </Button>

              <div className="flex items-center gap-2">
                {canEdit && onEdit && (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={handleEditClick}
                    leftIcon={
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        aria-hidden="true"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                        />
                      </svg>
                    }
                  >
                    Edit Dokumen
                  </Button>
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    );
  }

export function DocumentDetailModal({
  isOpen,
  onClose,
  documentId,
  initialDocument,
  onEdit,
  canEdit = false,
}: DocumentDetailModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Detail Dokumen"
      maxWidth="xl"
    >
      {isOpen && documentId !== null ? (
        <DocumentDetailContent
          key={documentId}
          documentId={documentId}
          initialDocument={initialDocument}
          canEdit={canEdit}
          onEdit={onEdit}
          onClose={onClose}
        />
      ) : null}
    </Modal>
  );
}
