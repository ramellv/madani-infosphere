import React from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

export interface BrandLogoProps {
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
  withLabel?: boolean;
}

export function BrandLogo({
  className,
  size = "md",
  withLabel = true,
}: BrandLogoProps) {
  const sizeConfig = {
    sm: { width: 80, height: 27, imgClass: "h-6 sm:h-7", textClass: "text-base" },
    md: { width: 106, height: 36, imgClass: "h-8 sm:h-9", textClass: "text-lg sm:text-xl" },
    lg: { width: 140, height: 48, imgClass: "h-11 sm:h-12", textClass: "text-2xl" },
    xl: { width: 180, height: 61, imgClass: "h-14 sm:h-16", textClass: "text-3xl" },
  };

  const current = sizeConfig[size];

  return (
    <div className={cn("inline-flex items-center gap-2 select-none", className)}>
      <Image
        src="/logo.avif"
        alt="Yayasan Madani Berkelanjutan"
        width={current.width}
        height={current.height}
        className={cn("w-auto object-contain shrink-0", current.imgClass)}
        priority
      />
      {withLabel && (
        <span
          className={cn(
            "font-heading font-bold text-brown tracking-tight whitespace-nowrap",
            current.textClass
          )}
        >
          Infosphere
        </span>
      )}
    </div>
  );
}
