import React from "react";
import { cn } from "@/lib/utils";

export interface PaginationProps {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  className?: string;
}

export function Pagination({
  page,
  totalPages,
  onPageChange,
  className,
}: PaginationProps) {
  if (totalPages <= 1) return null;

  // Build page numbers array with ellipsis
  const getPageNumbers = () => {
    const delta = 1;
    const range: number[] = [];
    const rangeWithDots: (number | string)[] = [];

    for (
      let i = Math.max(2, page - delta);
      i <= Math.min(totalPages - 1, page + delta);
      i++
    ) {
      range.push(i);
    }

    if (page - delta > 2) {
      rangeWithDots.push(1, "...");
    } else {
      rangeWithDots.push(1);
    }

    rangeWithDots.push(...range);

    if (page + delta < totalPages - 1) {
      rangeWithDots.push("...", totalPages);
    } else if (totalPages > 1) {
      rangeWithDots.push(totalPages);
    }

    // Eliminate duplicates if any
    return Array.from(new Set(rangeWithDots));
  };

  const pages = getPageNumbers();

  return (
    <nav
      role="navigation"
      aria-label="Paginasi Halaman Dokumen"
      className={cn("flex items-center justify-center gap-1.5 sm:gap-2", className)}
    >
      {/* Previous Button */}
      <button
        type="button"
        onClick={() => onPageChange(page - 1)}
        disabled={page <= 1}
        aria-label="Halaman Sebelumnya"
        className={cn(
          "w-9 h-9 flex items-center justify-center rounded-full text-text-primary transition-colors",
          "hover:bg-[#EAF3DC] active:bg-[#D9EBC0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
          "disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
        )}
      >
        <svg
          className="w-4 h-4"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.5"
            d="M15 19l-7-7 7-7"
          />
        </svg>
      </button>

      {/* Numbered Page Buttons */}
      {pages.map((item, idx) => {
        if (typeof item === "string") {
          return (
            <span
              key={`dots-${idx}`}
              className="w-8 h-8 flex items-center justify-center text-text-muted text-sm select-none"
              aria-hidden="true"
            >
              &hellip;
            </span>
          );
        }

        const isActive = item === page;

        return (
          <button
            key={`page-${item}`}
            type="button"
            onClick={() => onPageChange(item)}
            aria-current={isActive ? "page" : undefined}
            aria-label={`Halaman ${item}`}
            className={cn(
              "w-9 h-9 rounded-full text-sm font-semibold flex items-center justify-center transition-all select-none",
              isActive
                ? "bg-[#2E5124] text-white shadow-xs"
                : "text-text-primary hover:bg-[#EAF3DC] active:bg-[#D9EBC0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            )}
          >
            {item}
          </button>
        );
      })}

      {/* Next Button */}
      <button
        type="button"
        onClick={() => onPageChange(page + 1)}
        disabled={page >= totalPages}
        aria-label="Halaman Selanjutnya"
        className={cn(
          "w-9 h-9 flex items-center justify-center rounded-full text-text-primary transition-colors",
          "hover:bg-[#EAF3DC] active:bg-[#D9EBC0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
          "disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
        )}
      >
        <svg
          className="w-4 h-4"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2.5"
            d="M9 5l7 7-7 7"
          />
        </svg>
      </button>
    </nav>
  );
}
