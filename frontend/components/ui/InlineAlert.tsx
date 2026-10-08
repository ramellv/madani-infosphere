import React from "react";
import { cn } from "@/lib/utils";

export interface InlineAlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "error" | "warning" | "success" | "info";
  title?: string;
  onClose?: () => void;
  closeLabel?: string;
}

export function InlineAlert({
  variant = "error",
  title,
  children,
  className,
  onClose,
  closeLabel = "Tutup notifikasi",
  ...props
}: InlineAlertProps) {
  const variantStyles = {
    error: {
      container: "bg-[#FDF2F2] border-l-4 border-error text-[#991B1B]",
      iconColor: "text-error",
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="10" strokeWidth="2" />
          <path strokeWidth="2" strokeLinecap="round" d="M12 8v4m0 4h.01" />
        </svg>
      ),
    },
    warning: {
      container: "bg-[#FFFBEB] border-l-4 border-warning text-[#92400E]",
      iconColor: "text-warning",
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
      ),
    },
    success: {
      container: "bg-[#F0FDF4] border-l-4 border-success text-[#166534]",
      iconColor: "text-success",
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="10" strokeWidth="2" />
          <path strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4" />
        </svg>
      ),
    },
    info: {
      container: "bg-[#F0F9FF] border-l-4 border-info text-[#075985]",
      iconColor: "text-info",
      icon: (
        <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="10" strokeWidth="2" />
          <path strokeWidth="2" strokeLinecap="round" d="M12 16v-4m0-4h.01" />
        </svg>
      ),
    },
  };

  const current = variantStyles[variant];

  return (
    <div
      role="alert"
      className={cn(
        "rounded-md p-3.5 flex items-start gap-3 text-sm font-sans transition-all",
        current.container,
        className
      )}
      {...props}
    >
      <div className={cn("mt-0.5 shrink-0", current.iconColor)} aria-hidden="true">
        {current.icon}
      </div>

      <div className="flex-1 min-w-0">
        {title && <h4 className="font-semibold text-sm mb-0.5 tracking-tight">{title}</h4>}
        <div className="text-sm leading-relaxed break-words">{children}</div>
      </div>

      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={closeLabel}
          className="shrink-0 p-1 -mr-1 -mt-1 rounded text-gray-500 hover:text-gray-800 hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}
    </div>
  );
}
