"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  TextField,
  Select,
  Button,
  InlineAlert,
  ConfirmDialog,
} from "@/components/ui";
import {
  sectionApi,
  categoryApi,
  tagApi,
  documentApi,
  ApiClientError,
} from "@/lib/api-client";
import { useAuth } from "@/lib/auth";
import type {
  Section,
  Category,
  Tag,
  DocumentItem,
  DocumentUploadResponse,
  DocumentUpdateResponse,
  DocumentUpdatePayload,
  DocumentModule,
} from "@/types";

export interface DocumentFormProps {
  mode: "upload" | "edit";
  /**
   * Target document module: 'program' | 'knowledge_center' | 'sop'.
   * Defaults to 'program'.
   */
  module?: DocumentModule;
  /**
   * For edit mode: the document to edit.
   */
  document?: DocumentItem | null;
  /**
   * For upload mode: the pre-selected section id (from query param or navigation).
   */
  initialSectionId?: number | null;
  /**
   * Invoked on cancel/back.
   */
  onCancel?: () => void;
  /**
   * Invoked on success with the saved response.
   */
  onSuccess?: (
    result: DocumentUploadResponse | DocumentUpdateResponse
  ) => void;
}

const ALLOWED_EXTENSIONS = [".pdf", ".docx", ".csv", ".xlsx", ".pptx"];
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DocumentForm({
  mode,
  module = "program",
  document,
  initialSectionId,
  onCancel,
  onSuccess,
}: DocumentFormProps) {
  const router = useRouter();
  const { user } = useAuth();

  const isEdit = mode === "edit";
  const isStaff = user?.role?.role_id === 2;

  // Master data
  const [sections, setSections] = useState<Section[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [isLoadingMaster, setIsLoadingMaster] = useState(true);
  const [masterError, setMasterError] = useState<string | null>(null);

  const targetModule: DocumentModule = document?.module || module;

  // Form inputs
  const [title, setTitle] = useState(document?.title || "");
  const [description, setDescription] = useState(document?.description || "");
  const [sectionId, setSectionId] = useState<number | "">(() => {
    if (document) return document.section.section_id;
    if (initialSectionId) return initialSectionId;
    if (isStaff && user?.division?.section_id) return user.division.section_id;
    return "";
  });
  const [categoryId, setCategoryId] = useState<number | "">(
    document?.category.category_id ?? ""
  );
  const [year, setYear] = useState<number | "">(
    document?.year ?? new Date().getFullYear()
  );
  const [referencesLink, setReferencesLink] = useState(
    document?.references_link || ""
  );
  const [selectedTagIds, setSelectedTagIds] = useState<number[]>(() => {
    if (document?.tags) {
      return document.tags.map((t) => t.tag_id);
    }
    return [];
  });

  // File state (upload mode)
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Validation & Submission
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Auto-description suggestion state (Module 10)
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [suggestionAlert, setSuggestionAlert] = useState<{
    variant: "success" | "warning" | "info" | "error";
    message: string;
  } | null>(null);
  const [isConfirmOverwriteOpen, setIsConfirmOverwriteOpen] = useState(false);
  const [pendingSummary, setPendingSummary] = useState<string | null>(null);


  // Load master data (sections, categories, tags)
  useEffect(() => {
    let isMounted = true;

    async function loadMaster() {
      try {
        setIsLoadingMaster(true);
        setMasterError(null);

        const targetModule: DocumentModule = document?.module || module;
        const [sectionsData, categoriesData, tagsData] = await Promise.all([
          sectionApi.getSections(targetModule),
          categoryApi.getCategories(),
          tagApi.getTags().catch(() => []),
        ]);

        if (!isMounted) return;

        setSections(sectionsData);
        setCategories(categoriesData);
        setTags(tagsData);

        // Pre-select section if empty
        if (!document) {
          if (initialSectionId && sectionsData.some((s) => s.section_id === initialSectionId)) {
            setSectionId(initialSectionId);
          } else if (isStaff && user?.division?.section_id && sectionsData.some((s) => s.section_id === user.division.section_id)) {
            setSectionId(user.division.section_id);
          } else if (sectionsData.length > 0) {
            setSectionId((prev) => (prev !== "" && sectionsData.some((s) => s.section_id === prev) ? prev : sectionsData[0].section_id));
          }
        }
      } catch (err) {
        if (!isMounted) return;
        setMasterError(
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat master data kategori dan program."
        );
      } finally {
        if (isMounted) {
          setIsLoadingMaster(false);
        }
      }
    }

    loadMaster();

    return () => {
      isMounted = false;
    };
  }, [document, initialSectionId, isStaff, user, module]);

  // File validation
  const validateAndSetFile = (selectedFile: File) => {
    const ext = "." + selectedFile.name.split(".").pop()?.toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setFieldErrors((prev) => ({
        ...prev,
        file: `Format file ${ext} tidak didukung. Harap pilih file PDF, DOCX, XLSX, PPTX, atau CSV.`,
      }));
      setFile(null);
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        file: `Ukuran file melebihi batas maksimal 25 MB (${formatFileSize(selectedFile.size)}).`,
      }));
      setFile(null);
      return;
    }

    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.file;
      return next;
    });
    setFile(selectedFile);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      validateAndSetFile(e.target.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndSetFile(e.dataTransfer.files[0]);
    }
  };

  // Auto-description suggestion handler (Module 10)
  const handleSuggestDescription = async () => {
    // 1. Check if file is selected
    if (!file) {
      setSuggestionAlert({
        variant: "warning",
        message: "Pilih berkas dokumen (PDF, DOCX, atau CSV) terlebih dahulu untuk membuat saran deskripsi otomatis.",
      });
      return;
    }

    // 2. Format validation: only PDF, DOCX, CSV supported for auto-summary
    const ext = "." + (file.name.split(".").pop() || "").toLowerCase();
    const SUPPORTED_SUGGEST_EXTENSIONS = [".pdf", ".docx", ".csv"];
    if (!SUPPORTED_SUGGEST_EXTENSIONS.includes(ext)) {
      setSuggestionAlert({
        variant: "warning",
        message: `Fitur saran deskripsi otomatis saat ini hanya mendukung format PDF, DOCX, dan CSV. Berkas '${ext}' tetap dapat diunggah, silakan isi deskripsi secara manual.`,
      });
      return;
    }

    // 3. Size check (25 MB)
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setSuggestionAlert({
        variant: "warning",
        message: `Ukuran berkas melebihi batas maksimal 25 MB (${formatFileSize(file.size)}). Silakan pilih berkas yang lebih kecil.`,
      });
      return;
    }

    try {
      setIsSuggesting(true);
      setSuggestionAlert(null);

      const res = await documentApi.suggestDescription(file);

      if (res.status === "success" && res.summary && res.summary.trim()) {
        const generatedSummary = res.summary.trim();
        if (description.trim() && description.trim() !== generatedSummary) {
          setPendingSummary(generatedSummary);
          setIsConfirmOverwriteOpen(true);
        } else {
          setDescription(generatedSummary);
          setSuggestionAlert({
            variant: "success",
            message: "Saran deskripsi berhasil dibuat dari isi dokumen. Anda dapat meninjau atau mengedit teks di bawah ini.",
          });
        }
      } else if (res.status === "no_text") {
        setSuggestionAlert({
          variant: "warning",
          message:
            res.message ||
            "Teks pada dokumen tidak dapat diekstrak (misalnya dokumen hasil scan tanpa lapisan teks). Silakan isi deskripsi secara manual.",
        });
      } else if (res.status === "unsupported_format") {
        setSuggestionAlert({
          variant: "warning",
          message:
            res.message ||
            `Format berkas '${ext}' tidak didukung untuk saran otomatis. Silakan isi deskripsi secara manual.`,
        });
      } else {
        setSuggestionAlert({
          variant: "warning",
          message:
            res.message ||
            "Gagal membuat saran deskripsi dari berkas ini. Anda tetap dapat mengisi deskripsi secara manual.",
        });
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 503) {
          setSuggestionAlert({
            variant: "warning",
            message:
              err.message ||
              "Layanan ringkasan otomatis sedang tidak tersedia. Anda tetap dapat mengisi deskripsi secara manual.",
          });
        } else if (err.status === 400) {
          setSuggestionAlert({
            variant: "warning",
            message:
              err.message ||
              "Berkas tidak valid untuk pembuatan saran deskripsi. Silakan isi deskripsi secara manual.",
          });
        } else {
          setSuggestionAlert({
            variant: "warning",
            message:
              err.message ||
              "Terjadi kendala saat meminta saran deskripsi. Anda tetap dapat mengisi deskripsi secara manual.",
          });
        }
      } else {
        setSuggestionAlert({
          variant: "warning",
          message:
            "Terjadi kesalahan saat memproses saran deskripsi. Anda tetap dapat mengisi deskripsi secara manual.",
        });
      }
    } finally {
      setIsSuggesting(false);
    }
  };

  // Tag selection helpers
  const handleAddTag = (tagId: number) => {
    if (!selectedTagIds.includes(tagId)) {
      setSelectedTagIds((prev) => [...prev, tagId]);
    }
  };

  const handleRemoveTag = (tagId: number) => {
    setSelectedTagIds((prev) => prev.filter((id) => id !== tagId));
  };

  const selectedTags = useMemo(() => {
    return tags.filter((t) => selectedTagIds.includes(t.tag_id));
  }, [tags, selectedTagIds]);

  const availableTags = useMemo(() => {
    return tags.filter((t) => !selectedTagIds.includes(t.tag_id));
  }, [tags, selectedTagIds]);

  // Selected section lookup (locked to target program)
  const selectedSection = useMemo(() => {
    return sections.find((s) => s.section_id === sectionId) || null;
  }, [sections, sectionId]);

  // Validate form before submit
  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    if (!isEdit && !file) {
      errors.file = "Berkas dokumen wajib dipilih.";
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      errors.title = "Judul dokumen wajib diisi.";
    } else if (trimmedTitle.length < 3) {
      errors.title = "Judul dokumen minimal terdiri dari 3 karakter.";
    } else if (trimmedTitle.length > 255) {
      errors.title = "Judul dokumen maksimal 255 karakter.";
    }

    if (sectionId === "") {
      errors.section_id = "Section program wajib dipilih.";
    }

    if (categoryId === "") {
      errors.category_id = "Kategori dokumen wajib dipilih.";
    }

    if (year === "" || isNaN(Number(year))) {
      errors.year = "Tahun dokumen wajib diisi.";
    } else {
      const yNum = Number(year);
      if (yNum < 1901 || yNum > 2155) {
        errors.year = "Tahun harus berada dalam rentang 1901 hingga 2155.";
      }
    }

    if (referencesLink.trim()) {
      try {
        const parsed = new URL(referencesLink.trim());
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          errors.references_link = "Tautan harus menggunakan protokol http:// atau https://.";
        }
      } catch {
        errors.references_link = "Format tautan referensi tidak valid.";
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Submit handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    if (!validateForm()) {
      return;
    }

    try {
      setIsSubmitting(true);

      if (isEdit && document) {
        // Edit mode (PATCH /api/documents/:id)
        const payload: DocumentUpdatePayload = {
          title: title.trim(),
          category_id: Number(categoryId),
          year: Number(year),
          description: description.trim() || null,
          references_link: referencesLink.trim() || null,
          tag_ids: selectedTagIds,
        };

        const result = await documentApi.updateDocument(
          document.document_id,
          payload
        );

        const targetModule = document?.module || module;
        const basePath =
          targetModule === "knowledge_center"
            ? "/knowledge-center"
            : targetModule === "sop"
            ? "/sop"
            : "/program";

        if (onSuccess) {
          onSuccess(result);
        } else {
          router.push(`${basePath}/dokumen/${document.document_id}?updated=true`);
        }
      } else {
        // Upload mode (POST /api/documents)
        const formData = new FormData();
        formData.append("file", file!);
        formData.append("title", title.trim());
        formData.append("section_id", String(sectionId));
        formData.append("category_id", String(categoryId));
        formData.append("year", String(year));
        formData.append("module", module);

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
        } else {
          const basePath =
            module === "knowledge_center"
              ? "/knowledge-center"
              : module === "sop"
              ? "/sop"
              : "/program";
          router.push(`${basePath}?section=${sectionId}&uploaded=true`);
        }
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
        if (Array.isArray(err.details)) {
          const detailMap: Record<string, string> = {};
          err.details.forEach((d) => {
            if (d.field) detailMap[d.field] = d.message;
          });
          setFieldErrors((prev) => ({ ...prev, ...detailMap }));
        }
      } else {
        setServerError(
          isEdit
            ? "Gagal memperbarui informasi dokumen. Silakan periksa koneksi Anda."
            : "Gagal mengunggah dokumen. Silakan periksa koneksi Anda."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCancelClick = () => {
    if (onCancel) {
      onCancel();
    } else {
      const targetModule = document?.module || module;
      const basePath =
        targetModule === "knowledge_center"
          ? "/knowledge-center"
          : targetModule === "sop"
          ? "/sop"
          : "/program";

      if (isEdit && document) {
        router.push(`${basePath}/dokumen/${document.document_id}`);
      } else if (sectionId) {
        router.push(`${basePath}?section=${sectionId}`);
      } else {
        router.push(basePath);
      }
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white rounded-2xl p-6 sm:p-8 md:p-10 border border-border-default/80 shadow-xs w-full flex flex-col gap-6"
    >
      {/* Server / Master Data Error Banner */}
      {masterError && (
        <InlineAlert variant="error" title="Gagal Memuat Data">
          {masterError}
        </InlineAlert>
      )}

      {serverError && (
        <InlineAlert
          variant="error"
          title="Terjadi Kesalahan"
          onClose={() => setServerError(null)}
        >
          {serverError}
        </InlineAlert>
      )}

      {/* 1. Berkas Dokumen */}
      {!isEdit ? (
        <div className="flex flex-col gap-2">
          <label className="text-sm font-semibold text-text-primary">
            File Dokumen <span className="text-red-500">*</span>
          </label>

          {file ? (
            /* Selected File Card */
            <div className="flex items-center justify-between p-4 rounded-xl border border-[#DCE8CC] bg-[#F4F8EC] transition-all">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-lg bg-[#EAF3DC] text-[#366B14] flex items-center justify-center shrink-0">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.5L19 7.5V19a2 2 0 01-2 2z" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-text-primary truncate">{file.name}</p>
                  <p className="text-xs text-text-muted">{formatFileSize(file.size)}</p>
                </div>
              </div>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
              >
                Ganti File
              </Button>
            </div>
          ) : (
            /* Dropzone matching Mockup */
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-8 sm:p-10 text-center cursor-pointer transition-colors ${
                isDragging
                  ? "border-[#366B14] bg-[#EAF3DC]/40"
                  : "border-gray-300 hover:border-[#366B14]/70 hover:bg-gray-50/60"
              } ${fieldErrors.file ? "border-red-400 bg-red-50/20" : ""}`}
              tabIndex={0}
              role="button"
              aria-label="Tarik dan lepas file di sini, atau klik untuk memilih"
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx,.xlsx,.pptx,.csv"
                onChange={handleFileChange}
                className="hidden"
              />

              <div className="w-12 h-12 rounded-full bg-[#EAF3DC] text-[#366B14] flex items-center justify-center mx-auto mb-3">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
              </div>

              <p className="text-sm font-semibold text-text-primary">
                Tarik dan lepas file di sini, atau klik untuk memilih
              </p>
              <p className="text-xs text-text-muted mt-1">
                Mendukung PDF, DOCX, XLSX, PPTX, CSV (Maks 25MB)
              </p>
            </div>
          )}

          {fieldErrors.file && (
            <p className="text-xs text-red-600 mt-1 font-medium">{fieldErrors.file}</p>
          )}
        </div>
      ) : (
        /* Edit Mode: Current File Info Banner */
        <div className="flex flex-col gap-1.5 p-4 rounded-xl border border-border-default/80 bg-gray-50/70">
          <label className="text-xs font-semibold text-text-muted uppercase tracking-wider">
            Berkas Dokumen
          </label>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#EAF3DC] text-[#366B14] flex items-center justify-center shrink-0">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.5L19 7.5V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-text-primary truncate">
                  {document?.file_name}
                </p>
                <p className="text-xs text-text-muted">
                  {document ? formatFileSize(document.file_size) : ""}
                </p>
              </div>
            </div>

            <span className="text-xs text-text-muted italic bg-white px-2.5 py-1 rounded-md border border-border-default/60">
              Berkas dokumen dipertahankan
            </span>
          </div>
        </div>
      )}

      {/* 2. Judul Dokumen */}
      <div>
        <TextField
          id="doc-form-title"
          label="Judul Dokumen"
          required
          placeholder="Masukkan judul dokumen yang jelas dan deskriptif"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (fieldErrors.title) {
              setFieldErrors((prev) => {
                const next = { ...prev };
                delete next.title;
                return next;
              });
            }
          }}
          errorMessage={fieldErrors.title}
        />
      </div>

      {/* 3. Deskripsi Singkat */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <label htmlFor="doc-form-description" className="text-sm font-semibold text-text-primary">
            Deskripsi Singkat
          </label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSuggestDescription}
            isLoading={isSuggesting}
            disabled={isSuggesting || isSubmitting}
            className="text-xs h-7 px-2.5 gap-1.5 text-brown border-brown/30 hover:bg-brown/5 hover:border-brown focus-visible:ring-brown cursor-pointer"
            leftIcon={
              <svg className="w-3.5 h-3.5 text-brown" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            }
          >
            Buat Saran Deskripsi
          </Button>
        </div>

        {suggestionAlert && (
          <InlineAlert
            variant={suggestionAlert.variant}
            onClose={() => setSuggestionAlert(null)}
            className="my-1 text-xs py-2 px-3"
          >
            {suggestionAlert.message}
          </InlineAlert>
        )}

        <textarea
          id="doc-form-description"
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Berikan ringkasan singkat mengenai isi dokumen ini..."
          className="w-full rounded-lg border border-border-default/80 bg-white px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted transition-colors focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
        />
        <div className="flex items-center justify-between text-xs text-text-muted">
          <span>Opsi: Anda dapat mengisi manual atau menggunakan saran otomatis dari berkas yang dipilih.</span>
          <span>{description.length}/2000</span>
        </div>
      </div>

      {/* 4. Grid: Section & Kategori & Tahun */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Section / Program */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="doc-form-section"
              className="text-sm font-semibold text-text-primary"
            >
              {targetModule === "knowledge_center"
                ? "Kategori / Bagian"
                : targetModule === "sop"
                ? "Bagian SOP"
                : "Program"}
            </label>
            {initialSectionId && sections.some((s) => s.section_id === initialSectionId) && (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-600 bg-gray-100 border border-gray-200/80 px-2 py-0.5 rounded-md select-none"
                title="Terkunci sesuai section aktif"
              >
                <svg
                  className="w-3 h-3 text-gray-500"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                  />
                </svg>
                Terkunci
              </span>
            )}
          </div>

          {initialSectionId && sections.some((s) => s.section_id === initialSectionId) ? (
            <div
              id="doc-form-section"
              className="w-full min-h-[42px] flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-border-default/80 bg-gray-100/90 text-sm font-medium text-text-primary cursor-not-allowed select-none transition-colors"
              aria-readonly="true"
            >
              <div className="flex items-center gap-2 truncate">
                <span className="w-2 h-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {selectedSection
                    ? selectedSection.section_name
                    : isLoadingMaster
                    ? "Memuat data bagian..."
                    : targetModule === "knowledge_center"
                    ? "Kategori Terpilih"
                    : targetModule === "sop"
                    ? "Bagian Terpilih"
                    : "Program Terpilih"}
                </span>
              </div>
              <svg
                className="w-4 h-4 text-gray-400 shrink-0 ml-2"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                />
              </svg>
            </div>
          ) : (
            <Select
              id="doc-form-section"
              value={sectionId}
              onChange={(e) => {
                const val = e.target.value;
                setSectionId(val === "" ? "" : Number(val));
              }}
              required
            >
              <option value="" disabled>
                {targetModule === "knowledge_center"
                  ? "Pilih Kategori"
                  : targetModule === "sop"
                  ? "Pilih Bagian SOP"
                  : "Pilih Program"}
              </option>
              {sections.map((sec) => (
                <option key={sec.section_id} value={sec.section_id}>
                  {sec.section_name}
                </option>
              ))}
            </Select>
          )}

          <p className="text-xs text-text-muted italic">
            {targetModule === "knowledge_center"
              ? "Dokumen akan otomatis diunggah ke kategori ini."
              : targetModule === "sop"
              ? "Dokumen akan otomatis diunggah ke bagian SOP ini."
              : "Dokumen akan otomatis diunggah ke program ini."}
          </p>

          {fieldErrors.section_id && (
            <p className="text-xs text-red-600 font-medium">{fieldErrors.section_id}</p>
          )}
        </div>

        {/* Kategori Dokumen */}
        <div>
          <Select
            id="doc-form-category"
            label="Kategori Dokumen"
            required
            disabled={isLoadingMaster}
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value === "" ? "" : Number(e.target.value));
              if (fieldErrors.category_id) {
                setFieldErrors((prev) => {
                  const next = { ...prev };
                  delete next.category_id;
                  return next;
                });
              }
            }}
            errorMessage={fieldErrors.category_id}
          >
            <option value="">Pilih Kategori...</option>
            {categories.map((cat) => (
              <option key={cat.category_id} value={cat.category_id}>
                {cat.category_name}
              </option>
            ))}
          </Select>
        </div>

        {/* Tahun Dokumen */}
        <div>
          <TextField
            id="doc-form-year"
            label="Tahun"
            type="number"
            required
            min={1901}
            max={2155}
            value={year}
            onChange={(e) => {
              const val = e.target.value;
              setYear(val === "" ? "" : parseInt(val, 10));
              if (fieldErrors.year) {
                setFieldErrors((prev) => {
                  const next = { ...prev };
                  delete next.year;
                  return next;
                });
              }
            }}
            errorMessage={fieldErrors.year}
          />
        </div>
      </div>

      {/* 5. Pemilihan Tag Dokumen */}
      <div className="flex flex-col gap-2">
        <label htmlFor="doc-form-tag-select" className="text-sm font-semibold text-text-primary">
          Tag Dokumen
        </label>

        {/* Tag Selector Dropdown */}
        <div className="relative">
          <Select
            id="doc-form-tag-select"
            value=""
            disabled={isLoadingMaster || availableTags.length === 0}
            onChange={(e) => {
              const val = e.target.value;
              if (val) {
                handleAddTag(Number(val));
              }
            }}
          >
            <option value="">
              {isLoadingMaster
                ? "Memuat daftar tag..."
                : availableTags.length === 0 && tags.length > 0
                ? "Semua tag yang tersedia telah dipilih"
                : tags.length === 0
                ? "Belum ada master tag di sistem (opsional)"
                : "Pilih tag untuk ditambahkan..."}
            </option>
            {availableTags.map((tag) => (
              <option key={tag.tag_id} value={tag.tag_id}>
                #{tag.tag_name}
              </option>
            ))}
          </Select>
        </div>

        {/* Selected Tags Display */}
        {selectedTags.length > 0 ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {selectedTags.map((t) => (
              <span
                key={t.tag_id}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#EAF3DC] text-[#366B14] border border-[#CDE1B4] shadow-2xs select-none"
              >
                <span>#{t.tag_name}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveTag(t.tag_id)}
                  className="hover:text-red-700 hover:bg-red-100 rounded-full p-0.5 transition-colors focus:outline-none"
                  title={`Hapus tag ${t.tag_name}`}
                  aria-label={`Hapus tag ${t.tag_name}`}
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-text-muted italic">
            Belum ada tag yang dipilih (opsional).
          </p>
        )}
      </div>

      {/* 6. Tautan Referensi Eksternal */}
      <div>
        <TextField
          id="doc-form-references"
          label="Tautan Referensi Eksternal"
          placeholder="https://example.com/tautan-referensi"
          value={referencesLink}
          onChange={(e) => {
            setReferencesLink(e.target.value);
            if (fieldErrors.references_link) {
              setFieldErrors((prev) => {
                const next = { ...prev };
                delete next.references_link;
                return next;
              });
            }
          }}
          errorMessage={fieldErrors.references_link}
        />
      </div>

      {/* 7. Action Buttons */}
      <div className="pt-4 border-t border-border-default/60 flex items-center justify-end gap-3">
        <Button
          type="button"
          variant="outline"
          size="md"
          disabled={isSubmitting}
          onClick={handleCancelClick}
        >
          Batal
        </Button>

        <Button
          type="submit"
          variant="primary"
          size="md"
          disabled={isSubmitting || isLoadingMaster}
          leftIcon={
            isSubmitting ? (
              <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d={
                    isEdit
                      ? "M5 13l4 4L19 7"
                      : "M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
                  }
                />
              </svg>
            )
          }
        >
          {isSubmitting
            ? isEdit
              ? "Menyimpan..."
              : "Mengunggah..."
            : isEdit
            ? "Simpan Perubahan"
            : "Unggah Dokumen"}
        </Button>
      </div>

      {/* 8. Overwrite Confirmation Dialog for Auto-Description */}
      <ConfirmDialog
        isOpen={isConfirmOverwriteOpen}
        onClose={() => {
          setIsConfirmOverwriteOpen(false);
          setPendingSummary(null);
          setSuggestionAlert({
            variant: "info",
            message: "Deskripsi manual Anda dipertahankan.",
          });
        }}
        onConfirm={() => {
          if (pendingSummary) {
            setDescription(pendingSummary);
            setSuggestionAlert({
              variant: "success",
              message:
                "Deskripsi berhasil diganti dengan saran otomatis. Anda dapat meninjau atau mengedit teks tersebut.",
            });
          }
          setIsConfirmOverwriteOpen(false);
          setPendingSummary(null);
        }}
        title="Ganti Deskripsi yang Sudah Ada?"
        description="Kolom deskripsi saat ini sudah terisi. Apakah Anda ingin menggantinya dengan saran deskripsi otomatis dari isi berkas?"
        confirmText="Ganti Deskripsi"
        cancelText="Pertahankan Teks"
        confirmVariant="primary"
      >
        {pendingSummary && (
          <div className="mt-3 p-3 bg-gray-50 rounded-lg border border-border-default/60 text-xs text-text-primary">
            <p className="font-semibold text-text-muted mb-1 uppercase tracking-wider text-[10px]">
              Pratinjau Saran Baru:
            </p>
            <p className="line-clamp-4 leading-relaxed italic text-gray-700">
              &ldquo;{pendingSummary}&rdquo;
            </p>
          </div>
        )}
      </ConfirmDialog>
    </form>
  );
}
