"use client";

import React, { useEffect, useCallback } from "react";
import { AuthenticatedPhoto } from "./AuthenticatedPhoto";
import type { MeetingPhoto } from "@/types";

export interface PhotoLightboxProps {
  photos: MeetingPhoto[];
  initialIndex?: number;
  isOpen: boolean;
  onClose: () => void;
}

export function PhotoLightbox({
  photos,
  initialIndex = 0,
  isOpen,
  onClose,
}: PhotoLightboxProps) {
  const [prevInitialIndex, setPrevInitialIndex] = React.useState(initialIndex);
  const [currentIndex, setCurrentIndex] = React.useState<number>(initialIndex);

  if (prevInitialIndex !== initialIndex) {
    setPrevInitialIndex(initialIndex);
    setCurrentIndex(initialIndex);
  }

  const handlePrev = useCallback(() => {
    setCurrentIndex((prev) => (prev > 0 ? prev - 1 : photos.length - 1));
  }, [photos.length]);

  const handleNext = useCallback(() => {
    setCurrentIndex((prev) => (prev < photos.length - 1 ? prev + 1 : 0));
  }, [photos.length]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowLeft") {
        handlePrev();
      } else if (e.key === "ArrowRight") {
        handleNext();
      }
    };

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose, handlePrev, handleNext]);

  if (!isOpen || photos.length === 0) return null;

  const currentPhoto = photos[currentIndex];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Peninjau foto pertemuan"
      className="fixed inset-0 z-60 flex items-center justify-center bg-black/92 backdrop-blur-md p-4 sm:p-6"
    >
      {/* Top Bar with counter & close button */}
      <div className="absolute top-4 left-4 right-4 flex items-center justify-between text-white z-20">
        <div className="text-sm font-medium bg-black/40 px-3 py-1.5 rounded-full backdrop-blur-xs border border-white/10">
          Foto {currentIndex + 1} dari {photos.length}
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup peninjau foto"
          className="p-2 text-white/80 hover:text-white bg-black/40 hover:bg-black/60 rounded-full border border-white/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Main Image Container */}
      <div className="relative max-w-5xl max-h-[85vh] w-full flex items-center justify-center">
        {currentPhoto && (
          <AuthenticatedPhoto
            key={currentPhoto.photo_id}
            photoId={currentPhoto.photo_id}
            alt={`Foto dokumentasi pertemuan ke-${currentIndex + 1}`}
            aspectRatio="auto"
            className="max-h-[82vh] w-auto max-w-full rounded-2xl shadow-2xl bg-black/20"
            imgClassName="max-h-[82vh] w-auto max-w-full object-contain rounded-2xl"
          />
        )}
      </div>

      {/* Navigation Buttons (shown only if more than 1 photo) */}
      {photos.length > 1 && (
        <>
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Foto sebelumnya"
            className="absolute left-4 top-1/2 -translate-y-1/2 p-3 text-white/80 hover:text-white bg-black/50 hover:bg-black/75 rounded-full border border-white/10 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
            </svg>
          </button>

          <button
            type="button"
            onClick={handleNext}
            aria-label="Foto berikutnya"
            className="absolute right-4 top-1/2 -translate-y-1/2 p-3 text-white/80 hover:text-white bg-black/50 hover:bg-black/75 rounded-full border border-white/10 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}
