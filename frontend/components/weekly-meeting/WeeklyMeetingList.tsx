"use client";

import React from "react";
import { Button, Badge, EmptyState, InlineAlert } from "@/components/ui";
import type { WeeklyMeetingItem } from "@/types";

export interface WeeklyMeetingListProps {
  meetings: WeeklyMeetingItem[];
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  totalItems?: number;
  onLoadMore: () => void;
  onSelectMeeting: (meeting: WeeklyMeetingItem) => void;
  onCreateNew?: () => void;
  isAdmin: boolean;
  error: string | null;
  onRetry?: () => void;
}

function formatIndonesianDate(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}

export function WeeklyMeetingList({
  meetings,
  isLoading,
  isLoadingMore,
  hasMore,
  totalItems,
  onLoadMore,
  onSelectMeeting,
  onCreateNew,
  isAdmin,
  error,
  onRetry,
}: WeeklyMeetingListProps) {
  return (
    <div className="space-y-5">
      {/* List Action / Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-default/60">
        <div>
          <h2 className="text-lg font-heading font-bold text-text-primary">
            Daftar Catatan Rapat
          </h2>
          <p className="text-xs text-text-muted mt-0.5">
            {totalItems !== undefined
              ? `Menampilkan ${meetings.length} dari ${totalItems} catatan pertemuan mingguan.`
              : "Riwayat notulen dan dokumentasi rapat koordinasi tim."}
          </p>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <InlineAlert variant="error" title="Gagal Memuat Rapat">
          <div className="flex items-center justify-between gap-3">
            <span>{error}</span>
            {onRetry && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetry}
                className="h-7 px-2.5 text-xs shrink-0"
              >
                Coba Lagi
              </Button>
            )}
          </div>
        </InlineAlert>
      )}

      {/* Initial Loading Skeletons */}
      {isLoading && meetings.length === 0 && (
        <div className="space-y-3" aria-label="Memuat daftar rapat...">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-white rounded-xl p-5 border border-border-default/70 shadow-2xs animate-pulse space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="h-4 w-32 bg-gray-200 rounded" />
                <div className="h-4 w-16 bg-gray-200 rounded-full" />
              </div>
              <div className="h-5 w-3/4 bg-gray-200 rounded" />
              <div className="h-4 w-full bg-gray-100 rounded" />
              <div className="pt-2 flex items-center justify-between border-t border-gray-100">
                <div className="h-4 w-24 bg-gray-200 rounded" />
                <div className="h-4 w-12 bg-gray-200 rounded" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !error && meetings.length === 0 && (
        <div className="py-8">
          <EmptyState
            title="Belum Ada Catatan Rapat"
            description="Belum ada riwayat rapat mingguan 'What's up Madani' yang tersimpan di sistem."
            action={
              isAdmin && onCreateNew ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={onCreateNew}
                  className="bg-[#805534] hover:bg-[#6c472b] text-white"
                >
                  + Tambah Rapat Baru
                </Button>
              ) : undefined
            }
          />
        </div>
      )}

      {/* Meeting Cards List */}
      {meetings.length > 0 && (
        <div className="space-y-3.5" role="feed" aria-busy={isLoadingMore}>
          {meetings.map((meeting) => {
            const hasPhotos = meeting.photos && meeting.photos.length > 0;
            const creatorInitial = (meeting.creator?.full_name || "M")
              .trim()
              .charAt(0)
              .toUpperCase();

            return (
              <div
                key={meeting.meeting_id}
                role="button"
                tabIndex={0}
                aria-label={`Rapat tanggal ${formatIndonesianDate(meeting.meeting_date)}: ${meeting.agenda}`}
                onClick={() => onSelectMeeting(meeting)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectMeeting(meeting);
                  }
                }}
                className="group relative bg-white rounded-xl p-4 sm:p-5 border border-border-default/80 shadow-2xs hover:shadow-md hover:border-[#805534]/50 transition-all duration-200 cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#805534]"
              >
                {/* Top Row: Date & Photos Badge */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-200/60">
                      <svg className="w-3.5 h-3.5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      {formatIndonesianDate(meeting.meeting_date)}
                    </span>
                  </div>

                  {hasPhotos && (
                    <Badge variant="primary" size="sm" className="bg-[#88AE41]/15 text-[#366B14] border-[#88AE41]/30 text-[11px] font-medium flex items-center gap-1">
                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                      {meeting.photos.length} Foto
                    </Badge>
                  )}
                </div>

                {/* Agenda */}
                <h3 className="font-heading font-bold text-base text-text-primary line-clamp-2 group-hover:text-[#805534] transition-colors leading-snug">
                  {meeting.agenda}
                </h3>

                {/* Summary Snippet */}
                <p className="font-sans text-xs sm:text-sm text-text-muted line-clamp-2 mt-2 leading-relaxed">
                  {meeting.summary ? meeting.summary : "Tidak ada ringkasan notulen tertulis."}
                </p>

                {/* Bottom Row: Creator and Detail Affordance */}
                <div className="mt-4 pt-3 border-t border-border-default/60 flex items-center justify-between text-xs text-text-muted">
                  <div className="flex items-center gap-2 overflow-hidden">
                    <div className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-[10px] shrink-0">
                      {creatorInitial}
                    </div>
                    <span className="truncate max-w-[150px] sm:max-w-[200px]" title={meeting.creator?.full_name}>
                      {meeting.creator?.full_name || "Staf Madani"}
                    </span>
                  </div>

                  <span className="inline-flex items-center gap-1 text-[#805534] font-medium group-hover:translate-x-0.5 transition-transform text-xs">
                    Lihat Notulen
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination / Load More Button */}
      {hasMore && (
        <div className="pt-2 flex justify-center">
          <Button
            type="button"
            variant="outline"
            size="md"
            onClick={onLoadMore}
            isLoading={isLoadingMore}
            disabled={isLoadingMore}
            className="w-full sm:w-auto min-w-[180px] border-[#805534]/40 text-[#805534] hover:bg-[#805534]/10"
          >
            {isLoadingMore ? "Memuat..." : "Muat Lebih Banyak"}
          </Button>
        </div>
      )}

      {!hasMore && meetings.length > 0 && (
        <p className="text-center text-xs text-text-muted pt-2">
          Semua catatan rapat telah ditampilkan ({meetings.length} rapat).
        </p>
      )}
    </div>
  );
}
