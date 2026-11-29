"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import Image from "next/image";
import { Modal, Button, InlineAlert } from "@/components/ui";
import { AuthenticatedPhoto } from "./AuthenticatedPhoto";
import { weeklyMeetingApi, ApiClientError } from "@/lib/api-client";
import { useUnsavedChangesWarning } from "@/lib/hooks";
import type { WeeklyMeetingItem, MeetingPhoto } from "@/types";

export interface WeeklyMeetingFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (meetingId: number) => void;
  mode: "create" | "edit";
  initialData?: WeeklyMeetingItem | null;
}

const MAX_PHOTOS = 5;
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const ALLOWED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const ALLOWED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MiB
const ALLOWED_DOCUMENT_EXTENSIONS = [".pdf", ".docx"];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

interface NewFileItem {
  file: File;
  previewUrl: string;
}

function WeeklyMeetingFormContent({
  isOpen,
  onClose,
  onSuccess,
  mode,
  initialData,
}: WeeklyMeetingFormModalProps) {
  const [meetingDate, setMeetingDate] = useState<string>(() =>
    mode === "edit" && initialData?.meeting_date ? initialData.meeting_date : getTodayDateString()
  );
  const [agenda, setAgenda] = useState<string>(() =>
    mode === "edit" && initialData?.agenda ? initialData.agenda : ""
  );
  const [summary, setSummary] = useState<string>(() =>
    mode === "edit" && initialData?.summary ? initialData.summary : ""
  );

  // Existing photos for edit mode
  const [existingPhotos] = useState<MeetingPhoto[]>(() =>
    mode === "edit" && initialData?.photos ? initialData.photos : []
  );
  const [deletePhotoIds, setDeletePhotoIds] = useState<number[]>([]);

  // New photo files
  const [newFiles, setNewFiles] = useState<NewFileItem[]>([]);

  // Validation & Submission states
  const [fieldErrors, setFieldErrors] = useState<{
    meetingDate?: string;
    agenda?: string;
    summary?: string;
    photos?: string;
    document?: string;
  }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [createdMeetingId, setCreatedMeetingId] = useState<number | null>(null);

  // Document attachment state (for create & edit mode)
  const existingDocument = mode === "edit" && initialData?.document ? initialData.document : null;
  const [deleteDocumentMarked, setDeleteDocumentMarked] = useState<boolean>(false);
  const [selectedDocument, setSelectedDocument] = useState<File | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);

  // Clean up Object URLs for new files to prevent memory leaks
  useEffect(() => {
    return () => {
      newFiles.forEach((item) => {
        try {
          URL.revokeObjectURL(item.previewUrl);
        } catch {
          // ignore
        }
      });
    };
  }, [newFiles]);

  // Active existing photos count (those not marked for deletion)
  const activeExistingCount = existingPhotos.filter(
    (p) => !deletePhotoIds.includes(p.photo_id)
  ).length;

  const totalPhotosCount = activeExistingCount + newFiles.length;

  // Handle file selection
  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    setFieldErrors((prev) => ({ ...prev, photos: undefined }));
    const filesArray = Array.from(files);
    const addedItems: NewFileItem[] = [];
    let errorMessage: string | null = null;

    for (const file of filesArray) {
      // 1. Check max photos quota
      if (activeExistingCount + newFiles.length + addedItems.length >= MAX_PHOTOS) {
        errorMessage = `Maksimal total ${MAX_PHOTOS} foto per rapat. Beberapa foto tidak ditambahkan.`;
        break;
      }

      // 2. Check file extension
      const ext = "." + file.name.split(".").pop()?.toLowerCase();
      if (!ALLOWED_EXTENSIONS.includes(ext)) {
        errorMessage = `Berkas "${file.name}" memiliki format tidak didukung. Gunakan JPG, PNG, atau WebP.`;
        continue;
      }

      // 3. Check MIME type
      if (!ALLOWED_MIME_TYPES.includes(file.type.toLowerCase())) {
        errorMessage = `Berkas "${file.name}" bukan berkas gambar yang valid.`;
        continue;
      }

      // 4. Check file size (5 MB)
      if (file.size > MAX_FILE_SIZE) {
        errorMessage = `Ukuran berkas "${file.name}" (${formatFileSize(file.size)}) melebihi batas 5 MB.`;
        continue;
      }

      const previewUrl = URL.createObjectURL(file);
      addedItems.push({ file, previewUrl });
    }

    if (addedItems.length > 0) {
      setNewFiles((prev) => [...prev, ...addedItems]);
    }

    if (errorMessage) {
      setFieldErrors((prev) => ({ ...prev, photos: errorMessage }));
    }

    // Reset input so re-selecting same file works
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleRemoveNewFile = (index: number) => {
    setNewFiles((prev) => {
      const removed = prev[index];
      if (removed) {
        try {
          URL.revokeObjectURL(removed.previewUrl);
        } catch {
          // ignore
        }
      }
      return prev.filter((_, i) => i !== index);
    });
    setFieldErrors((prev) => ({ ...prev, photos: undefined }));
  };

  const handleToggleDeleteExistingPhoto = (photoId: number) => {
    setDeletePhotoIds((prev) => {
      const isMarked = prev.includes(photoId);
      if (isMarked) {
        // Unmark: will add back to active photos
        if (activeExistingCount + 1 + newFiles.length > MAX_PHOTOS) {
          setFieldErrors((f) => ({
            ...f,
            photos: `Tidak dapat membatalkan: total foto akan melebihi batas ${MAX_PHOTOS} foto.`,
          }));
          return prev;
        }
        setFieldErrors((f) => ({ ...f, photos: undefined }));
        return prev.filter((id) => id !== photoId);
      } else {
        // Mark for deletion
        setFieldErrors((f) => ({ ...f, photos: undefined }));
        return [...prev, photoId];
      }
    });
  };

  const handleDocumentChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    setFieldErrors((prev) => ({ ...prev, document: undefined }));
    setSubmitError(null);

    if (!files || files.length === 0) {
      return;
    }

    const file = files[0];
    const ext = "." + file.name.split(".").pop()?.toLowerCase();
    if (!ALLOWED_DOCUMENT_EXTENSIONS.includes(ext)) {
      setFieldErrors((prev) => ({
        ...prev,
        document: "Format berkas tidak didukung. Hanya berkas PDF (.pdf) dan Word (.docx) yang diperbolehkan.",
      }));
      if (documentInputRef.current) documentInputRef.current.value = "";
      return;
    }

    if (file.size > MAX_DOCUMENT_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        document: `Ukuran berkas (${formatFileSize(file.size)}) melebihi batas maksimum 10 MB.`,
      }));
      if (documentInputRef.current) documentInputRef.current.value = "";
      return;
    }

    setSelectedDocument(file);
  };

  const handleRemoveDocument = () => {
    setSelectedDocument(null);
    setFieldErrors((prev) => ({ ...prev, document: undefined }));
    if (documentInputRef.current) {
      documentInputRef.current.value = "";
    }
  };

  const validateForm = (): boolean => {
    const errors: {
      meetingDate?: string;
      agenda?: string;
      summary?: string;
      photos?: string;
      document?: string;
    } = {};

    // Validate meeting_date
    if (!meetingDate || !meetingDate.trim()) {
      errors.meetingDate = "Tanggal rapat wajib diisi.";
    }

    // Validate agenda
    const trimmedAgenda = agenda.trim();
    if (!trimmedAgenda) {
      errors.agenda = "Agenda wajib diisi dan tidak boleh hanya berisi spasi.";
    } else if (trimmedAgenda.length > 500) {
      errors.agenda = "Agenda tidak boleh lebih dari 500 karakter.";
    }

    // Validate summary (Mandatory, min 10 chars, max 10000 chars)
    const trimmedSummary = summary.trim();
    if (!trimmedSummary) {
      errors.summary = "Ringkasan / notulen rapat wajib diisi (minimal 10 karakter).";
    } else if (trimmedSummary.length < 10) {
      errors.summary = "Ringkasan / notulen rapat minimal 10 karakter.";
    } else if (trimmedSummary.length > 10000) {
      errors.summary = "Ringkasan notulen tidak boleh lebih dari 10.000 karakter.";
    }

    // Validate photos count
    if (totalPhotosCount > MAX_PHOTOS) {
      errors.photos = `Maksimal ${MAX_PHOTOS} foto per rapat (saat ini ${totalPhotosCount}).`;
    }

    // Validate evidence requirements:
    // A meeting must have at least 1 evidence file (photo or document)
    const isHistoricalWithoutEvidence =
      mode === "edit" &&
      (initialData?.photos?.length || 0) === 0 &&
      !initialData?.document;

    if (mode === "create") {
      const hasEvidence = totalPhotosCount > 0 || Boolean(selectedDocument);
      if (!hasEvidence) {
        errors.photos =
          "Minimal 1 foto dokumentasi atau dokumen notulensi wajib dilampirkan sebagai bukti hasil rapat.";
      }
    } else if (!isHistoricalWithoutEvidence) {
      // For edit mode on meetings that had evidence, prevent removing all evidence
      const hasRemainingPhotos = totalPhotosCount > 0;
      const hasRemainingDocument =
        (Boolean(existingDocument) && !deleteDocumentMarked) || Boolean(selectedDocument);
      if (!hasRemainingPhotos && !hasRemainingDocument) {
        errors.photos =
          "Catatan rapat wajib mempertahankan minimal 1 file bukti (foto dokumentasi atau dokumen notulensi).";
      }
    }

    // Validate document if selected
    if (selectedDocument) {
      const ext = "." + selectedDocument.name.split(".").pop()?.toLowerCase();
      if (!ALLOWED_DOCUMENT_EXTENSIONS.includes(ext)) {
        errors.document = "Format berkas tidak didukung. Hanya berkas PDF (.pdf) dan Word (.docx) yang diperbolehkan.";
      } else if (selectedDocument.size > MAX_DOCUMENT_BYTES) {
        errors.document = `Ukuran berkas (${formatFileSize(selectedDocument.size)}) melebihi batas maksimum 10 MB.`;
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Dirty state tracking (Section 4.C)
  const isMeetingDirty = useMemo(() => {
    if (mode === "create") {
      return Boolean(
        (meetingDate && meetingDate !== getTodayDateString()) ||
        agenda.trim() ||
        summary.trim() ||
        newFiles.length > 0 ||
        selectedDocument !== null
      );
    }
    // edit mode
    return (
      meetingDate !== (initialData?.meeting_date || "") ||
      agenda.trim() !== (initialData?.agenda || "").trim() ||
      summary.trim() !== (initialData?.summary || "").trim() ||
      newFiles.length > 0 ||
      deletePhotoIds.length > 0 ||
      selectedDocument !== null ||
      deleteDocumentMarked === true
    );
  }, [
    mode,
    initialData,
    meetingDate,
    agenda,
    summary,
    newFiles.length,
    deletePhotoIds.length,
    selectedDocument,
    deleteDocumentMarked,
  ]);

  const {
    triggerConfirm: triggerMeetingConfirm,
    bypassNavigation: bypassMeetingNavigation,
    confirmDialog: meetingConfirmDialog,
  } = useUnsavedChangesWarning({
    isDirty: isMeetingDirty,
    isSubmitting,
    onDiscard: () => {
      onClose();
    },
  });

  const handleGuardedClose = () => {
    if (isSubmitting) return;
    if (createdMeetingId) {
      bypassMeetingNavigation();
      onSuccess(createdMeetingId);
      onClose();
      return;
    }
    triggerMeetingConfirm(() => {
      onClose();
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      let targetMeetingId = createdMeetingId;

      // Only create meeting if it hasn't been created in a previous attempt
      if (!targetMeetingId) {
        const formData = new FormData();
        formData.append("meeting_date", meetingDate.trim());
        formData.append("agenda", agenda.trim());
        formData.append("summary", summary.trim());

        // Append new photo files
        newFiles.forEach((item) => {
          formData.append("photos", item.file);
        });

        if (mode === "create") {
          // If creating with staged document but 0 photos, signal has_document
          if (selectedDocument && newFiles.length === 0) {
            formData.append("has_document", "true");
          }

          const result = await weeklyMeetingApi.createWeeklyMeeting(formData);
          targetMeetingId = result.meeting_id;
          setCreatedMeetingId(result.meeting_id);
        } else {
          if (!initialData) {
            throw new Error("Data rapat tidak valid.");
          }
          // In edit mode, also pass delete_photo_ids if any
          if (deletePhotoIds.length > 0) {
            formData.append("delete_photo_ids", JSON.stringify(deletePhotoIds));
          }

          const result = await weeklyMeetingApi.updateWeeklyMeeting(
            initialData.meeting_id,
            formData
          );
          targetMeetingId = result.meeting_id;
        }
      }

      // Step 2: Upload or delete document
      if (targetMeetingId) {
        if (selectedDocument) {
          try {
            await weeklyMeetingApi.uploadDocument(targetMeetingId, selectedDocument);
          } catch (docErr) {
            const docErrMsg =
              docErr instanceof ApiClientError
                ? docErr.message
                : docErr instanceof Error
                ? docErr.message
                : "Gagal mengunggah dokumen notulensi.";

            setSubmitError(
              `Rapat #${targetMeetingId} berhasil disimpan, namun dokumen gagal diunggah: ${docErrMsg}. Anda dapat mencoba unggah dokumen lagi atau lanjutkan ke halaman rapat.`
            );
            setIsSubmitting(false);
            return;
          }
        } else if (mode === "edit" && deleteDocumentMarked && existingDocument) {
          try {
            await weeklyMeetingApi.deleteDocument(targetMeetingId);
          } catch (delErr) {
            const delErrMsg =
              delErr instanceof ApiClientError
                ? delErr.message
                : delErr instanceof Error
                ? delErr.message
                : "Gagal menghapus dokumen notulensi.";

            setSubmitError(
              `Perubahan rapat berhasil disimpan, namun dokumen lama gagal dihapus: ${delErrMsg}.`
            );
            setIsSubmitting(false);
            return;
          }
        }
      }

      bypassMeetingNavigation();
      onSuccess(targetMeetingId);
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : err instanceof Error
          ? err.message
          : "Gagal menyimpan catatan rapat.";
      setSubmitError(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={handleGuardedClose}
        title={
          mode === "create"
            ? "Tambah Catatan Rapat Mingguan"
            : "Edit Catatan Rapat Mingguan"
        }
        description={
          mode === "create"
            ? "Catat agenda, tanggal, notulen, dokumen lampiran, dan foto dokumentasi rapat koordinasi."
            : "Perbarui informasi agenda, notulen, atau kelola dokumentasi foto rapat."
        }
        maxWidth="3xl"
        footer={
          createdMeetingId ? (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 w-full">
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => {
                  bypassMeetingNavigation();
                  onSuccess(createdMeetingId);
                  onClose();
                }}
                disabled={isSubmitting}
              >
                Lanjutkan ke Halaman Rapat
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={handleSubmit}
                isLoading={isSubmitting}
                disabled={isSubmitting}
                className="w-full sm:w-auto"
              >
                Unggah Ulang Dokumen
              </Button>
            </div>
          ) : (
            <div className="flex items-center justify-end gap-3 w-full">
              <Button
                type="button"
                variant="outline"
                onClick={handleGuardedClose}
                disabled={isSubmitting}
              >
                Batal
              </Button>
            <Button
              type="button"
              variant="primary"
              onClick={handleSubmit}
              isLoading={isSubmitting}
              disabled={isSubmitting}
              className="bg-[#805534] hover:bg-[#6c472b] text-white"
            >
              {mode === "create" ? "Simpan Rapat" : "Simpan Perubahan"}
            </Button>
          </div>
        )
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError && (
          <InlineAlert
            variant="error"
            title={createdMeetingId ? "Penyimpanan Sebagian" : "Gagal Menyimpan"}
          >
            {submitError}
          </InlineAlert>
        )}

        {/* Meeting Date Field */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="meeting_date"
            className="text-sm font-semibold text-text-primary flex items-center justify-between"
          >
            <span>
              Tanggal Rapat <span className="text-red-500">*</span>
            </span>
          </label>
          <input
            id="meeting_date"
            type="date"
            value={meetingDate}
            onChange={(e) => {
              setMeetingDate(e.target.value);
              setFieldErrors((prev) => ({ ...prev, meetingDate: undefined }));
            }}
            disabled={isSubmitting || createdMeetingId !== null}
            className={`w-full px-3.5 py-2.5 rounded-lg border text-sm font-sans transition-colors focus:outline-none focus:ring-2 ${
              fieldErrors.meetingDate
                ? "border-red-500 focus:ring-red-200"
                : "border-border-default focus:border-[#805534] focus:ring-[#805534]/20"
            }`}
          />
          {fieldErrors.meetingDate && (
            <p className="text-xs text-red-600 mt-0.5">{fieldErrors.meetingDate}</p>
          )}
        </div>

        {/* Agenda Field */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="agenda"
            className="text-sm font-semibold text-text-primary flex items-center justify-between"
          >
            <span>
              Agenda / Topik Pertemuan <span className="text-red-500">*</span>
            </span>
            <span className="text-xs text-text-muted font-normal">
              {agenda.length}/500
            </span>
          </label>
          <textarea
            id="agenda"
            rows={2}
            value={agenda}
            maxLength={500}
            onChange={(e) => {
              setAgenda(e.target.value);
              setFieldErrors((prev) => ({ ...prev, agenda: undefined }));
            }}
            placeholder="Contoh: Evaluasi Progres Program Madani & Perencanaan Q4"
            disabled={isSubmitting || createdMeetingId !== null}
            className={`w-full px-3.5 py-2.5 rounded-lg border text-sm font-sans transition-colors resize-y focus:outline-none focus:ring-2 ${
              fieldErrors.agenda
                ? "border-red-500 focus:ring-red-200"
                : "border-border-default focus:border-[#805534] focus:ring-[#805534]/20"
            }`}
          />
          {fieldErrors.agenda && (
            <p className="text-xs text-red-600 mt-0.5">{fieldErrors.agenda}</p>
          )}
        </div>

        {/* Summary Field */}
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="summary"
            className="text-sm font-semibold text-text-primary flex items-center justify-between"
          >
            <span>
              Ringkasan / Notulen Hasil Rapat <span className="text-red-500">*</span>
            </span>
            <span className="text-xs text-text-muted font-normal">
              {summary.length}/10000
            </span>
          </label>
          <textarea
            id="summary"
            rows={3}
            value={summary}
            maxLength={10000}
            onChange={(e) => {
              setSummary(e.target.value);
              setFieldErrors((prev) => ({ ...prev, summary: undefined }));
            }}
            placeholder="Tuliskan poin-poin diskusi, keputusan rapat, atau tindak lanjut (minimal 10 karakter)..."
            disabled={isSubmitting || createdMeetingId !== null}
            className={`w-full px-3.5 py-2.5 rounded-lg border text-sm font-sans transition-colors resize-y focus:outline-none focus:ring-2 ${
              fieldErrors.summary
                ? "border-red-500 focus:ring-red-200"
                : "border-border-default focus:border-[#805534] focus:ring-[#805534]/20"
            }`}
          />
          {fieldErrors.summary && (
            <p className="text-xs text-red-600 mt-0.5">{fieldErrors.summary}</p>
          )}
        </div>

        {/* Document Attachment Field (Create & Edit Mode) */}
        <div className="flex flex-col gap-1.5 pt-2 border-t border-border-default/60">
          <div className="flex items-center justify-between">
            <label
              htmlFor="document-upload-input"
              className="text-sm font-semibold text-text-primary"
            >
              Dokumen Notulensi / Lampiran Rapat
            </label>
            <span className="text-xs text-text-muted">
              PDF atau Word (maks. 10 MB)
            </span>
          </div>

          <input
            ref={documentInputRef}
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
            id="document-upload-input"
            onChange={handleDocumentChange}
            disabled={isSubmitting}
          />

          {/* Case 1: New document selected (staged for upload or replacement) */}
          {selectedDocument ? (
            <div className="flex items-center justify-between p-3 bg-emerald-50/50 border border-emerald-200 rounded-xl">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0 border border-emerald-300">
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.8}
                      d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p
                      className="text-sm font-medium text-text-primary truncate"
                      title={selectedDocument.name}
                    >
                      {selectedDocument.name}
                    </p>
                    <span className="text-[10px] font-semibold bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">
                      {existingDocument ? "Pengganti" : "Berkas Baru"}
                    </span>
                  </div>
                  <p className="text-xs text-text-muted">
                    {formatFileSize(selectedDocument.size)} &bull;{" "}
                    {selectedDocument.name.toLowerCase().endsWith(".pdf")
                      ? "PDF"
                      : "Word (.docx)"}
                    {existingDocument && " (akan menggantikan dokumen tersimpan)"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => documentInputRef.current?.click()}
                  disabled={isSubmitting}
                  className="text-xs text-text-primary hover:bg-gray-200/60"
                >
                  Pilih Lain
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleRemoveDocument}
                  disabled={isSubmitting}
                  className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                >
                  {existingDocument ? "Batal Ganti" : "Hapus"}
                </Button>
              </div>
            </div>
          ) : existingDocument && !deleteDocumentMarked ? (
            /* Case 2: Existing saved document in edit mode */
            <div className="flex items-center justify-between p-3 bg-gray-50 border border-border-default/80 rounded-xl">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-amber-50 text-[#805534] flex items-center justify-center shrink-0 border border-amber-200">
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.8}
                      d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                    />
                  </svg>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p
                      className="text-sm font-medium text-text-primary truncate"
                      title={existingDocument.file_name}
                    >
                      {existingDocument.file_name}
                    </p>
                    <span className="text-[10px] font-semibold bg-gray-200 text-gray-700 px-1.5 py-0.5 rounded">
                      Tersimpan
                    </span>
                  </div>
                  <p className="text-xs text-text-muted">
                    {formatFileSize(existingDocument.file_size)} &bull;{" "}
                    {existingDocument.file_name.toLowerCase().endsWith(".pdf")
                      ? "PDF"
                      : "Word (.docx)"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => documentInputRef.current?.click()}
                  disabled={isSubmitting}
                  className="text-xs border-gray-300 text-text-primary hover:bg-gray-100"
                >
                  Ganti Berkas
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setDeleteDocumentMarked(true)}
                  disabled={isSubmitting}
                  className="text-xs text-red-600 hover:text-red-700 hover:bg-red-50"
                >
                  Hapus
                </Button>
              </div>
            </div>
          ) : deleteDocumentMarked ? (
            /* Case 3: Existing document marked for deletion */
            <div className="flex items-center justify-between p-3 bg-red-50/60 border border-red-200 rounded-xl">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={1.8}
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                    />
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-red-800">
                    Dokumen &quot;{existingDocument?.file_name}&quot; ditandai untuk dihapus saat disimpan.
                  </p>
                  <p className="text-[11px] text-red-600">
                    Klik &quot;Batalkan Hapus&quot; jika ingin mempertahankan dokumen ini.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDeleteDocumentMarked(false)}
                  disabled={isSubmitting}
                  className="text-xs border-red-300 text-red-700 hover:bg-red-100/50"
                >
                  Batalkan Hapus
                </Button>
              </div>
            </div>
          ) : (
            /* Case 4: No document attached (empty state picker) */
            <div
              role="button"
              tabIndex={0}
              onClick={() => {
                if (!isSubmitting) {
                  documentInputRef.current?.click();
                }
              }}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " ") && !isSubmitting) {
                  e.preventDefault();
                  documentInputRef.current?.click();
                }
              }}
              className="border-2 border-dashed border-border-default/80 hover:border-[#805534]/60 rounded-xl py-3 px-4 flex flex-col items-center justify-center gap-1 cursor-pointer bg-gray-50/50 hover:bg-[#805534]/5 transition-colors text-center"
            >
              <svg
                className="w-5 h-5 text-[#805534]"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.8}
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
                />
              </svg>
              <span className="text-xs font-semibold text-text-primary">
                Pilih Dokumen Rapat (PDF / Word)
              </span>
              <span className="text-[11px] text-text-muted">
                Lampirkan notulensi atau materi rapat resmi (maksimal 10 MB)
              </span>
            </div>
          )}

          {fieldErrors.document && (
            <p className="text-xs text-red-600 mt-0.5">{fieldErrors.document}</p>
          )}
        </div>

        {/* Photos Management Section */}
        <div className="space-y-3 pt-2 border-t border-border-default/60">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-sm font-semibold text-text-primary block">
                Dokumentasi Foto Rapat
              </span>
              <span className="text-xs text-text-muted">
                Maksimal 5 foto per rapat. Format: JPG, PNG, WebP (maks. 5 MB per foto).
              </span>
            </div>
            <span
              className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                totalPhotosCount > MAX_PHOTOS
                  ? "bg-red-100 text-red-700"
                  : "bg-gray-100 text-text-muted"
              }`}
            >
              {totalPhotosCount}/{MAX_PHOTOS}
            </span>
          </div>

          {fieldErrors.photos && (
            <p className="text-xs text-red-600 bg-red-50 p-2 rounded-md border border-red-200">
              {fieldErrors.photos}
            </p>
          )}

          {/* Existing Photos (Edit Mode) */}
          {mode === "edit" && existingPhotos.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-medium text-text-muted">
                Foto Tersimpan Saat Ini:
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {existingPhotos.map((photo, idx) => {
                  const isMarkedForDelete = deletePhotoIds.includes(photo.photo_id);
                  return (
                    <div
                      key={photo.photo_id}
                      className={`relative rounded-lg overflow-hidden border aspect-video transition-all ${
                        isMarkedForDelete
                          ? "border-red-400 opacity-50 bg-red-50"
                          : "border-border-default bg-gray-100"
                      }`}
                    >
                      <AuthenticatedPhoto
                        photoId={photo.photo_id}
                        alt={`Foto tersimpan ${idx + 1}`}
                        className="w-full h-full"
                      />

                      {/* Delete badge / toggle button */}
                      <div className="absolute inset-x-0 bottom-0 p-1 bg-black/60 flex items-center justify-between">
                        <span className="text-[10px] text-white truncate px-1">
                          {isMarkedForDelete ? "Akan dihapus" : `Foto #${photo.photo_id}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleDeleteExistingPhoto(photo.photo_id)}
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded transition-colors ${
                            isMarkedForDelete
                              ? "bg-gray-200 text-gray-800 hover:bg-white"
                              : "bg-red-500 text-white hover:bg-red-600"
                          }`}
                        >
                          {isMarkedForDelete ? "Batal" : "Hapus"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* New Selected Files Previews */}
          {newFiles.length > 0 && (
            <div className="space-y-2">
              <span className="text-xs font-medium text-emerald-700">
                Foto Baru yang Akan Diunggah:
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                {newFiles.map((item, idx) => (
                  <div
                    key={idx}
                    className="relative rounded-lg overflow-hidden border border-emerald-300 aspect-video bg-gray-100 group"
                  >
                    <Image
                      src={item.previewUrl}
                      alt={item.file.name}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                    <div className="absolute inset-x-0 bottom-0 p-1 bg-black/70 flex items-center justify-between text-white text-[10px]">
                      <span className="truncate max-w-[80px]" title={item.file.name}>
                        {formatFileSize(item.file.size)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveNewFile(idx)}
                        className="text-red-400 hover:text-red-200 font-bold px-1"
                        title="Hapus foto dari daftar unggah"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Upload Input Area */}
          {totalPhotosCount < MAX_PHOTOS && !createdMeetingId && (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                className="hidden"
                id="photo-upload-input"
                onChange={(e) => handleFilesSelected(e.target.files)}
                disabled={isSubmitting || createdMeetingId !== null}
              />
              <label
                htmlFor="photo-upload-input"
                className="border-2 border-dashed border-border-default/80 hover:border-[#805534]/60 rounded-xl py-3 px-4 flex flex-col items-center justify-center gap-1 cursor-pointer bg-gray-50/50 hover:bg-[#805534]/5 transition-colors text-center"
              >
                <svg
                  className="w-5 h-5 text-[#805534]"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.8}
                    d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
                <span className="text-xs font-semibold text-text-primary">
                  Klik untuk memilih foto dokumentasi
                </span>
                <span className="text-[11px] text-text-muted">
                  Bisa pilih beberapa berkas sekaligus (tersisa {MAX_PHOTOS - totalPhotosCount} slot)
                </span>
              </label>
            </div>
          )}
        </div>
      </form>
    </Modal>
    {/* Unsaved Meeting Form Warning Confirmation Dialog */}
    {meetingConfirmDialog}
  </>
  );
}

export function WeeklyMeetingFormModal({
  isOpen,
  onClose,
  onSuccess,
  mode,
  initialData,
}: WeeklyMeetingFormModalProps) {
  if (!isOpen) return null;

  return (
    <WeeklyMeetingFormContent
      key={mode === "edit" && initialData ? `edit-${initialData.meeting_id}` : "create"}
      isOpen={isOpen}
      onClose={onClose}
      onSuccess={onSuccess}
      mode={mode}
      initialData={initialData}
    />
  );
}
