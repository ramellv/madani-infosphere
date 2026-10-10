"use client";

import React, { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { AvatarMenu, type UserProfileSummary } from "./AvatarMenu";
import { PageContainer } from "./PageContainer";
import { BrandLogo } from "@/components/ui";
import { cn } from "@/lib/utils";

export interface NavItem {
  label: string;
  href: string;
}

export const DEFAULT_NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/dashboard" },
  { label: "SOP & Guidelines", href: "/sop" },
  { label: "Program", href: "/program" },
  { label: "Knowledge Center", href: "/knowledge-center" },
];

export interface TopNavbarProps {
  user?: UserProfileSummary | null;
  navItems?: NavItem[];
  onLogoutClick?: () => void;
  onSearchClick?: () => void;
  className?: string;
}

export function TopNavbar({
  user,
  navItems = DEFAULT_NAV_ITEMS,
  onLogoutClick,
  onSearchClick,
  className,
}: TopNavbarProps) {
  const pathname = usePathname();
  const [isAvatarOpen, setIsAvatarOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const initials = user?.name
    ? user.name
      .split(" ")
      .map((part) => part[0])
      .slice(0, 2)
      .join("")
      .toUpperCase()
    : "MI";

  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full bg-white border-b border-border-default/80 shadow-2xs",
        className
      )}
    >
      <PageContainer maxWidth="full">
        <div className="flex h-16 items-center justify-between gap-4">
          {/* Left: Brand Identity */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/dashboard"
              className="flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown rounded-md py-1 transition-opacity hover:opacity-90"
            >
              <BrandLogo size="md" />
            </Link>
          </div>

          {/* Center: Desktop Navigation Links */}
          <nav
            aria-label="Navigasi Utama"
            className="hidden md:flex items-center h-full gap-1 lg:gap-2"
          >
            {navItems.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href !== "/dashboard" && pathname?.startsWith(item.href));

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "relative flex items-center h-full px-3.5 text-sm font-sans font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown",
                    isActive
                      ? "text-text-primary font-semibold"
                      : "text-text-muted hover:text-text-primary"
                  )}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      className="absolute bottom-0 left-0 right-0 h-[3px] bg-brown rounded-t-sm"
                      aria-hidden="true"
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right: Actions & User Avatar */}
          <div className="flex items-center gap-3">
            {/* Quick Search Trigger */}
            {onSearchClick && (
              <button
                type="button"
                onClick={onSearchClick}
                aria-label="Cari dokumen atau informasi"
                className="hidden sm:flex items-center gap-2 h-9 px-3 text-xs text-text-muted bg-gray-50 hover:bg-gray-100 border border-border-default rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown"
              >
                <svg
                  className="w-3.5 h-3.5 text-text-muted"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
                <span>Cari informasi...</span>
              </button>
            )}

            {/* User Profile Avatar / Menu Trigger */}
            {user ? (
              <div className="relative">
                <button
                  type="button"
                  id="avatar-menu-button"
                  aria-haspopup="menu"
                  aria-expanded={isAvatarOpen}
                  aria-label={`Menu profil ${user.name}`}
                  onClick={() => setIsAvatarOpen((prev) => !prev)}
                  className="relative flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown focus-visible:ring-offset-2 transition-transform active:scale-95"
                >
                  {user.avatarUrl ? (
                    <Image
                      src={user.avatarUrl}
                      alt={user.name}
                      width={40}
                      height={40}
                      unoptimized
                      className="w-full h-full rounded-full object-cover border border-primary/30"
                    />
                  ) : (
                    <div className="w-full h-full rounded-full bg-primary-light text-primary-dark font-heading font-bold flex items-center justify-center text-xs sm:text-sm border border-primary/40">
                      {initials}
                    </div>
                  )}
                  {/* Status Indicator */}
                  <span
                    className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 border-2 border-white rounded-full"
                    aria-hidden="true"
                  />
                </button>

                <AvatarMenu
                  user={user}
                  isOpen={isAvatarOpen}
                  onClose={() => setIsAvatarOpen(false)}
                  onLogoutClick={onLogoutClick}
                />
              </div>
            ) : (
              <Link
                href="/login"
                className="text-sm font-semibold text-brown hover:text-brown-hover px-3 py-1.5 rounded-md hover:bg-brown/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown"
              >
                Masuk
              </Link>
            )}

            {/* Mobile Menu Hamburger Button */}
            <button
              type="button"
              aria-label={isMobileMenuOpen ? "Tutup menu" : "Buka menu navigasi"}
              aria-expanded={isMobileMenuOpen}
              onClick={() => setIsMobileMenuOpen((prev) => !prev)}
              className="flex md:hidden p-2 rounded-lg text-text-muted hover:text-text-primary hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown transition-colors"
            >
              {isMobileMenuOpen ? (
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
              ) : (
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
                    d="M4 6h16M4 12h16M4 18h16"
                  />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Navigation */}
        {isMobileMenuOpen && (
          <nav
            aria-label="Navigasi Seluler"
            className="md:hidden border-t border-gray-100 py-3 flex flex-col gap-1 animate-fadeIn"
          >
            {navItems.map((item) => {
              const isActive =
                pathname === item.href ||
                (item.href !== "/dashboard" && pathname?.startsWith(item.href));

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={cn(
                    "px-3 py-2 rounded-lg text-sm font-sans transition-colors",
                    isActive
                      ? "bg-primary-light/40 text-brown font-semibold"
                      : "text-text-primary hover:bg-gray-50"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}
      </PageContainer>
    </header>
  );
}
