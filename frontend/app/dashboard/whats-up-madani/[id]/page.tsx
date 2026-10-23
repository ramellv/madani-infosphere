"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import {
  Card,
  Button,
  InlineAlert,
  ConfirmDialog,
  EmptyState,
} from "@/components/ui";
import {
  WeeklyMeetingDetail,
  WeeklyMeetingFormModal,
} from "@/components/weekly-meeting";
import { weeklyMeetingApi, ApiClientError } from "@/lib/api-client";
import type { WeeklyMeetingItem } from "@/types";

export default function WhatsUpMadaniDetailPage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const params = useParams();
  const rawId = params?.id;
  const meetingId = typeof rawId === "string" ? parseInt(rawId, 10) : Number(rawId);

  const isAdmin = user?.role?.role_id === 1;

  // Meeting data state
  const [meeting, setMeeting] = useState<WeeklyMeetingItem | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Admin edit modal state
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);

  // Admin delete dialog state
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Reload meeting detail after update
  const reloadMeetingDetail = useCallback(async () => {
    if (!meetingId || isNaN(meetingId) || meetingId <= 0) return;

    try {
      setIsLoading(true);
      setError(null);
      const data = await weeklyMeetingApi.getWeeklyMeetingById(meetingId);
      setMeeting(data);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal memuat detail catatan rapat.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [meetingId]);

  // Initial load on mount or when meetingId changes
  useEffect(() => {
    let isMounted = true;

    async function initDetail() {
      if (!meetingId || isNaN(meetingId) || meetingId <= 0) {
        if (isMounted) {
          setError("ID catatan rapat tidak valid.");
          setIsLoading(false);
        }
        return;
      }

      try {
        const data = await weeklyMeetingApi.getWeeklyMeetingById(meetingId);
        if (isMounted) {
          setMeeting(data);
          setError(null);
          setIsLoading(false);
        }
      } catch (err) {
        if (isMounted) {
          const msg =
            err instanceof ApiClientError
              ? err.message
              : "Gagal memuat detail catatan rapat.";
          setError(msg);
          setIsLoading(false);
        }
      }
    }

    initDetail();

    return () => {
      isMounted = false;
    };
  }, [meetingId]);

  // Handle edit success
  const handleEditSuccess = async () => {
    await reloadMeetingDetail();
  };

  // Handle delete meeting
  const handleConfirmDelete = async () => {
    if (!meeting) return;

    try {
      setIsDeleting(true);
      setDeleteError(null);
      await weeklyMeetingApi.deleteWeeklyMeeting(meeting.meeting_id);
      setIsDeleteDialogOpen(false);
      router.push("/dashboard/whats-up-madani");
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal menghapus catatan rapat.";
      setDeleteError(msg);
    } finally {
      setIsDeleting(false);
    }
  };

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
          <PageContainer maxWidth="xl">
            <div className="space-y-6">
              {/* Breadcrumb / Back Link */}
              <div>
                <Link
                  href="/dashboard/whats-up-madani"
                  className="inline-flex items-center gap-1.5 text-xs text-text-muted hover:text-text-primary font-medium transition-colors"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                  </svg>
                  Kembali ke Daftar Catatan Rapat
                </Link>
              </div>

              {/* Error Banner */}
              {deleteError && (
                <InlineAlert variant="error" title="Kesalahan Penghapusan">
                  {deleteError}
                </InlineAlert>
              )}

              {/* Main Card */}
              <Card className="p-6 sm:p-8">
                {isLoading ? (
                  <div className="space-y-6 animate-pulse" aria-label="Memuat detail rapat...">
                    <div className="flex items-center justify-between pb-4 border-b border-gray-100">
                      <div className="h-6 w-32 bg-gray-200 rounded" />
                      <div className="h-8 w-24 bg-gray-200 rounded" />
                    </div>
                    <div className="h-4 w-40 bg-gray-200 rounded" />
                    <div className="h-8 w-3/4 bg-gray-200 rounded" />
                    <div className="h-28 w-full bg-gray-100 rounded-xl" />
                    <div className="h-32 w-full bg-gray-100 rounded-xl" />
                  </div>
                ) : error ? (
                  <div className="py-12">
                    <EmptyState
                      title="Catatan Rapat Tidak Ditemukan"
                      description={error}
                      action={
                        <Button
                          type="button"
                          variant="primary"
                          onClick={() => router.push("/dashboard/whats-up-madani")}
                          className="bg-[#805534] hover:bg-[#6c472b] text-white"
                        >
                          Kembali ke Daftar Rapat
                        </Button>
                      }
                    />
                  </div>
                ) : meeting ? (
                  <WeeklyMeetingDetail
                    meeting={meeting}
                    onBack={() => router.push("/dashboard/whats-up-madani")}
                    onEdit={isAdmin ? () => setIsEditModalOpen(true) : undefined}
                    onDelete={isAdmin ? () => setIsDeleteDialogOpen(true) : undefined}
                    onDocumentUpdated={reloadMeetingDetail}
                    isAdmin={isAdmin}
                    isDeleting={isDeleting}
                  />
                ) : null}
              </Card>
            </div>
          </PageContainer>
        </main>

        {/* Footer */}
        <Footer />
      </div>

      {/* Admin Edit Form Modal */}
      {isAdmin && meeting && (
        <WeeklyMeetingFormModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSuccess={handleEditSuccess}
          mode="edit"
          initialData={meeting}
        />
      )}

      {/* Admin Delete Confirmation Dialog */}
      {isAdmin && meeting && (
        <ConfirmDialog
          isOpen={isDeleteDialogOpen}
          onClose={() => {
            if (!isDeleting) {
              setIsDeleteDialogOpen(false);
              setDeleteError(null);
            }
          }}
          onConfirm={handleConfirmDelete}
          title="Hapus Catatan Rapat?"
          description={`Apakah Anda yakin ingin menghapus catatan rapat "${meeting.agenda}"? Semua notulen dan foto terkait akan dihapus secara permanen.`}
          confirmText="Hapus Rapat"
          cancelText="Batal"
          confirmVariant="danger"
          isLoading={isDeleting}
        />
      )}
    </ProtectedRoute>
  );
}
