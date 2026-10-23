"use client";

import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl";
  showCloseButton?: boolean;
  className?: string;
  bodyClassName?: string;
}

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  children,
  footer,
  maxWidth = "md",
  showCloseButton = true,
  className,
  bodyClassName,
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    // Handle ESC key
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    // Prevent body scrolling
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const maxWidthStyles = {
    sm: "max-w-sm",
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-xl",
    "2xl": "max-w-2xl",
    "3xl": "max-w-3xl",
    "4xl": "max-w-4xl",
  };

  const hasHeader = Boolean(title || description || showCloseButton);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? "modal-title" : undefined}
      aria-describedby={description ? "modal-description" : undefined}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity animate-fadeIn"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Box */}
      <div
        ref={dialogRef}
        className={cn(
          "relative w-full rounded-2xl bg-white shadow-2xl border border-gray-100 z-10 animate-scaleIn transition-all flex flex-col max-h-[calc(100vh-2rem)] sm:max-h-[calc(100vh-3.5rem)] my-auto overflow-hidden",
          maxWidthStyles[maxWidth],
          className
        )}
      >
        {/* Pinned Header Area */}
        {hasHeader && (
          <div className="shrink-0 px-6 pt-5 pb-3 sm:px-8 sm:pt-6 sm:pb-4 relative border-b border-gray-100/80">
            {showCloseButton && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup dialog"
                className="absolute top-4 right-4 p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown transition-colors z-20"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            )}

            {title && (
              <h2
                id="modal-title"
                className="font-heading font-bold text-lg sm:text-xl text-text-primary text-center tracking-tight mb-1 pr-6 pl-6 sm:pr-8 sm:pl-8"
              >
                {title}
              </h2>
            )}

            {description && (
              <p
                id="modal-description"
                className="font-sans text-xs sm:text-sm text-text-muted text-center leading-relaxed max-w-xl mx-auto"
              >
                {description}
              </p>
            )}
          </div>
        )}

        {/* Scrollable Body Content */}
        {children && (
          <div
            className={cn(
              "w-full flex-1 overflow-y-auto px-6 sm:px-8 py-4 min-h-0",
              !hasHeader && "pt-6 sm:pt-8",
              !footer && "pb-6 sm:pb-8",
              bodyClassName
            )}
          >
            {children}
          </div>
        )}

        {/* Pinned Footer Area */}
        {footer && (
          <div className="shrink-0 px-6 py-3.5 sm:px-8 sm:py-4 border-t border-gray-100 bg-gray-50/70 rounded-b-2xl w-full flex items-center justify-center gap-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
