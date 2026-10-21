"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useAuth } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Button,
  Badge,
  TextField,
  Modal,
  ConfirmDialog,
  InlineAlert,
  EmptyState,
} from "@/components/ui";
import { categoryApi, tagApi, ApiClientError } from "@/lib/api-client";
import type { Category, Tag } from "@/types";

type TabKey = "categories" | "tags" | "users" | "roles";

export default function KelolaSistemPage() {
  const { user, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<TabKey>("categories");

  // Notification / Toast state
  const [toastMessage, setToastMessage] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const showToast = useCallback((message: string, type: "success" | "error" = "success") => {
    setToastMessage({ message, type });
    const timer = setTimeout(() => {
      setToastMessage(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, []);

  // ---------------------------------------------------------------------------
  // Categories State & Handlers
  // ---------------------------------------------------------------------------
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoadingCategories, setIsLoadingCategories] = useState(true);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categorySearch, setCategorySearch] = useState("");

  // Modal Category Form State
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [categoryNameInput, setCategoryNameInput] = useState("");
  const [categoryDescInput, setCategoryDescInput] = useState("");
  const [categoryFormError, setCategoryFormError] = useState<string | null>(null);
  const [isSavingCategory, setIsSavingCategory] = useState(false);

  // Modal Category Delete State
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null);
  const [isDeletingCategory, setIsDeletingCategory] = useState(false);
  const [deleteCategoryError, setDeleteCategoryError] = useState<string | null>(null);

  // ---------------------------------------------------------------------------
  // Tags State
  // ---------------------------------------------------------------------------
  const [tags, setTags] = useState<Tag[]>([]);
  const [isLoadingTags, setIsLoadingTags] = useState(true);
  const [tagError, setTagError] = useState<string | null>(null);
  const [tagSearch, setTagSearch] = useState("");

  // Modal Tag Form State
  const [isTagModalOpen, setIsTagModalOpen] = useState(false);
  const [editingTag, setEditingTag] = useState<Tag | null>(null);
  const [tagNameInput, setTagNameInput] = useState("");
  const [tagFormError, setTagFormError] = useState<string | null>(null);
  const [isSavingTag, setIsSavingTag] = useState(false);

  // Modal Tag Delete State
  const [tagToDelete, setTagToDelete] = useState<Tag | null>(null);
  const [isDeletingTag, setIsDeletingTag] = useState(false);
  const [deleteTagError, setDeleteTagError] = useState<string | null>(null);

  // Trigger counter to re-fetch data after mutations
  const [reloadKey, setReloadKey] = useState(0);

  // Initial and reactive data loader
  useEffect(() => {
    let isMounted = true;

    async function loadMasterData() {
      try {
        setCategoryError(null);
        setTagError(null);

        const [categoriesData, tagsData] = await Promise.all([
          categoryApi.getCategories(),
          tagApi.getTags(),
        ]);

        if (isMounted) {
          setCategories(categoriesData);
          setTags(tagsData);
        }
      } catch (err) {
        if (isMounted) {
          const msg =
            err instanceof ApiClientError
              ? err.message
              : "Gagal memuat master data kategori atau tag dokumen.";
          setCategoryError(msg);
          setTagError(msg);
        }
      } finally {
        if (isMounted) {
          setIsLoadingCategories(false);
          setIsLoadingTags(false);
        }
      }
    }

    loadMasterData();

    return () => {
      isMounted = false;
    };
  }, [reloadKey]);

  // Filtered categories
  const filteredCategories = useMemo(() => {
    if (!categorySearch.trim()) return categories;
    const q = categorySearch.toLowerCase().trim();
    return categories.filter(
      (c) =>
        c.category_name.toLowerCase().includes(q) ||
        (c.description && c.description.toLowerCase().includes(q))
    );
  }, [categories, categorySearch]);

  // Filtered tags
  const filteredTags = useMemo(() => {
    if (!tagSearch.trim()) return tags;
    const q = tagSearch.toLowerCase().trim();
    return tags.filter((t) => t.tag_name.toLowerCase().includes(q));
  }, [tags, tagSearch]);

  // ---------------------------------------------------------------------------
  // Category Action Handlers
  // ---------------------------------------------------------------------------
  const handleOpenAddCategory = () => {
    setEditingCategory(null);
    setCategoryNameInput("");
    setCategoryDescInput("");
    setCategoryFormError(null);
    setIsCategoryModalOpen(true);
  };

  const handleOpenEditCategory = (cat: Category) => {
    setEditingCategory(cat);
    setCategoryNameInput(cat.category_name);
    setCategoryDescInput(cat.description || "");
    setCategoryFormError(null);
    setIsCategoryModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = categoryNameInput.trim();
    if (!name || name.length < 2) {
      setCategoryFormError("Nama kategori wajib diisi minimal 2 karakter.");
      return;
    }
    if (name.length > 100) {
      setCategoryFormError("Nama kategori maksimal 100 karakter.");
      return;
    }

    try {
      setIsSavingCategory(true);
      setCategoryFormError(null);

      if (editingCategory) {
        await categoryApi.updateCategory(editingCategory.category_id, {
          category_name: name,
          description: categoryDescInput.trim() || null,
        });
        showToast(`Kategori "${name}" berhasil diperbarui.`);
      } else {
        await categoryApi.createCategory({
          category_name: name,
          description: categoryDescInput.trim() || null,
        });
        showToast(`Kategori "${name}" berhasil ditambahkan.`);
      }

      setIsCategoryModalOpen(false);
      setReloadKey((prev) => prev + 1);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Terjadi kesalahan saat menyimpan kategori.";
      setCategoryFormError(msg);
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleDeleteCategoryConfirm = async () => {
    if (!categoryToDelete) return;
    try {
      setIsDeletingCategory(true);
      setDeleteCategoryError(null);
      await categoryApi.deleteCategory(categoryToDelete.category_id);
      showToast(`Kategori "${categoryToDelete.category_name}" berhasil dihapus.`);
      setCategoryToDelete(null);
      setReloadKey((prev) => prev + 1);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal menghapus kategori.";
      setDeleteCategoryError(msg);
    } finally {
      setIsDeletingCategory(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Tag Action Handlers
  // ---------------------------------------------------------------------------
  const handleOpenAddTag = () => {
    setEditingTag(null);
    setTagNameInput("");
    setTagFormError(null);
    setIsTagModalOpen(true);
  };

  const handleOpenEditTag = (t: Tag) => {
    setEditingTag(t);
    setTagNameInput(t.tag_name);
    setTagFormError(null);
    setIsTagModalOpen(true);
  };

  const handleSaveTag = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = tagNameInput.trim();
    if (!raw || raw.length < 2) {
      setTagFormError("Nama tag wajib diisi minimal 2 karakter.");
      return;
    }
    if (raw.length > 100) {
      setTagFormError("Nama tag maksimal 100 karakter.");
      return;
    }

    const tagRegex = /^[a-zA-Z0-9_\-\s]+$/;
    if (!tagRegex.test(raw)) {
      setTagFormError(
        "Nama tag hanya boleh mengandung huruf, angka, spasi, garis bawah (_), atau tanda hubung (-)."
      );
      return;
    }

    if (!/[a-zA-Z0-9]/.test(raw)) {
      setTagFormError("Nama tag harus mengandung setidaknya satu huruf atau angka.");
      return;
    }

    try {
      setIsSavingTag(true);
      setTagFormError(null);

      if (editingTag) {
        await tagApi.updateTag(editingTag.tag_id, {
          tag_name: raw,
        });
        showToast(`Tag "${raw}" berhasil diperbarui.`);
      } else {
        await tagApi.createTag({
          tag_name: raw,
        });
        showToast(`Tag "${raw}" berhasil ditambahkan.`);
      }

      setIsTagModalOpen(false);
      setReloadKey((prev) => prev + 1);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Terjadi kesalahan saat menyimpan tag.";
      setTagFormError(msg);
    } finally {
      setIsSavingTag(false);
    }
  };

  const handleDeleteTagConfirm = async () => {
    if (!tagToDelete) return;
    try {
      setIsDeletingTag(true);
      setDeleteTagError(null);
      const res = await tagApi.deleteTag(tagToDelete.tag_id);
      const affected = res.affected_documents || 0;
      showToast(
        affected > 0
          ? `Tag "${tagToDelete.tag_name}" berhasil dihapus dan dilepas dari ${affected} dokumen.`
          : `Tag "${tagToDelete.tag_name}" berhasil dihapus.`
      );
      setTagToDelete(null);
      setReloadKey((prev) => prev + 1);
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : "Gagal menghapus tag.";
      setDeleteTagError(msg);
    } finally {
      setIsDeletingTag(false);
    }
  };

  // Helper date formatter
  const formatDate = (isoString?: string) => {
    if (!isoString) return "-";
    try {
      return new Date(isoString).toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch {
      return isoString;
    }
  };

  return (
    <ProtectedRoute allowedRoles={["Admin"]}>
      <div className="min-h-screen flex flex-col bg-canvas text-text-primary">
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

        <main className="flex-1 py-8">
          <PageContainer className="flex flex-col gap-6">
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-default/60">
              <div>
                <div className="flex items-center gap-2 mb-1.5">
                  <Badge variant="admin">ADMINISTRATOR</Badge>
                  <span className="text-xs text-text-muted font-medium">Modul 5 — Kelola Sistem</span>
                </div>
                <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                  Kelola Sistem
                </h1>
                <p className="font-sans text-sm text-text-muted mt-1">
                  Pusat administrasi klasifikasi dokumen, tag metadata, pengguna, dan otorisasi sistem.
                </p>
              </div>
            </div>

            {/* Global Toast Notification */}
            {toastMessage && (
              <div className="animate-fadeIn">
                <InlineAlert
                  variant={toastMessage.type === "success" ? "info" : "error"}
                  className={
                    toastMessage.type === "success"
                      ? "border-green-300 bg-green-50 text-green-800"
                      : undefined
                  }
                >
                  <span className="font-medium">{toastMessage.message}</span>
                </InlineAlert>
              </div>
            )}

            {/* Tab Navigation */}
            <div className="flex items-center gap-2 border-b border-border-default overflow-x-auto pb-px">
              <button
                type="button"
                onClick={() => setActiveTab("categories")}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === "categories"
                    ? "border-brown text-brown font-semibold bg-white rounded-t-lg"
                    : "border-transparent text-text-muted hover:text-text-primary hover:border-gray-300"
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                    d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
                  />
                </svg>
                <span>Kategori Dokumen</span>
                <span className="px-2 py-0.5 text-xs rounded-full bg-amber-50 text-amber-900 border border-amber-200">
                  {categories.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("tags")}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === "tags"
                    ? "border-brown text-brown font-semibold bg-white rounded-t-lg"
                    : "border-transparent text-text-muted hover:text-text-primary hover:border-gray-300"
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                    d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z"
                  />
                </svg>
                <span>Tag Dokumen</span>
                <span className="px-2 py-0.5 text-xs rounded-full bg-green-50 text-green-900 border border-green-200">
                  {tags.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("users")}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === "users"
                    ? "border-brown text-brown font-semibold bg-white rounded-t-lg"
                    : "border-transparent text-text-muted hover:text-text-primary hover:border-gray-300"
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                    d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
                  />
                </svg>
                <span>Pengguna Sistem</span>
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-blue-100 text-blue-800 tracking-wider">
                  TAHAP 5B
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("roles")}
                className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === "roles"
                    ? "border-brown text-brown font-semibold bg-white rounded-t-lg"
                    : "border-transparent text-text-muted hover:text-text-primary hover:border-gray-300"
                }`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                    d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                  />
                </svg>
                <span>Peran & Hak Akses</span>
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-gray-100 text-gray-700 tracking-wider">
                  REFERENSI
                </span>
              </button>
            </div>

            {/* TAB 1: KATEGORI DOKUMEN */}
            {activeTab === "categories" && (
              <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-default/60">
                  <div>
                    <CardTitle className="text-xl font-bold text-brown">
                      Master Kategori Dokumen
                    </CardTitle>
                    <CardDescription className="mt-1">
                      Kategori dokumen menentukan tipe berkas (misal: Workplan, Proposal, Report) lintas modul Program, Knowledge Center, dan SOP.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    onClick={handleOpenAddCategory}
                    leftIcon={
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                      </svg>
                    }
                  >
                    Tambah Kategori
                  </Button>
                </CardHeader>

                <CardContent className="pt-5 flex flex-col gap-4">
                  {/* Search and stats bar */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="w-full sm:w-80">
                      <TextField
                        placeholder="Cari nama atau deskripsi kategori..."
                        value={categorySearch}
                        onChange={(e) => setCategorySearch(e.target.value)}
                        leftIcon={
                          <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                          </svg>
                        }
                      />
                    </div>
                    <div className="text-xs text-text-muted self-end sm:self-center">
                      Menampilkan <strong className="text-text-primary">{filteredCategories.length}</strong> dari {categories.length} kategori
                    </div>
                  </div>

                  {categoryError && (
                    <InlineAlert variant="error" className="my-2">
                      <div className="flex items-center justify-between">
                        <span>{categoryError}</span>
                        <Button variant="outline" size="sm" onClick={() => setReloadKey((prev) => prev + 1)}>
                          Coba Lagi
                        </Button>
                      </div>
                    </InlineAlert>
                  )}

                  {isLoadingCategories ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-3">
                      <div className="w-8 h-8 rounded-full border-4 border-brown border-t-transparent animate-spin" />
                      <p className="text-sm text-text-muted">Memuat daftar kategori dokumen...</p>
                    </div>
                  ) : filteredCategories.length === 0 ? (
                    <EmptyState
                      title="Tidak Ada Kategori Dokumen"
                      description={
                        categorySearch
                          ? `Tidak ditemukan kategori yang cocok dengan "${categorySearch}".`
                          : "Belum ada master kategori dokumen yang terdaftar dalam sistem."
                      }
                      action={
                        categorySearch ? (
                          <Button variant="outline" size="sm" onClick={() => setCategorySearch("")}>
                            Bersihkan Pencarian
                          </Button>
                        ) : (
                          <Button variant="primary" size="sm" onClick={handleOpenAddCategory}>
                            Tambah Kategori Pertama
                          </Button>
                        )
                      }
                    />
                  ) : (
                    <div className="overflow-x-auto border border-border-default/60 rounded-xl">
                      <table className="w-full text-left text-sm text-text-primary">
                        <thead className="bg-[#F8FBF0] text-xs uppercase font-semibold text-text-muted border-b border-border-default/60">
                          <tr>
                            <th className="py-3 px-4 w-12 text-center">#</th>
                            <th className="py-3 px-4 min-w-[180px]">Nama Kategori</th>
                            <th className="py-3 px-4 min-w-[240px]">Deskripsi</th>
                            <th className="py-3 px-4 w-36 text-center">Dokumen Terkait</th>
                            <th className="py-3 px-4 w-36 text-center">Diperbarui</th>
                            <th className="py-3 px-4 w-28 text-center">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-default/40">
                          {filteredCategories.map((cat, idx) => {
                            const docCount = cat.document_count || 0;
                            return (
                              <tr key={cat.category_id} className="hover:bg-canvas/50 transition-colors">
                                <td className="py-3.5 px-4 text-center font-medium text-text-muted text-xs">
                                  {idx + 1}
                                </td>
                                <td className="py-3.5 px-4">
                                  <span className="font-semibold text-text-primary text-sm hover:text-brown transition-colors">
                                    {cat.category_name}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 text-xs text-text-muted leading-relaxed">
                                  {cat.description || <span className="italic text-gray-400">Tidak ada deskripsi</span>}
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  <Badge variant={docCount > 0 ? "info" : "neutral"} size="sm">
                                    {docCount} Dokumen
                                  </Badge>
                                </td>
                                <td className="py-3.5 px-4 text-center text-xs text-text-muted whitespace-nowrap">
                                  {formatDate(cat.updated_at || cat.created_at)}
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  <div className="flex items-center justify-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditCategory(cat)}
                                      title="Edit Kategori"
                                      aria-label={`Edit ${cat.category_name}`}
                                      className="p-1.5 text-gray-500 hover:text-brown hover:bg-amber-50 rounded-lg transition-colors"
                                    >
                                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          strokeWidth="1.8"
                                          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                                        />
                                      </svg>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDeleteCategoryError(null);
                                        setCategoryToDelete(cat);
                                      }}
                                      title={
                                        docCount > 0
                                          ? "Kategori ini masih digunakan dokumen"
                                          : "Hapus Kategori"
                                      }
                                      aria-label={`Hapus ${cat.category_name}`}
                                      className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                    >
                                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          strokeWidth="1.8"
                                          d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                        />
                                      </svg>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* TAB 2: TAG DOKUMEN */}
            {activeTab === "tags" && (
              <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-default/60">
                  <div>
                    <CardTitle className="text-xl font-bold text-brown">
                      Master Tag Dokumen
                    </CardTitle>
                    <CardDescription className="mt-1">
                      Tag kata kunci metadata untuk klasifikasi tematik dokumen dan pengayaan pencarian.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    onClick={handleOpenAddTag}
                    leftIcon={
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                      </svg>
                    }
                  >
                    Tambah Tag
                  </Button>
                </CardHeader>

                <CardContent className="pt-5 flex flex-col gap-4">
                  {/* Search and stats bar */}
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <div className="w-full sm:w-80">
                      <TextField
                        placeholder="Cari nama tag..."
                        value={tagSearch}
                        onChange={(e) => setTagSearch(e.target.value)}
                        leftIcon={
                          <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                          </svg>
                        }
                      />
                    </div>
                    <div className="text-xs text-text-muted self-end sm:self-center">
                      Menampilkan <strong className="text-text-primary">{filteredTags.length}</strong> dari {tags.length} tag
                    </div>
                  </div>

                  {tagError && (
                    <InlineAlert variant="error" className="my-2">
                      <div className="flex items-center justify-between">
                        <span>{tagError}</span>
                        <Button variant="outline" size="sm" onClick={() => setReloadKey((prev) => prev + 1)}>
                          Coba Lagi
                        </Button>
                      </div>
                    </InlineAlert>
                  )}

                  {isLoadingTags ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-3">
                      <div className="w-8 h-8 rounded-full border-4 border-brown border-t-transparent animate-spin" />
                      <p className="text-sm text-text-muted">Memuat daftar tag dokumen...</p>
                    </div>
                  ) : filteredTags.length === 0 ? (
                    <EmptyState
                      title="Tidak Ada Tag Dokumen"
                      description={
                        tagSearch
                          ? `Tidak ditemukan tag yang cocok dengan "${tagSearch}".`
                          : "Belum ada master tag dokumen yang terdaftar dalam sistem."
                      }
                      action={
                        tagSearch ? (
                          <Button variant="outline" size="sm" onClick={() => setTagSearch("")}>
                            Bersihkan Pencarian
                          </Button>
                        ) : (
                          <Button variant="primary" size="sm" onClick={handleOpenAddTag}>
                            Tambah Tag Pertama
                          </Button>
                        )
                      }
                    />
                  ) : (
                    <div className="overflow-x-auto border border-border-default/60 rounded-xl">
                      <table className="w-full text-left text-sm text-text-primary">
                        <thead className="bg-[#F8FBF0] text-xs uppercase font-semibold text-text-muted border-b border-border-default/60">
                          <tr>
                            <th className="py-3 px-4 w-12 text-center">#</th>
                            <th className="py-3 px-4 min-w-[200px]">Nama Tag</th>
                            <th className="py-3 px-4 w-40 text-center">Dokumen Terkait</th>
                            <th className="py-3 px-4 w-36 text-center">Dibuat Pada</th>
                            <th className="py-3 px-4 w-28 text-center">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-default/40">
                          {filteredTags.map((t, idx) => {
                            const docCount = t.document_count || 0;
                            return (
                              <tr key={t.tag_id} className="hover:bg-canvas/50 transition-colors">
                                <td className="py-3.5 px-4 text-center font-medium text-text-muted text-xs">
                                  {idx + 1}
                                </td>
                                <td className="py-3.5 px-4">
                                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono text-xs font-semibold">
                                    <span>#</span>
                                    <span>{t.tag_name}</span>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  <Badge variant={docCount > 0 ? "info" : "neutral"} size="sm">
                                    {docCount} Dokumen
                                  </Badge>
                                </td>
                                <td className="py-3.5 px-4 text-center text-xs text-text-muted whitespace-nowrap">
                                  {formatDate(t.created_at)}
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  <div className="flex items-center justify-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditTag(t)}
                                      title="Edit Tag"
                                      aria-label={`Edit tag ${t.tag_name}`}
                                      className="p-1.5 text-gray-500 hover:text-brown hover:bg-amber-50 rounded-lg transition-colors"
                                    >
                                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          strokeWidth="1.8"
                                          d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                                        />
                                      </svg>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDeleteTagError(null);
                                        setTagToDelete(t);
                                      }}
                                      title="Hapus Tag"
                                      aria-label={`Hapus tag ${t.tag_name}`}
                                      className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                    >
                                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          strokeWidth="1.8"
                                          d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                                        />
                                      </svg>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* TAB 3: PENGGUNA SISTEM (Tahap 5B Preview) */}
            {activeTab === "users" && (
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant="info">TAHAP 5B</Badge>
                  </div>
                  <CardTitle className="text-xl font-bold text-brown">
                    Pengelolaan Pengguna Sistem (User Management)
                  </CardTitle>
                  <CardDescription>
                    Pendaftaran akun tim internal, penugasan divisi dan hak akses, reset kata sandi, serta mekanisme soft-deactivation akun.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="p-6 border border-dashed border-blue-200 rounded-2xl bg-blue-50/50 flex flex-col items-center text-center max-w-xl mx-auto my-6">
                    <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 mb-3">
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                        />
                      </svg>
                    </div>
                    <h3 className="font-heading font-bold text-lg text-text-primary">
                      Alokasi Implementasi: Tahap 5B
                    </h3>
                    <p className="text-sm text-text-muted mt-2 leading-relaxed">
                      Sesuai rencana implementasi yang disepakati, seluruh fungsi pengelolaan pengguna akan diintegrasikan secara terpisah pada Tahap 5B untuk memastikan validasi keamanan dan integritas autentikasi berjalan maksimal.
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* TAB 4: PERAN & HAK AKSES (Read-Only Reference) */}
            {activeTab === "roles" && (
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant="neutral">MATRIKS OTORISASI</Badge>
                  </div>
                  <CardTitle className="text-xl font-bold text-brown">
                    Referensi Peran & Hak Akses
                  </CardTitle>
                  <CardDescription>
                    Struktur peran sistem bersifat tetap (Read-Only) dan menjadi landasan penegakan hak akses pada seluruh modul Madani Infosphere.
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-6">
                  <div className="overflow-x-auto border border-border-default/60 rounded-xl">
                    <table className="w-full text-left text-sm text-text-primary">
                      <thead className="bg-[#F8FBF0] text-xs uppercase font-semibold text-text-muted border-b border-border-default/60">
                        <tr>
                          <th className="py-3 px-4 w-16">ID Peran</th>
                          <th className="py-3 px-4 w-40">Nama Peran</th>
                          <th className="py-3 px-4">Deskripsi Kewenangan</th>
                          <th className="py-3 px-4 w-48 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border-default/40">
                        <tr className="hover:bg-canvas/50">
                          <td className="py-3.5 px-4 font-mono font-bold text-xs text-text-muted">1</td>
                          <td className="py-3.5 px-4">
                            <Badge variant="admin">Admin</Badge>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-text-muted leading-relaxed">
                            Akses penuh ke seluruh modul sistem (Program, KC, SOP, Dashboard). Memiliki hak eksklusif untuk unggah di semua seksi, edit semua dokumen, hapus dokumen, serta mengelola kategori, tag, kontak, dan pengguna.
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                              Tetap (Sistem)
                            </span>
                          </td>
                        </tr>
                        <tr className="hover:bg-canvas/50">
                          <td className="py-3.5 px-4 font-mono font-bold text-xs text-text-muted">2</td>
                          <td className="py-3.5 px-4">
                            <Badge variant="primary">Staff</Badge>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-text-muted leading-relaxed">
                            Akses lihat dan cari seluruh dokumen lintas divisi secara transparan. Hak unggah dokumen dibatasi ketat berdasarkan divisi kerja yang menaungi seksi terkait. Hanya dapat menyunting dokumen yang diunggahnya sendiri.
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
                              Tetap (Sistem)
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                    <strong>Catatan Kebijakan:</strong> Sesuai PRD v0.2 BR-1.12 dan keputusan teknis, ID Peran Admin (<code className="bg-amber-100 px-1 py-0.5 rounded font-bold">1</code>) dan Staff (<code className="bg-amber-100 px-1 py-0.5 rounded font-bold">2</code>) tidak dapat dihapus atau diubah untuk menjaga integritas keamanan sesi dan otorisasi backend.
                  </div>
                </CardContent>
              </Card>
            )}
          </PageContainer>
        </main>

        <Footer />

        {/* ------------------------------------------------------------- */}
        {/* MODAL: TAMBAH / EDIT KATEGORI */}
        {/* ------------------------------------------------------------- */}
        <Modal
          isOpen={isCategoryModalOpen}
          onClose={() => {
            if (!isSavingCategory) setIsCategoryModalOpen(false);
          }}
          title={editingCategory ? "Edit Kategori Dokumen" : "Tambah Kategori Dokumen"}
          description={
            editingCategory
              ? `Perbarui informasi kategori "${editingCategory.category_name}".`
              : "Tambahkan klasifikasi tipe dokumen baru ke dalam sistem."
          }
          maxWidth="md"
        >
          <form onSubmit={handleSaveCategory} className="flex flex-col gap-4 mt-2">
            {categoryFormError && (
              <InlineAlert variant="error">
                {categoryFormError}
              </InlineAlert>
            )}

            <div>
              <label htmlFor="cat_name" className="block text-xs font-medium text-text-primary mb-1">
                Nama Kategori <span className="text-red-500">*</span>
              </label>
              <TextField
                id="cat_name"
                placeholder="mis. Workplan, Kebijakan, Laporan Tahunan"
                value={categoryNameInput}
                onChange={(e) => {
                  setCategoryNameInput(e.target.value);
                  if (categoryFormError) setCategoryFormError(null);
                }}
                disabled={isSavingCategory}
                required
              />
            </div>

            <div>
              <label htmlFor="cat_desc" className="block text-xs font-medium text-text-primary mb-1">
                Deskripsi Kategori <span className="text-text-muted font-normal">(opsional)</span>
              </label>
              <textarea
                id="cat_desc"
                rows={3}
                placeholder="Penjelasan ringkas mengenai jenis atau cakupan dokumen dalam kategori ini..."
                value={categoryDescInput}
                onChange={(e) => setCategoryDescInput(e.target.value)}
                disabled={isSavingCategory}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-border-default focus:border-brown focus:ring-1 focus:ring-brown outline-none transition-colors bg-white resize-none"
              />
              <span className="text-[11px] text-text-muted block mt-1">
                Maksimal 500 karakter.
              </span>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border-default/60">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCategoryModalOpen(false)}
                disabled={isSavingCategory}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isSavingCategory}
              >
                {editingCategory ? "Simpan Perubahan" : "Simpan Kategori"}
              </Button>
            </div>
          </form>
        </Modal>

        {/* ------------------------------------------------------------- */}
        {/* MODAL: TAMBAH / EDIT TAG */}
        {/* ------------------------------------------------------------- */}
        <Modal
          isOpen={isTagModalOpen}
          onClose={() => {
            if (!isSavingTag) setIsTagModalOpen(false);
          }}
          title={editingTag ? "Edit Tag Dokumen" : "Tambah Tag Dokumen"}
          description={
            editingTag
              ? `Perbarui kata kunci metadata "${editingTag.tag_name}".`
              : "Tambahkan kata kunci tag baru untuk pelabelan dokumen."
          }
          maxWidth="md"
        >
          <form onSubmit={handleSaveTag} className="flex flex-col gap-4 mt-2">
            {tagFormError && (
              <InlineAlert variant="error">
                {tagFormError}
              </InlineAlert>
            )}

            <div>
              <label htmlFor="tag_name" className="block text-xs font-medium text-text-primary mb-1">
                Nama Tag <span className="text-red-500">*</span>
              </label>
              <TextField
                id="tag_name"
                placeholder="mis. keanekaragaman_hayati, emisi, karhutla"
                value={tagNameInput}
                onChange={(e) => {
                  setTagNameInput(e.target.value);
                  if (tagFormError) setTagFormError(null);
                }}
                disabled={isSavingTag}
                required
              />
              <span className="text-[11px] text-text-muted block mt-1">
                Nama tag otomatis dinormalisasi menjadi huruf kecil dan spasi diubah menjadi pemisah garis bawah (_).
              </span>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border-default/60">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsTagModalOpen(false)}
                disabled={isSavingTag}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isSavingTag}
              >
                {editingTag ? "Simpan Perubahan" : "Simpan Tag"}
              </Button>
            </div>
          </form>
        </Modal>

        {/* ------------------------------------------------------------- */}
        {/* CONFIRM DIALOG: HAPUS KATEGORI */}
        {/* ------------------------------------------------------------- */}
        {categoryToDelete && (
          <ConfirmDialog
            isOpen={true}
            onClose={() => {
              if (!isDeletingCategory) setCategoryToDelete(null);
            }}
            onConfirm={handleDeleteCategoryConfirm}
            title={
              (categoryToDelete.document_count || 0) > 0
                ? "Kategori Tidak Dapat Dihapus"
                : "Hapus Kategori Dokumen?"
            }
            description={
              (categoryToDelete.document_count || 0) > 0
                ? `Kategori "${categoryToDelete.category_name}" saat ini masih digunakan oleh ${categoryToDelete.document_count} dokumen aktif.`
                : `Apakah Anda yakin ingin menghapus kategori "${categoryToDelete.category_name}"? Kategori yang dihapus tidak akan dapat dipilih kembali saat mengunggah dokumen.`
            }
            confirmText="Ya, Hapus Kategori"
            cancelText={(categoryToDelete.document_count || 0) > 0 ? "Tutup" : "Batal"}
            confirmVariant="danger"
            isLoading={isDeletingCategory}
          >
            {deleteCategoryError && (
              <div className="mt-2 mb-2">
                <InlineAlert variant="error">
                  {deleteCategoryError}
                </InlineAlert>
              </div>
            )}

            {(categoryToDelete.document_count || 0) > 0 && (
              <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 leading-relaxed">
                <strong className="block font-semibold mb-1">Peringatan Integritas Data:</strong>
                Sistem menolak penghapusan kategori yang masih memiliki relasi berkas dokumen untuk mencegah dokumen kehilangan kategorinya. Silakan ubah atau hapus dokumen terkait terlebih dahulu.
              </div>
            )}
          </ConfirmDialog>
        )}

        {/* ------------------------------------------------------------- */}
        {/* CONFIRM DIALOG: HAPUS TAG */}
        {/* ------------------------------------------------------------- */}
        {tagToDelete && (
          <ConfirmDialog
            isOpen={true}
            onClose={() => {
              if (!isDeletingTag) setTagToDelete(null);
            }}
            onConfirm={handleDeleteTagConfirm}
            title="Hapus Tag Dokumen?"
            description={`Menghapus tag "${tagToDelete.tag_name}" akan melepaskannya dari ${
              tagToDelete.document_count || 0
            } dokumen terkait. Berkas dokumen fisik tidak akan terhapus. Lanjutkan?`}
            confirmText="Ya, Lepas & Hapus Tag"
            cancelText="Batal"
            confirmVariant="danger"
            isLoading={isDeletingTag}
          >
            {deleteTagError && (
              <div className="mt-2 mb-2">
                <InlineAlert variant="error">
                  {deleteTagError}
                </InlineAlert>
              </div>
            )}

            {(tagToDelete.document_count || 0) > 0 && (
              <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 leading-relaxed">
                <strong className="block font-semibold mb-1">Pelepasan Relasi:</strong>
                Tag ini sedang terpasang pada {tagToDelete.document_count} dokumen. Penghapusan tag ini otomatis melepaskan label kata kunci tersebut dari dokumen terkait.
              </div>
            )}
          </ConfirmDialog>
        )}
      </div>
    </ProtectedRoute>
  );
}
