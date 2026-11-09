"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { Button, Badge, InlineAlert } from "@/components/ui";
import { documentApi, ApiClientError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import type { DocumentItem } from "@/types";

export interface DocumentPreviewSectionProps {
  document: DocumentItem;
  className?: string;
  onDownload?: () => Promise<void> | void;
}

// Format utilities
function getFileExtension(fileName?: string | null, mimeType?: string | null): string {
  if (fileName && fileName.includes(".")) {
    const ext = fileName.split(".").pop()?.toLowerCase().trim();
    if (ext) return ext;
  }
  if (mimeType) {
    const mime = mimeType.toLowerCase();
    if (mime.includes("pdf")) return "pdf";
    if (mime.includes("csv")) return "csv";
    if (mime.includes("wordprocessingml") || mime.includes("docx")) return "docx";
    if (mime.includes("spreadsheetml") || mime.includes("xlsx")) return "xlsx";
    if (mime.includes("presentationml") || mime.includes("pptx")) return "pptx";
  }
  return "";
}

function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isValidGooglePreviewUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const hostname = parsed.hostname.toLowerCase();
    return hostname === "drive.google.com" || hostname === "docs.google.com";
  } catch {
    return false;
  }
}

interface CsvParseResult {
  headers: string[];
  rows: string[][];
  isEmpty: boolean;
  totalRows: number;
}

function parseCsv(text: string): CsvParseResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { headers: [], rows: [], isEmpty: true, totalRows: 0 };
  }

  // Detect delimiter based on the first row
  const firstLine = trimmed.split(/\r?\n/)[0] || "";
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const delimiter = semicolonCount > commaCount ? ";" : ",";

  const lines: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentField += '"';
        i++; // skip escaped quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if ((char === "\r" || char === "\n") && !inQuotes) {
      if (char === "\r" && nextChar === "\n") {
        i++; // skip \n in CRLF
      }
      currentRow.push(currentField.trim());
      currentField = "";
      if (currentRow.length > 1 || (currentRow.length === 1 && currentRow[0] !== "")) {
        lines.push(currentRow);
      }
      currentRow = [];
    } else {
      currentField += char;
    }
  }

  if (currentField !== "" || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.length > 1 || (currentRow.length === 1 && currentRow[0] !== "")) {
      lines.push(currentRow);
    }
  }

  if (lines.length === 0) {
    return { headers: [], rows: [], isEmpty: true, totalRows: 0 };
  }

  const headers = lines[0];
  const rows = lines.slice(1);

  return {
    headers,
    rows,
    isEmpty: false,
    totalRows: lines.length,
  };
}

