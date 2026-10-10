"use client";

import React, { useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";

export interface UserProfileSummary {
  name: string;
  email: string;
  role: "ADMIN" | "STAFF" | string;
  avatarUrl?: string;
}

export interface AvatarMenuProps {
  user: UserProfileSummary;
  isOpen: boolean;
  onClose: () => void;
  onLogoutClick?: () => void;
  settingsHref?: string;
  adminPanelHref?: string;
  kelolaContactPersonHref?: string;
  className?: string;
}

export function AvatarMenu({
  user,
  isOpen,
  onClose,
  onLogoutClick,
  settingsHref = "/pengaturan",
  adminPanelHref = "/kelola-sistem",
  kelolaContactPersonHref = "/kelola-contact-person",
  className,
}: AvatarMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click & ESC key
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const triggerBtn = document.getElementById("avatar-menu-button");
      if (triggerBtn && triggerBtn.contains(target)) {
        return;
      }
      if (menuRef.current && !menuRef.current.contains(target)) {
        onClose();
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isAdmin = user.role.toUpperCase() === "ADMIN";
  const initials = user.name
    ? user.name
        .split(" ")
        .map((part) => part[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "U";

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-orientation="vertical"
      aria-label="Menu profil pengguna"
      className={cn(
        "absolute right-0 top-full mt-2 w-72 sm:w-80 rounded-2xl bg-white shadow-xl border border-gray-100 overflow-hidden z-50 animate-scaleIn origin-top-right",
        className
      )}
    >
      {/* Header Profile Info */}
      <div className="p-4 flex items-center gap-3">
        {user.avatarUrl ? (
          <Image
            src={user.avatarUrl}
            alt={user.name}
            width={48}
            height={48}
            unoptimized
            className="w-12 h-12 rounded-full object-cover border border-gray-200"
          />
        ) : (
          <div
            className="w-12 h-12 rounded-full bg-primary-light text-primary-dark font-heading font-bold flex items-center justify-center text-sm border border-primary/20 shrink-0"
            aria-hidden="true"
          >
            {initials}
          </div>
        )}

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <span className="font-heading font-semibold text-text-primary text-sm sm:text-base truncate">
              {user.name}
            </span>
            <Badge variant="admin" size="sm" className="shrink-0 text-[10px]">
              {user.role}
            </Badge>
          </div>
          <p className="text-xs text-text-muted truncate font-sans" title={user.email}>
            {user.email}
          </p>
        </div>
      </div>

      <div className="h-[1px] bg-gray-100" />

      {/* Menu Actions */}
      <div className="p-1.5 flex flex-col gap-0.5">
        <Link
          href={settingsHref}
          role="menuitem"
          onClick={onClose}
          className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-text-primary hover:bg-[#F8FBF0] hover:text-brown transition-colors group"
        >
          {/* User Settings Icon */}
          <svg
            className="w-4 h-4 text-gray-500 group-hover:text-brown transition-colors shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.8"
              d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
            />
          </svg>
          <span className="font-sans font-medium">Pengaturan</span>
        </Link>

        {isAdmin && (
          <>
            <Link
              href={adminPanelHref}
              role="menuitem"
              onClick={onClose}
              className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm text-text-primary hover:bg-[#F8FBF0] hover:text-brown transition-colors group"
            >
              <div className="flex items-center gap-3">
                {/* Shield Icon */}
                <svg
                  className="w-4 h-4 text-gray-500 group-hover:text-brown transition-colors shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                    d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                  />
                </svg>
                <span className="font-sans font-medium">Kelola Sistem</span>
              </div>
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-100 text-amber-800 tracking-wider">
                ADMIN
              </span>
            </Link>

            <Link
              href={kelolaContactPersonHref}
              role="menuitem"
              onClick={onClose}
              className="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm text-text-primary hover:bg-[#F8FBF0] hover:text-brown transition-colors group"
            >
              <div className="flex items-center gap-3">
                {/* Users Contact Icon */}
                <svg
                  className="w-4 h-4 text-gray-500 group-hover:text-brown transition-colors shrink-0"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                    d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                  />
                </svg>
                <span className="font-sans font-medium">Kelola Contact Person</span>
              </div>
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-100 text-amber-800 tracking-wider">
                ADMIN
              </span>
            </Link>
          </>
        )}
      </div>

      <div className="h-[1px] bg-gray-100" />

      {/* Logout Action */}
      <div className="p-1.5">
        <button
          type="button"
          role="menuitem"
          onClick={() => {
            onClose();
            if (onLogoutClick) onLogoutClick();
          }}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-[#B91C1C] hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error transition-colors"
        >
          {/* Logout Icon */}
          <svg
            className="w-4 h-4 shrink-0"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
            />
          </svg>
          <span className="font-sans font-semibold">Keluar (Logout)</span>
        </button>
      </div>
    </div>
  );
}
