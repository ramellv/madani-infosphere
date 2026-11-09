"use client";

import React, { useState, useRef } from "react";
import {
  Modal,
  TextField,
  Select,
  Button,
  InlineAlert,
} from "@/components/ui";
import { documentApi, ApiClientError } from "@/lib/api-client";
import type {
  Section,
  Category,
  Tag,
  DocumentItem,
  DocumentUploadResponse,
  DocumentUpdateResponse,
  DocumentUpdatePayload,
} from "@/types";

export interface DocumentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /**
   * The active program section supplied by the parent.
   * Users cannot change the section from within this modal.
   */
  section: Section | { section_id: number; section_name: string };
  /**
   * Master document categories to populate the category dropdown.
   */
  categories: Category[];
  /**
   * Master tags list for tagging documents (optional).
   */
  tags?: Tag[];
  /**
   * When provided, the modal operates in Edit mode for this document.
   * When null or undefined, the modal operates in Upload mode.
   */
  document?: DocumentItem | null;
  /**
   * Invoked upon successful upload or update before the modal closes.
   */
  onSuccess?: (
    result: DocumentUploadResponse | DocumentUpdateResponse
  ) => void;
}

const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".csv", ".xlsx", ".pptx"];
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isValidGoogleDriveUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:") return false;
    const hostname = parsed.hostname.toLowerCase();
    if (hostname !== "docs.google.com" && hostname !== "drive.google.com") return false;
    const pathname = parsed.pathname;
    const isDocs = hostname === "docs.google.com" && /^\/document\/d\/[a-zA-Z0-9_-]+/i.test(pathname);
    const isSheets = hostname === "docs.google.com" && /^\/spreadsheets\/d\/[a-zA-Z0-9_-]+/i.test(pathname);
    const isSlides = hostname === "docs.google.com" && /^\/presentation\/d\/[a-zA-Z0-9_-]+/i.test(pathname);
    const isDrive = hostname === "drive.google.com" && (
      /^\/file\/d\/[a-zA-Z0-9_-]+/i.test(pathname) ||
      (pathname === "/open" && parsed.searchParams.has("id"))
    );
    return isDocs || isSheets || isSlides || isDrive;
  } catch {
    return false;
  }
}

interface DocumentFormInnerProps {
  section: Section | { section_id: number; section_name: string };
  categories: Category[];
  tags: Tag[];
  existingDocument?: DocumentItem | null;
  onClose: () => void;
  onSuccess?: (
    result: DocumentUploadResponse | DocumentUpdateResponse
  ) => void;
  isSubmitting: boolean;
  setIsSubmitting: (val: boolean) => void;
}