export function DocumentPreviewSection({
  document,
  className,
  onDownload,
}: DocumentPreviewSectionProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [retryTrigger, setRetryTrigger] = useState(0);

  // Preview data state
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [gdrivePreviewUrl, setGdrivePreviewUrl] = useState<string | null>(null);
  const [csvData, setCsvData] = useState<CsvParseResult | null>(null);
  const [csvRawText, setCsvRawText] = useState<string | null>(null);
  const [csvViewMode, setCsvViewMode] = useState<"table" | "raw">("table");

  // Download state for fallback or header action
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  // Track active Object URL across unmounts and ID changes to prevent memory leaks
  const activeBlobUrlRef = useRef<string | null>(null);

  const documentId = document.document_id;
  const sourceType = document.source_type;
  const fileExt = useMemo(
    () => getFileExtension(document.file_name, document.file_type),
    [document.file_name, document.file_type]
  );

  const isGoogleDrive = sourceType === "google_drive";
  const isPdf = !isGoogleDrive && fileExt === "pdf";
  const isCsv = !isGoogleDrive && fileExt === "csv";
  const isOffice =
    !isGoogleDrive && (fileExt === "docx" || fileExt === "xlsx" || fileExt === "pptx");

  // Handle Download Action
  const handleDownload = async () => {
    if (isDownloading) return;
    try {
      setIsDownloading(true);
      setDownloadError(null);
      if (onDownload) {
        await onDownload();
      } else {
        if (typeof documentApi?.downloadDocument !== "function") {
          console.error("[DocumentPreviewSection] documentApi.downloadDocument is not available");
          setDownloadError("Modul unduhan dokumen belum siap. Silakan muat ulang halaman.");
          return;
        }
        await documentApi.downloadDocument(document.document_id, document.file_name);
      }
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setDownloadError(err.message);
      } else {
        console.error("[DocumentPreviewSection] Unexpected download error:", err);
        setDownloadError("Terjadi kendala saat mengunduh berkas dokumen.");
      }
    } finally {
      setIsDownloading(false);
    }
  };

  // Preview loader effect
  useEffect(() => {
    let isMounted = true;

    // Revoke any previous Object URL immediately
    if (activeBlobUrlRef.current) {
      URL.revokeObjectURL(activeBlobUrlRef.current);
      activeBlobUrlRef.current = null;
    }

    // Reset states
    setError(null);
    setErrorCode(null);
    setDownloadError(null);
    setBlobUrl(null);
    setGdrivePreviewUrl(null);
    setCsvData(null);
    setCsvRawText(null);
    setCsvViewMode("table");

    // If Office format or unsupported static format, no network fetch needed
    if (!isGoogleDrive && (isOffice || (!isPdf && !isCsv))) {
      setIsLoading(false);
      return () => {
        isMounted = false;
      };
    }

    setIsLoading(true);

    async function fetchPreview() {
      try {
        if (isGoogleDrive) {
          if (typeof documentApi?.getDocumentPreviewMetadata !== "function") {
            console.error("[DocumentPreviewSection] documentApi.getDocumentPreviewMetadata is not available");
            setErrorCode("CLIENT_MODULE_UNAVAILABLE");
            setError("Modul pratinjau dokumen belum siap. Silakan muat ulang halaman.");
            return;
          }

          const metadata = await documentApi.getDocumentPreviewMetadata(documentId);
          if (!isMounted) return;

          if (isValidGooglePreviewUrl(metadata.preview_url)) {
            setGdrivePreviewUrl(metadata.preview_url);
          } else {
            setErrorCode("INVALID_URL");
            setError("Tautan pratinjau Google Drive tidak valid atau tidak diizinkan.");
          }
        } else if (isPdf) {
          if (typeof documentApi?.getDocumentPreviewBlob !== "function") {
            console.error("[DocumentPreviewSection] documentApi.getDocumentPreviewBlob is not available");
            setErrorCode("CLIENT_MODULE_UNAVAILABLE");
            setError("Modul pratinjau dokumen belum siap. Silakan muat ulang halaman.");
            return;
          }

          const blob = await documentApi.getDocumentPreviewBlob(documentId);
          if (!isMounted) return;

          const objectUrl = URL.createObjectURL(blob);
          activeBlobUrlRef.current = objectUrl;
          setBlobUrl(objectUrl);
        } else if (isCsv) {
          if (typeof documentApi?.getDocumentPreviewBlob !== "function") {
            console.error("[DocumentPreviewSection] documentApi.getDocumentPreviewBlob is not available");
            setErrorCode("CLIENT_MODULE_UNAVAILABLE");
            setError("Modul pratinjau dokumen belum siap. Silakan muat ulang halaman.");
            return;
          }

          const blob = await documentApi.getDocumentPreviewBlob(documentId);
          if (!isMounted) return;

          const text = await blob.text();
          if (!isMounted) return;

          setCsvRawText(text);
          const parsed = parseCsv(text);
          setCsvData(parsed);
        }
      } catch (err: unknown) {
        if (!isMounted) return;

        if (err instanceof ApiClientError) {
          setErrorCode(err.code);
          if (err.status === 404) {
            setError("Berkas fisik dokumen tidak ditemukan atau telah dihapus.");
          } else if (err.status === 403) {
            setError("Anda tidak memiliki izin untuk melihat pratinjau dokumen ini.");
          } else if (err.status === 401) {
            setError("Sesi Anda telah kedaluwarsa. Silakan masuk kembali.");
          } else {
            setError(err.message || "Gagal memuat pratinjau dokumen.");
          }
        } else {
          console.error("[DocumentPreviewSection] Unexpected preview error:", err);
          setErrorCode("INTERNAL_PREVIEW_ERROR");
          setError("Terjadi kendala saat memuat modul pratinjau dokumen. Silakan muat ulang halaman.");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    fetchPreview();

    return () => {
      isMounted = false;
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }
    };
  }, [documentId, isGoogleDrive, isPdf, isCsv, isOffice, retryTrigger]);

  // Format badge rendering helper
  const renderFormatBadge = () => {
    if (isGoogleDrive) {
      return (
        <Badge variant="info" size="sm" className="gap-1.5 normal-case">
          <svg className="w-3.5 h-3.5 shrink-0" fill="currentColor" viewBox="0 0 24 24">
            <path d="M19.35 10.04C18.67 6.59 15.64 4 12 4 9.11 4 6.6 5.64 5.35 8.04 2.34 8.36 0 10.91 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM19 18H6c-2.21 0-4-1.79-4-4 0-2.05 1.53-3.76 3.56-3.97l1.07-.11.5-.95C8.08 7.14 9.94 6 12 6c2.62 0 4.88 1.86 5.39 4.43l.3 1.5 1.53.11c1.56.1 2.78 1.41 2.78 2.96 0 1.65-1.35 3-3 3z" />
          </svg>
          Google Drive
        </Badge>
      );
    }
    if (isPdf) {
      return (
        <Badge variant="error" size="sm" className="gap-1.5">
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
          </svg>
          PDF
        </Badge>
      );
    }
    if (isCsv) {
      return (
        <Badge variant="success" size="sm" className="gap-1.5">
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 10h18M3 14h18m-9-4v8m-7 4h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
          CSV
        </Badge>
      );
    }
    if (fileExt === "docx") {
      return (
        <Badge variant="info" size="sm" className="gap-1.5">
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          DOCX
        </Badge>
      );
    }
    if (fileExt === "xlsx") {
      return (
        <Badge variant="success" size="sm" className="gap-1.5">
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          XLSX
        </Badge>
      );
    }
    if (fileExt === "pptx") {
      return (
        <Badge variant="warning" size="sm" className="gap-1.5">
          <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
          </svg>
          PPTX
        </Badge>
      );
    }
    return (
      <Badge variant="neutral" size="sm" className="gap-1.5">
        {fileExt ? fileExt.toUpperCase() : "BERKAS"}
      </Badge>
    );
  };

  return (
    <div
      className={cn(
        "bg-white rounded-2xl p-6 sm:p-8 border border-border-default/80 shadow-xs space-y-6",
        className
      )}
      data-testid="document-preview-section"
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-border-default/60">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary-light/60 flex items-center justify-center text-primary-dark">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
              />
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
              />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-heading font-bold text-text-primary tracking-tight">
                Pratinjau Dokumen
              </h2>
              {renderFormatBadge()}
            </div>
            <p className="text-xs text-text-muted mt-0.5">
              {isGoogleDrive
                ? "Pratinjau langsung terhubung ke Google Drive"
                : `${document.file_name || "Berkas"} (${formatFileSize(document.file_size)})`}
            </p>
          </div>
        </div>

        {/* Header Actions */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {isGoogleDrive && (
            <a
              href={document.external_url || gdrivePreviewUrl || "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center font-sans font-semibold rounded-md transition-all duration-150 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 select-none active:scale-[0.99] bg-white border border-border-default text-text-primary hover:bg-[#F8F9FA] hover:border-gray-300 focus-visible:ring-brown shadow-2xs h-8 px-3 text-xs gap-1.5"
            >
              <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
              Buka di Tab Baru
            </a>
          )}

          {isCsv && csvData && !csvData.isEmpty && (
            <div className="inline-flex rounded-md shadow-2xs border border-border-default bg-[#FAFBF9] p-0.5">
              <button
                type="button"
                onClick={() => setCsvViewMode("table")}
                className={cn(
                  "px-2.5 py-1 text-xs font-semibold rounded transition-colors",
                  csvViewMode === "table"
                    ? "bg-white text-text-primary shadow-2xs"
                    : "text-text-muted hover:text-text-primary"
                )}
              >
                Tabel
              </button>
              <button
                type="button"
                onClick={() => setCsvViewMode("raw")}
                className={cn(
                  "px-2.5 py-1 text-xs font-semibold rounded transition-colors",
                  csvViewMode === "raw"
                    ? "bg-white text-text-primary shadow-2xs"
                    : "text-text-muted hover:text-text-primary"
                )}
              >
                Teks Mentah
              </button>
            </div>
          )}

          {!isGoogleDrive && (isPdf || isCsv) && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownload}
              isLoading={isDownloading}
              leftIcon={
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
              }
            >
              Unduh
            </Button>
          )}
        </div>
      </div>

      {/* Download Error Banner (if triggered from header or fallback) */}
      {downloadError && (
        <InlineAlert
          variant="error"
          title="Gagal Mengunduh Dokumen"
          onClose={() => setDownloadError(null)}
        >
          {downloadError}
        </InlineAlert>
      )}

      {/* Main Content Area */}
      <div>
        {/* Loading State */}
        {isLoading && (
          <div
            className="w-full h-[400px] flex flex-col items-center justify-center gap-3 bg-[#FAFBF9] rounded-xl border border-border-default/60"
            data-testid="preview-loading"
          >
            <div className="w-8 h-8 border-3 border-brown/20 border-t-brown rounded-full animate-spin" />
            <p className="text-sm font-medium text-text-secondary">
              Memuat pratinjau dokumen...
            </p>
          </div>
        )}

        {/* Error State */}
        {!isLoading && error && (
          <div
            className="w-full p-8 bg-[#FAFBF9] rounded-xl border border-border-default/80 flex flex-col items-center justify-center text-center space-y-4"
            data-testid="preview-error"
          >
            <div className="w-12 h-12 rounded-full bg-red-100 flex items-center justify-center text-red-600">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <div className="max-w-md space-y-1">
              <h3 className="text-base font-semibold text-text-primary">
                Pratinjau Tidak Dapat Ditampilkan
              </h3>
              <p className="text-sm text-text-secondary">{error}</p>
            </div>

            {/* Error Actions */}
            <div className="flex items-center gap-3 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setError(null);
                  setRetryTrigger((prev) => prev + 1);
                }}
              >
                Coba Lagi
              </Button>
              {!isGoogleDrive && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleDownload}
                  isLoading={isDownloading}
                  leftIcon={
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                  }
                >
                  Unduh Berkas
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Google Drive Preview */}
        {!isLoading && !error && isGoogleDrive && gdrivePreviewUrl && (
          <div className="space-y-3" data-testid="preview-gdrive">
            <div className="w-full h-[600px] rounded-xl overflow-hidden border border-border-default/80 bg-neutral-50 shadow-inner">
              <iframe
                src={gdrivePreviewUrl}
                title={`Pratinjau Google Drive - ${document.title}`}
                className="w-full h-full border-0"
                allow="autoplay"
              />
            </div>
            <div className="flex items-start gap-2 p-3 bg-[#F0F9FF] border border-[#BAE6FD] rounded-lg text-xs text-[#0369A1]">
              <svg className="w-4 h-4 shrink-0 mt-0.5 text-[#0284C7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <div>
                <span>Jika pratinjau tidak tampil atau memerlukan otorisasi, pastikan Anda telah masuk ke akun Google yang memiliki izin akses pada berkas ini, atau klik </span>
                <a
                  href={document.external_url || gdrivePreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline hover:text-[#075985]"
                >
                  Buka di Tab Baru
                </a>
                .
              </div>
            </div>
          </div>
        )}

        {/* PDF Preview */}
        {!isLoading && !error && isPdf && blobUrl && (
          <div className="w-full h-[600px] rounded-xl overflow-hidden border border-border-default/80 bg-neutral-50 shadow-inner" data-testid="preview-pdf">
            <iframe
              src={blobUrl}
              title={`Pratinjau PDF - ${document.title}`}
              className="w-full h-full border-0"
            />
          </div>
        )}

        {/* CSV Preview */}
        {!isLoading && !error && isCsv && csvData && (
          <div className="space-y-3" data-testid="preview-csv">
            {csvData.isEmpty ? (
              <div className="p-8 text-center bg-[#FAFBF9] rounded-xl border border-border-default/80">
                <p className="text-sm text-text-muted">
                  Berkas CSV kosong atau tidak memiliki data.
                </p>
              </div>
            ) : csvViewMode === "table" ? (
              <div className="space-y-2">
                <div className="w-full max-h-[600px] overflow-auto rounded-xl border border-border-default/80 shadow-2xs">
                  <table className="w-full border-collapse text-left text-xs font-sans">
                    <thead className="bg-[#FAFBF9] sticky top-0 z-10 border-b border-border-default">
                      <tr>
                        <th className="px-3 py-2.5 font-bold text-text-muted text-[11px] uppercase tracking-wider w-12 text-center border-r border-border-default/60">
                          #
                        </th>
                        {csvData.headers.map((col, idx) => (
                          <th
                            key={idx}
                            className="px-3 py-2.5 font-bold text-text-primary border-r last:border-r-0 border-border-default/60 whitespace-nowrap"
                          >
                            {col || `Kolom ${idx + 1}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-default/60 bg-white">
                      {csvData.rows.slice(0, 100).map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-primary-light/10 transition-colors">
                          <td className="px-3 py-2 text-center font-mono text-[11px] text-text-muted bg-[#FAFBF9]/50 border-r border-border-default/60 select-none">
                            {rIdx + 1}
                          </td>
                          {row.map((val, cIdx) => (
                            <td
                              key={cIdx}
                              className="px-3 py-2 text-text-secondary border-r last:border-r-0 border-border-default/60 whitespace-nowrap"
                            >
                              {val}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {csvData.rows.length > 100 && (
                  <p className="text-xs text-text-muted text-right">
                    Menampilkan 100 dari {csvData.rows.length} total baris data.
                  </p>
                )}
              </div>
            ) : (
              <pre className="p-4 bg-[#FAFBF9] text-xs font-mono text-text-primary rounded-xl border border-border-default/80 overflow-auto max-h-[600px] whitespace-pre">
                {csvRawText}
              </pre>
            )}
          </div>
        )}

        {/* Office Fallback Card (DOCX, XLSX, PPTX) & Unsupported Formats */}
        {!isLoading && !error && (isOffice || (!isGoogleDrive && !isPdf && !isCsv)) && (
          <div
            className="w-full p-8 sm:p-10 bg-[#FAFBF9] rounded-xl border border-border-default/80 flex flex-col items-center justify-center text-center space-y-5"
            data-testid="preview-fallback-card"
          >
            {/* Format Icon */}
            <div className="w-16 h-16 rounded-2xl bg-white border border-border-default shadow-xs flex items-center justify-center">
              {fileExt === "docx" && (
                <svg className="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              )}
              {fileExt === "xlsx" && (
                <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              )}
              {fileExt === "pptx" && (
                <svg className="w-8 h-8 text-amber-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M7 12l3-3 3 3 4-4M8 21l4-4 4 4M3 4h18M4 4h16v12a1 1 0 01-1 1H5a1 1 0 01-1-1V4z" />
                </svg>
              )}
              {!["docx", "xlsx", "pptx"].includes(fileExt) && (
                <svg className="w-8 h-8 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
              )}
            </div>

            {/* Document Info */}
            <div className="max-w-md space-y-2">
              <div className="inline-flex items-center gap-2">
                <span className="font-semibold text-text-primary text-base">
                  {document.file_name || "Berkas Dokumen"}
                </span>
                <span className="text-xs px-2 py-0.5 rounded bg-neutral-200/70 text-text-secondary font-mono">
                  {formatFileSize(document.file_size)}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                {fileExt === "docx" &&
                  "Pratinjau langsung berkas Microsoft Word (.docx) tidak didukung peramban secara native. Silakan unduh berkas untuk membukanya di Microsoft Word, LibreOffice, atau Google Docs."}
                {fileExt === "xlsx" &&
                  "Pratinjau langsung berkas Microsoft Excel (.xlsx) tidak didukung peramban secara native. Silakan unduh berkas untuk membukanya di Microsoft Excel, LibreOffice Calc, atau Google Sheets."}
                {fileExt === "pptx" &&
                  "Pratinjau langsung presentasi Microsoft PowerPoint (.pptx) tidak didukung peramban secara native. Silakan unduh berkas untuk membukanya di Microsoft PowerPoint atau Google Slides."}
                {!["docx", "xlsx", "pptx"].includes(fileExt) &&
                  "Pratinjau langsung untuk format berkas ini tidak didukung di peramban web. Silakan unduh dokumen untuk membukanya di aplikasi terkait."}
              </p>
            </div>

            {/* Download Button */}
            <div className="pt-2">
              <Button
                variant="primary"
                size="md"
                onClick={handleDownload}
                isLoading={isDownloading}
                leftIcon={
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                }
              >
                Unduh Dokumen ({fileExt ? `.${fileExt}` : "Berkas"})
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

