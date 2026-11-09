"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, canManageWeeklyMeetings } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import {
  Card,
  Button,
} from "@/components/ui";
import {
  WeeklyMeetingList,
  WeeklyMeetingFormModal,
} from "@/components/weekly-meeting";
import { weeklyMeetingApi, ApiClientError } from "@/lib/api-client";
import type { WeeklyMeetingItem, WeeklyMeetingPagination } from "@/types";

export default function WhatsUpMadaniListPage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const canManage = canManageWeeklyMeetings(user);

  // Meetings data & pagination state
  const [meetings, setMeetings] = useState<WeeklyMeetingItem[]>([]);
  const [pagination, setPagination] = useState<WeeklyMeetingPagination | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Admin create modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);

  // Fetch first page of meetings
  const loadMeetings = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await weeklyMeetingApi.getWeeklyMeetings({ page: 1, limit: 10 });
      setMeetings(res.items || []);
      setPagination(res.pagination);
      setCurrentPage(1);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat daftar catatan rapat mingguan.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Initial load on mount
  useEffect(() => {
    let isMounted = true;

    async function initData() {
      try {
        const res = await weeklyMeetingApi.getWeeklyMeetings({ page: 1, limit: 10 });
        if (isMounted) {
          setMeetings(res.items || []);
          setPagination(res.pagination);
          setCurrentPage(1);
          setIsLoading(false);
        }
      } catch (err) {
        if (isMounted) {
          const msg =
            err instanceof ApiClientError
              ? err.message
              : "Gagal memuat daftar catatan rapat mingguan.";
          setError(msg);
          setIsLoading(false);
        }
      }
    }

    initData();

    return () => {
      isMounted = false;
    };
  }, []);

  // Load next page ("Muat Lebih Banyak")
  const handleLoadMore = async () => {
    if (!pagination || currentPage >= pagination.total_pages || isLoadingMore) {
      return;
    }

    try {
      setIsLoadingMore(true);
      const nextPage = currentPage + 1;
      const res = await weeklyMeetingApi.getWeeklyMeetings({
        page: nextPage,
        limit: 10,
      });

      setMeetings((prev) => {
        const existingIds = new Set(prev.map((m) => m.meeting_id));
        const newUniqueItems = (res.items || []).filter(
          (m) => !existingIds.has(m.meeting_id)
        );
        return [...prev, ...newUniqueItems];
      });

      setPagination(res.pagination);
      setCurrentPage(nextPage);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat halaman berikutnya.";
      setError(msg);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleSelectMeeting = (meeting: WeeklyMeetingItem) => {
    router.push(`/dashboard/whats-up-madani/${meeting.meeting_id}`);
  };

  const handleCreateSuccess = async (newMeetingId?: number) => {
    setIsCreateModalOpen(false);
    await loadMeetings();
    if (newMeetingId) {
      router.push(`/dashboard/whats-up-madani/${newMeetingId}`);
    }
  };

  const hasMore = Boolean(pagination && currentPage < pagination.total_pages);

  return (
    <ProtectedRoute>
      <div className="min-h-screen flex flex-col bg-bg-page">
        {/* Navigation Navbar */}
        <TopNavbar
          user={
            user
              ? {
                  name: user.full_name,
                  email: user.email,
                  role: user.role.role_name.toUpperCase(),
                }
              : null
          }
          onLogoutClick={async () => {
            await logout();
          }}
        />

        {/* Main Content */}
        <main className="flex-1 py-6 sm:py-8">
          <PageContainer>
            <div className="space-y-6">
              {/* Breadcrumb / Back Link */}
              <div>
                <Link
                  href="/dashboard"
                  className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text-primary font-medium transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                  </svg>
                  Kembali ke Dashboard
                </Link>
              </div>

              {/* Page Title & Admin Action */}
              <div className="bg-white rounded-2xl p-6 border border-border-default/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-heading font-bold text-text-primary">
                    What&apos;s Up Madani
                  </h1>
                  <p className="text-sm text-text-muted mt-1 leading-relaxed max-w-2xl">
                    Riwayat agenda, hasil pembahasan notulen, dan dokumentasi rapat koordinasi mingguan tim Yayasan Madani Berkelanjutan.
                  </p>
                </div>

                {canManage && (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => setIsCreateModalOpen(true)}
                    className="shrink-0 self-start sm:self-auto bg-[#805534] hover:bg-[#6c472b] text-white"
                    leftIcon={
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                      </svg>
                    }
                  >
                    Tambah Rapat
                  </Button>
                )}
              </div>

              {/* Main List Section */}
              <Card className="p-6">
                <WeeklyMeetingList
                  meetings={meetings}
                  isLoading={isLoading}
                  isLoadingMore={isLoadingMore}
                  hasMore={hasMore}
                  totalItems={pagination?.total_items}
                  onLoadMore={handleLoadMore}
                  onSelectMeeting={handleSelectMeeting}
                  onCreateNew={canManage ? () => setIsCreateModalOpen(true) : undefined}
                  isAdmin={canManage}
                  error={error}
                  onRetry={loadMeetings}
                />
              </Card>
            </div>
          </PageContainer>
        </main>

        {/* Footer */}
        <Footer />
      </div>

      {/* Admin Create Form Modal */}
      {canManage && (
        <WeeklyMeetingFormModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onSuccess={handleCreateSuccess}
          mode="create"
        />
      )}
    </ProtectedRoute>
  );
}