function DocumentFormInner({
  section,
  categories,
  tags,
  existingDocument,
  onClose,
  onSuccess,
  isSubmitting,
  setIsSubmitting,
}: DocumentFormInnerProps) {
  const isEditMode = Boolean(existingDocument);

  // Initialize form state directly from props (No cascading setState in effects)
  const [sourceType, setSourceType] = useState<"file" | "google_drive">(
    existingDocument?.source_type || "file"
  );
  const [externalUrl, setExternalUrl] = useState<string>(
    existingDocument?.external_url || ""
  );
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState<string>(existingDocument?.title || "");
  const [description, setDescription] = useState<string>(
    existingDocument?.description || ""
  );
  const [categoryId, setCategoryId] = useState<number | "">(
    existingDocument?.category?.category_id || ""
  );
  const [year, setYear] = useState<number | "">(
    existingDocument?.year || new Date().getFullYear()
  );
  const [referencesLink, setReferencesLink] = useState<string>(
    existingDocument?.references_link || ""
  );
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>(
    existingDocument?.tags?.map((t) => t.tag_id) || []
  );

  // Validation & feedback states
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // File selection validation helper
  const handleSelectFile = (candidateFile: File | null) => {
    if (!candidateFile) {
      setFile(null);
      return;
    }

    const ext = "." + (candidateFile.name.split(".").pop() || "").toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setErrors((prev) => ({
        ...prev,
        file: "Format berkas tidak didukung. Format yang diizinkan: PDF, DOCX, CSV, XLSX, PPTX.",
      }));
      setFile(null);
      return;
    }

    if (candidateFile.size > MAX_FILE_SIZE_BYTES) {
      setErrors((prev) => ({
        ...prev,
        file: `Ukuran berkas (${formatFileSize(candidateFile.size)}) melebihi batas maksimum 25 MB.`,
      }));
      setFile(null);
      return;
    }

    // Valid file selected
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.file;
      return copy;
    });
    setFile(candidateFile);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isSubmitting) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isSubmitting) return;

    const droppedFile = e.dataTransfer.files?.[0];
    if (droppedFile) {
      handleSelectFile(droppedFile);
    }
  };

  const handleTagToggle = (tagId: number) => {
    if (isSubmitting) return;
    setSelectedTagIds((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId]
    );
  };

  // Client-side validation prior to API call
  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    // 1. Source specific validation
    if (sourceType === "file") {
      if (!isEditMode && !file) {
        newErrors.file = "Berkas dokumen wajib dipilih.";
      }
    } else {
      // sourceType === "google_drive"
      const trimmedUrl = externalUrl.trim();
      if (!trimmedUrl) {
        newErrors.external_url = "URL Google Drive wajib diisi.";
      } else if (!isValidGoogleDriveUrl(trimmedUrl)) {
        newErrors.external_url =
          "Tautan harus berupa dokumen Google Docs (/document/d/...), Sheets (/spreadsheets/d/...), atau Slides (/presentation/d/...).";
      }
    }

    // 2. Title
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      newErrors.title = "Judul dokumen wajib diisi.";
    } else if (trimmedTitle.length < 3) {
      newErrors.title = "Judul dokumen minimal 3 karakter.";
    } else if (trimmedTitle.length > 255) {
      newErrors.title = "Judul dokumen maksimal 255 karakter.";
    }

    // 3. Category
    if (typeof categoryId !== "number" || isNaN(categoryId) || categoryId <= 0) {
      newErrors.category_id = "Kategori dokumen wajib dipilih.";
    }

    // 4. Year
    const numYear = Number(year);
    if (!year || isNaN(numYear) || numYear < 1901 || numYear > 2155) {
      newErrors.year = "Tahun terbit harus berupa angka antara 1901 dan 2155.";
    }

    // 5. Description (optional)
    if (description && description.length > 2000) {
      newErrors.description = "Deskripsi maksimal 2000 karakter.";
    }

    // 6. References link (optional)
    if (referencesLink && referencesLink.trim()) {
      const trimmedRef = referencesLink.trim();
      if (trimmedRef.length > 255) {
        newErrors.references_link = "Tautan referensi maksimal 255 karakter.";
      } else {
        try {
          const parsedUrl = new URL(trimmedRef);
          if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
            newErrors.references_link =
              "Tautan harus diawali dengan http:// atau https://.";
          }
        } catch {
          newErrors.references_link =
            "Format tautan referensi tidak valid (contoh: https://contoh.org).";
        }
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setGeneralError(null);

    const isValid = validateForm();
    if (!isValid) return;

    try {
      setIsSubmitting(true);

      if (isEditMode && existingDocument) {
        // Edit Mode: submit PATCH payload
        const payload: DocumentUpdatePayload = {
          title: title.trim(),
          category_id: Number(categoryId),
          year: Number(year),
          description: description.trim() || null,
          references_link: referencesLink.trim() || null,
          tag_ids: selectedTagIds,
        };

        if (existingDocument.source_type === "google_drive") {
          payload.external_url = externalUrl.trim();
        }

        const result = await documentApi.updateDocument(
          existingDocument.document_id,
          payload
        );

        if (onSuccess) {
          onSuccess(result);
        }
        onClose();
      } else {
        // Upload Mode: submit multipart/form-data
        const formData = new FormData();
        formData.append("source_type", sourceType);

        if (sourceType === "file") {
          if (!file) {
            setErrors((prev) => ({ ...prev, file: "Berkas dokumen wajib diunggah." }));
            setIsSubmitting(false);
            return;
          }
          formData.append("file", file);
        } else {
          formData.append("external_url", externalUrl.trim());
        }

        formData.append("title", title.trim());
        formData.append("section_id", String(section.section_id));
        formData.append("category_id", String(categoryId));
        formData.append("year", String(year));

        if (description.trim()) {
          formData.append("description", description.trim());
        }
        if (referencesLink.trim()) {
          formData.append("references_link", referencesLink.trim());
        }
        if (selectedTagIds.length > 0) {
          formData.append("tag_ids", JSON.stringify(selectedTagIds));
        }

        const result = await documentApi.uploadDocument(formData);

        if (onSuccess) {
          onSuccess(result);
        }
        onClose();
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setGeneralError(err.message || "Gagal menyimpan dokumen.");

        // If backend returns field-level error details, attach them to corresponding form fields
        if (Array.isArray(err.details)) {
          const apiFieldErrors: Record<string, string> = {};
          for (const d of err.details) {
            if (
              d &&
              typeof d === "object" &&
              typeof d.field === "string" &&
              typeof d.message === "string"
            ) {
              apiFieldErrors[d.field] = d.message;
            }
          }
          if (Object.keys(apiFieldErrors).length > 0) {
            setErrors((prev) => ({ ...prev, ...apiFieldErrors }));
          }
        }
      } else {
        setGeneralError(
          "Terjadi kesalahan saat memproses data dokumen. Silakan periksa koneksi dan coba lagi."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5 text-left">
      {/* General Error Banner */}
      {generalError && (
        <InlineAlert
          variant="error"
          title="Gagal Menyimpan Dokumen"
          onClose={() => setGeneralError(null)}
        >
          {generalError}
        </InlineAlert>
      )}

      {/* Read-Only Program Section Indicator */}
      <div className="bg-[#F8F9FA] rounded-xl p-3.5 border border-border-default/60 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-[11px] font-semibold text-text-muted uppercase tracking-wider block">
            Program / Section
          </span>
          <p className="text-sm font-bold text-brown truncate mt-0.5">
            {section.section_name}
          </p>
        </div>
        <span className="text-xs text-text-muted bg-white px-2.5 py-1 rounded-md border border-border-default shrink-0">
          Terkunci
        </span>
      </div>

      {/* Source Type Selector (Upload Mode only) */}
      {!isEditMode && (
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-semibold text-text-primary">
            Sumber Dokumen <span className="text-error" aria-hidden="true">*</span>
          </label>
          <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-lg">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setSourceType("file");
                setErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.external_url;
                  return copy;
                });
              }}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-all ${
                sourceType === "file"
                  ? "bg-white text-brown shadow-xs"
                  : "text-text-muted hover:text-text-primary"
              }`}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
              </svg>
              File Lokal (Unggah Berkas)
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setSourceType("google_drive");
                setErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.file;
                  return copy;
                });
              }}
              className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold transition-all ${
                sourceType === "google_drive"
                  ? "bg-white text-brown shadow-xs"
                  : "text-text-muted hover:text-text-primary"
              }`}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
              Google Drive (Docs / Sheets / Slides)
            </button>
          </div>
        </div>
      )}

      {/* Google Drive URL Input (Upload Mode) */}
      {!isEditMode && sourceType === "google_drive" && (
        <TextField
          label="Tautan Google Drive (Docs / Sheets / Slides)"
          type="url"
          required
          placeholder="https://docs.google.com/document/d/... atau https://drive.google.com/file/d/..."
          value={externalUrl}
          onChange={(e) => {
            setExternalUrl(e.target.value);
            if (errors.external_url) {
              setErrors((prev) => {
                const copy = { ...prev };
                delete copy.external_url;
                return copy;
              });
            }
          }}
          disabled={isSubmitting}
          errorMessage={errors.external_url}
          helperText="Mendukung tautan resmi Google Docs (/document/d/...), Google Sheets (/spreadsheets/d/...), atau Google Slides (/presentation/d/...)."
        />
      )}

      {/* File Dropzone (Upload Mode for File) */}
      {!isEditMode && sourceType === "file" && (
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="document-file-input"
            className="text-sm font-semibold text-text-primary flex items-center justify-between"
          >
            <span>
              Berkas Dokumen <span className="text-error" aria-hidden="true">*</span>
            </span>
            <span className="text-xs font-normal text-text-muted">
              Maksimal 25 MB
            </span>
          </label>

          <input
            ref={fileInputRef}
            id="document-file-input"
            type="file"
            accept=".pdf,.docx,.csv,.xlsx,.pptx"
            disabled={isSubmitting}
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files?.[0] || null;
              handleSelectFile(picked);
            }}
          />

          {!file ? (
            <div
              onClick={() => {
                if (!isSubmitting) fileInputRef.current?.click();
              }}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              tabIndex={0}
              role="button"
              aria-label="Pilih atau seret berkas dokumen ke sini"
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all duration-150 flex flex-col items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown ${
                isDragging
                  ? "border-brown bg-[#FDFBF7] scale-[1.01]"
                  : errors.file
                  ? "border-error bg-[#FDF2F2]/50 hover:bg-[#FDF2F2]"
                  : "border-border-default hover:border-brown bg-gray-50/60 hover:bg-[#FDFBF7]"
              }`}
            >
              <div className="w-10 h-10 rounded-full bg-[#EAF3DC] text-[#366B14] flex items-center justify-center">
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
                    d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                  />
                </svg>
              </div>
              <div>
                <p className="text-sm font-semibold text-text-primary">
                  Klik untuk memilih berkas atau seret ke sini
                </p>
                <p className="text-xs text-text-muted mt-0.5">
                  Format: PDF, DOCX, CSV, XLSX, PPTX (maks 25 MB)
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-border-default bg-white p-3.5 flex items-center justify-between gap-3 shadow-2xs">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-[#EAF3DC] text-[#366B14] flex items-center justify-center shrink-0">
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
                  <p className="text-sm font-semibold text-text-primary truncate">
                    {file.name}
                  </p>
                  <p className="text-xs text-text-muted">
                    {formatFileSize(file.size)}
                  </p>
                </div>
              </div>

              <Button
                variant="ghost"
                size="sm"
                disabled={isSubmitting}
                onClick={() => {
                  setFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="text-xs text-text-muted hover:text-error"
              >
                Ganti
              </Button>
            </div>
          )}

          {errors.file && (
            <p className="text-xs text-error font-sans mt-0.5">
              {errors.file}
            </p>
          )}
        </div>
      )}

      {/* Edit Mode Information */}
      {isEditMode && existingDocument?.source_type === "google_drive" && (
        <div className="flex flex-col gap-2">
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 flex items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-text-primary">Sumber Dokumen: Google Drive</p>
                <p className="text-xs text-text-muted mt-0.5 truncate">{existingDocument.external_url}</p>
              </div>
            </div>
            <a
              href={existingDocument.external_url || "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline shrink-0 inline-flex items-center gap-1"
            >
              Buka Tautan ↗
            </a>
          </div>
          <TextField
            label="URL Google Drive"
            type="url"
            required
            value={externalUrl}
            onChange={(e) => {
              setExternalUrl(e.target.value);
              if (errors.external_url) {
                setErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.external_url;
                  return copy;
                });
              }
            }}
            disabled={isSubmitting}
            errorMessage={errors.external_url}
            helperText="Mendukung tautan resmi Google Docs, Google Sheets, atau Google Slides."
          />
        </div>
      )}

      {isEditMode && existingDocument?.source_type !== "google_drive" && (
        <div className="rounded-xl border border-border-default/70 bg-gray-50/70 p-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-gray-200 text-gray-700 flex items-center justify-center shrink-0">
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
              <p className="text-sm font-semibold text-text-primary truncate">
                {existingDocument?.file_name}
              </p>
              <p className="text-xs text-text-muted">
                {existingDocument
                  ? `${formatFileSize(existingDocument.file_size)} • Berkas dokumen lokal terkunci`
                  : "Berkas terkunci"}
              </p>
            </div>
          </div>
          <span className="text-xs text-text-muted bg-white px-2 py-1 rounded border border-border-default/80 shrink-0">
            Tidak dapat diganti
          </span>
        </div>
      )}

      {/* Title Input */}
      <TextField
        label="Judul Dokumen"
        required
        placeholder="Contoh: Rencana Aksi Advokasi Kebijakan Iklim 2026"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        disabled={isSubmitting}
        errorMessage={errors.title}
        helperText="Minimal 3 karakter, maksimal 255 karakter."
      />

      {/* Category & Year (2 Columns on medium screens) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Select
          label="Kategori Dokumen"
          required
          value={categoryId}
          onChange={(e) => {
            const val = e.target.value;
            setCategoryId(val === "" ? "" : Number(val));
          }}
          disabled={isSubmitting}
          errorMessage={errors.category_id}
        >
          <option value="">Pilih Kategori...</option>
          {categories.map((cat) => (
            <option key={cat.category_id} value={cat.category_id}>
              {cat.category_name}
            </option>
          ))}
        </Select>

        <TextField
          label="Tahun Terbit"
          type="number"
          required
          min={1901}
          max={2155}
          placeholder="Contoh: 2026"
          value={year}
          onChange={(e) => {
            const val = e.target.value;
            setYear(val === "" ? "" : Number(val));
          }}
          disabled={isSubmitting}
          errorMessage={errors.year}
          helperText="Tahun penerbitan atau berlakunya dokumen (1901–2155)."
        />
      </div>

      {/* Reference URL (Optional) */}
      <TextField
        label="Tautan Referensi (Opsional)"
        type="url"
        placeholder="https://contoh.org/sumber-dokumen"
        value={referencesLink}
        onChange={(e) => setReferencesLink(e.target.value)}
        disabled={isSubmitting}
        errorMessage={errors.references_link}
        helperText="Tautan rujukan eksternal jika dokumen merujuk ke publikasi online."
      />

      {/* Description Textarea (Optional) */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="doc-form-description"
            className="text-sm font-semibold text-text-primary"
          >
            Deskripsi Singkat (Opsional)
          </label>
          <span className="text-xs text-text-muted">
            {description.length}/2000
          </span>
        </div>
        <textarea
          id="doc-form-description"
          rows={3}
          maxLength={2000}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={isSubmitting}
          placeholder="Jelaskan ringkasan materi, fokus pembahasan, atau instruksi terkait berkas ini..."
          className="w-full px-3.5 py-2.5 text-sm font-sans rounded-md bg-white text-text-primary placeholder:text-text-subtle transition-all duration-150 border border-border-default focus:border-brown focus:ring-2 focus:ring-brown/20 outline-none resize-y min-h-[76px] disabled:bg-gray-100 disabled:cursor-not-allowed"
        />
        {errors.description && (
          <p className="text-xs text-error font-sans mt-0.5">
            {errors.description}
          </p>
        )}
      </div>

      {/* Optional Tags Selection */}
      {tags && tags.length > 0 && (
        <div className="flex flex-col gap-2">
          <label className="text-sm font-semibold text-text-primary">
            Tag Dokumen (Opsional)
          </label>
          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1 border border-border-default/60 rounded-lg bg-gray-50/40">
            {tags.map((tg) => {
              const isSelected = selectedTagIds.includes(tg.tag_id);
              return (
                <button
                  key={tg.tag_id}
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => handleTagToggle(tg.tag_id)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium transition-all select-none ${
                    isSelected
                      ? "bg-[#2E5124] text-white shadow-2xs"
                      : "bg-white text-text-primary border border-border-default hover:bg-[#F2F7E9]"
                  }`}
                >
                  <span>{tg.tag_name}</span>
                  {isSelected && (
                    <span className="text-xs font-bold leading-none">✓</span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-text-muted">
            Klik tag untuk memilih atau membatalkan pilihan.
          </p>
        </div>
      )}

      {/* Modal Action Buttons */}
      <div className="pt-4 mt-2 border-t border-border-default/60 flex items-center justify-end gap-3">
        <Button
          variant="outline"
          size="md"
          type="button"
          disabled={isSubmitting}
          onClick={onClose}
        >
          Batal
        </Button>

        <Button
          variant="primary"
          size="md"
          type="submit"
          isLoading={isSubmitting}
        >
          {isEditMode ? "Simpan Perubahan" : "Unggah Dokumen"}
        </Button>
      </div>
    </form>
  );
}

export function DocumentFormModal({
  isOpen,
  onClose,
  section,
  categories,
  tags = [],
  document: existingDocument,
  onSuccess,
}: DocumentFormModalProps) {
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const isEditMode = Boolean(existingDocument);

  // Key the inner form by document ID or "upload" to reset state cleanly on open/change
  const formKey = existingDocument
    ? `edit-${existingDocument.document_id}`
    : `upload-${section.section_id}`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title={isEditMode ? "Edit Informasi Dokumen" : "Unggah Dokumen Baru"}
      description={
        isEditMode
          ? "Perbarui informasi dokumen. Berkas dokumen dan program tujuan tidak dapat diubah."
          : `Tambahkan berkas dokumen baru ke dalam program ${section.section_name}.`
      }
      maxWidth="xl"
      showCloseButton={!isSubmitting}
    >
      <DocumentFormInner
        key={formKey}
        section={section}
        categories={categories}
        tags={tags}
        existingDocument={existingDocument}
        onClose={onClose}
        onSuccess={onSuccess}
        isSubmitting={isSubmitting}
        setIsSubmitting={setIsSubmitting}
      />
    </Modal>
  );
}
