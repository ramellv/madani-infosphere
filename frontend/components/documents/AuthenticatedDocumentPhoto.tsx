"use client";

import React, { useState, useEffect, useCallback } from "react";
import { documentApi } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export interface AuthenticatedDocumentPhotoProps {
  documentId: number;
  photoId: number;
  alt: string;
  className?: string;
  imgClassName?: string;
  onClick?: () => void;
  aspectRatio?: "square" | "video" | "auto";
  showRetry?: boolean;
}

/**
 * AuthenticatedDocumentPhoto
 * Securely loads an authenticated document photo from:
 *   GET /api/documents/:documentId/photos/:photoId
 *
 * Lifecycle & Security:
 * - Fetches binary Blob with in-memory Bearer token credentials.
 * - Converts Blob to an isolated Object URL (URL.createObjectURL).
 * - Automatically revokes the Object URL (URL.revokeObjectURL) on unmount or prop changes.
 * - Guards against race conditions if documentId or photoId change while a fetch is pending.
 * - Does NOT leak server filesystem paths or use public URL storage.
 */
export function AuthenticatedDocumentPhoto({
  documentId,
  photoId,
  alt,
  className,
  imgClassName,
  onClick,
  aspectRatio = "video",
  showRetry = true,
}: AuthenticatedDocumentPhotoProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isError, setIsError] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState<number>(0);

  const handleRetry = useCallback(() => {
    setReloadKey((prev) => prev + 1);
  }, []);

  useEffect(() => {
    let isCancelled = false;
    let localCreatedUrl: string | null = null;

    async function loadPhoto() {
      if (!documentId || !photoId) {
        setIsLoading(false);
        setIsError(true);
        setErrorMessage("ID dokumen atau foto tidak valid.");
        return;
      }

      try {
        setIsLoading(true);
        setIsError(false);
        setErrorMessage(null);

        const blob = await documentApi.getDocumentPhotoBlob(documentId, photoId);

        if (isCancelled) {
          // If unmounted or props changed during in-flight fetch, discard blob immediately
          return;
        }

        localCreatedUrl = URL.createObjectURL(blob);
        setObjectUrl(localCreatedUrl);
      } catch (err) {
        if (!isCancelled) {
          setIsError(true);
          setErrorMessage(err instanceof Error ? err.message : "Gagal memuat foto lampiran.");
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    loadPhoto();

    return () => {
      isCancelled = true;
      if (localCreatedUrl) {
        URL.revokeObjectURL(localCreatedUrl);
      }
    };
  }, [documentId, photoId, reloadKey]);

  const aspectStyles = {
    square: "aspect-square",
    video: "aspect-video",
    auto: "aspect-auto",
  };

  // 1. Loading Skeleton Placeholder
  if (isLoading) {
    return (
      <div
        className={cn(
          "w-full bg-gray-100 animate-pulse rounded-xl flex items-center justify-center text-gray-400 overflow-hidden",
          aspectStyles[aspectRatio],
          className
        )}
        role="status"
        aria-label={`Memuat foto ${alt}...`}
      >
        <svg
          className="w-7 h-7 text-gray-300 animate-spin"
          fill="none"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="4"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8v8H4z"
          />
        </svg>
      </div>
    );
  }

  // 2. Error Fallback Card with Retry Mechanism
  if (isError || !objectUrl) {
    return (
      <div
        className={cn(
          "w-full bg-gray-50 border border-gray-200 rounded-xl flex flex-col items-center justify-center text-xs text-text-muted p-3 text-center",
          aspectStyles[aspectRatio],
          className
        )}
        role="alert"
        aria-label={`Gagal memuat foto ${alt}`}
      >
        <svg
          className="w-6 h-6 text-gray-400 mb-1"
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
        <span className="text-[11px] font-medium text-gray-600 line-clamp-1">
          {errorMessage || "Gagal memuat foto"}
        </span>

        {showRetry && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleRetry();
            }}
            className="mt-1.5 px-2.5 py-1 text-[11px] font-semibold text-primary-dark hover:text-primary bg-white hover:bg-gray-100 rounded border border-gray-200 transition-colors shadow-2xs cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
            aria-label={`Coba lagi memuat foto ${alt}`}
          >
            Coba lagi
          </button>
        )}
      </div>
    );
  }

  // 3. Rendered Image View
  const isClickable = Boolean(onClick);

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl bg-gray-100 group select-none",
        aspectStyles[aspectRatio],
        isClickable && "cursor-pointer",
        className
      )}
      onClick={onClick}
      role={isClickable ? "button" : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      aria-label={isClickable ? `Perbesar foto lampiran: ${alt}` : alt}
    >
      <img
        src={objectUrl}
        alt={alt}
        className={cn(
          "w-full h-full object-cover transition-transform duration-200",
          isClickable && "group-hover:scale-105",
          imgClassName
        )}
        loading="lazy"
      />

      {/* Hover Overlay with Zoom Icon for Clickable Thumbnails */}
      {isClickable && (
        <div
          className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100 pointer-events-none"
          aria-hidden="true"
        >
          <span className="p-2 bg-black/60 text-white rounded-full backdrop-blur-xs shadow-md">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7"
              />
            </svg>
          </span>
        </div>
      )}
    </div>
  );
}
