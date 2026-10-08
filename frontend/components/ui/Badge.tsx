import React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "success" | "warning" | "error" | "neutral" | "admin" | "info" | "primary";
  size?: "sm" | "md";
}

export function Badge({
  className,
  variant = "neutral",
  size = "md",
  children,
  ...props
}: BadgeProps) {
  const variantStyles = {
    primary: "bg-primary-light text-primary-dark border border-primary/30",
    admin: "bg-[#719E32] text-white font-bold tracking-wider",
    success: "bg-green-100 text-green-800 border border-green-200",
    warning: "bg-amber-100 text-amber-900 border border-amber-200",
    error: "bg-red-100 text-red-800 border border-red-200",
    neutral: "bg-gray-100 text-gray-700 border border-gray-200",
    info: "bg-blue-100 text-blue-800 border border-blue-200",
  };

  const sizeStyles = {
    sm: "px-2 py-0.5 text-[11px]",
    md: "px-2.5 py-1 text-xs",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center font-sans font-semibold rounded-full uppercase leading-none select-none transition-colors",
        sizeStyles[size],
        variantStyles[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
