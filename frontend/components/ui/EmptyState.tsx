import React from "react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  className,
  ...props
}: EmptyStateProps) {
  const defaultIcon = (
    <svg
      className="w-10 h-10 text-gray-400"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
        d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
      />
    </svg>
  );

  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center w-full mx-auto select-none",
        compact ? "py-8 px-4" : "py-16 px-6",
        className
      )}
      {...props}
    >
      <div
        className="mb-3.5 flex items-center justify-center w-14 h-14 rounded-full bg-gray-50 border border-gray-100 text-text-muted"
        aria-hidden="true"
      >
        {icon || defaultIcon}
      </div>

      <h3 className="font-heading font-semibold text-base sm:text-lg text-text-primary mb-1.5 tracking-tight max-w-md">
        {title}
      </h3>

      {description && (
        <p className="font-sans text-sm text-text-muted max-w-sm sm:max-w-md leading-relaxed mb-4">
          {description}
        </p>
      )}

      {action && <div className="mt-2 flex items-center gap-3">{action}</div>}
    </div>
  );
}
