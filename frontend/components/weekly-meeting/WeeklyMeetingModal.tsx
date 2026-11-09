"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Modal, ConfirmDialog, InlineAlert } from "@/components/ui";
import { WeeklyMeetingList } from "./WeeklyMeetingList";
import { WeeklyMeetingDetail } from "./WeeklyMeetingDetail";
import { WeeklyMeetingFormModal } from "./WeeklyMeetingFormModal";
import { weeklyMeetingApi, ApiClientError } from "@/lib/api-client";
import { useAuth, canManageWeeklyMeetings } from "@/lib/auth";
import type { WeeklyMeetingItem, WeeklyMeetingPagination } from "@/types";

export interface WeeklyMeetingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStatsUpdate?: () => void;
}

function WeeklyMeetingModalContent({
  isOpen,
  onClose,
  onStatsUpdate,
}: WeeklyMeetingModalProps) {
  const { user } = useAuth();
  const canManage = canManageWeeklyMeetings(user);

  // View state: 'list' | 'detail'
  const [activeView, setActiveView] = useState<"list" | "detail">("list");
  const [selectedMeeting, setSelectedMeeting] = useState<WeeklyMeetingItem | null>(null);

  // Meetings data & pagination
  const [meetings, setMeetings] = useState<WeeklyMeetingItem[]>([]);
  const [pagination, setPagination] = useState<WeeklyMeetingPagination | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Form modal state (Create / Edit)
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editingMeeting, setEditingMeeting] = useState<WeeklyMeetingItem | null>(null);

  // Delete confirmation dialog state
  const [meetingToDelete, setMeetingToDelete] = useState<WeeklyMeetingItem | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Load first page of meetings (used for retry or refresh after mutate)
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
          : "Gagal memuat catatan rapat mingguan.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Fetch initial data on mount without synchronous setState in effect
  useEffect(() => {
    let isMounted = true;
    async function initMeetings() {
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
              : "Gagal memuat catatan rapat mingguan.";
          setError(msg);
          setIsLoading(false);
        }
      }
    }

    initMeetings();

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
        // Prevent duplicate IDs when appending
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

  // Open detail view for a meeting
  const handleSelectMeeting = async (meeting: WeeklyMeetingItem) => {
    setSelectedMeeting(meeting);
    setActiveView("detail");

    // Proactively fetch single item to ensure complete photos and latest details
    try {
      const fresh = await weeklyMeetingApi.getWeeklyMeetingById(meeting.meeting_id);
      setSelectedMeeting(fresh);
      // Also update in list if present
      setMeetings((prev) =>
        prev.map((m) => (m.meeting_id === fresh.meeting_id ? fresh : m))
      );
    } catch {
      // Fallback to currently selected meeting
    }
  };

  // Open create form
  const handleOpenCreate = () => {
    setFormMode("create");
    setEditingMeeting(null);
    setIsFormOpen(true);
  };

  // Open edit form
  const handleOpenEdit = (meeting: WeeklyMeetingItem) => {
    setFormMode("edit");
    setEditingMeeting(meeting);
    setIsFormOpen(true);
  };

  // Handle successful form submission (create or edit)
  const handleFormSuccess = async (savedMeetingId: number) => {
    // Reload list to get fresh items & pagination
    await loadMeetings();

    // If currently viewing detail of the edited meeting, fetch updated detail
    if (activeView === "detail" && selectedMeeting?.meeting_id === savedMeetingId) {
      try {
        const fresh = await weeklyMeetingApi.getWeeklyMeetingById(savedMeetingId);
        setSelectedMeeting(fresh);
      } catch {
        // ignore
      }
    }

    // Trigger dashboard statistics update
    onStatsUpdate?.();
  };

  // Confirm delete meeting
  const handleRequestDelete = (meeting: WeeklyMeetingItem) => {
    setMeetingToDelete(meeting);
    setDeleteError(null);
  };

  const handleConfirmDelete = async () => {
    if (!meetingToDelete) return;

    try {
      setIsDeleting(true);
      setDeleteError(null);
      await weeklyMeetingApi.deleteWeeklyMeeting(meetingToDelete.meeting_id);

      // Remove from list
      setMeetings((prev) =>
        prev.filter((m) => m.meeting_id !== meetingToDelete.meeting_id)
      );

      // Update pagination total count
      setPagination((prev) =>
        prev ? { ...prev, total_items: Math.max(0, prev.total_items - 1) } : null
      );

      // If we were in detail view of deleted meeting, return to list
      if (selectedMeeting?.meeting_id === meetingToDelete.meeting_id) {
        setSelectedMeeting(null);
        setActiveView("list");
      }

      setMeetingToDelete(null);
      onStatsUpdate?.();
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

  const hasMore = Boolean(
    pagination && currentPage < pagination.total_pages
  );

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={
          activeView === "detail"
            ? "Detail Catatan Rapat"
            : "What's up Madani (Weekly Meeting)"
        }
        description={
          activeView === "detail"
            ? "Informasi lengkap notulen, pembuat, dan dokumentasi foto pertemuan."
            : "Catatan agenda dan hasil rapat koordinasi mingguan Yayasan Madani Berkelanjutan."
        }
        maxWidth="3xl"
      >
        <div className="space-y-4">
          {deleteError && (
            <InlineAlert variant="error" title="Kesalahan Penghapusan">
              {deleteError}
            </InlineAlert>
          )}

          {activeView === "list" ? (
            <WeeklyMeetingList
              meetings={meetings}
              isLoading={isLoading}
              isLoadingMore={isLoadingMore}
              hasMore={hasMore}
              totalItems={pagination?.total_items}
              onLoadMore={handleLoadMore}
              onSelectMeeting={handleSelectMeeting}
              onCreateNew={canManage ? handleOpenCreate : undefined}
              isAdmin={canManage}
              error={error}
              onRetry={loadMeetings}
            />
          ) : (
            selectedMeeting && (
              <WeeklyMeetingDetail
                meeting={selectedMeeting}
                onBack={() => setActiveView("list")}
                onEdit={canManage ? handleOpenEdit : undefined}
                onDelete={canManage ? handleRequestDelete : undefined}
                isAdmin={canManage}
                isDeleting={isDeleting && meetingToDelete?.meeting_id === selectedMeeting.meeting_id}
              />
            )
          )}
        </div>
      </Modal>

      {/* Admin Create / Edit Modal */}
      {canManage && (
        <WeeklyMeetingFormModal
          isOpen={isFormOpen}
          onClose={() => setIsFormOpen(false)}
          onSuccess={handleFormSuccess}
          mode={formMode}
          initialData={editingMeeting}
        />
      )}

      {/* Delete Meeting Confirmation Dialog */}
      {canManage && (
        <ConfirmDialog
          isOpen={meetingToDelete !== null}
          onClose={() => {
            if (!isDeleting) {
              setMeetingToDelete(null);
              setDeleteError(null);
            }
          }}
          onConfirm={handleConfirmDelete}
          title="Hapus Catatan Rapat?"
          description={
            meetingToDelete
              ? `Apakah Anda yakin ingin menghapus catatan rapat "${meetingToDelete.agenda}"? Semua notulen dan foto terkait akan dihapus secara permanen.`
              : "Apakah Anda yakin ingin menghapus catatan rapat ini?"
          }
          confirmText="Ya, Hapus Rapat"
          cancelText="Batal"
          confirmVariant="danger"
          isLoading={isDeleting}
        />
      )}
    </>
  );
}

export function WeeklyMeetingModal({
  isOpen,
  onClose,
  onStatsUpdate,
}: WeeklyMeetingModalProps) {
  if (!isOpen) return null;

  return (
    <WeeklyMeetingModalContent
      isOpen={isOpen}
      onClose={onClose}
      onStatsUpdate={onStatsUpdate}
    />
  );
}
