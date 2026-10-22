"use client";

import React from "react";
import { Modal } from "./Modal";
import { Button } from "./Button";

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  confirmVariant?: "primary" | "danger";
  confirmIcon?: React.ReactNode;
  isLoading?: boolean;
  children?: React.ReactNode;
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = "Konfirmasi",
  cancelText = "Batal",
  confirmVariant = "primary",
  confirmIcon,
  isLoading = false,
  children,
}: ConfirmDialogProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      description={description}
      maxWidth="md"
      footer={
        <div className="flex w-full items-center justify-center gap-3">
          <Button
            type="button"
            variant="outline"
            className="flex-1 min-w-[120px] max-w-[180px] justify-center whitespace-nowrap text-center"
            onClick={onClose}
            disabled={isLoading}
          >
            {cancelText}
          </Button>
          <Button
            type="button"
            variant={confirmVariant}
            className="flex-1 min-w-[120px] max-w-[180px] justify-center whitespace-nowrap text-center"
            onClick={onConfirm}
            isLoading={isLoading}
            leftIcon={confirmIcon}
          >
            {confirmText}
          </Button>
        </div>
      }
    >
      {children}
    </Modal>
  );
}
