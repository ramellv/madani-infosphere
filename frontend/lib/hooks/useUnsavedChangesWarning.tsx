"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

export interface UseUnsavedChangesWarningOptions {
  /**
   * Whether the form currently contains unsaved modifications.
   */
  isDirty: boolean;
  /**
   * Whether the form is currently submitting (suppresses warning).
   */
  isSubmitting?: boolean;
  /**
   * Custom title for confirmation dialog.
   * Defaults to: "Perubahan Belum Disimpan"
   */
  title?: string;
  /**
   * Custom description for confirmation dialog.
   * Defaults to: "Anda memiliki perubahan yang belum disimpan. Jika meninggalkan halaman ini, perubahan tersebut akan hilang."
   */
  description?: string;
  /**
   * Label for the safe default action button (stays on the page/form).
   * Defaults to: "Tetap di Halaman"
   */
  stayText?: string;
  /**
   * Label for the confirm discard action button.
   * Defaults to: "Buang Perubahan"
   */
  discardText?: string;
  /**
   * Optional callback when changes are confirmed discarded.
   */
  onDiscard?: () => void;
}

export interface UseUnsavedChangesWarningReturn {
  showConfirmDialog: boolean;
  triggerConfirm: (action: () => void) => void;
  bypassNavigation: () => void;
  confirmLeave: () => void;
  cancelLeave: () => void;
  confirmDialog: React.ReactNode;
  ConfirmDialogComponent: React.FC;
}

export function useUnsavedChangesWarning({
  isDirty,
  isSubmitting = false,
  title = "Perubahan Belum Disimpan",
  description = "Anda memiliki perubahan yang belum disimpan. Jika meninggalkan halaman ini, perubahan tersebut akan hilang.",
  stayText = "Tetap di Halaman",
  discardText = "Buang Perubahan",
  onDiscard,
}: UseUnsavedChangesWarningOptions): UseUnsavedChangesWarningReturn {
  const router = useRouter();

  const [showConfirmDialog, setShowConfirmDialog] = useState(false);

  // References to keep event handlers fresh without re-binding listeners
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  const isSubmittingRef = useRef(isSubmitting);
  isSubmittingRef.current = isSubmitting;

  const onDiscardRef = useRef(onDiscard);
  onDiscardRef.current = onDiscard;

  const bypassRef = useRef(false);
  const pendingNavigationRef = useRef<string | null>(null);
  const pendingActionRef = useRef<(() => void) | null>(null);

  // Native beforeunload listener for browser reload, closing tab, or URL bar navigation
  useEffect(() => {
    if (!isDirty || isSubmitting) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (bypassRef.current || !isDirtyRef.current || isSubmittingRef.current) {
        return;
      }
      e.preventDefault();
      e.returnValue = "";
      return "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isDirty, isSubmitting]);

  // Capture-phase click listener on window to intercept anchor clicks (TopNavbar, Breadcrumbs, logo, links)
  useEffect(() => {
    const handleCaptureClick = (e: MouseEvent) => {
      // If not dirty, currently submitting, or explicitly bypassed, do nothing
      if (!isDirtyRef.current || isSubmittingRef.current || bypassRef.current) {
        return;
      }

      // Allow modified clicks (Ctrl+Click, Cmd+Click, Shift+Click, middle click) to open in new tab without warning
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (!target) return;

      const anchor = target.closest("a") as HTMLAnchorElement | null;
      if (!anchor) return;

      // Allow links targeting external window or tab
      if (anchor.target && anchor.target !== "_self") {
        return;
      }

      // Allow download links
      if (anchor.hasAttribute("download")) {
        return;
      }

      const rawHref = anchor.getAttribute("href");
      if (!rawHref) return;

      // Ignore hash-only or non-HTTP protocols
      if (
        rawHref.startsWith("#") ||
        rawHref.startsWith("javascript:") ||
        rawHref.startsWith("mailto:") ||
        rawHref.startsWith("tel:")
      ) {
        return;
      }

      try {
        const targetUrl = new URL(anchor.href, window.location.href);
        const currentUrl = new URL(window.location.href);

        // Same page hash jump
        if (
          targetUrl.origin === currentUrl.origin &&
          targetUrl.pathname === currentUrl.pathname &&
          targetUrl.search === currentUrl.search
        ) {
          return;
        }

        // Intercept navigation
        e.preventDefault();
        e.stopPropagation();

        pendingNavigationRef.current = anchor.href;
        pendingActionRef.current = null;
        setShowConfirmDialog(true);
      } catch {
        // Ignore URL parsing errors
      }
    };

    window.addEventListener("click", handleCaptureClick, true);

    return () => {
      window.removeEventListener("click", handleCaptureClick, true);
    };
  }, []);

  const confirmLeave = useCallback(() => {
    setShowConfirmDialog(false);
    bypassRef.current = true;

    // Case 1: Programmatic action (e.g. Cancel button or Modal close)
    if (pendingActionRef.current) {
      const action = pendingActionRef.current;
      pendingActionRef.current = null;
      if (onDiscardRef.current) {
        try {
          onDiscardRef.current();
        } catch {
          // ignore
        }
      }
      action();
      return;
    }

    // Case 2: Link navigation (Navbar, Breadcrumbs, etc.)
    const targetHref = pendingNavigationRef.current;
    pendingNavigationRef.current = null;

    if (targetHref) {
      if (onDiscardRef.current) {
        try {
          onDiscardRef.current();
        } catch {
          // ignore
        }
      }
      try {
        const targetUrl = new URL(targetHref, window.location.href);
        if (targetUrl.origin === window.location.origin) {
          const localPath = targetUrl.pathname + targetUrl.search + targetUrl.hash;
          router.push(localPath);
        } else {
          window.location.href = targetHref;
        }
      } catch {
        window.location.href = targetHref;
      }
    }
  }, [router]);

  const cancelLeave = useCallback(() => {
    setShowConfirmDialog(false);
    pendingNavigationRef.current = null;
    pendingActionRef.current = null;
  }, []);

  const triggerConfirm = useCallback((action: () => void) => {
    if (isDirtyRef.current && !isSubmittingRef.current && !bypassRef.current) {
      pendingActionRef.current = action;
      pendingNavigationRef.current = null;
      setShowConfirmDialog(true);
    } else {
      action();
    }
  }, []);

  const bypassNavigation = useCallback(() => {
    bypassRef.current = true;
    isDirtyRef.current = false;
  }, []);

  const confirmDialog = useMemo(() => {
    if (!showConfirmDialog) return null;
    return (
      <ConfirmDialog
        isOpen={showConfirmDialog}
        onClose={cancelLeave}
        onConfirm={confirmLeave}
        title={title}
        description={description}
        cancelText={stayText}
        confirmText={discardText}
        confirmVariant="danger"
      />
    );
  }, [showConfirmDialog, cancelLeave, confirmLeave, title, description, stayText, discardText]);

  const ConfirmDialogComponent: React.FC = useCallback(() => {
    return <>{confirmDialog}</>;
  }, [confirmDialog]);

  return {
    showConfirmDialog,
    triggerConfirm,
    bypassNavigation,
    confirmLeave,
    cancelLeave,
    confirmDialog,
    ConfirmDialogComponent,
  };
}

