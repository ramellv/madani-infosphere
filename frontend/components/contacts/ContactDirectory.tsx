"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  Card,
  Button,
  Badge,
  TextField,
  Select,
  Pagination,
  EmptyState,
  InlineAlert,
  Modal,
  ConfirmDialog,
} from "@/components/ui";
import { contactPersonApi, ApiClientError } from "@/lib/api-client";
import { useUnsavedChangesWarning } from "@/lib/hooks";
import type {
  ContactPerson,
  ContactPersonPagination,
  ContactReferenceCountry,
  ContactPersonCreatePayload,
  ContactPersonUpdatePayload,
} from "@/types/document";

function formatDate(isoDate: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(new Date(isoDate));
  } catch {
    return isoDate;
  }
}

function getCategoryBadge(category?: string | null) {
  if (!category) return null;

  const colorMap: Record<string, string> = {
    CSO: "bg-emerald-50 text-emerald-800 border-emerald-200",
    Media: "bg-blue-50 text-blue-800 border-blue-200",
    "Pemerintah Daerah": "bg-indigo-50 text-indigo-800 border-indigo-200",
    "Pemerintah Pusat": "bg-purple-50 text-purple-800 border-purple-200",
    Donor: "bg-amber-50 text-amber-900 border-amber-200",
    "Pemerintah Asing": "bg-sky-50 text-sky-800 border-sky-200",
    Akademisi: "bg-teal-50 text-teal-800 border-teal-200",
    "Private Sector": "bg-stone-100 text-stone-800 border-stone-200",
    "Sobat Madani": "bg-lime-50 text-lime-900 border-lime-200",
  };
  const cls = colorMap[category] || "bg-gray-100 text-gray-800 border-gray-200";

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${cls}`}
    >
      {category}
    </span>
  );
}

export interface ContactDirectoryProps {
  isAdmin?: boolean;
  showHeader?: boolean;
  onStatsUpdate?: (totalCount: number) => void;
}

export function ContactDirectory({
  isAdmin = false,
  showHeader = false,
  onStatsUpdate,
}: ContactDirectoryProps) {
  // Reference data state
  const [categories, setCategories] = useState<string[]>([]);
  const [countries, setCountries] = useState<ContactReferenceCountry[]>([]);

  // Search & Filter state
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [reloadKey, setReloadKey] = useState<number>(0);

  // Data state
  const [contacts, setContacts] = useState<ContactPerson[]>([]);
  const [pagination, setPagination] = useState<ContactPersonPagination | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Interaction feedback
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [toastSuccess, setToastSuccess] = useState<string | null>(null);

  // Modal Detail state
  const [selectedContactForDetail, setSelectedContactForDetail] = useState<ContactPerson | null>(null);

  // Modal Delete state (Admin only)
  const [contactToDelete, setContactToDelete] = useState<ContactPerson | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Modal Form (Tambah / Edit) state (Admin only)
  const [isFormModalOpen, setIsFormModalOpen] = useState<boolean>(false);
  const [editingContact, setEditingContact] = useState<ContactPerson | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formGeneralError, setFormGeneralError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Form field states
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState("");
  const [formOrganization, setFormOrganization] = useState("");
  const [formPosition, setFormPosition] = useState("");
  const [formClassification, setFormClassification] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formCountry, setFormCountry] = useState("");

  // Auto-dismiss toast notification
  useEffect(() => {
    if (!toastSuccess) return;
    const timer = setTimeout(() => {
      setToastSuccess(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [toastSuccess]);

  // Copy to clipboard helper
  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopyFeedback(`${label} disalin ke clipboard!`);
    setTimeout(() => setCopyFeedback(null), 2500);
  };

  // Debounce search input (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Load reference data once on mount
  useEffect(() => {
    let isMounted = true;
    async function loadRefData() {
      try {
        const ref = await contactPersonApi.getContactReferenceData();
        if (isMounted) {
          setCategories(ref.categories || []);
          setCountries(ref.countries || []);
        }
      } catch (err) {
        console.error("Gagal memuat reference data contact person:", err);
      }
    }
    loadRefData();
    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch paginated contacts from backend
  useEffect(() => {
    let isCancelled = false;

    async function fetchContacts() {
      try {
        setIsLoading(true);
        setError(null);

        const res = await contactPersonApi.getContactPersons({
          search: debouncedSearch || undefined,
          category: selectedCategory || undefined,
          page: currentPage,
          limit: 12,
        });

        if (!isCancelled) {
          setContacts(res.items || []);
          setPagination(res.pagination || null);
          if (onStatsUpdate && res.pagination) {
            onStatsUpdate(res.pagination.total_items);
          }
        }
      } catch (err) {
        if (!isCancelled) {
          const msg =
            err instanceof ApiClientError
              ? err.message
              : "Terjadi kesalahan saat memuat data kontak.";
          setError(msg);
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    fetchContacts();

    return () => {
      isCancelled = true;
    };
  }, [debouncedSearch, selectedCategory, currentPage, reloadKey, onStatsUpdate]);

  // Country lookup map (code -> name)
  const countryMap = useMemo(() => {
    return new Map(countries.map((c) => [c.code, c.name]));
  }, [countries]);

  const hasActiveFilters = Boolean(searchInput || selectedCategory);

  const handleResetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setSelectedCategory("");
    setCurrentPage(1);
  };

  const handleCategoryChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    setSelectedCategory(e.target.value);
    setCurrentPage(1);
  };

  // Helper to reset form inputs
  const resetForm = () => {
    setEditingContact(null);
    setFormName("");
    setFormCategory("");
    setFormOrganization("");
    setFormPosition("");
    setFormClassification("");
    setFormEmail("");
    setFormPhone("");
    setFormCountry("");
    setFieldErrors({});
    setFormGeneralError(null);
  };

  // Open Create Form modal
  const handleOpenCreate = () => {
    resetForm();
    setIsFormModalOpen(true);
  };

  // Open Edit Form modal
  const handleOpenEdit = (contact: ContactPerson) => {
    setEditingContact(contact);
    setFormName(contact.name || "");
    setFormCategory(contact.category || "");
    setFormOrganization(contact.organization || "");
    setFormPosition(contact.position || "");
    setFormClassification(contact.classification || "");
    setFormEmail(contact.email || "");
    setFormPhone(contact.phone || "");
    setFormCountry(contact.country || "");
    setFieldErrors({});
    setFormGeneralError(null);
    setIsFormModalOpen(true);
  };

  // Dirty state tracking (Section 4.B)
  const isContactFormDirty = useMemo(() => {
    if (!isFormModalOpen) return false;
    if (!editingContact) {
      return Boolean(
        formName.trim() ||
        formCategory.trim() ||
        formOrganization.trim() ||
        formPosition.trim() ||
        formClassification.trim() ||
        formEmail.trim() ||
        formPhone.trim() ||
        formCountry.trim()
      );
    }
    return (
      formName !== (editingContact.name || "") ||
      formCategory !== (editingContact.category || "") ||
      formOrganization !== (editingContact.organization || "") ||
      formPosition !== (editingContact.position || "") ||
      formClassification !== (editingContact.classification || "") ||
      formEmail !== (editingContact.email || "") ||
      formPhone !== (editingContact.phone || "") ||
      formCountry !== (editingContact.country || "")
    );
  }, [
    isFormModalOpen,
    editingContact,
    formName,
    formCategory,
    formOrganization,
    formPosition,
    formClassification,
    formEmail,
    formPhone,
    formCountry,
  ]);

  const {
    triggerConfirm: triggerContactConfirm,
    bypassNavigation: bypassContactNavigation,
    confirmDialog: contactConfirmDialog,
  } = useUnsavedChangesWarning({
    isDirty: isContactFormDirty,
    isSubmitting,
    onDiscard: () => {
      setIsFormModalOpen(false);
      resetForm();
    },
  });

  const handleCloseContactModal = () => {
    if (isSubmitting) return;
    triggerContactConfirm(() => {
      setIsFormModalOpen(false);
      resetForm();
    });
  };

  // Save handler (Create / Update)
  const handleSaveContact = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    // Client-side validations
    const errors: Record<string, string> = {};
    const trimmedName = formName.trim();
    const trimmedCategory = formCategory.trim();
    const trimmedEmail = formEmail.trim();
    const trimmedPhone = formPhone.trim();
    const trimmedOrg = formOrganization.trim();
    const trimmedPosition = formPosition.trim();
    const trimmedClassification = formClassification.trim();
    const trimmedCountry = formCountry.trim();

    // 1. Nama: wajib, 2–150 karakter
    if (!trimmedName) {
      errors.name = "Nama kontak wajib diisi.";
    } else if (trimmedName.length < 2) {
      errors.name = "Nama kontak minimal 2 karakter.";
    } else if (trimmedName.length > 150) {
      errors.name = "Nama kontak maksimal 150 karakter.";
    }

    // 2. Kategori: wajib, resmi
    if (!trimmedCategory) {
      errors.category = "Kategori kontak wajib dipilih.";
    } else if (categories.length > 0 && !categories.includes(trimmedCategory)) {
      errors.category = "Kategori kontak harus dipilih dari daftar kategori resmi.";
    }

    // 3. Organisasi: wajib, maks 150 karakter
    if (!trimmedOrg) {
      errors.organization = "Nama institusi/organisasi wajib diisi.";
    } else if (trimmedOrg.length > 150) {
      errors.organization = "Nama institusi/organisasi maksimal 150 karakter.";
    }

    // 4. Jabatan: wajib, maks 100 karakter
    if (!trimmedPosition) {
      errors.position = "Jabatan wajib diisi.";
    } else if (trimmedPosition.length > 100) {
      errors.position = "Jabatan maksimal 100 karakter.";
    }

    // 5. Klasifikasi: wajib, maks 30 karakter
    if (!trimmedClassification) {
      errors.classification = "Klasifikasi wajib diisi.";
    } else if (trimmedClassification.length > 30) {
      errors.classification = "Klasifikasi maksimal 30 karakter.";
    }

    // 6. Email: wajib dan harus valid, maks 254 karakter
    if (!trimmedEmail) {
      errors.email = "Email kontak wajib diisi.";
    } else {
      const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!EMAIL_REGEX.test(trimmedEmail)) {
        errors.email = "Format email tidak valid.";
      } else if (trimmedEmail.length > 254) {
        errors.email = "Email maksimal 254 karakter.";
      }
    }

    // 7. Negara: wajib, harus kode ISO 3166-1 alpha-2 valid
    if (!trimmedCountry) {
      errors.country = "Negara wajib dipilih.";
    } else if (countries.length > 0 && !countries.some((c) => c.code === trimmedCountry)) {
      errors.country = "Kode negara tidak valid (harus kode ISO 3166-1 alpha-2 terdaftar).";
    }

    // 8. No. HP: opsional. Jika diisi, harus format E.164
    if (trimmedPhone) {
      const E164_REGEX = /^\+[1-9]\d{1,14}$/;
      if (!E164_REGEX.test(trimmedPhone)) {
        errors.phone = "Format nomor telepon tidak valid (harus format E.164, contoh: +6281234567890).";
      } else if (trimmedPhone.length > 16) {
        errors.phone = "Nomor telepon maksimal 16 karakter.";
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormGeneralError("Mohon periksa dan lengkapi isian formulir.");
      return;
    }

    try {
      setIsSubmitting(true);
      setFormGeneralError(null);
      setFieldErrors({});

      if (editingContact) {
        const payload: ContactPersonUpdatePayload = {
          name: trimmedName,
          category: trimmedCategory,
          organization: trimmedOrg,
          position: trimmedPosition,
          classification: trimmedClassification,
          email: trimmedEmail.toLowerCase(),
          country: trimmedCountry.toUpperCase(),
          phone: trimmedPhone || null,
        };

        await contactPersonApi.updateContactPerson(editingContact.contact_id, payload);
        setToastSuccess(`Contact Person "${trimmedName}" berhasil diperbarui.`);
      } else {
        const payload: ContactPersonCreatePayload = {
          name: trimmedName,
          category: trimmedCategory,
          organization: trimmedOrg,
          position: trimmedPosition,
          classification: trimmedClassification,
          email: trimmedEmail.toLowerCase(),
          country: trimmedCountry.toUpperCase(),
          phone: trimmedPhone || null,
        };

        await contactPersonApi.createContactPerson(payload);
        setToastSuccess(`Contact Person "${trimmedName}" berhasil ditambahkan.`);
      }

      bypassContactNavigation();
      setIsFormModalOpen(false);
      resetForm();
      setReloadKey((k) => k + 1);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (Array.isArray(err.details)) {
          const backendFieldErrors: Record<string, string> = {};
          err.details.forEach((d) => {
            if (d.field) backendFieldErrors[d.field] = d.message;
          });
          setFieldErrors(backendFieldErrors);
        }
        setFormGeneralError(err.message || "Gagal menyimpan data contact person.");
      } else {
        setFormGeneralError("Terjadi kesalahan sistem saat menyimpan contact person.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Delete confirmation dialog
  const handleOpenDelete = (contact: ContactPerson) => {
    setContactToDelete(contact);
    setDeleteError(null);
  };

  // Confirm Delete handler
  const handleConfirmDelete = async () => {
    if (!contactToDelete || isDeleting) return;

    try {
      setIsDeleting(true);
      setDeleteError(null);

      const contactName = contactToDelete.name;
      const deletedId = contactToDelete.contact_id;

      await contactPersonApi.deleteContactPerson(deletedId);

      setContactToDelete(null);
      setToastSuccess(`Contact Person "${contactName}" berhasil dihapus.`);

      // Edge case: if last item on page > 1, go back one page
      if (contacts.length === 1 && currentPage > 1) {
        setCurrentPage((prev) => prev - 1);
      } else {
        setReloadKey((prev) => prev + 1);
      }
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Terjadi kesalahan saat menghapus contact person.";
      setDeleteError(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Optional Standalone Header (used on /kelola-contact-person) */}
      {showHeader && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border-default/60">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Badge variant="neutral">DIREKTORI KONTAK</Badge>
            </div>
            <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
              Kelola Contact Person
            </h1>
            <p className="font-sans text-sm text-text-muted mt-1 max-w-3xl leading-relaxed">
              Pengelolaan direktori narahubung, mitra strategis, dan perwakilan lembaga mitra Yayasan Madani Berkelanjutan.
            </p>
          </div>
          {isAdmin && (
            <div className="shrink-0">
              <Button
                id="btn-tambah-contact-header"
                variant="primary"
                size="md"
                onClick={handleOpenCreate}
                leftIcon={
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                  </svg>
                }
              >
                Tambah Contact Person
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Toast Success Alert */}
      {toastSuccess && (
        <InlineAlert
          variant="success"
          title="Berhasil"
          onClose={() => setToastSuccess(null)}
        >
          {toastSuccess}
        </InlineAlert>
      )}

      {/* Copy Feedback Toast */}
      {copyFeedback && (
        <InlineAlert variant="success" title="Tersalin">
          {copyFeedback}
        </InlineAlert>
      )}

      {/* Error Banner */}
      {error && (
        <InlineAlert
          variant="error"
          title="Gagal Memuat Kontak"
          onClose={() => setError(null)}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-1">
            <span>{error}</span>
            <Button
              variant="outline"
              size="sm"
              disabled={isLoading}
              onClick={() => setReloadKey((k) => k + 1)}
            >
              Coba Lagi
            </Button>
          </div>
        </InlineAlert>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-border-default/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center gap-3">
        {/* Search Bar */}
        <div className="flex-1">
          <TextField
            id="contact-search-input"
            placeholder="Cari kontak berdasarkan nama, organisasi, jabatan, email..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            leftIcon={
              <svg className="w-4 h-4 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            }
            rightIcon={
              searchInput ? (
                <button
                  type="button"
                  onClick={() => setSearchInput("")}
                  className="text-text-muted hover:text-text-primary p-1 cursor-pointer"
                  aria-label="Bersihkan pencarian"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              ) : undefined
            }
          />
        </div>

        {/* Category Filter Dropdown */}
        <div className="w-full md:w-60 shrink-0">
          <Select
            id="contact-category-filter"
            value={selectedCategory}
            onChange={handleCategoryChange}
          >
            <option value="">Semua Kategori</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </Select>
        </div>

        {/* Reset Filters Button */}
        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleResetFilters}
            className="text-xs text-text-muted hover:text-text-primary whitespace-nowrap self-end md:self-center"
          >
            Reset Filter
          </Button>
        )}

        {/* Action Button: Tambah Contact Person (Admin only, when not shown in separate header) */}
        {!showHeader && isAdmin && (
          <Button
            id="btn-tambah-contact"
            variant="primary"
            size="md"
            onClick={handleOpenCreate}
            className="whitespace-nowrap shrink-0 self-stretch md:self-center"
            leftIcon={
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
              </svg>
            }
          >
            Tambah Contact Person
          </Button>
        )}
      </div>

      {/* Cards Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="bg-white rounded-2xl p-6 border border-border-default/80 shadow-xs animate-pulse flex flex-col justify-between min-h-[220px]"
            >
              <div>
                <div className="w-12 h-12 rounded-xl bg-gray-200 mb-4" />
                <div className="h-5 w-3/4 bg-gray-200 rounded mb-2" />
                <div className="h-4 w-1/2 bg-gray-200 rounded mb-4" />
                <div className="h-4 w-full bg-gray-200 rounded mb-2" />
              </div>
              <div className="h-9 bg-gray-200 rounded mt-4" />
            </div>
          ))}
        </div>
      ) : contacts.length === 0 ? (
        <Card className="p-8 sm:p-12 text-center">
          <EmptyState
            title="Kontak Tidak Ditemukan"
            description={
              hasActiveFilters
                ? "Tidak ada contact person yang sesuai dengan kata kunci atau filter kategori yang dipilih."
                : "Saat ini belum ada data contact person dalam direktori."
            }
            action={
              hasActiveFilters ? (
                <Button variant="primary" size="sm" onClick={handleResetFilters}>
                  Reset Pencarian & Filter
                </Button>
              ) : isAdmin ? (
                <Button variant="primary" size="sm" onClick={handleOpenCreate}>
                  Tambah Kontak Pertama
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {contacts.map((contact) => {
            const initial = (contact.name || "K").charAt(0).toUpperCase();

            return (
              <div
                key={contact.contact_id}
                className="bg-white rounded-2xl p-6 border border-border-default/80 shadow-xs hover:shadow-md hover:border-[#1B4D3E]/40 transition-all duration-200 flex flex-col justify-between relative group"
              >
                <div>
                  {/* Top Header: Avatar, Name, Position, Category & Admin Actions */}
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-12 h-12 rounded-xl bg-[#E0F2F1] text-[#004D40] flex items-center justify-center font-heading font-bold text-lg shrink-0">
                        {initial}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h2 className="font-heading font-bold text-base text-text-primary leading-tight truncate">
                          {contact.name}
                        </h2>
                        <p className="text-xs font-semibold text-primary-dark mt-0.5 truncate">
                          {contact.position || "Staff / Peneliti"}
                        </p>
                        <p className="text-xs text-text-muted truncate mt-0.5">
                          {contact.organization || "Yayasan Madani Berkelanjutan"}
                        </p>
                      </div>
                    </div>

                    {/* Admin Action Buttons (Edit & Delete) */}
                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(contact)}
                          className="p-1.5 rounded-lg text-text-muted hover:text-[#805534] hover:bg-[#805534]/10 transition-colors cursor-pointer"
                          title="Edit Contact Person"
                          aria-label={`Edit ${contact.name}`}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2"
                              d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                            />
                          </svg>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenDelete(contact)}
                          className="p-1.5 rounded-lg text-text-muted hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          title="Hapus Contact Person"
                          aria-label={`Hapus ${contact.name}`}
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2"
                              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                            />
                          </svg>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Category Badge */}
                  {contact.category && (
                    <div className="mb-3">
                      {getCategoryBadge(contact.category)}
                    </div>
                  )}

                  {/* Contact Details List */}
                  <div className="flex flex-col gap-2 py-3 border-y border-border-default/60 text-xs">
                    {contact.email ? (
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-2 truncate text-text-muted">
                          <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                          </svg>
                          <a
                            href={`mailto:${contact.email}`}
                            className="hover:underline text-text-primary truncate"
                            title={contact.email}
                          >
                            {contact.email}
                          </a>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyText(contact.email!, "Email")}
                          className="text-text-muted hover:text-text-primary p-0.5 cursor-pointer"
                          title="Salin Email"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                        </button>
                      </div>
                    ) : (
                      <span className="text-text-muted italic text-[11px]">Email tidak tercatat</span>
                    )}

                    {contact.phone ? (
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-2 truncate text-text-muted">
                          <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                          </svg>
                          <a
                            href={`tel:${contact.phone}`}
                            className="hover:underline text-text-primary truncate"
                            title={contact.phone}
                          >
                            {contact.phone}
                          </a>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyText(contact.phone!, "Nomor Telepon")}
                          className="text-text-muted hover:text-text-primary p-0.5 cursor-pointer"
                          title="Salin Nomor Telepon"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                          </svg>
                        </button>
                      </div>
                    ) : (
                      <span className="text-text-muted italic text-[11px]">Nomor kontak tidak tercatat</span>
                    )}
                  </div>
                </div>

                {/* Bottom Action: Detail Modal */}
                <div className="pt-4 mt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full text-xs font-semibold"
                    onClick={() => setSelectedContactForDetail(contact)}
                  >
                    Lihat Detail Kontak
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {pagination && pagination.total_pages > 1 && (
        <div className="mt-4 flex justify-center">
          <Pagination
            page={pagination.page}
            totalPages={pagination.total_pages}
            onPageChange={(p) => setCurrentPage(p)}
          />
        </div>
      )}

      {/* Detail Modal */}
      <Modal
        isOpen={Boolean(selectedContactForDetail)}
        onClose={() => setSelectedContactForDetail(null)}
        title="Detail Contact Person"
        maxWidth="md"
        footer={
          <Button
            variant="outline"
            size="sm"
            onClick={() => setSelectedContactForDetail(null)}
          >
            Tutup
          </Button>
        }
      >
        {selectedContactForDetail && (
          <div className="flex flex-col gap-5 py-2">
            {/* Header Profile Box */}
            <div className="flex items-center gap-4 p-4 rounded-xl bg-[#E0F2F1]/50 border border-[#B2DFDB]">
              <div className="w-14 h-14 rounded-xl bg-[#004D40] text-white flex items-center justify-center font-heading font-bold text-2xl shrink-0">
                {(selectedContactForDetail.name || "K").charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-heading font-bold text-lg text-text-primary leading-snug">
                  {selectedContactForDetail.name}
                </h3>
                <p className="text-sm font-semibold text-primary-dark">
                  {selectedContactForDetail.position || "Posisi / Jabatan Tidak Ditentukan"}
                </p>
                <p className="text-xs text-text-muted">
                  {selectedContactForDetail.organization || "Yayasan Madani Berkelanjutan"}
                </p>
                {selectedContactForDetail.category && (
                  <div className="mt-2">
                    {getCategoryBadge(selectedContactForDetail.category)}
                  </div>
                )}
              </div>
            </div>

            {/* Contact Information Details */}
            <div className="flex flex-col gap-3 text-sm">
              <div className="flex flex-col gap-1 p-3 rounded-lg border border-border-default/70">
                <span className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                  Alamat Email
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-text-primary">
                    {selectedContactForDetail.email || "-"}
                  </span>
                  {selectedContactForDetail.email && (
                    <button
                      type="button"
                      onClick={() => handleCopyText(selectedContactForDetail.email!, "Email")}
                      className="text-xs text-primary-dark font-medium hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      Salin Email
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1 p-3 rounded-lg border border-border-default/70">
                <span className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                  Nomor Telepon / WhatsApp
                </span>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-text-primary">
                    {selectedContactForDetail.phone || "-"}
                  </span>
                  {selectedContactForDetail.phone && (
                    <button
                      type="button"
                      onClick={() => handleCopyText(selectedContactForDetail.phone!, "Nomor Telepon")}
                      className="text-xs text-primary-dark font-medium hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      Salin Nomor
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1 p-3 rounded-lg border border-border-default/70">
                <span className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                  Organisasi / Lembaga
                </span>
                <span className="font-medium text-text-primary">
                  {selectedContactForDetail.organization || "-"}
                </span>
              </div>

              {/* Additional V2 Fields */}
              {(selectedContactForDetail.country || selectedContactForDetail.classification) && (
                <div className="grid grid-cols-2 gap-3">
                  {selectedContactForDetail.country && (
                    <div className="flex flex-col gap-1 p-3 rounded-lg border border-border-default/70">
                      <span className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                        Negara / Wilayah
                      </span>
                      <span className="font-medium text-text-primary">
                        {countryMap.get(selectedContactForDetail.country) || selectedContactForDetail.country}
                      </span>
                    </div>
                  )}
                  {selectedContactForDetail.classification && (
                    <div className="flex flex-col gap-1 p-3 rounded-lg border border-border-default/70">
                      <span className="text-xs font-semibold text-text-muted uppercase tracking-wider">
                        Klasifikasi
                      </span>
                      <span className="font-medium text-text-primary">
                        {selectedContactForDetail.classification}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Administrative Metadata */}
              <div className="flex items-center justify-between text-xs text-text-muted p-3 rounded-lg bg-gray-50 border border-gray-200/60">
                <span>
                  Dibuat oleh:{" "}
                  <strong className="text-text-primary">
                    {selectedContactForDetail.creator?.full_name || "Admin"}
                  </strong>
                </span>
                <span>
                  Terdaftar:{" "}
                  <strong className="text-text-primary">
                    {formatDate(selectedContactForDetail.created_at)}
                  </strong>
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Form Modal (Tambah / Edit) - Admin Only */}
      {isAdmin && (
        <Modal
          isOpen={isFormModalOpen}
          onClose={handleCloseContactModal}
          title={editingContact ? "Edit Contact Person" : "Tambah Contact Person"}
          maxWidth="lg"
          footer={
            <div className="flex items-center justify-end gap-3 w-full">
              <Button
                variant="outline"
                size="md"
                disabled={isSubmitting}
                onClick={handleCloseContactModal}
              >
                Batal
              </Button>
              <Button
                variant="primary"
                size="md"
                isLoading={isSubmitting}
                onClick={handleSaveContact}
              >
                {editingContact ? "Simpan Perubahan" : "Simpan Kontak"}
              </Button>
            </div>
          }
        >
          <form onSubmit={handleSaveContact} className="flex flex-col gap-4 py-1">
            {/* General Form Error Alert */}
            {formGeneralError && (
              <InlineAlert
                variant="error"
                title="Gagal Menyimpan"
                onClose={() => setFormGeneralError(null)}
              >
                {formGeneralError}
              </InlineAlert>
            )}

            {/* Row 1: Nama & Kategori (Required fields) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TextField
                id="form-contact-name"
                label="Nama Lengkap"
                required
                placeholder="Contoh: Dr. Budi Santoso"
                value={formName}
                onChange={(e) => {
                  setFormName(e.target.value);
                  if (fieldErrors.name) {
                    setFieldErrors((prev) => ({ ...prev, name: "" }));
                  }
                }}
                errorMessage={fieldErrors.name}
                disabled={isSubmitting}
              />

              <Select
                id="form-contact-category"
                label="Kategori"
                required
                value={formCategory}
                onChange={(e) => {
                  setFormCategory(e.target.value);
                  if (fieldErrors.category) {
                    setFieldErrors((prev) => ({ ...prev, category: "" }));
                  }
                }}
                errorMessage={fieldErrors.category}
                disabled={isSubmitting}
              >
                <option value="">-- Pilih Kategori --</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>

            {/* Row 2: Organisasi & Jabatan (Required fields) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TextField
                id="form-contact-org"
                label="Institusi / Organisasi"
                required
                placeholder="Contoh: Yayasan Madani Berkelanjutan"
                value={formOrganization}
                onChange={(e) => {
                  setFormOrganization(e.target.value);
                  if (fieldErrors.organization) {
                    setFieldErrors((prev) => ({ ...prev, organization: "" }));
                  }
                }}
                errorMessage={fieldErrors.organization}
                disabled={isSubmitting}
              />

              <TextField
                id="form-contact-position"
                label="Jabatan / Posisi"
                required
                placeholder="Contoh: Peneliti Senior"
                value={formPosition}
                onChange={(e) => {
                  setFormPosition(e.target.value);
                  if (fieldErrors.position) {
                    setFieldErrors((prev) => ({ ...prev, position: "" }));
                  }
                }}
                errorMessage={fieldErrors.position}
                disabled={isSubmitting}
              />
            </div>

            {/* Row 3: Email (Required) & Telepon (Optional) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <TextField
                id="form-contact-email"
                type="email"
                label="Alamat Email"
                required
                placeholder="nama@domain.org"
                value={formEmail}
                onChange={(e) => {
                  setFormEmail(e.target.value);
                  if (fieldErrors.email) {
                    setFieldErrors((prev) => ({ ...prev, email: "" }));
                  }
                }}
                errorMessage={fieldErrors.email}
                disabled={isSubmitting}
              />

              <TextField
                id="form-contact-phone"
                label="Nomor Telepon / WhatsApp (Opsional)"
                placeholder="+6281234567890"
                value={formPhone}
                onChange={(e) => {
                  setFormPhone(e.target.value);
                  if (fieldErrors.phone) {
                    setFieldErrors((prev) => ({ ...prev, phone: "" }));
                  }
                }}
                errorMessage={fieldErrors.phone}
                disabled={isSubmitting}
              />
            </div>

            {/* Row 4: Negara & Klasifikasi (Required fields) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Select
                id="form-contact-country"
                label="Negara / Wilayah"
                required
                value={formCountry}
                onChange={(e) => {
                  setFormCountry(e.target.value);
                  if (fieldErrors.country) {
                    setFieldErrors((prev) => ({ ...prev, country: "" }));
                  }
                }}
                errorMessage={fieldErrors.country}
                disabled={isSubmitting}
              >
                <option value="">-- Pilih Negara --</option>
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </Select>

              <TextField
                id="form-contact-classification"
                label="Klasifikasi"
                required
                placeholder="Contoh: Mitra Strategis"
                value={formClassification}
                onChange={(e) => {
                  setFormClassification(e.target.value);
                  if (fieldErrors.classification) {
                    setFieldErrors((prev) => ({ ...prev, classification: "" }));
                  }
                }}
                errorMessage={fieldErrors.classification}
                disabled={isSubmitting}
              />
            </div>
          </form>
        </Modal>
      )}

      {/* Delete Confirmation Dialog - Admin Only */}
      {isAdmin && (
        <ConfirmDialog
          isOpen={Boolean(contactToDelete)}
          title="Hapus Contact Person"
          description={`Apakah Anda yakin ingin menghapus data kontak "${contactToDelete?.name}"? Tindakan ini tidak dapat dibatalkan.`}
          confirmText="Hapus Kontak"
          cancelText="Batal"
          confirmVariant="danger"
          isLoading={isDeleting}
          onConfirm={handleConfirmDelete}
          onClose={() => {
            if (!isDeleting) {
              setContactToDelete(null);
              setDeleteError(null);
            }
          }}
        >
          {deleteError && (
            <div className="mt-3">
              <InlineAlert variant="error" title="Gagal Menghapus">
                {deleteError}
              </InlineAlert>
            </div>
          )}
        </ConfirmDialog>
      )}

      {/* Unsaved Contact Form Warning Confirmation Dialog */}
      {contactConfirmDialog}
    </div>
  );
}
