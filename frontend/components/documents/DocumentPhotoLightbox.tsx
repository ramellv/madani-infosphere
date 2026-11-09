"use client";

import React, { useEffect, useCallback, useRef, useState } from "react";
import { AuthenticatedDocumentPhoto } from "./AuthenticatedDocumentPhoto";
import type { DocumentPhoto } from "@/types";

export interface DocumentPhotoLightboxProps {
  documentId: number;
  photos: DocumentPhoto[];
  initialIndex?: number;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * DocumentPhotoLightbox
 * Accessible, keyboard-navigable fullscreen modal lightbox for viewing document photos.
 *
 * Features & Accessibility:
 * - role="dialog", aria-modal="true" with descriptive label.
 * - Full focus trapping and restoration of previously focused element on close.
 * - Body scroll locking while open.
 * - Keyboard support: Escape (close), ArrowLeft (previous), ArrowRight (next), Tab (cycle).
 * - Safe backdrop click closing (does not close when clicking image or controls).
 * - Reuses AuthenticatedDocumentPhoto with object-contain for crisp full-resolution viewing.
 */
export function DocumentPhotoLightbox({
  documentId,
  photos,
  initialIndex = 0,
  isOpen,
  onClose,
}: DocumentPhotoLightboxProps) {
  const [prevInitialIndex, setPrevInitialIndex] = useState(initialIndex);
  const [currentIndex, setCurrentIndex] = useState<number>(initialIndex);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  // Synchronize initialIndex when opening or when initialIndex changes
  if (prevInitialIndex !== initialIndex) {
    setPrevInitialIndex(initialIndex);
    setCurrentIndex(initialIndex);
  }

  const totalPhotos = photos.length;

  const handlePrev = useCallback(() => {
    if (totalPhotos <= 1) return;
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : totalPhotos - 1));
  }, [totalPhotos]);

  const handleNext = useCallback(() => {
    if (totalPhotos <= 1) return;
    setCurrentIndex((prev) => (prev < totalPhotos - 1 ? prev + 1 : 0));
  }, [totalPhotos]);

  // Focus management, scroll locking, and keyboard listeners
  useEffect(() => {
    if (!isOpen) return;

    // 1. Capture previously focused element
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    // 2. Lock body scroll
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // 3. Move focus into modal
    const focusTimer = setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 50);

    // 4. Keyboard handler (Escape, Navigation, Focus Trap)
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNext();
        return;
      }

      // Accessible Focus Trap for Tab and Shift+Tab
      if (e.key === "Tab" && dialogRef.current) {
        const focusableElements = dialogRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
        );
        if (focusableElements.length === 0) return;

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement.focus();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      clearTimeout(focusTimer);
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);

      // Restore focus to original element
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === "function") {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, onClose, handlePrev, handleNext]);

  if (!isOpen || totalPhotos === 0) {
    return null;
  }

  const safeIndex = Math.max(0, Math.min(currentIndex, totalPhotos - 1));
  const currentPhoto = photos[safeIndex];

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Peninjau foto lampiran dokumen"
      onClick={(e) => {
        // Backdrop click to close (only if direct container is clicked)
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/92 backdrop-blur-md p-4 sm:p-6 select-none"
    >
      {/* Top Bar with counter & close button */}
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between text-white z-20 pointer-events-none">
        <div className="text-xs sm:text-sm font-medium bg-black/50 px-3.5 py-1.5 rounded-full backdrop-blur-xs border border-white/10 shadow-sm pointer-events-auto">
          Foto {safeIndex + 1} dari {totalPhotos}
        </div>

        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Tutup peninjau foto lampiran"
          className="p-2 text-white/80 hover:text-white bg-black/50 hover:bg-black/75 rounded-full border border-white/10 transition-colors pointer-events-auto cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Main Image Container */}
      <div
        className="relative max-w-5xl max-h-[85vh] w-full flex items-center justify-center pointer-events-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {currentPhoto && (
          <AuthenticatedDocumentPhoto
            key={`${documentId}-${currentPhoto.photo_id}`}
            documentId={documentId}
            photoId={currentPhoto.photo_id}
            alt={currentPhoto.file_name || `Foto lampiran ke-${safeIndex + 1}`}
            aspectRatio="auto"
            className="max-h-[82vh] w-auto max-w-full rounded-2xl shadow-2xl bg-black/20"
            imgClassName="max-h-[82vh] w-auto max-w-full object-contain rounded-2xl"
          />
        )}
      </div>

      {/* Navigation Buttons (shown only if more than 1 photo) */}
      {totalPhotos > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handlePrev();
            }}
            aria-label="Lihat foto lampiran sebelumnya"
            className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 p-2.5 sm:p-3 text-white/80 hover:text-white bg-black/50 hover:bg-black/75 rounded-full border border-white/10 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white z-20"
          >
            <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
            </svg>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleNext();
            }}
            aria-label="Lihat foto lampiran berikutnya"
            className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 p-2.5 sm:p-3 text-white/80 hover:text-white bg-black/50 hover:bg-black/75 rounded-full border border-white/10 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white z-20"
          >
            <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}

