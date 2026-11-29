"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  TextField,
  Select,
  Button,
  InlineAlert,
  ConfirmDialog,
} from "@/components/ui";
import { DocumentPhotoUploader } from "./DocumentPhotoUploader";
import {
  sectionApi,
  categoryApi,
  tagApi,
  documentApi,
  ApiClientError,
} from "@/lib/api-client";
import { useAuth, isAdminEquivalent } from "@/lib/auth";
import { useUnsavedChangesWarning } from "@/lib/hooks";
import type {
  Section,
  Category,
  Tag,
  DocumentItem,
  DocumentUploadResponse,
  DocumentUpdateResponse,
  DocumentUpdatePayload,
  DocumentFileReplacementResponse,
  DocumentModule,
  DocumentPhoto,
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
  const [sourceType, setSourceType] = useState<"file" | "google_drive">(
    document?.source_type || "file"
  );
  const [externalUrl, setExternalUrl] = useState<string>(
    document?.external_url || ""
  );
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

  // In-place replacement file state (Edit mode for Admin/Super Admin)
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [replacementFileError, setReplacementFileError] = useState<string | null>(null);
  const replacementFileInputRef = useRef<HTMLInputElement>(null);
  const canReplaceFile = isEdit && isAdminEquivalent(user) && document?.source_type === "file";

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

  // Multi-Photo Attachment State
  const [existingPhotos, setExistingPhotos] = useState<DocumentPhoto[]>([]);
  const [isLoadingPhotos, setIsLoadingPhotos] = useState<boolean>(false);
  const [photosLoadError, setPhotosLoadError] = useState<string | null>(null);
  const [markedForDeletionPhotoIds, setMarkedForDeletionPhotoIds] = useState<number[]>([]);

  const [stagedPhotos, setStagedPhotos] = useState<File[]>([]);
  const [stagedPhotoPreviews, setStagedPhotoPreviews] = useState<string[]>([]);
  const [photoUploaderError, setPhotoUploaderError] = useState<string | null>(null);

  // Two-step Create & Partial Failure States
  const [createdDocumentId, setCreatedDocumentId] = useState<number | null>(null);
  const [partialSuccessInfo, setPartialSuccessInfo] = useState<{
    documentId: number;
    message: string;
  } | null>(null);
  const [photoEditPartialError, setPhotoEditPartialError] = useState<string | null>(null);
  const mainDocumentResultRef = useRef<DocumentUploadResponse | null>(null);

  // Dirty state tracking (Section 4.A)
  const defaultSectionId = useMemo(() => {
    if (document) return document.section.section_id;
    if (initialSectionId) return initialSectionId;
    if (isStaff && user?.division?.section_id) return user.division.section_id;
    return "";
  }, [document, initialSectionId, isStaff, user?.division?.section_id]);

  const initialTagIds = useMemo(() => {
    if (document?.tags) {
      return document.tags.map((t) => t.tag_id).sort((a, b) => a - b);
    }
    return [];
  }, [document?.tags]);

  const currentTagIds = useMemo(() => {
    return [...selectedTagIds].sort((a, b) => a - b);
  }, [selectedTagIds]);

  const isTagsDirty = useMemo(() => {
    if (initialTagIds.length !== currentTagIds.length) return true;
    return initialTagIds.some((id, idx) => id !== currentTagIds[idx]);
  }, [initialTagIds, currentTagIds]);

  const isFormDirty = useMemo(() => {
    if (isEdit) {
      const initialSourceType = document?.source_type || "file";
      const initialUrl = (document?.external_url || "").trim();
      const initialTitle = (document?.title || "").trim();
      const initialDesc = (document?.description || "").trim();
      const initialSecId = document?.section?.section_id;
      const initialCatId = document?.category?.category_id ?? "";
      const initialYearVal = document?.year ?? new Date().getFullYear();
      const initialRefLink = (document?.references_link || "").trim();

      return (
        sourceType !== initialSourceType ||
        externalUrl.trim() !== initialUrl ||
        title.trim() !== initialTitle ||
        description.trim() !== initialDesc ||
        (sectionId !== "" && Number(sectionId) !== initialSecId) ||
        (categoryId !== "" && Number(categoryId) !== initialCatId) ||
        (year !== "" && Number(year) !== initialYearVal) ||
        referencesLink.trim() !== initialRefLink ||
        isTagsDirty ||
        stagedPhotos.length > 0 ||
        markedForDeletionPhotoIds.length > 0 ||
        replacementFile !== null
      );
    }

    // Upload mode
    return Boolean(
      file !== null ||
      (sourceType === "google_drive" && externalUrl.trim()) ||
      sourceType !== "file" ||
      title.trim() ||
      description.trim() ||
      (sectionId !== "" && sectionId !== defaultSectionId) ||
      categoryId !== "" ||
      (year !== "" && Number(year) !== new Date().getFullYear()) ||
      referencesLink.trim() ||
      selectedTagIds.length > 0 ||
      stagedPhotos.length > 0
    );
  }, [
    isEdit,
    document,
    sourceType,
    externalUrl,
    title,
    description,
    sectionId,
    defaultSectionId,
    categoryId,
    year,
    referencesLink,
    isTagsDirty,
    file,
    replacementFile,
    selectedTagIds.length,
    stagedPhotos.length,
    markedForDeletionPhotoIds.length,
  ]);

  const {
    triggerConfirm,
    bypassNavigation,
    confirmDialog,
  } = useUnsavedChangesWarning({
    isDirty: isFormDirty,
    isSubmitting,
  });

  // Staged previews ref for leak-free Object URL cleanup on unmount
  const stagedPreviewsRef = useRef<string[]>([]);
  stagedPreviewsRef.current = stagedPhotoPreviews;

  useEffect(() => {
    return () => {
      stagedPreviewsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  // Load existing photos in Edit mode
  const loadExistingPhotos = useCallback(async () => {
    if (!isEdit || !document?.document_id) return;
    try {
      setIsLoadingPhotos(true);
      setPhotosLoadError(null);
      const photos = await documentApi.getDocumentPhotos(document.document_id);
      setExistingPhotos(photos);
    } catch (err) {
      setPhotosLoadError(
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
          ? err.message
          : "Gagal memuat foto lampiran yang tersimpan."
      );
    } finally {
      setIsLoadingPhotos(false);
    }
  }, [isEdit, document?.document_id]);

  useEffect(() => {
    if (isEdit && document?.document_id) {
      loadExistingPhotos();
    }
  }, [isEdit, document?.document_id, loadExistingPhotos]);

  // Handlers for staged photos
  const handleAddStagedPhotos = (newFiles: File[]) => {
    setPhotoUploaderError(null);
    const newPreviews = newFiles.map((f) => URL.createObjectURL(f));
    setStagedPhotos((prev) => [...prev, ...newFiles]);
    setStagedPhotoPreviews((prev) => [...prev, ...newPreviews]);
  };

  const handleRemoveStagedPhoto = (index: number) => {
    setPhotoUploaderError(null);
    if (stagedPhotoPreviews[index]) {
      URL.revokeObjectURL(stagedPhotoPreviews[index]);
    }
    setStagedPhotos((prev) => prev.filter((_, i) => i !== index));
    setStagedPhotoPreviews((prev) => prev.filter((_, i) => i !== index));
  };

  const handleToggleMarkDelete = (photoId: number) => {
    setPhotoUploaderError(null);
    setMarkedForDeletionPhotoIds((prev) =>
      prev.includes(photoId)
        ? prev.filter((id) => id !== photoId)
        : [...prev, photoId]
    );
  };

  // Create Mode: Retry uploading photos using already obtained documentId
  const handleRetryUploadPhotosOnly = async () => {
    if (!createdDocumentId || stagedPhotos.length === 0) return;
    try {
      setIsSubmitting(true);
      setPhotoUploaderError(null);
      await documentApi.uploadDocumentPhotos(createdDocumentId, stagedPhotos);
      stagedPhotoPreviews.forEach((url) => URL.revokeObjectURL(url));
      setStagedPhotos([]);
      setStagedPhotoPreviews([]);
      const targetDocId = createdDocumentId;
      setCreatedDocumentId(null);
      setPartialSuccessInfo(null);

      const targetModule = module;
      const basePath =
        targetModule === "knowledge_center"
          ? "/knowledge-center"
          : targetModule === "sop"
          ? "/sop"
          : "/program";

      bypassNavigation();
      if (onSuccess && mainDocumentResultRef.current) {
        onSuccess(mainDocumentResultRef.current);
      } else {
        router.push(`${basePath}/dokumen/${targetDocId}?uploaded=true`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal mengunggah foto lampiran.";
      setPartialSuccessInfo((prev) =>
        prev
          ? { ...prev, message: msg }
          : { documentId: createdDocumentId, message: msg }
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  // Create Mode: Continue to document detail without photos
  const handleContinueToDetailWithoutPhotos = () => {
    if (!createdDocumentId) return;
    const targetDocId = createdDocumentId;
    stagedPhotoPreviews.forEach((url) => URL.revokeObjectURL(url));
    setStagedPhotos([]);
    setStagedPhotoPreviews([]);
    setCreatedDocumentId(null);
    setPartialSuccessInfo(null);

    const targetModule = module;
    const basePath =
      targetModule === "knowledge_center"
        ? "/knowledge-center"
        : targetModule === "sop"
        ? "/sop"
        : "/program";

    bypassNavigation();
    if (onSuccess && mainDocumentResultRef.current) {
      onSuccess(mainDocumentResultRef.current);
    } else {
      router.push(`${basePath}/dokumen/${targetDocId}?uploaded=true`);
    }
  };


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

  // In-place replacement file handlers (Edit mode)
  const validateAndSetReplacementFile = (selectedFile: File) => {
    const ext = "." + selectedFile.name.split(".").pop()?.toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setReplacementFileError(
        `Format file ${ext} tidak didukung. Harap pilih file PDF, DOCX, XLSX, PPTX, atau CSV.`
      );
      setReplacementFile(null);
      if (replacementFileInputRef.current) {
        replacementFileInputRef.current.value = "";
      }
      return;
    }

    if (selectedFile.size > MAX_FILE_SIZE_BYTES) {
      setReplacementFileError(
        `Ukuran file melebihi batas maksimal 25 MB (${formatFileSize(selectedFile.size)}).`
      );
      setReplacementFile(null);
      if (replacementFileInputRef.current) {
        replacementFileInputRef.current.value = "";
      }
      return;
    }

    setReplacementFileError(null);
    setReplacementFile(selectedFile);
  };

  const handleReplacementFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      validateAndSetReplacementFile(e.target.files[0]);
    }
  };

  const handleCancelReplacementFile = () => {
    setReplacementFile(null);
    setReplacementFileError(null);
    if (replacementFileInputRef.current) {
      replacementFileInputRef.current.value = "";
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

    if (sourceType === "file") {
      if (!isEdit && !file) {
        errors.file = "Berkas dokumen wajib dipilih.";
      }
    } else {
      const trimmedUrl = externalUrl.trim();
      if (!trimmedUrl) {
        errors.external_url = "URL Google Drive wajib diisi.";
      } else if (!isValidGoogleDriveUrl(trimmedUrl)) {
        errors.external_url =
          "Tautan harus berupa dokumen Google Docs (/document/d/...), Sheets (/spreadsheets/d/...), atau Slides (/presentation/d/...).";
      }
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

    if (replacementFileError) {
      return false;
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Submit handler
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setPhotoEditPartialError(null);

    // If we already have a createdDocumentId from a previous partial success,
    // submitting the form re-attempts uploading the staged photos without recreating the document
    if (!isEdit && createdDocumentId && stagedPhotos.length > 0) {
      await handleRetryUploadPhotosOnly();
      return;
    }

    if (!validateForm()) {
      return;
    }

    try {
      setIsSubmitting(true);

      if (isEdit && document) {
        // --- EDIT MODE ---
        // 0. Physical file replacement (Admin / Super Admin only)
        let replacementResult: DocumentFileReplacementResponse | null = null;
        if (canReplaceFile && replacementFile) {
          try {
            replacementResult = await documentApi.replaceDocumentFile(
              document.document_id,
              replacementFile
            );
          } catch (fileErr) {
            const fileErrMsg =
              fileErr instanceof Error
                ? fileErr.message
                : "Gagal mengganti berkas dokumen fisik.";
            setServerError(fileErrMsg);
            setIsSubmitting(false);
            return;
          }
        }

        // 1. Update metadata
        const payload: DocumentUpdatePayload = {
          title: title.trim(),
          category_id: Number(categoryId),
          year: Number(year),
          description: description.trim() || null,
          references_link: referencesLink.trim() || null,
          tag_ids: selectedTagIds,
        };

        if (document.source_type === "google_drive") {
          payload.external_url = externalUrl.trim();
        }

        const result = await documentApi.updateDocument(
          document.document_id,
          payload
        );

        // 2. Sequential DELETE for marked photos
        const failedDeleteIds: number[] = [];
        const successfulDeleteIds: number[] = [];
        let deleteErrorMessage: string | null = null;

        for (const photoId of markedForDeletionPhotoIds) {
          try {
            await documentApi.deleteDocumentPhoto(document.document_id, photoId);
            successfulDeleteIds.push(photoId);
          } catch (delErr) {
            failedDeleteIds.push(photoId);
            deleteErrorMessage =
              delErr instanceof Error ? delErr.message : "Gagal menghapus sebagian foto lampiran.";
          }
        }

        // Update state with confirmed deletions
        if (successfulDeleteIds.length > 0) {
          setExistingPhotos((prev) =>
            prev.filter((p) => !successfulDeleteIds.includes(p.photo_id))
          );
          setMarkedForDeletionPhotoIds(failedDeleteIds);
        }

        // 3. Upload staged photos (if any)
        let uploadErrorMessage: string | null = null;
        if (stagedPhotos.length > 0) {
          try {
            const newUploadedPhotos = await documentApi.uploadDocumentPhotos(
              document.document_id,
              stagedPhotos
            );
            // Clear staged photos
            stagedPhotoPreviews.forEach((url) => URL.revokeObjectURL(url));
            setStagedPhotos([]);
            setStagedPhotoPreviews([]);
            setExistingPhotos((prev) => [...prev, ...newUploadedPhotos]);
          } catch (upErr) {
            uploadErrorMessage =
              upErr instanceof Error ? upErr.message : "Gagal mengunggah foto baru.";
            // Ambiguous network response / failure reconciliation:
            // Fetch fresh photos from server to sync true state
            try {
              const freshPhotos = await documentApi.getDocumentPhotos(document.document_id);
              setExistingPhotos(freshPhotos);
            } catch {
              // keep current
            }
          }
        }

        // 4. Completion check
        if (failedDeleteIds.length === 0 && !uploadErrorMessage) {
          // All operations succeeded!
          bypassNavigation();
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
          // Partial failure in Edit mode: DO NOT REDIRECT!
          const errDetails: string[] = [];
          if (failedDeleteIds.length > 0) {
            errDetails.push(
              `Gagal menghapus ${failedDeleteIds.length} foto (${deleteErrorMessage || "kendala server"}).`
            );
          }
          if (uploadErrorMessage) {
            errDetails.push(`Gagal mengunggah foto baru (${uploadErrorMessage}).`);
          }
          setPhotoEditPartialError(
            `Perubahan informasi dokumen berhasil disimpan, namun terdapat kendala pada foto lampiran: ${errDetails.join(
              " "
            )} Silakan periksa daftar foto dan coba simpan kembali.`
          );
        }
      } else {
        // --- UPLOAD / CREATE MODE ---
        let targetDocId = createdDocumentId;
        let uploadRes: DocumentUploadResponse | null = mainDocumentResultRef.current;

        // Step 1: Create main document if not already created
        if (!targetDocId) {
          const formData = new FormData();
          formData.append("source_type", sourceType);

          if (sourceType === "file") {
            formData.append("file", file!);
          } else {
            formData.append("external_url", externalUrl.trim());
          }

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

          uploadRes = await documentApi.uploadDocument(formData);
          targetDocId = uploadRes.document_id;
          setCreatedDocumentId(uploadRes.document_id);
          mainDocumentResultRef.current = uploadRes;
        }

        // Step 2: Upload staged photos if any
        if (stagedPhotos.length > 0 && targetDocId) {
          try {
            await documentApi.uploadDocumentPhotos(targetDocId, stagedPhotos);
            stagedPhotoPreviews.forEach((url) => URL.revokeObjectURL(url));
            setStagedPhotos([]);
            setStagedPhotoPreviews([]);
            setCreatedDocumentId(null);
            setPartialSuccessInfo(null);
          } catch (photoErr) {
            // Main document succeeded, but photo upload failed!
            const photoErrMsg =
              photoErr instanceof Error ? photoErr.message : "Gagal mengunggah foto lampiran.";
            setPartialSuccessInfo({
              documentId: targetDocId,
              message: photoErrMsg,
            });
            return; // STOP! Keep form open with retry / continue buttons
          }
        }

        // Step 3: Success navigation
        bypassNavigation();
        if (onSuccess && uploadRes) {
          onSuccess(uploadRes);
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
    triggerConfirm(() => {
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
    });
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

      {/* Partial Success in Create Mode Banner */}
      {partialSuccessInfo && (
        <div className="p-5 rounded-2xl bg-amber-50 border border-amber-300 flex flex-col gap-3 shadow-xs">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-full bg-amber-200 text-amber-800 flex items-center justify-center shrink-0">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-amber-900">
                Dokumen Berhasil Dibuat, Foto Belum Berhasil Diunggah
              </h4>
              <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                Dokumen utama Anda telah berhasil tersimpan dengan ID{" "}
                <span className="font-semibold">#{partialSuccessInfo.documentId}</span>. Namun, terjadi
                kendala saat mengunggah foto lampiran:{" "}
                <span className="font-medium">{partialSuccessInfo.message}</span>. Anda dapat mencoba
                mengunggah foto kembali atau melanjutkan ke dokumen tanpa foto.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 self-end pt-1 flex-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={handleContinueToDetailWithoutPhotos}
            >
              Lanjutkan ke Dokumen
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={isSubmitting}
              onClick={handleRetryUploadPhotosOnly}
            >
              {isSubmitting ? "Mengunggah Foto..." : "Coba Unggah Foto Lagi"}
            </Button>
          </div>
        </div>
      )}

      {/* Partial Failure in Edit Mode Banner */}
      {photoEditPartialError && (
        <InlineAlert
          variant="warning"
          title="Perhatian: Kendala Foto Lampiran"
          onClose={() => setPhotoEditPartialError(null)}
        >
          {photoEditPartialError}
        </InlineAlert>
      )}

      {/* 1. Sumber Dokumen & Input Berkas */}
      {!isEdit ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-semibold text-text-primary">
              Sumber Dokumen <span className="text-red-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-gray-100 rounded-xl">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  setSourceType("file");
                  setFieldErrors((prev) => {
                    const copy = { ...prev };
                    delete copy.external_url;
                    return copy;
                  });
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-semibold transition-all ${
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
                  setFieldErrors((prev) => {
                    const copy = { ...prev };
                    delete copy.file;
                    return copy;
                  });
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-semibold transition-all ${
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

          {sourceType === "google_drive" ? (
            <div>
              <TextField
                id="doc-form-external-url"
                label="URL Google Drive (Docs / Sheets / Slides)"
                required
                placeholder="https://docs.google.com/document/d/... atau https://drive.google.com/file/d/..."
                value={externalUrl}
                onChange={(e) => {
                  setExternalUrl(e.target.value);
                  if (fieldErrors.external_url) {
                    setFieldErrors((prev) => {
                      const copy = { ...prev };
                      delete copy.external_url;
                      return copy;
                    });
                  }
                }}
                errorMessage={fieldErrors.external_url}
                helperText="Mendukung tautan resmi Google Docs (/document/d/...), Google Sheets (/spreadsheets/d/...), atau Google Slides (/presentation/d/...)."
              />
            </div>
          ) : (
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
          )}
        </div>
      ) : (
        /* Edit Mode: Current File or Google Drive Info Banner */
        document?.source_type === "google_drive" ? (
          <div className="flex flex-col gap-3 p-4 rounded-xl border border-blue-200 bg-blue-50/50">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-text-primary truncate">
                    Dokumen Google Drive
                  </p>
                  <p className="text-xs text-text-muted truncate">
                    {document.external_url}
                  </p>
                </div>
              </div>

              <a
                href={document.external_url || "#"}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-blue-700 hover:text-blue-900 underline shrink-0 inline-flex items-center gap-1"
              >
                Buka Tautan ↗
              </a>
            </div>

            <TextField
              id="doc-form-edit-external-url"
              label="Perbarui URL Google Drive"
              type="url"
              required
              value={externalUrl}
              onChange={(e) => {
                setExternalUrl(e.target.value);
                if (fieldErrors.external_url) {
                  setFieldErrors((prev) => {
                    const copy = { ...prev };
                    delete copy.external_url;
                    return copy;
                  });
                }
              }}
              errorMessage={fieldErrors.external_url}
              helperText="Mendukung tautan resmi Google Docs, Google Sheets, atau Google Slides."
            />
          </div>
        ) : canReplaceFile ? (
          <div className="flex flex-col gap-3 p-4 sm:p-5 rounded-xl border border-border-default/80 bg-gray-50/70">
            <input
              type="file"
              ref={replacementFileInputRef}
              onChange={handleReplacementFileChange}
              accept={ALLOWED_EXTENSIONS.join(",")}
              className="hidden"
            />
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                Berkas Dokumen Fisik
              </label>
              <span className="text-xs text-text-secondary bg-white px-2.5 py-1 rounded-md border border-border-default/60 font-medium">
                In-Place Replacement
              </span>
            </div>

            {/* Current File Information */}
            <div className="flex items-center justify-between gap-3 bg-white p-3 rounded-lg border border-border-default/60">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-gray-100 text-text-secondary flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.5L19 7.5V19a2 2 0 01-2 2z" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-gray-100 text-text-secondary px-1.5 py-0.5 rounded">
                      Saat Ini
                    </span>
                    <p className="text-sm font-semibold text-text-primary truncate">
                      {document?.file_name}
                    </p>
                  </div>
                  <p className="text-xs text-text-muted mt-0.5">
                    {document ? `${formatFileSize(document.file_size)} • Tersimpan di server` : ""}
                  </p>
                </div>
              </div>

              {!replacementFile && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => replacementFileInputRef.current?.click()}
                  className="shrink-0"
                >
                  <svg className="w-3.5 h-3.5 mr-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                  Ganti Berkas
                </Button>
              )}
            </div>

            {/* Selected Replacement File Preview */}
            {replacementFile && (
              <div className="flex flex-col gap-2 p-3 rounded-lg border border-[#B3D692] bg-[#F4F9EC]">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#EAF3DC] text-[#366B14] flex items-center justify-center shrink-0">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider bg-[#366B14] text-white px-1.5 py-0.5 rounded">
                          Berkas Pengganti
                        </span>
                        <p className="text-sm font-semibold text-text-primary truncate">
                          {replacementFile.name}
                        </p>
                      </div>
                      <p className="text-xs text-[#366B14] font-medium mt-0.5">
                        {formatFileSize(replacementFile.size)} • Siap diunggah menggantikan berkas lama
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => replacementFileInputRef.current?.click()}
                      className="text-xs text-text-secondary hover:text-text-primary"
                    >
                      Pilih Lain
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      onClick={handleCancelReplacementFile}
                      className="text-xs"
                    >
                      Batal
                    </Button>
                  </div>
                </div>

                <p className="text-[11px] text-text-muted mt-1 leading-relaxed">
                  Catatan: ID dokumen ({document?.document_id}), relasi foto, dan riwayat aktivitas tetap dipertahankan. Indeks pencarian (TF-IDF) akan diperbarui otomatis setelah Anda menyimpan.
                </p>
              </div>
            )}

            {replacementFileError && (
              <p className="text-xs text-error font-medium">{replacementFileError}</p>
            )}
          </div>
        ) : (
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
                    {document ? `${formatFileSize(document.file_size)} • Berkas lokal` : ""}
                  </p>
                </div>
              </div>

              <span className="text-xs text-text-muted italic bg-white px-2.5 py-1 rounded-md border border-border-default/60">
                Berkas dokumen dipertahankan
              </span>
            </div>
          </div>
        )
      )}

      {/* 1.5. Foto Lampiran (Multi-Photo Attachment) */}
      <div className="pt-2 border-t border-border-default/60">
        <DocumentPhotoUploader
          documentId={document?.document_id}
          isEdit={isEdit}
          existingPhotos={existingPhotos}
          isLoadingExisting={isLoadingPhotos}
          existingLoadError={photosLoadError}
          onRetryLoadExisting={loadExistingPhotos}
          markedForDeletionIds={markedForDeletionPhotoIds}
          onToggleMarkDelete={handleToggleMarkDelete}
          stagedPhotos={stagedPhotos}
          stagedPreviews={stagedPhotoPreviews}
          onAddStagedPhotos={handleAddStagedPhotos}
          onRemoveStagedPhoto={handleRemoveStagedPhoto}
          disabled={isSubmitting}
          error={photoUploaderError}
          onClearError={() => setPhotoUploaderError(null)}
        />
      </div>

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
            {(isEdit || document || initialSectionId) && (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-600 bg-gray-100 border border-gray-200/80 px-2 py-0.5 rounded-md select-none"
                title={isEdit ? "Bagian dokumen bersifat tetap" : "Terkunci sesuai bagian aktif"}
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

          {(isEdit || document || initialSectionId) ? (
            <div
              id="doc-form-section"
              className="w-full min-h-[42px] flex items-center justify-between px-3.5 py-2.5 rounded-lg border border-border-default/80 bg-gray-100/90 text-sm font-medium text-text-primary cursor-not-allowed select-none transition-colors"
              aria-readonly="true"
            >
              <div className="flex items-center gap-2 truncate">
                <span className="w-2 h-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {document?.section?.section_name ||
                    selectedSection?.section_name ||
                    (initialSectionId
                      ? sections.find((s) => s.section_id === initialSectionId)?.section_name
                      : null) ||
                    (isLoadingMaster
                      ? "Memuat data bagian..."
                      : targetModule === "knowledge_center"
                      ? "Kategori Terpilih"
                      : targetModule === "sop"
                      ? "Bagian Terpilih"
                      : "Program Terpilih")}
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
            {isEdit
              ? "Bagian dokumen bersifat tetap dan tidak dapat dipindahkan setelah dibuat."
              : targetModule === "knowledge_center"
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
              : partialSuccessInfo
              ? "Mengunggah Foto..."
              : "Mengunggah..."
            : isEdit
            ? "Simpan Perubahan"
            : partialSuccessInfo
            ? "Coba Unggah Foto Lagi"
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

      {/* Unsaved Form Warning Confirmation Dialog */}
      {confirmDialog}
    </form>
  );
}
