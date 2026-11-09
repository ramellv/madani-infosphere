"use client";

import React, { useRef, useState } from "react";
import { Badge, Button } from "@/components/ui";
import { AuthenticatedDocumentPhoto } from "./AuthenticatedDocumentPhoto";
import { cn } from "@/lib/utils";
import type { DocumentPhoto } from "@/types";

export interface DocumentPhotoUploaderProps {
  documentId?: number;
  isEdit?: boolean;
  existingPhotos?: DocumentPhoto[];
  isLoadingExisting?: boolean;
  existingLoadError?: string | null;
  onRetryLoadExisting?: () => void;
  markedForDeletionIds?: number[];
  onToggleMarkDelete?: (photoId: number) => void;
  stagedPhotos: File[];
  stagedPreviews: string[];
  onAddStagedPhotos: (newFiles: File[]) => void;
  onRemoveStagedPhoto: (index: number) => void;
  disabled?: boolean;
  maxTotalPhotos?: number;
  maxSizeBytes?: number;
  error?: string | null;
  onClearError?: () => void;
  className?: string;
}

const ALLOWED_PHOTO_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const ALLOWED_PHOTO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
const DEFAULT_MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const DEFAULT_MAX_TOTAL_PHOTOS = 5;

function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * DocumentPhotoUploader
 * Reusable component for managing document photo attachments.
 * Handles existing photos (authenticated load + staged deletion) and new staged photos (Object URL preview).
 * Pre-validates max 5 active photos, max 5 MB per file, and JPEG/PNG/WebP formats (SVG rejected).
 */
