import React from "react";
import { cn } from "@/lib/utils";

export interface PageContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl" | "7xl" | "full";
}

export function PageContainer({
  maxWidth = "full",
  className,
  children,
  ...props
}: PageContainerProps) {
  const maxWidthStyles = {
    sm: "max-w-screen-sm mx-auto",
    md: "max-w-screen-md mx-auto",
    lg: "max-w-screen-lg mx-auto",
    xl: "max-w-screen-xl mx-auto",
    "2xl": "max-w-screen-2xl mx-auto",
    "7xl": "max-w-7xl mx-auto",
    full: "w-full",
  };

  return (
    <div
      className={cn(
        "w-full px-4 sm:px-6 lg:px-8",
        maxWidthStyles[maxWidth],
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
