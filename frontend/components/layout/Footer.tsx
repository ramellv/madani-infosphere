import React from "react";
import Link from "next/link";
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

          {/* Legal / Help Links */}
          <div className="flex items-center gap-5 text-xs sm:text-sm text-text-muted">
            <Link
              href="/privacy-policy"
              className="hover:text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown rounded"
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms-of-service"
              className="hover:text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown rounded"
            >
              Terms of Service
            </Link>
            <Link
              href="/help-center"
              className="hover:text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown rounded"
            >
              Help Center
            </Link>
          </div>
        </div>
      </PageContainer>
    </footer>
  );
}
