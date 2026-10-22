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
  Select,
  PasswordField,
} from "@/components/ui";
import {
  categoryApi,
  tagApi,
  userApi,
  divisionApi,
  roleApi,
  ApiClientError,
} from "@/lib/api-client";
import type { Category, Tag, SystemUser, Division, Role } from "@/types";

type TabKey = "categories" | "tags" | "users";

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

  // ---------------------------------------------------------------------------
  // Users & Reference Data State (Module 5B)
  // ---------------------------------------------------------------------------
  const [users, setUsers] = useState<SystemUser[]>([]);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(true);
  const [userError, setUserError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [userRoleFilter, setUserRoleFilter] = useState<"ALL" | "1" | "2">("ALL");

  // Modal Create User State
  const [isCreateUserModalOpen, setIsCreateUserModalOpen] = useState(false);
  const [createFullName, setCreateFullName] = useState("");
  const [createEmail, setCreateEmail] = useState("");
  const [createDivisionId, setCreateDivisionId] = useState("");
  const [createRoleId, setCreateRoleId] = useState("2"); // default Staff
  const [createPassword, setCreatePassword] = useState("");
  const [createUserFormError, setCreateUserFormError] = useState<string | null>(null);
  const [isCreatingUser, setIsCreatingUser] = useState(false);

  // Modal Edit User State
  const [isEditUserModalOpen, setIsEditUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<SystemUser | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editDivisionId, setEditDivisionId] = useState("");
  const [editRoleId, setEditRoleId] = useState("2");
  const [editUserFormError, setEditUserFormError] = useState<string | null>(null);
  const [isUpdatingUser, setIsUpdatingUser] = useState(false);

  // Status Change Dialog State (Activation/Deactivation)
  const [statusTargetUser, setStatusTargetUser] = useState<SystemUser | null>(null);
  const [isStatusDialogOpen, setIsStatusDialogOpen] = useState(false);
  const [statusActionError, setStatusActionError] = useState<string | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // Reset Password Modal State
  const [resetPasswordTargetUser, setResetPasswordTargetUser] = useState<SystemUser | null>(null);
  const [isResetPasswordModalOpen, setIsResetPasswordModalOpen] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [confirmNewPasswordInput, setConfirmNewPasswordInput] = useState("");
  const [resetPasswordError, setResetPasswordError] = useState<string | null>(null);
  const [isResettingPassword, setIsResettingPassword] = useState(false);

  // Trigger counter to re-fetch data after mutations
  const [reloadKey, setReloadKey] = useState(0);

  // Initial and reactive data loader
  useEffect(() => {
    let isMounted = true;

    async function loadMasterData() {
      try {
        setCategoryError(null);
        setTagError(null);
        setUserError(null);

        const [categoriesData, tagsData, usersData, divisionsData, rolesData] = await Promise.all([
          categoryApi.getCategories().catch((err) => {
            if (isMounted) {
              setCategoryError(err instanceof ApiClientError ? err.message : "Gagal memuat kategori.");
            }
            return [] as Category[];
          }),
          tagApi.getTags().catch((err) => {
            if (isMounted) {
              setTagError(err instanceof ApiClientError ? err.message : "Gagal memuat tag.");
            }
            return [] as Tag[];
          }),
          userApi.getUsers().catch((err) => {
            if (isMounted) {
              setUserError(err instanceof ApiClientError ? err.message : "Gagal memuat daftar pengguna sistem.");
            }
            return [] as SystemUser[];
          }),
          divisionApi.getDivisions().catch(() => [] as Division[]),
          roleApi.getRoles().catch(() => [] as Role[]),
        ]);

        if (isMounted) {
          setCategories(categoriesData);
          setTags(tagsData);
          setUsers(usersData);
          setDivisions(divisionsData);
          setRoles(rolesData);
        }
      } catch (err) {
        if (isMounted) {
          const msg =
            err instanceof ApiClientError
              ? err.message
              : "Gagal memuat master data sistem.";
          setCategoryError(msg);
          setTagError(msg);
          setUserError(msg);
        }
      } finally {
        if (isMounted) {
          setIsLoadingCategories(false);
          setIsLoadingTags(false);
          setIsLoadingUsers(false);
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

  // Filtered users (Module 5B)
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      if (userSearch.trim()) {
        const q = userSearch.toLowerCase().trim();
        const matchName = (u.full_name || "").toLowerCase().includes(q);
        const matchEmail = (u.email || "").toLowerCase().includes(q);
        const matchDivision = (u.division_name || "").toLowerCase().includes(q);
        if (!matchName && !matchEmail && !matchDivision) return false;
      }
      if (userStatusFilter === "ACTIVE" && !u.is_active) return false;
      if (userStatusFilter === "INACTIVE" && u.is_active) return false;
      if (userRoleFilter !== "ALL" && String(u.role_id) !== userRoleFilter) return false;
      return true;
    });
  }, [users, userSearch, userStatusFilter, userRoleFilter]);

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

  // ---------------------------------------------------------------------------
  // User Management Action Handlers (Module 5B)
  // ---------------------------------------------------------------------------
  const handleOpenAddUser = () => {
    setCreateFullName("");
    setCreateEmail("");
    setCreateDivisionId("");
    setCreateRoleId(roles.length > 0 ? String(roles[1]?.role_id || "2") : "2");
    setCreatePassword("");
    setCreateUserFormError(null);
    setIsCreateUserModalOpen(true);
  };

  const handleSaveCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = createFullName.trim();
    const email = createEmail.trim().toLowerCase();
    const divId = parseInt(createDivisionId, 10);
    const roleId = parseInt(createRoleId, 10);
    const password = createPassword;

    if (!name || name.length < 2) {
      setCreateUserFormError("Nama lengkap wajib diisi minimal 2 karakter.");
      return;
    }
    if (name.length > 150) {
      setCreateUserFormError("Nama lengkap maksimal 150 karakter.");
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      setCreateUserFormError("Format alamat email tidak valid.");
      return;
    }
    if (!divId || isNaN(divId)) {
      setCreateUserFormError("Divisi organisasi wajib dipilih.");
      return;
    }
    if (!roleId || isNaN(roleId)) {
      setCreateUserFormError("Peran pengguna wajib dipilih.");
      return;
    }
    if (!password || password.length < 8) {
      setCreateUserFormError("Kata sandi awal minimal 8 karakter.");
      return;
    }
    if (password.length > 128) {
      setCreateUserFormError("Kata sandi awal maksimal 128 karakter.");
      return;
    }

    try {
      setIsCreatingUser(true);
      setCreateUserFormError(null);
      await userApi.createUser({
        full_name: name,
        email,
        division_id: divId,
        role_id: roleId,
        password,
      });

      showToast(`Pengguna "${name}" berhasil didaftarkan.`);
      setIsCreateUserModalOpen(false);
      setCreatePassword("");
      setReloadKey((prev) => prev + 1);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Terjadi kesalahan saat membuat pengguna.";
      setCreateUserFormError(msg);
    } finally {
      setIsCreatingUser(false);
    }
  };

  const handleOpenEditUser = (u: SystemUser) => {
    setEditingUser(u);
    setEditFullName(u.full_name);
    setEditDivisionId(String(u.division_id));
    setEditRoleId(String(u.role_id));
    setEditUserFormError(null);
    setIsEditUserModalOpen(true);
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;

    const name = editFullName.trim();
    const divId = parseInt(editDivisionId, 10);
    const roleId = parseInt(editRoleId, 10);

    if (!name || name.length < 2) {
      setEditUserFormError("Nama lengkap wajib diisi minimal 2 karakter.");
      return;
    }
    if (name.length > 150) {
      setEditUserFormError("Nama lengkap maksimal 150 karakter.");
      return;
    }
    if (!divId || isNaN(divId)) {
      setEditUserFormError("Divisi organisasi wajib dipilih.");
      return;
    }
    if (!roleId || isNaN(roleId)) {
      setEditUserFormError("Peran pengguna wajib dipilih.");
      return;
    }

    // Client-side self demotion protection check
    if (user?.user_id === editingUser.user_id && roleId !== 1) {
      setEditUserFormError("Admin tidak dapat menurunkan peran (role) akun sendiri.");
      return;
    }

    try {
      setIsUpdatingUser(true);
      setEditUserFormError(null);
      await userApi.updateUser(editingUser.user_id, {
        full_name: name,
        division_id: divId,
        role_id: roleId,
      });

      showToast(`Data pengguna "${name}" berhasil diperbarui.`);
      setIsEditUserModalOpen(false);
      setEditingUser(null);
      setReloadKey((prev) => prev + 1);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Terjadi kesalahan saat memperbarui data pengguna.";
      setEditUserFormError(msg);
    } finally {
      setIsUpdatingUser(false);
    }
  };

  const handleOpenStatusDialog = (u: SystemUser) => {
    setStatusTargetUser(u);
    setStatusActionError(null);
    setIsStatusDialogOpen(true);
  };

  const handleConfirmStatusChange = async () => {
    if (!statusTargetUser) return;

    // Self deactivation check
    if (user?.user_id === statusTargetUser.user_id && statusTargetUser.is_active) {
      setStatusActionError("Admin tidak dapat menonaktifkan akun sendiri.");
      return;
    }

    try {
      setIsUpdatingStatus(true);
      setStatusActionError(null);
      const nextStatus = !statusTargetUser.is_active;
      await userApi.updateUserStatus(statusTargetUser.user_id, nextStatus);

      showToast(
        nextStatus
          ? `Akun "${statusTargetUser.full_name}" berhasil diaktifkan kembali.`
          : `Akun "${statusTargetUser.full_name}" berhasil dinonaktifkan.`
      );
      setIsStatusDialogOpen(false);
      setStatusTargetUser(null);
      setReloadKey((prev) => prev + 1);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengubah status akun pengguna.";
      setStatusActionError(msg);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleOpenResetPassword = (u: SystemUser) => {
    setResetPasswordTargetUser(u);
    setNewPasswordInput("");
    setConfirmNewPasswordInput("");
    setResetPasswordError(null);
    setIsResetPasswordModalOpen(true);
  };

  const handleSaveResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordTargetUser) return;

    if (!newPasswordInput || newPasswordInput.length < 8) {
      setResetPasswordError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (newPasswordInput.length > 128) {
      setResetPasswordError("Kata sandi baru maksimal 128 karakter.");
      return;
    }
    if (newPasswordInput !== confirmNewPasswordInput) {
      setResetPasswordError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    try {
      setIsResettingPassword(true);
      setResetPasswordError(null);
      await userApi.resetPassword(resetPasswordTargetUser.user_id, {
        new_password: newPasswordInput,
      });

      showToast(
        `Kata sandi untuk "${resetPasswordTargetUser.full_name}" berhasil diperbarui. Pengguna harus masuk kembali dengan kata sandi baru.`
      );
      setIsResetPasswordModalOpen(false);
      setResetPasswordTargetUser(null);
      setNewPasswordInput("");
      setConfirmNewPasswordInput("");
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Terjadi kesalahan saat mereset kata sandi.";
      setResetPasswordError(msg);
    } finally {
      setIsResettingPassword(false);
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
                <span className="px-2 py-0.5 text-xs rounded-full bg-blue-50 text-blue-900 border border-blue-200">
                  {users.length}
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

            {/* TAB 3: PENGGUNA SISTEM (Module 5B) */}
            {activeTab === "users" && (
              <Card>
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-default/60">
                  <div>
                    <CardTitle className="text-xl font-bold text-brown">
                      Pengelolaan Pengguna Sistem
                    </CardTitle>
                    <CardDescription className="mt-1">
                      Pusat administrasi akun tim internal, penugasan divisi organisasi, hak akses peran, status keaktifan, dan pengaturan ulang kata sandi.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="primary"
                    onClick={handleOpenAddUser}
                    leftIcon={
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                      </svg>
                    }
                  >
                    Tambah Pengguna
                  </Button>
                </CardHeader>

                <CardContent className="pt-5 flex flex-col gap-4">
                  {/* Search and Filters Bar */}
                  <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
                      <div className="w-full sm:w-72">
                        <TextField
                          placeholder="Cari nama, email, atau divisi..."
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          leftIcon={
                            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                            </svg>
                          }
                        />
                      </div>

                      <div className="w-full sm:w-44">
                        <Select
                          value={userStatusFilter}
                          onChange={(e) => setUserStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE")}
                          options={[
                            { value: "ALL", label: "Semua Status" },
                            { value: "ACTIVE", label: "Hanya Aktif" },
                            { value: "INACTIVE", label: "Hanya Nonaktif" },
                          ]}
                        />
                      </div>

                      <div className="w-full sm:w-40">
                        <Select
                          value={userRoleFilter}
                          onChange={(e) => setUserRoleFilter(e.target.value as "ALL" | "1" | "2")}
                          options={[
                            { value: "ALL", label: "Semua Peran" },
                            { value: "1", label: "Admin" },
                            { value: "2", label: "Staff" },
                          ]}
                        />
                      </div>

                      {(userSearch || userStatusFilter !== "ALL" || userRoleFilter !== "ALL") && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setUserSearch("");
                            setUserStatusFilter("ALL");
                            setUserRoleFilter("ALL");
                          }}
                          className="text-text-muted hover:text-text-primary text-xs shrink-0"
                        >
                          Reset Filter
                        </Button>
                      )}
                    </div>

                    <div className="text-xs text-text-muted self-end md:self-center whitespace-nowrap">
                      Menampilkan <strong className="text-text-primary">{filteredUsers.length}</strong> dari {users.length} pengguna
                    </div>
                  </div>

                  {userError && (
                    <InlineAlert variant="error" className="my-2">
                      <div className="flex items-center justify-between">
                        <span>{userError}</span>
                        <Button variant="outline" size="sm" onClick={() => setReloadKey((prev) => prev + 1)}>
                          Coba Lagi
                        </Button>
                      </div>
                    </InlineAlert>
                  )}

                  {isLoadingUsers ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-3">
                      <div className="w-8 h-8 rounded-full border-4 border-brown border-t-transparent animate-spin" />
                      <p className="text-sm text-text-muted">Memuat daftar pengguna sistem...</p>
                    </div>
                  ) : filteredUsers.length === 0 ? (
                    <EmptyState
                      title="Tidak Ada Pengguna Ditemukan"
                      description={
                        userSearch || userStatusFilter !== "ALL" || userRoleFilter !== "ALL"
                          ? "Tidak ditemukan data pengguna yang cocok dengan kriteria pencarian atau filter yang dipilih."
                          : "Belum ada data pengguna yang terdaftar dalam sistem."
                      }
                      action={
                        userSearch || userStatusFilter !== "ALL" || userRoleFilter !== "ALL" ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setUserSearch("");
                              setUserStatusFilter("ALL");
                              setUserRoleFilter("ALL");
                            }}
                          >
                            Bersihkan Filter
                          </Button>
                        ) : (
                          <Button variant="primary" size="sm" onClick={handleOpenAddUser}>
                            Tambah Pengguna Pertama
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
                            <th className="py-3 px-4 min-w-[200px]">Pengguna</th>
                            <th className="py-3 px-4 min-w-[160px]">Divisi</th>
                            <th className="py-3 px-4 w-32 text-center">Peran</th>
                            <th className="py-3 px-4 w-32 text-center">Status Akun</th>
                            <th className="py-3 px-4 w-36 text-center">Dokumen Diunggah</th>
                            <th className="py-3 px-4 w-36 text-center">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-default/40">
                          {filteredUsers.map((u, idx) => {
                            const isCurrentAuthUser = user?.user_id === u.user_id;
                            const initial = (u.full_name || "U").charAt(0).toUpperCase();

                            return (
                              <tr
                                key={u.user_id}
                                className={`hover:bg-canvas/50 transition-colors ${
                                  !u.is_active ? "bg-gray-50/70 opacity-85" : ""
                                }`}
                              >
                                <td className="py-3.5 px-4 text-center font-medium text-text-muted text-xs">
                                  {idx + 1}
                                </td>
                                <td className="py-3.5 px-4">
                                  <div className="flex items-center gap-3">
                                    <div
                                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 select-none ${
                                        u.role_id === 1
                                          ? "bg-amber-100 text-amber-900 border border-amber-300"
                                          : "bg-emerald-100 text-emerald-900 border border-emerald-300"
                                      }`}
                                    >
                                      {initial}
                                    </div>
                                    <div className="flex flex-col min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="font-semibold text-text-primary text-sm hover:text-brown transition-colors">
                                          {u.full_name}
                                        </span>
                                        {isCurrentAuthUser && (
                                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 border border-blue-200">
                                            Akun Anda
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-xs text-text-muted truncate">
                                        {u.email}
                                      </span>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-xs font-medium text-text-primary">
                                  {u.division_name || "-"}
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  <Badge variant={u.role_id === 1 ? "admin" : "primary"} size="sm">
                                    {u.role_name}
                                  </Badge>
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  {u.is_active ? (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                                      Aktif
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-800 border border-red-200">
                                      <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
                                      Nonaktif
                                    </span>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  <Badge variant={u.document_count > 0 ? "info" : "neutral"} size="sm">
                                    {u.document_count} Dokumen
                                  </Badge>
                                </td>
                                <td className="py-3.5 px-4 text-center">
                                  <div className="flex items-center justify-center gap-1">
                                    {/* Edit Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditUser(u)}
                                      title="Edit Pengguna"
                                      aria-label={`Edit pengguna ${u.full_name}`}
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

                                    {/* Reset Password Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleOpenResetPassword(u)}
                                      title="Reset Kata Sandi"
                                      aria-label={`Reset kata sandi ${u.full_name}`}
                                      className="p-1.5 text-gray-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                                    >
                                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path
                                          strokeLinecap="round"
                                          strokeLinejoin="round"
                                          strokeWidth="1.8"
                                          d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"
                                        />
                                      </svg>
                                    </button>

                                    {/* Toggle Active Status Button */}
                                    <button
                                      type="button"
                                      onClick={() => handleOpenStatusDialog(u)}
                                      title={u.is_active ? "Nonaktifkan Akun" : "Aktifkan Akun"}
                                      aria-label={u.is_active ? `Nonaktifkan akun ${u.full_name}` : `Aktifkan akun ${u.full_name}`}
                                      className={`p-1.5 rounded-lg transition-colors ${
                                        u.is_active
                                          ? "text-gray-500 hover:text-red-600 hover:bg-red-50"
                                          : "text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50"
                                      }`}
                                    >
                                      {u.is_active ? (
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                          <path
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="1.8"
                                            d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636"
                                          />
                                        </svg>
                                      ) : (
                                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                          <path
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            strokeWidth="1.8"
                                            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                                          />
                                        </svg>
                                      )}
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
                Nama tag otomatis diubah menjadi huruf kecil dan spasi diganti garis bawah (_).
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
            confirmText="Hapus Kategori"
            cancelText={(categoryToDelete.document_count || 0) > 0 ? "Tutup" : "Batal"}
            confirmVariant="danger"
            isLoading={isDeletingCategory}
          >
            {deleteCategoryError && (
              <div className="mb-3">
                <InlineAlert variant="error">
                  {deleteCategoryError}
                </InlineAlert>
              </div>
            )}

            {(categoryToDelete.document_count || 0) > 0 && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 leading-relaxed text-left">
                <strong className="block font-semibold mb-1">Perhatian:</strong>
                Kategori ini masih digunakan oleh berkas dokumen aktif. Untuk mencegah dokumen kehilangan kategorinya, silakan ubah atau hapus dokumen terkait terlebih dahulu.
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
            description={`Apakah Anda yakin ingin menghapus tag "${tagToDelete.tag_name}"?`}
            confirmText="Hapus Tag"
            cancelText="Batal"
            confirmVariant="danger"
            isLoading={isDeletingTag}
          >
            {deleteTagError && (
              <div className="mb-3">
                <InlineAlert variant="error">
                  {deleteTagError}
                </InlineAlert>
              </div>
            )}

            {(tagToDelete.document_count || 0) > 0 && (
              <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 leading-relaxed text-left">
                <strong className="block font-semibold mb-1">Informasi Tag:</strong>
                Tag ini sedang digunakan oleh {tagToDelete.document_count} dokumen. Jika dihapus, label tag akan otomatis dilepaskan dari dokumen terkait tanpa menghapus berkas dokumen itu sendiri.
              </div>
            )}
          </ConfirmDialog>
        )}

        {/* ------------------------------------------------------------- */}
        {/* MODAL: TAMBAH PENGGUNA BARU (Module 5B) */}
        {/* ------------------------------------------------------------- */}
        <Modal
          isOpen={isCreateUserModalOpen}
          onClose={() => {
            if (!isCreatingUser) setIsCreateUserModalOpen(false);
          }}
          title="Tambah Pengguna Sistem"
          description="Daftarkan akun staf atau administrator baru ke dalam Madani Infosphere."
          maxWidth="md"
        >
          <form onSubmit={handleSaveCreateUser} className="flex flex-col gap-4 mt-2">
            {createUserFormError && (
              <InlineAlert variant="error">
                {createUserFormError}
              </InlineAlert>
            )}

            <div>
              <label htmlFor="create_full_name" className="block text-xs font-medium text-text-primary mb-1">
                Nama Lengkap <span className="text-red-500">*</span>
              </label>
              <TextField
                id="create_full_name"
                placeholder="mis. Siti Rahmawati"
                value={createFullName}
                onChange={(e) => {
                  setCreateFullName(e.target.value);
                  if (createUserFormError) setCreateUserFormError(null);
                }}
                disabled={isCreatingUser}
                required
              />
            </div>

            <div>
              <label htmlFor="create_email" className="block text-xs font-medium text-text-primary mb-1">
                Alamat Email <span className="text-red-500">*</span>
              </label>
              <TextField
                id="create_email"
                type="email"
                placeholder="nama@madani.org"
                value={createEmail}
                onChange={(e) => {
                  setCreateEmail(e.target.value);
                  if (createUserFormError) setCreateUserFormError(null);
                }}
                disabled={isCreatingUser}
                required
              />
              <span className="text-[11px] text-text-muted block mt-1">
                Gunakan alamat email resmi yayasan.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Select
                  id="create_division"
                  label="Divisi Organisasi"
                  required
                  value={createDivisionId}
                  onChange={(e) => {
                    setCreateDivisionId(e.target.value);
                    if (createUserFormError) setCreateUserFormError(null);
                  }}
                  disabled={isCreatingUser}
                  options={[
                    { value: "", label: "-- Pilih Divisi --", disabled: true },
                    ...divisions.map((d) => ({
                      value: String(d.division_id),
                      label: d.division_name,
                    })),
                  ]}
                />
              </div>

              <div>
                <Select
                  id="create_role"
                  label="Peran / Role"
                  required
                  value={createRoleId}
                  onChange={(e) => {
                    setCreateRoleId(e.target.value);
                    if (createUserFormError) setCreateUserFormError(null);
                  }}
                  disabled={isCreatingUser}
                  options={[
                    ...roles.map((r) => ({
                      value: String(r.role_id),
                      label: r.role_name,
                    })),
                  ]}
                />
              </div>
            </div>

            <div>
              <label htmlFor="create_password" className="block text-xs font-medium text-text-primary mb-1">
                Kata Sandi Awal <span className="text-red-500">*</span>
              </label>
              <PasswordField
                id="create_password"
                placeholder="Minimal 8 karakter..."
                value={createPassword}
                onChange={(e) => {
                  setCreatePassword(e.target.value);
                  if (createUserFormError) setCreateUserFormError(null);
                }}
                disabled={isCreatingUser}
                required
              />
              <span className="text-[11px] text-text-muted block mt-1">
                Minimal 8 karakter (maksimal 128 karakter).
              </span>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border-default/60">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateUserModalOpen(false)}
                disabled={isCreatingUser}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isCreatingUser}
              >
                Daftarkan Pengguna
              </Button>
            </div>
          </form>
        </Modal>

        {/* ------------------------------------------------------------- */}
        {/* MODAL: EDIT DATA PENGGUNA (Module 5B) */}
        {/* ------------------------------------------------------------- */}
        <Modal
          isOpen={isEditUserModalOpen}
          onClose={() => {
            if (!isUpdatingUser) {
              setIsEditUserModalOpen(false);
              setEditingUser(null);
            }
          }}
          title="Edit Data Pengguna"
          description={
            editingUser
              ? `Perbarui data profil dan hak akses ${editingUser.full_name}.`
              : "Perbarui informasi data pengguna."
          }
          maxWidth="md"
        >
          <form onSubmit={handleSaveEditUser} className="flex flex-col gap-4 mt-2">
            {editUserFormError && (
              <InlineAlert variant="error">
                {editUserFormError}
              </InlineAlert>
            )}

            <div>
              <label htmlFor="edit_email" className="block text-xs font-medium text-text-primary mb-1">
                Alamat Email <span className="text-text-muted font-normal">(tidak dapat diubah)</span>
              </label>
              <TextField
                id="edit_email"
                value={editingUser?.email || ""}
                disabled
                className="bg-gray-100 text-text-muted cursor-not-allowed"
              />
              <span className="text-[11px] text-text-muted block mt-1">
                Email berfungsi sebagai identitas akun unik dan tidak dapat diubah setelah dibuat.
              </span>
            </div>

            <div>
              <label htmlFor="edit_full_name" className="block text-xs font-medium text-text-primary mb-1">
                Nama Lengkap <span className="text-red-500">*</span>
              </label>
              <TextField
                id="edit_full_name"
                placeholder="mis. Siti Rahmawati"
                value={editFullName}
                onChange={(e) => {
                  setEditFullName(e.target.value);
                  if (editUserFormError) setEditUserFormError(null);
                }}
                disabled={isUpdatingUser}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Select
                  id="edit_division"
                  label="Divisi Organisasi"
                  required
                  value={editDivisionId}
                  onChange={(e) => {
                    setEditDivisionId(e.target.value);
                    if (editUserFormError) setEditUserFormError(null);
                  }}
                  disabled={isUpdatingUser}
                  options={divisions.map((d) => ({
                    value: String(d.division_id),
                    label: d.division_name,
                  }))}
                />
              </div>

              <div>
                <Select
                  id="edit_role"
                  label="Peran / Role"
                  required
                  value={editRoleId}
                  onChange={(e) => {
                    setEditRoleId(e.target.value);
                    if (editUserFormError) setEditUserFormError(null);
                  }}
                  disabled={isUpdatingUser}
                  options={roles.map((r) => ({
                    value: String(r.role_id),
                    label: r.role_name,
                  }))}
                />
              </div>
            </div>

            {editingUser && user?.user_id === editingUser.user_id && (
              <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-900 leading-relaxed text-left">
                <strong className="block font-semibold mb-1">Catatan Akun Sendiri:</strong>
                Anda sedang menyunting akun Anda sendiri. Peran Admin tidak dapat diubah menjadi Staff agar Anda tidak kehilangan hak akses administrator.
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border-default/60">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsEditUserModalOpen(false);
                  setEditingUser(null);
                }}
                disabled={isUpdatingUser}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isUpdatingUser}
              >
                Simpan Perubahan
              </Button>
            </div>
          </form>
        </Modal>

        {/* ------------------------------------------------------------- */}
        {/* CONFIRM DIALOG: AKTIVASI / DEAKTIVASI STATUS PENGGUNA */}
        {/* ------------------------------------------------------------- */}
        {statusTargetUser && (
          <ConfirmDialog
            isOpen={isStatusDialogOpen}
            onClose={() => {
              if (!isUpdatingStatus) {
                setIsStatusDialogOpen(false);
                setStatusTargetUser(null);
              }
            }}
            onConfirm={handleConfirmStatusChange}
            title={
              statusTargetUser.is_active
                ? "Nonaktifkan Akun Pengguna?"
                : "Aktifkan Kembali Akun Pengguna?"
            }
            description={
              statusTargetUser.is_active
                ? `Menonaktifkan akun "${statusTargetUser.full_name}" (${statusTargetUser.email}) akan menghentikan akses login pengguna ini ke sistem. Lanjutkan?`
                : `Mengaktifkan kembali akun "${statusTargetUser.full_name}" (${statusTargetUser.email}) akan memulihkan hak akses login ke Madani Infosphere.`
            }
            confirmText={
              statusTargetUser.is_active
                ? "Nonaktifkan"
                : "Aktifkan"
            }
            cancelText="Batal"
            confirmVariant={statusTargetUser.is_active ? "danger" : "primary"}
            isLoading={isUpdatingStatus}
          >
            {statusActionError && (
              <div className="mb-3">
                <InlineAlert variant="error">
                  {statusActionError}
                </InlineAlert>
              </div>
            )}

            {statusTargetUser.is_active && user?.user_id === statusTargetUser.user_id && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 leading-relaxed text-left">
                <strong className="block font-semibold mb-1">Proteksi Akun Administrator:</strong>
                Anda sedang masuk menggunakan akun ini. Sistem akan menolak permintaan penonaktifan akun sendiri demi menjaga ketersediaan akses administrator ke sistem.
              </div>
            )}
          </ConfirmDialog>
        )}

        {/* ------------------------------------------------------------- */}
        {/* MODAL: RESET KATA SANDI PENGGUNA (Module 5B) */}
        {/* ------------------------------------------------------------- */}
        <Modal
          isOpen={isResetPasswordModalOpen}
          onClose={() => {
            if (!isResettingPassword) {
              setIsResetPasswordModalOpen(false);
              setResetPasswordTargetUser(null);
            }
          }}
          title="Reset Kata Sandi Pengguna"
          description={
            resetPasswordTargetUser
              ? `Atur ulang kata sandi akun ${resetPasswordTargetUser.full_name} (${resetPasswordTargetUser.email}).`
              : "Atur ulang kata sandi pengguna."
          }
          maxWidth="md"
        >
          <form onSubmit={handleSaveResetPassword} className="flex flex-col gap-4 mt-2">
            {resetPasswordError && (
              <InlineAlert variant="error">
                {resetPasswordError}
              </InlineAlert>
            )}

            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 leading-relaxed text-left">
              <strong className="block font-semibold mb-1">Informasi:</strong>
              Setelah kata sandi diatur ulang, pengguna yang bersangkutan harus masuk kembali menggunakan kata sandi baru ini.
            </div>

            <div>
              <label htmlFor="reset_new_password" className="block text-xs font-medium text-text-primary mb-1">
                Kata Sandi Baru <span className="text-red-500">*</span>
              </label>
              <PasswordField
                id="reset_new_password"
                placeholder="Minimal 8 karakter..."
                value={newPasswordInput}
                onChange={(e) => {
                  setNewPasswordInput(e.target.value);
                  if (resetPasswordError) setResetPasswordError(null);
                }}
                disabled={isResettingPassword}
                required
              />
              <span className="text-[11px] text-text-muted block mt-1">
                Minimal 8 karakter (maksimal 128 karakter).
              </span>
            </div>

            <div>
              <label htmlFor="reset_confirm_password" className="block text-xs font-medium text-text-primary mb-1">
                Konfirmasi Kata Sandi Baru <span className="text-red-500">*</span>
              </label>
              <PasswordField
                id="reset_confirm_password"
                placeholder="Ulangi kata sandi baru..."
                value={confirmNewPasswordInput}
                onChange={(e) => {
                  setConfirmNewPasswordInput(e.target.value);
                  if (resetPasswordError) setResetPasswordError(null);
                }}
                disabled={isResettingPassword}
                required
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border-default/60">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setIsResetPasswordModalOpen(false);
                  setResetPasswordTargetUser(null);
                }}
                disabled={isResettingPassword}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="primary"
                isLoading={isResettingPassword}
              >
                Simpan Kata Sandi Baru
              </Button>
            </div>
          </form>
        </Modal>
      </div>
    </ProtectedRoute>
  );
}