export function DocumentPhotoUploader({
  documentId,
  isEdit = false,
  existingPhotos = [],
  isLoadingExisting = false,
  existingLoadError = null,
  onRetryLoadExisting,
  markedForDeletionIds = [],
  onToggleMarkDelete,
  stagedPhotos = [],
  stagedPreviews = [],
  onAddStagedPhotos,
  onRemoveStagedPhoto,
  disabled = false,
  maxTotalPhotos = DEFAULT_MAX_TOTAL_PHOTOS,
  maxSizeBytes = DEFAULT_MAX_SIZE_BYTES,
  error = null,
  onClearError,
  className,
}: DocumentPhotoUploaderProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Active photos calculation:
  // (existing photos minus ones staged for deletion) + new staged photos
  const activeExistingCount = existingPhotos.length - markedForDeletionIds.length;
  const activeTotalCount = activeExistingCount + stagedPhotos.length;
  const remainingSlots = Math.max(0, maxTotalPhotos - activeTotalCount);

  const clearErrors = () => {
    setLocalError(null);
    if (onClearError) {
      onClearError();
    }
  };

  const validateAndAddFiles = (files: FileList | File[]) => {
    if (disabled) return;
    clearErrors();

    const fileArray = Array.from(files);
    if (fileArray.length === 0) return;

    const validFiles: File[] = [];

    for (const file of fileArray) {
      const ext = "." + (file.name.split(".").pop() || "").toLowerCase();

      // Explicitly reject SVG
      if (ext === ".svg" || file.type === "image/svg+xml") {
        setLocalError(
          `Format SVG pada berkas "${file.name}" tidak didukung. Harap pilih gambar JPEG, PNG, atau WebP.`
        );
        return;
      }

      // Check allowed extensions
      if (!ALLOWED_PHOTO_EXTENSIONS.includes(ext)) {
        setLocalError(
          `Format berkas "${file.name}" (${ext}) tidak didukung. Harap gunakan format JPEG, PNG, atau WebP.`
        );
        return;
      }

      // Check allowed MIME types if browser populated it
      if (file.type && !ALLOWED_PHOTO_MIME_TYPES.includes(file.type.toLowerCase())) {
        setLocalError(
          `Tipe file "${file.name}" tidak valid (${file.type}). Harap gunakan format JPEG, PNG, atau WebP.`
        );
        return;
      }

      // Check file size (5 MB)
      if (file.size > maxSizeBytes) {
        setLocalError(
          `Ukuran foto "${file.name}" melebihi batas maksimal 5 MB (${formatFileSize(file.size)}).`
        );
        return;
      }

      validFiles.push(file);
    }

    // Quota validation
    if (validFiles.length > remainingSlots) {
      setLocalError(
        `Jumlah foto melebihi kuota. Anda hanya dapat menambahkan ${remainingSlots} foto lagi (maksimal ${maxTotalPhotos} foto per dokumen).`
      );
      return;
    }

    onAddStagedPhotos(validFiles);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (disabled || remainingSlots <= 0) return;
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (disabled || remainingSlots <= 0) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      validateAndAddFiles(e.dataTransfer.files);
    }
  };

  const displayError = error || localError;

  return (
    <div className={cn("flex flex-col gap-3.5", className)}>
      {/* Header & Quota Info */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
        <div>
          <label className="text-sm font-semibold text-text-primary">
            Foto Lampiran (Dokumentasi Kegiatan / Bukti)
          </label>
          <p className="text-xs text-text-muted mt-0.5">
            Opsional. Maksimal {maxTotalPhotos} foto per dokumen (JPEG, PNG, WebP, maks. 5 MB per foto). Foto lampiran terpisah dari berkas utama.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
          <span
            className={cn(
              "text-xs font-semibold px-2.5 py-1 rounded-full border transition-colors",
              activeTotalCount >= maxTotalPhotos
                ? "bg-amber-100 text-amber-900 border-amber-200"
                : "bg-gray-100 text-gray-700 border-gray-200"
            )}
          >
            Foto Aktif: {activeTotalCount} / {maxTotalPhotos}
          </span>
        </div>
      </div>

      {/* Loading State for Existing Photos in Edit Mode */}
      {isLoadingExisting && (
        <div className="p-4 rounded-xl border border-border-default/60 bg-gray-50 flex items-center justify-center gap-2 text-xs text-text-muted">
          <svg className="w-4 h-4 animate-spin text-[#805534]" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
          <span>Memuat foto lampiran yang tersimpan...</span>
        </div>
      )}

      {/* Error State for Loading Existing Photos */}
      {existingLoadError && (
        <div className="p-3.5 rounded-xl border border-red-200 bg-red-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-red-700">
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 shrink-0 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" strokeWidth="2" />
              <path strokeWidth="2" strokeLinecap="round" d="M12 8v4m0 4h.01" />
            </svg>
            <span>Gagal memuat foto dokumen: {existingLoadError}</span>
          </div>
          {onRetryLoadExisting && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetryLoadExisting}
              className="text-xs shrink-0 self-end sm:self-auto"
            >
              Muat Ulang Foto
            </Button>
          )}
        </div>
      )}

      {/* Inline Validation / Operation Error */}
      {displayError && (
        <div className="p-3 rounded-xl border border-red-200 bg-red-50 flex items-center justify-between text-xs text-red-700 shadow-xs">
          <div className="flex items-center gap-2 min-w-0">
            <svg className="w-4 h-4 shrink-0 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" strokeWidth="2" />
              <path strokeWidth="2" strokeLinecap="round" d="M12 8v4m0 4h.01" />
            </svg>
            <span className="truncate">{displayError}</span>
          </div>
          <button
            type="button"
            onClick={clearErrors}
            className="text-red-500 hover:text-red-700 text-xs font-semibold ml-2 shrink-0 p-1 rounded-sm"
            aria-label="Tutup pesan error"
          >
            ✕
          </button>
        </div>
      )}

      {/* Photo List (Existing + Staged) */}
      {(existingPhotos.length > 0 || stagedPhotos.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* 1. Existing Photos (Edit Mode) */}
          {existingPhotos.map((photo) => {
            const isMarkedDelete = markedForDeletionIds.includes(photo.photo_id);
            return (
              <div
                key={`existing-photo-${photo.photo_id}`}
                className={cn(
                  "flex items-center justify-between p-3 rounded-xl border transition-all gap-2.5",
                  isMarkedDelete
                    ? "bg-red-50/50 border-red-300 opacity-60"
                    : "bg-white border-border-default/80 hover:border-gray-300 shadow-xs"
                )}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 border border-gray-200 bg-gray-100 relative">
                    {documentId ? (
                      <AuthenticatedDocumentPhoto
                        documentId={documentId}
                        photoId={photo.photo_id}
                        alt={photo.file_name}
                        aspectRatio="square"
                        className="w-full h-full"
                        showRetry={false}
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs">
                        Foto
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex flex-col gap-1">
                    <p
                      className={cn(
                        "text-xs font-semibold text-text-primary truncate",
                        isMarkedDelete && "line-through text-red-800"
                      )}
                      title={photo.file_name}
                    >
                      {photo.file_name}
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11px] text-text-muted">
                        {formatFileSize(photo.file_size)}
                      </span>
                      {isMarkedDelete ? (
                        <Badge variant="error" size="sm">
                          Akan Dihapus
                        </Badge>
                      ) : (
                        <Badge variant="neutral" size="sm">
                          Tersimpan
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>

                <div className="shrink-0">
                  {onToggleMarkDelete && (
                    <Button
                      type="button"
                      variant={isMarkedDelete ? "outline" : "ghost"}
                      size="sm"
                      disabled={disabled}
                      onClick={() => onToggleMarkDelete(photo.photo_id)}
                      className={cn(
                        "text-xs",
                        isMarkedDelete
                          ? "text-gray-700 hover:bg-gray-100"
                          : "text-red-600 hover:text-red-700 hover:bg-red-50"
                      )}
                      aria-label={
                        isMarkedDelete
                          ? `Batalkan hapus foto ${photo.file_name}`
                          : `Tandai hapus foto ${photo.file_name}`
                      }
                    >
                      {isMarkedDelete ? "Batal Hapus" : "Hapus"}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}

          {/* 2. Staged Photos (Create or Edit Mode) */}
          {stagedPhotos.map((stagedFile, idx) => (
            <div
              key={`staged-photo-${stagedFile.name}-${idx}`}
              className="flex items-center justify-between p-3 rounded-xl border border-[#DCE8CC] bg-[#F4F8EC] transition-all gap-2.5 shadow-xs"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 border border-green-200 bg-gray-100 relative">
                  {stagedPreviews[idx] ? (
                    <img
                      src={stagedPreviews[idx]}
                      alt={stagedFile.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#366B14] text-xs">
                      Foto
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex flex-col gap-1">
                  <p
                    className="text-xs font-semibold text-text-primary truncate"
                    title={stagedFile.name}
                  >
                    {stagedFile.name}
                  </p>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] text-text-muted">
                      {formatFileSize(stagedFile.size)}
                    </span>
                    <Badge variant="success" size="sm">
                      Foto Baru
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={disabled}
                  onClick={() => onRemoveStagedPhoto(idx)}
                  className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                  aria-label={`Batalkan unggah foto baru ${stagedFile.name}`}
                >
                  Batal
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Dropzone & File Picker */}
      {remainingSlots > 0 ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => {
            if (!disabled) fileInputRef.current?.click();
          }}
          onKeyDown={(e) => {
            if (!disabled && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          tabIndex={disabled ? -1 : 0}
          role="button"
          aria-label="Tarik dan lepas foto lampiran di sini, atau klik untuk memilih file"
          className={cn(
            "border-2 border-dashed rounded-xl p-5 sm:p-6 text-center cursor-pointer transition-colors select-none",
            isDragging
              ? "border-[#366B14] bg-[#EAF3DC]/40"
              : "border-gray-300 hover:border-[#805534]/60 hover:bg-gray-50/60",
            disabled && "opacity-50 cursor-not-allowed",
            displayError && "border-red-300 bg-red-50/20"
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            multiple
            disabled={disabled}
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                validateAndAddFiles(e.target.files);
                e.target.value = "";
              }
            }}
            className="hidden"
          />

          <div className="flex flex-col items-center justify-center gap-1.5">
            <div className="w-10 h-10 rounded-full bg-[#EAF3DC] text-[#366B14] flex items-center justify-center mb-1">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
            </div>
            <p className="text-xs sm:text-sm font-semibold text-text-primary">
              Tarik & lepas foto di sini, atau{" "}
              <span className="text-[#805534] underline underline-offset-2">pilih berkas</span>
            </p>
            <p className="text-[11px] text-text-muted">
              JPEG, PNG, WebP • Maks. 5 MB per foto • Tersisa {remainingSlots} slot
            </p>
          </div>
        </div>
      ) : (
        <div className="p-3.5 rounded-xl border border-dashed border-gray-300 bg-gray-50/80 text-center">
          <p className="text-xs text-text-muted font-medium">
            Batas maksimal {maxTotalPhotos} foto lampiran telah tercapai. Hapus atau batalkan foto di atas untuk menambahkan foto lain.
          </p>
        </div>
      )}
    </div>
  );
}

