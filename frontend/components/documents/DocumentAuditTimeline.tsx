"use client";

import React, { useState, useEffect, useCallback } from "react";
import { documentApi, ApiClientError } from "@/lib/api-client";
import type { DocumentAuditTrailItem } from "@/types";

export interface DocumentAuditTimelineProps {
  documentId: number;
}

function formatIndonesianDateTime(isoDate: string): string {
  try {
    const d = new Date(isoDate);
    if (isNaN(d.getTime())) return isoDate;

    const dateStr = new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(d);

    const timeStr = new Intl.DateTimeFormat("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).format(d).replace(":", ".");

    return `${dateStr}, ${timeStr}`;
  } catch {
    return isoDate;
  }
}

function getEventConfig(action: DocumentAuditTrailItem["action"]) {
  switch (action) {
    case "DOCUMENT_UPLOADED":
      return {
        label: "Dokumen diunggah",
        dotColor: "bg-emerald-600 ring-emerald-100",
      };
    case "DOCUMENT_DELETED":
      return {
        label: "Dokumen dihapus",
        dotColor: "bg-rose-500 ring-rose-100",
      };
    case "DOCUMENT_RESTORED":
      return {
        label: "Dokumen dipulihkan",
        dotColor: "bg-sky-600 ring-sky-100",
      };
    case "DOCUMENT_PHOTOS_ADDED":
      return {
        label: "Foto Lampiran Ditambahkan",
        dotColor: "bg-amber-600 ring-amber-100",
      };
    case "DOCUMENT_PHOTO_DELETED":
      return {
        label: "Foto Lampiran Dihapus",
        dotColor: "bg-orange-500 ring-orange-100",
      };
    default:
      return {
        label: "Aktivitas dokumen",
        dotColor: "bg-gray-400 ring-gray-100",
      };
  }
}

export function DocumentAuditTimeline({ documentId }: DocumentAuditTimelineProps) {
  const [items, setItems] = useState<DocumentAuditTrailItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTrail = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const data = await documentApi.getDocumentAuditTrail(documentId);
      setItems(data);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat riwayat dokumen.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    fetchTrail();
  }, [fetchTrail]);

  return (
    <div className="flex flex-col gap-2.5">
      <h4 className="text-xs font-semibold text-text-muted uppercase tracking-wider">
        Riwayat Dokumen
      </h4>

      {isLoading ? (
        <div className="flex items-center gap-2 py-2 text-xs text-text-muted animate-pulse">
          <span className="w-2 h-2 rounded-full bg-gray-400 animate-ping" />
          <span>Memuat riwayat dokumen...</span>
        </div>
      ) : error ? (
        <div className="flex items-center justify-between text-xs text-red-700 bg-red-50/70 p-2.5 rounded-lg border border-red-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={fetchTrail}
            className="font-semibold text-brown hover:underline ml-2 shrink-0 cursor-pointer"
          >
            Coba lagi
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="text-xs text-text-muted italic py-1">
          Belum ada riwayat dokumen.
        </p>
      ) : (
        <div
          className="max-h-64 sm:max-h-72 overflow-y-auto pr-2 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/40 rounded-lg"
          tabIndex={items.length > 4 ? 0 : undefined}
          role="region"
          aria-label="Daftar riwayat aktivitas dokumen"
        >
          <div className="relative pl-3 mt-1" role="list">
            {/* Vertical continuous line */}
            <div className="absolute top-2 bottom-2 left-[19px] w-[1.5px] bg-gray-200" />

            <div className="flex flex-col gap-3.5">
              {items.map((item) => {
                const { label, dotColor } = getEventConfig(item.action);
                const actorName = item.actor?.name || "Pengguna";
                const formattedDate = formatIndonesianDateTime(item.created_at);

                return (
                  <div
                    key={item.activity_log_id}
                    className="relative flex items-start gap-3 text-xs"
                    role="listitem"
                  >
                    {/* Dot */}
                    <div
                      className={`relative z-10 w-2.5 h-2.5 rounded-full shrink-0 mt-1 ring-4 ${dotColor}`}
                      aria-hidden="true"
                    />

                    {/* Content */}
                    <div className="flex flex-col min-w-0 leading-tight">
                      <span className="font-semibold text-text-primary">
                        {label}
                      </span>
                      <span className="text-[11px] text-text-muted mt-0.5 truncate">
                        {actorName} · {formattedDate}
                      </span>
                      {item.action === "DOCUMENT_PHOTOS_ADDED" && item.metadata && typeof item.metadata.photo_count === "number" && (
                        <span className="text-[11px] text-text-secondary mt-0.5 truncate">
                          {item.metadata.photo_count} foto
                          {Array.isArray(item.metadata.file_names) && item.metadata.file_names.length > 0
                            ? ` (${item.metadata.file_names.join(", ")})`
                            : ""}
                        </span>
                      )}
                      {item.action === "DOCUMENT_PHOTO_DELETED" && item.metadata && typeof item.metadata.file_name === "string" && (
                        <span className="text-[11px] text-text-secondary mt-0.5 truncate">
                          {item.metadata.file_name}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

