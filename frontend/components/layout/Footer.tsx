import React from "react";
import { PageContainer } from "./PageContainer";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { cn } from "@/lib/utils";

export interface FooterProps extends React.HTMLAttributes<HTMLElement> {
  className?: string;
}

export function Footer({ className, ...props }: FooterProps) {
  const currentYear = new Date().getFullYear();

  return (
    <footer
      className={cn(
        "w-full border-t border-border-default bg-white/60 py-6 mt-auto text-sm font-sans",
        className
      )}
      {...props}
    >
      <PageContainer maxWidth="full">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
          {/* Brand Name */}
          <div className="flex items-center gap-2">
            <BrandLogo size="sm" />
          </div>

          {/* Copyright */}
          <p className="text-xs sm:text-sm text-text-muted">
            © {currentYear} Yayasan Madani Berkelanjutan. Seluruh hak cipta dilindungi.
          </p>
        </div>
      </PageContainer>
    </footer>
  );
}
