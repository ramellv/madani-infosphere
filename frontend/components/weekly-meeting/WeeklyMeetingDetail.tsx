"use client";

import React, { useState } from "react";
import { Button, Badge } from "@/components/ui";
import { AuthenticatedPhoto } from "./AuthenticatedPhoto";
import { PhotoLightbox } from "./PhotoLightbox";
import { MeetingDocumentSection } from "./MeetingDocumentSection";
import type { WeeklyMeetingItem } from "@/types";

export interface WeeklyMeetingDetailProps {
  meeting: WeeklyMeetingItem;
  onBack: () => void;
  onEdit?: (meeting: WeeklyMeetingItem) => void;
  onDelete?: (meeting: WeeklyMeetingItem) => void;
  onDocumentUpdated?: () => Promise<void> | void;
  isAdmin: boolean;
  isDeleting?: boolean;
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

export function WeeklyMeetingDetail({
  meeting,
  onBack,
  onEdit,
  onDelete,
  onDocumentUpdated,
  isAdmin,
  isDeleting = false,
}: WeeklyMeetingDetailProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const photos = meeting.photos || [];
  const creatorInitial = (meeting.creator?.full_name || "M")
    .trim()
    .charAt(0)
    .toUpperCase();

  return (
    <div className="space-y-6">
      {/* Top Navigation & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border-default/60">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onBack}
          className="text-text-muted hover:text-text-primary self-start -ml-2"
          leftIcon={
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          }
        >
          Kembali ke Daftar
        </Button>

        {isAdmin && (
          <div className="flex items-center gap-2 self-end sm:self-auto">
            {onEdit && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onEdit(meeting)}
                disabled={isDeleting}
                className="border-gray-300 text-text-primary hover:bg-gray-50"
                leftIcon={
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                }
              >
                Edit Rapat
              </Button>
            )}

            {onDelete && (
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={() => onDelete(meeting)}
                isLoading={isDeleting}
                disabled={isDeleting}
                leftIcon={
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                }
              >
                Hapus
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Main Metadata Section */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
            <svg className="w-3.5 h-3.5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            {formatIndonesianDate(meeting.meeting_date)}
          </span>

          <Badge variant="neutral" size="sm" className="text-xs">
            ID: #{meeting.meeting_id}
          </Badge>
        </div>

        <h2 className="text-xl sm:text-2xl font-heading font-bold text-text-primary leading-tight">
          {meeting.agenda}
        </h2>

        {/* Creator Info */}
        <div className="flex items-center gap-2 pt-1 text-xs text-text-muted">
          <div className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-[10px]">
            {creatorInitial}
          </div>
          <span>
            Dicatat oleh{" "}
            <span className="font-medium text-text-primary">
              {meeting.creator?.full_name || "Staf Madani"}
            </span>
          </span>
        </div>
      </div>

      {/* Summary / Notulen Content */}
      <div className="bg-gray-50/80 rounded-xl p-4 sm:p-5 border border-border-default/60 space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
          Ringkasan / Notulen Rapat
        </h3>
        {meeting.summary ? (
          <p className="font-sans text-sm text-text-primary leading-relaxed whitespace-pre-wrap">
            {meeting.summary}
          </p>
        ) : (
          <p className="font-sans text-sm text-text-muted italic">
            Tidak ada ringkasan notulen tertulis untuk rapat ini.
          </p>
        )}
      </div>

      {/* Document Attachment Section (View Mode - Read & Download Only) */}
      <MeetingDocumentSection
        meetingId={meeting.meeting_id}
        document={meeting.document}
        isAdmin={isAdmin}
        onDocumentUpdated={onDocumentUpdated || (() => {})}
        mode="view"
      />

      {/* Photo Gallery Section */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-heading font-bold text-text-primary flex items-center gap-2">
            <span>Dokumentasi Foto</span>
            <span className="text-xs font-normal text-text-muted">
              ({photos.length} dari 5 foto)
            </span>
          </h3>
          {photos.length > 0 && (
            <span className="text-xs text-text-muted">
              Klik foto untuk memperbesar
            </span>
          )}
        </div>

        {photos.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
            {photos.map((photo, index) => (
              <div
                key={photo.photo_id}
                role="button"
                tabIndex={0}
                aria-label={`Lihat foto ${index + 1} dalam ukuran penuh`}
                onClick={() => setLightboxIndex(index)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setLightboxIndex(index);
                  }
                }}
                className="group relative rounded-lg overflow-hidden border border-border-default/70 aspect-video bg-gray-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#805534]"
              >
                <AuthenticatedPhoto
                  photoId={photo.photo_id}
                  alt={`Foto dokumentasi rapat ${meeting.agenda} (${index + 1})`}
                  className="w-full h-full"
                  imgClassName="group-hover:scale-105 transition-transform duration-200"
                />

                {/* Hover overlay hint */}
                <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                  <svg className="w-5 h-5 text-white drop-shadow" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
                  </svg>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 text-center rounded-xl border border-dashed border-border-default/80 bg-gray-50/50">
            <svg
              className="w-8 h-8 text-gray-300 mx-auto mb-2"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            <p className="text-xs text-text-muted">
              Tidak ada dokumentasi foto yang diunggah untuk rapat ini.
            </p>
          </div>
        )}
      </div>

      {/* Lightbox for full size photo viewing */}
      <PhotoLightbox
        photos={photos}
        initialIndex={lightboxIndex ?? 0}
        isOpen={lightboxIndex !== null}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  );
}
