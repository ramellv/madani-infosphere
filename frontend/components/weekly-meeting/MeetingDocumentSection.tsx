"use client";

import React, { useState } from "react";
import { Button, InlineAlert, Badge } from "@/components/ui";
import { weeklyMeetingApi, ApiClientError } from "@/lib/api-client";
import type { MeetingDocument } from "@/types";

export interface MeetingDocumentSectionProps {
  meetingId: number;
  document?: MeetingDocument | null;
  isAdmin?: boolean;
  onDocumentUpdated?: () => Promise<void> | void;
  mode?: "view" | "edit";
}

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

/**
 * MeetingDocumentSection
 *
 * Dedicated display and download component for meeting document attachments in View Mode.
 * Uploading, replacing, and deleting documents are managed exclusively in Edit Mode (WeeklyMeetingFormModal).
 */
export function MeetingDocumentSection({
  meetingId,
  document,
}: MeetingDocumentSectionProps) {
  // Download state
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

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

      {/* Document Content Display */}
      {document ? (
        <div className="rounded-xl border border-border-default/80 bg-white p-4 sm:p-5 shadow-xs transition-shadow hover:shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {/* Left: Document Icon & Meta */}
            <div className="flex items-start gap-3.5 min-w-0">
              <div
                className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 border ${
                  isPdf
                    ? "bg-red-50 text-red-700 border-red-200"
                    : isDocx
                    ? "bg-blue-50 text-blue-700 border-blue-200"
                    : "bg-amber-50 text-[#805534] border-amber-200"
                }`}
                aria-hidden="true"
              >
                {isPdf ? (
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                    <text x="7" y="16" fontSize="6" fontWeight="bold" fill="currentColor">PDF</text>
                  </svg>
                ) : (
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.5L19 7.5V19a2 2 0 01-2 2z" />
                  </svg>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h4
                    className="text-sm font-semibold text-text-primary break-all line-clamp-1"
                    title={document.file_name}
                  >
                    {document.file_name}
                  </h4>
                  <Badge variant="neutral" size="sm" className="text-[10px] px-1.5 py-0 uppercase">
                    {isPdf ? "PDF" : isDocx ? "DOCX" : document.file_type || "Berkas"}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-text-muted">
                  <span>{formatFileSize(document.file_size)}</span>
                  <span>&bull;</span>
                  <span>Diunggah {formatIndonesianDateTime(document.created_at)}</span>
                  {document.uploader?.full_name && (
                    <>
                      <span>&bull;</span>
                      <span className="truncate max-w-[180px]">oleh {document.uploader.full_name}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Right: Download Action (Read & Download Only) */}
            <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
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
            </div>
          </div>
        </div>
      ) : (
        /* Empty State: No Document Attached (View Mode - Clean Informative State) */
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
            Dokumen notulensi resmi belum tersedia untuk rapat ini.
          </p>
        </div>
      )}
    </div>
  );
}
