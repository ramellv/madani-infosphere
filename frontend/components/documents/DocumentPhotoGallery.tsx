"use client";

import React, { useState, useEffect, useCallback } from "react";
import { documentApi, ApiClientError } from "@/lib/api-client";
import { AuthenticatedDocumentPhoto } from "./AuthenticatedDocumentPhoto";
import { DocumentPhotoLightbox } from "./DocumentPhotoLightbox";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { DocumentPhoto } from "@/types";

export interface DocumentPhotoGalleryProps {
  documentId: number;
  title?: string;
  className?: string;
}

/**
 * DocumentPhotoGallery
 * Renders a responsive thumbnail grid of attachment photos for an active document.
 * Placed between "Deskripsi Dokumen" and "Metadata Klasifikasi" on document detail pages.
 *
 * Rules:
 * - If photos.length === 0, returns null (clean UI, does not render empty card).
 * - Clicking any thumbnail opens DocumentPhotoLightbox at that index.
 * - Responsive grid: 2 cols on mobile, 3 on tablet, up to 5 on desktop.
 * - Handles loading, errors, and documentId prop changes gracefully.
 */
export function DocumentPhotoGallery({
  documentId,
  title = "Foto Lampiran",
  className,
}: DocumentPhotoGalleryProps) {
  const [photos, setPhotos] = useState<DocumentPhoto[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [lightboxIndex, setLightboxIndex] = useState<number>(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState<boolean>(false);

  const fetchPhotos = useCallback(async () => {
    if (!documentId || isNaN(documentId)) {
      setIsLoading(false);
      setPhotos([]);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const data = await documentApi.getDocumentPhotos(documentId);
      setPhotos(Array.isArray(data) ? data : []);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar foto lampiran dokumen.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    fetchPhotos();
  }, [fetchPhotos]);

  // 1. Silent return if document has 0 photos and not loading/error
  if (!isLoading && !error && photos.length === 0) {
    return null;
  }

  // 2. Loading State: Skeleton Card
  if (isLoading) {
    return (
      <div
        className={cn(
          "bg-white rounded-2xl p-6 sm:p-8 border border-border-default/80 shadow-xs animate-pulse",
          className
        )}
        aria-busy="true"
        aria-label="Memuat galeri foto lampiran..."
      >
        <div className="flex items-center justify-between mb-4">
          <div className="h-5 w-32 bg-gray-200 rounded" />
          <div className="h-5 w-16 bg-gray-200 rounded-full" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="aspect-square bg-gray-100 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  // 3. Error State Card
  if (error) {
    return (
      <div
        className={cn(
          "bg-white rounded-2xl p-6 sm:p-8 border border-border-default/80 shadow-xs",
          className
        )}
        role="alert"
      >
        <div className="flex items-center justify-between text-xs text-red-700 bg-red-50/80 p-3.5 rounded-xl border border-red-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchPhotos}
            className="font-semibold text-primary-dark hover:underline ml-3 shrink-0 cursor-pointer"
          >
            Coba lagi
          </button>
        </div>
      </div>
    );
  }

  // 4. Rendered Gallery Grid
  return (
    <section
      className={cn(
        "bg-white rounded-2xl p-6 sm:p-8 border border-border-default/80 shadow-xs flex flex-col gap-4",
        className
      )}
      aria-label="Galeri Foto Lampiran Dokumen"
    >
      {/* Header with Title & Badge Counter */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <svg
            className="w-5 h-5 text-primary-dark shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
          <h2 className="text-base font-heading font-bold text-text-primary">
            {title}
          </h2>
        </div>

        <Badge variant="neutral" size="sm" className="font-semibold text-text-secondary">
          {photos.length} Foto
        </Badge>
      </div>

      {/* Responsive Thumbnail Grid (2 on mobile, 3 on tablet, up to 5 on desktop) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {photos.map((photo, index) => (
          <AuthenticatedDocumentPhoto
            key={photo.photo_id}
            documentId={documentId}
            photoId={photo.photo_id}
            alt={photo.file_name}
            aspectRatio="square"
            onClick={() => {
              setLightboxIndex(index);
              setIsLightboxOpen(true);
            }}
          />
        ))}
      </div>

      {/* Fullscreen Lightbox Modal */}
      <DocumentPhotoLightbox
        documentId={documentId}
        photos={photos}
        initialIndex={lightboxIndex}
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
      />
    </section>
  );
}

