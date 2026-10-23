"use client";

import React, { useState, useRef } from "react";
import { Button, Modal, ConfirmDialog, InlineAlert, Badge } from "@/components/ui";
import { weeklyMeetingApi, ApiClientError } from "@/lib/api-client";
import type { MeetingDocument } from "@/types";

export interface MeetingDocumentSectionProps {
  meetingId: number;
  document?: MeetingDocument | null;
  isAdmin: boolean;
  onDocumentUpdated: () => Promise<void> | void;
}

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MiB = 10,485,760 bytes
const ALLOWED_EXTENSIONS = [".pdf", ".docx"];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatIndonesianDateTime(isoDateString: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    }).format(new Date(isoDateString));
  } catch {
    return isoDateString;
  }
}

export function MeetingDocumentSection({
  meetingId,
  document,
  isAdmin,
  onDocumentUpdated,
}: MeetingDocumentSectionProps) {
  // Upload & Replace Modal state
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);
  const [modalMode, setModalMode] = useState<"upload" | "replace">("upload");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [clientValidationError, setClientValidationError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Delete Dialog state
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Download state
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Open Upload or Replace modal
  const handleOpenUploadModal = (mode: "upload" | "replace") => {
    setModalMode(mode);
    setSelectedFile(null);
    setClientValidationError(null);
    setSubmitError(null);
    setIsUploadModalOpen(true);
  };

  // Close Upload modal
  const handleCloseUploadModal = () => {
    if (isSubmitting) return;
    setIsUploadModalOpen(false);
    setSelectedFile(null);
    setClientValidationError(null);
    setSubmitError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // File selection handler with client-side validation
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    setClientValidationError(null);
    setSubmitError(null);

    if (!files || files.length === 0) {
      setSelectedFile(null);
      return;
    }

    const file = files[0];
    const fileNameLower = file.name.toLowerCase();
    const isExtensionValid = ALLOWED_EXTENSIONS.some((ext) => fileNameLower.endsWith(ext));

    if (!isExtensionValid) {
      setSelectedFile(null);
      setClientValidationError("Format berkas tidak didukung. Hanya berkas PDF (.pdf) dan Word (.docx) yang diperbolehkan.");
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    if (file.size > MAX_DOCUMENT_BYTES) {
      setSelectedFile(null);
      setClientValidationError(`Ukuran berkas (${formatFileSize(file.size)}) melebihi batas maksimum 10 MiB.`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    setSelectedFile(file);
  };

  // Submit Upload or Replace
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || isSubmitting) return;

    try {
      setIsSubmitting(true);
      setSubmitError(null);

      await weeklyMeetingApi.uploadDocument(meetingId, selectedFile);

      setIsUploadModalOpen(false);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";

      await onDocumentUpdated();
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengunggah dokumen notulensi. Silakan coba lagi.";
      setSubmitError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Download handler
  const handleDownload = async () => {
    if (!document || isDownloading) return;

    try {
      setIsDownloading(true);
      setDownloadError(null);
      await weeklyMeetingApi.downloadDocument(meetingId, document.file_name);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengunduh dokumen notulensi.";
      setDownloadError(msg);
    } finally {
      setIsDownloading(false);
    }
  };

  // Delete handler
  const handleConfirmDelete = async () => {
    if (!document || isDeleting) return;

    try {
      setIsDeleting(true);
      setDeleteError(null);
      await weeklyMeetingApi.deleteDocument(meetingId);
      setIsDeleteDialogOpen(false);
      await onDocumentUpdated();
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal menghapus dokumen notulensi.";
      setDeleteError(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  const isPdf = document?.file_name.toLowerCase().endsWith(".pdf");
  const isDocx = document?.file_name.toLowerCase().endsWith(".docx");

  return (
    <div className="space-y-3 pt-2">
      {/* Section Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-heading font-bold text-text-primary flex items-center gap-2">
          <span>Lampiran Dokumen Notulensi</span>
          {document && (
            <Badge variant="neutral" size="sm" className="text-[11px] font-medium">
              1 Dokumen
            </Badge>
          )}
        </h3>

        {/* Admin Quick Upload button when document is null */}
        {!document && isAdmin && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleOpenUploadModal("upload")}
            className="border-gray-300 text-xs text-[#805534] hover:bg-amber-50/50"
            leftIcon={
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
            }
          >
            Unggah Dokumen
          </Button>
        )}
      </div>

      {/* Global Alerts inside section */}
      {downloadError && (
        <InlineAlert
          variant="error"
          title="Kesalahan Unduh Dokumen"
          onClose={() => setDownloadError(null)}
        >
          {downloadError}
        </InlineAlert>
      )}

      {deleteError && (
        <InlineAlert
          variant="error"
          title="Kesalahan Hapus Dokumen"
          onClose={() => setDeleteError(null)}
        >
          {deleteError}
        </InlineAlert>
      )}

      {/* Document Presentation */}
      {document ? (
        <div className="bg-white rounded-xl p-4 sm:p-5 border border-border-default/80 shadow-2xs hover:border-gray-300 transition-colors">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {/* File Icon & Info */}
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              {/* Document Format Icon */}
              <div
                className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                  isPdf
                    ? "bg-rose-50 text-rose-600 border border-rose-200/70"
                    : isDocx
                    ? "bg-blue-50 text-blue-600 border border-blue-200/70"
                    : "bg-amber-50 text-amber-700 border border-amber-200/70"
                }`}
                aria-hidden="true"
              >
                {isPdf ? (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.5L19 7.5V19a2 2 0 01-2 2z" />
                  </svg>
                )}
              </div>

              {/* Text Info */}
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-sm text-text-primary break-all">
                    {document.file_name}
                  </span>
                  <Badge
                    variant={isPdf ? "error" : "info"}
                    size="sm"
                    className="text-[10px] uppercase font-bold"
                  >
                    {isPdf ? "PDF" : isDocx ? "DOCX" : "DOKUMEN"}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-muted">
                  <span>{formatFileSize(document.file_size)}</span>
                  <span>•</span>
                  <span>
                    Diunggah oleh{" "}
                    <strong className="font-medium text-text-primary">
                      {document.uploader?.full_name || "Admin"}
                    </strong>
                  </span>
                  {document.updated_at && (
                    <>
                      <span>•</span>
                      <span>{formatIndonesianDateTime(document.updated_at)}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Actions: Download (All) + Replace & Delete (Admin only) */}
            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleDownload}
                isLoading={isDownloading}
                disabled={isDownloading}
                className="bg-[#805534] hover:bg-[#6c472b] text-white"
                leftIcon={
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                }
              >
                {isDownloading ? "Mengunduh..." : "Unduh Dokumen"}
              </Button>

              {isAdmin && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenUploadModal("replace")}
                    className="border-gray-300 text-text-primary hover:bg-gray-50"
                    title="Ganti dokumen notulensi dengan berkas baru"
                  >
                    Ganti
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsDeleteDialogOpen(true)}
                    className="text-text-muted hover:text-red-600 hover:bg-red-50"
                    title="Hapus dokumen notulensi"
                    aria-label="Hapus dokumen notulensi"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Empty State: No Document Attached */
        <div className="p-6 text-center rounded-xl border border-dashed border-border-default/80 bg-gray-50/50">
          <svg
            className="w-8 h-8 text-gray-300 mx-auto mb-2"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.5L19 7.5V19a2 2 0 01-2 2z" />
          </svg>
          <p className="text-xs text-text-muted max-w-sm mx-auto">
            {isAdmin
              ? "Belum ada dokumen notulensi resmi yang dilampirkan untuk rapat ini. Silakan unggah dokumen bertipe PDF atau Word (maks. 10 MB)."
              : "Dokumen notulensi resmi belum tersedia untuk rapat ini."}
          </p>
          {isAdmin && (
            <div className="mt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleOpenUploadModal("upload")}
                className="border-gray-300 text-xs text-[#805534] hover:bg-amber-50/50"
                leftIcon={
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                }
              >
                Unggah Dokumen Notulensi
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Admin Upload / Replace Modal */}
      {isAdmin && (
        <Modal
          isOpen={isUploadModalOpen}
          onClose={handleCloseUploadModal}
          title={modalMode === "upload" ? "Unggah Dokumen Notulensi" : "Ganti Dokumen Notulensi"}
          description={
            modalMode === "upload"
              ? "Lampirkan berkas dokumen notulensi resmi untuk catatan rapat ini (PDF atau Word, maks. 10 MB)."
              : `Pilih berkas baru untuk menggantikan dokumen lama (${document?.file_name || ""}).`
          }
          maxWidth="md"
        >
          <form onSubmit={handleUploadSubmit} className="space-y-4 pt-2">
            {submitError && (
              <InlineAlert variant="error" title="Gagal Menyimpan Dokumen">
                {submitError}
              </InlineAlert>
            )}

            {clientValidationError && (
              <InlineAlert variant="warning" title="Peringatan Berkas">
                {clientValidationError}
              </InlineAlert>
            )}

            {/* Hidden native input */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileChange}
              className="hidden"
              id="meeting-document-input"
              disabled={isSubmitting}
            />

            {/* Picker trigger or selected file summary */}
            {!selectedFile ? (
              <label
                htmlFor="meeting-document-input"
                className="border-2 border-dashed border-gray-300 hover:border-[#805534] bg-gray-50/60 hover:bg-amber-50/20 rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-colors"
              >
                <div className="w-10 h-10 rounded-full bg-amber-100/60 text-[#805534] flex items-center justify-center mb-2">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                </div>
                <p className="text-xs sm:text-sm font-semibold text-text-primary">
                  Klik untuk memilih berkas dokumen
                </p>
                <p className="text-xs text-text-muted mt-1">
                  Format yang didukung: <strong>PDF (.pdf)</strong> dan <strong>Word (.docx)</strong>
                </p>
                <p className="text-[11px] text-text-muted">
                  Ukuran maksimal: <strong>10 MiB</strong>
                </p>
              </label>
            ) : (
              <div className="rounded-xl border border-border-default bg-gray-50/80 p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-amber-100 text-[#805534] flex items-center justify-center shrink-0">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.5L19 7.5V19a2 2 0 01-2 2z" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-text-primary truncate">
                      {selectedFile.name}
                    </p>
                    <p className="text-xs text-text-muted">
                      {formatFileSize(selectedFile.size)}
                    </p>
                  </div>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isSubmitting}
                  onClick={() => {
                    setSelectedFile(null);
                    setClientValidationError(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="text-xs text-text-muted hover:text-red-600"
                >
                  Batal Pilih
                </Button>
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border-default/60">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCloseUploadModal}
                disabled={isSubmitting}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                isLoading={isSubmitting}
                disabled={!selectedFile || isSubmitting}
                className="bg-[#805534] hover:bg-[#6c472b] text-white"
              >
                {modalMode === "upload" ? "Unggah Dokumen" : "Simpan Perubahan"}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* Admin Delete Confirmation Dialog */}
      {isAdmin && document && (
        <ConfirmDialog
          isOpen={isDeleteDialogOpen}
          onClose={() => {
            if (!isDeleting) {
              setIsDeleteDialogOpen(false);
              setDeleteError(null);
            }
          }}
          onConfirm={handleConfirmDelete}
          title="Hapus Dokumen Notulensi?"
          description={`Apakah Anda yakin ingin menghapus berkas "${document.file_name}"? Dokumen fisik akan dihapus secara permanen dari server.`}
          confirmText="Ya, Hapus Dokumen"
          cancelText="Batal"
          confirmVariant="danger"
          isLoading={isDeleting}
        />
      )}
    </div>
  );
}
