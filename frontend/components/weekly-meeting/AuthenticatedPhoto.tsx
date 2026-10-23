"use client";

import React, { useState, useEffect } from "react";
import { weeklyMeetingApi } from "@/lib/api-client";
import { cn } from "@/lib/utils";

export interface AuthenticatedPhotoProps {
  photoId: number;
  alt: string;
  className?: string;
  imgClassName?: string;
  onClick?: () => void;
  aspectRatio?: "square" | "video" | "auto";
}

/**
 * AuthenticatedPhoto
 * Securely loads a protected meeting photo from /api/weekly-meetings/photos/:photoId
 * using the authenticated API client. Creates a local Blob Object URL and automatically
 * revokes it when the component unmounts or photoId changes to prevent memory leaks.
 */
export function AuthenticatedPhoto({
  photoId,
  alt,
  className,
  imgClassName,
  onClick,
  aspectRatio = "video",
}: AuthenticatedPhotoProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isError, setIsError] = useState<boolean>(false);

  useEffect(() => {
    let isMounted = true;
    let createdUrl: string | null = null;

    async function loadPhoto() {
      try {
        setIsLoading(true);
        setIsError(false);
        const blob = await weeklyMeetingApi.getPhotoBlob(photoId);

        if (isMounted) {
          createdUrl = URL.createObjectURL(blob);
          setObjectUrl(createdUrl);
        }
      } catch {
        if (isMounted) {
          setIsError(true);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    }

    loadPhoto();

    return () => {
      isMounted = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [photoId]);

  const aspectStyles = {
    square: "aspect-square",
    video: "aspect-video",
    auto: "aspect-auto",
  };

  if (isLoading) {
    return (
      <div
        className={cn(
          "w-full bg-gray-100 animate-pulse rounded-xl flex items-center justify-center text-gray-400 overflow-hidden",
          aspectStyles[aspectRatio],
          className
        )}
        aria-label={`Memuat foto ${alt}...`}
      >
        <svg
          className="w-7 h-7 text-gray-300 animate-spin"
          fill="none"
          viewBox="0 0 24 24"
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

  if (isError || !objectUrl) {
    return (
      <div
        className={cn(
          "w-full bg-gray-50 border border-gray-200 rounded-xl flex flex-col items-center justify-center text-xs text-text-muted p-3 text-center",
          aspectStyles[aspectRatio],
          className
        )}
      >
        <svg
          className="w-6 h-6 text-gray-400 mb-1"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
          />
        </svg>
        <span>Gagal memuat foto</span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl bg-gray-100 group select-none",
        aspectStyles[aspectRatio],
        onClick && "cursor-pointer",
        className
      )}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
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
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={objectUrl}
        alt={alt}
        className={cn(
          "w-full h-full object-cover transition-transform duration-300 group-hover:scale-105",
          imgClassName
        )}
      />
      {onClick && (
        <div
          className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100"
          aria-hidden="true"
        >
          <div className="p-2 bg-white/90 text-text-primary rounded-full shadow-md transform scale-90 group-hover:scale-100 transition-transform">
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7"
              />
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
