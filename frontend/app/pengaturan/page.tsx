"use client";

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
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
  Badge,
  PasswordField,
  Button,
  InlineAlert,
} from "@/components/ui";
import { accountApi, ApiClientError } from "@/lib/api-client";
import { useUnsavedChangesWarning } from "@/lib/hooks";

export default function PengaturanPage() {
  const { user, logout } = useAuth();
  const router = useRouter();

  // Password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string>("");

  // Dirty state tracking (Section 4.E)
  const isPasswordDirty = useMemo(() => {
    if (isSuccess) return false;
    return Boolean(currentPassword || newPassword || confirmPassword);
  }, [isSuccess, currentPassword, newPassword, confirmPassword]);

  const {
    bypassNavigation,
    confirmDialog,
  } = useUnsavedChangesWarning({
    isDirty: isPasswordDirty,
    isSubmitting,
    onDiscard: () => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFieldErrors({});
    },
  });

  const validatePasswordForm = (): boolean => {
    const errors: {
      currentPassword?: string;
      newPassword?: string;
      confirmPassword?: string;
    } = {};

    if (!currentPassword) {
      errors.currentPassword = "Kata sandi saat ini wajib diisi.";
    } else if (currentPassword.length > 128) {
      errors.currentPassword = "Kata sandi saat ini maksimal 128 karakter.";
    }

    if (!newPassword) {
      errors.newPassword = "Kata sandi baru wajib diisi.";
    } else if (newPassword.length < 8) {
      errors.newPassword = "Kata sandi baru minimal 8 karakter.";
    } else if (newPassword.length > 128) {
      errors.newPassword = "Kata sandi baru maksimal 128 karakter.";
    } else if (currentPassword && newPassword === currentPassword) {
      errors.newPassword = "Kata sandi baru harus berbeda dari kata sandi saat ini.";
    }

    if (!confirmPassword) {
      errors.confirmPassword = "Konfirmasi kata sandi wajib diisi.";
    } else if (confirmPassword.length > 128) {
      errors.confirmPassword = "Konfirmasi kata sandi maksimal 128 karakter.";
    } else if (newPassword && confirmPassword !== newPassword) {
      errors.confirmPassword = "Konfirmasi kata sandi baru tidak cocok.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const redirectTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleRedirectToLogin = useCallback(async () => {
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
    try {
      await logout();
    } catch {
      // Ignore cleanup error if sessions already revoked on backend
    }
    router.replace("/login?status=password_updated");
  }, [logout, router]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  const handlePasswordSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting || isSuccess) return;

    setGeneralError(null);

    if (!validatePasswordForm()) {
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await accountApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });

      // Clear password inputs from memory
      bypassNavigation();
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setFieldErrors({});
      setIsSuccess(true);
      setSuccessMessage(
        res.message ||
          "Kata sandi berhasil diperbarui. Seluruh sesi aktif akun Anda telah diakhiri."
      );

      // Give user time to read feedback before cleanly logging out & redirecting
      redirectTimerRef.current = setTimeout(() => {
        handleRedirectToLogin();
      }, 3500);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "INVALID_CURRENT_PASSWORD") {
          setFieldErrors((prev) => ({
            ...prev,
            currentPassword: err.message || "Kata sandi saat ini salah.",
          }));
        } else if (err.code === "VALIDATION_ERROR") {
          if (Array.isArray(err.details)) {
            const detailErrors: {
              currentPassword?: string;
              newPassword?: string;
              confirmPassword?: string;
            } = {};
            for (const d of err.details) {
              if (d.field === "current_password") detailErrors.currentPassword = d.message;
              if (d.field === "new_password") detailErrors.newPassword = d.message;
              if (d.field === "confirm_password") detailErrors.confirmPassword = d.message;
            }
            setFieldErrors((prev) => ({ ...prev, ...detailErrors }));
          } else if (err.message.includes("berbeda")) {
            setFieldErrors((prev) => ({
              ...prev,
              newPassword: err.message,
            }));
          } else {
            setGeneralError(err.message);
          }
        } else {
          setGeneralError(
            err.message || "Terjadi kesalahan pada sistem. Silakan coba lagi."
          );
        }
      } else {
        setGeneralError(
          "Terjadi kesalahan koneksi saat memperbarui kata sandi. Silakan periksa koneksi Anda dan coba lagi."
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ProtectedRoute>
      <div className="min-h-screen flex flex-col bg-canvas text-text-primary">
        <TopNavbar
          user={
            user
              ? {
                  name: user.full_name,
                  email: user.email,
                  role: user.role.role_name.toUpperCase(),
                  roleId: user.role.role_id,
                }
              : null
          }
          onLogoutClick={async () => {
            await logout();
          }}
        />

        <main className="flex-1 py-8">
          <PageContainer className="flex flex-col gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border-default/60">
              <div>
                <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                  Pengaturan
                </h1>
                <p className="font-sans text-sm text-text-muted mt-1">
                  Informasi profil dan pengaturan akun pengguna.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
              {/* Card 1: Profil Pengguna */}
              <Card>
                <CardHeader>
                  <CardTitle>Profil Pengguna</CardTitle>
                  <CardDescription>
                    Informasi identitas akun yang terdaftar dalam sistem
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <div>
                    <span className="text-xs font-medium text-text-muted">Nama Lengkap</span>
                    <p className="text-base font-semibold text-text-primary mt-0.5">
                      {user?.full_name || "-"}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs font-medium text-text-muted">Email</span>
                    <p className="text-sm font-sans text-text-primary mt-0.5">
                      {user?.email || "-"}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs font-medium text-text-muted">Divisi</span>
                    <p className="text-sm font-sans text-text-primary mt-0.5">
                      {user?.division?.division_name || "Yayasan Madani Berkelanjutan"}
                    </p>
                  </div>
                  <div>
                    <span className="text-xs font-medium text-text-muted">Peran Akun</span>
                    <div className="mt-1">
                      <Badge
                        variant={
                          user?.role?.role_id === 3
                            ? "admin"
                            : user?.role?.role_id === 1
                            ? "warning"
                            : "primary"
                        }
                      >
                        {user?.role?.role_name || "Staff"}
                      </Badge>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Card 2: Keamanan Akun (Ganti Kata Sandi Mandiri) */}
              <Card>
                <CardHeader>
                  <CardTitle>Keamanan Akun</CardTitle>
                  <CardDescription>
                    Perbarui kata sandi akun Anda secara mandiri
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {isSuccess ? (
                    <div className="flex flex-col gap-4 animate-fadeIn">
                      <InlineAlert variant="success" title="Kata Sandi Berhasil Diperbarui">
                        {successMessage}
                      </InlineAlert>
                      <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xl text-xs text-emerald-900 leading-relaxed">
                        <p className="font-semibold mb-1">Keamanan Sesi Diperbarui:</p>
                        Seluruh sesi aktif akun Anda di semua perangkat telah dicabut. Anda akan dialihkan ke halaman login secara otomatis...
                      </div>
                      <Button
                        type="button"
                        variant="primary"
                        className="w-full mt-1"
                        onClick={handleRedirectToLogin}
                      >
                        Masuk Kembali Sekarang
                      </Button>
                    </div>
                  ) : (
                    <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-4" noValidate>
                      {generalError && (
                        <InlineAlert variant="error" title="Gagal Memperbarui Kata Sandi">
                          {generalError}
                        </InlineAlert>
                      )}

                      <PasswordField
                        id="current_password"
                        label="Kata Sandi Saat Ini"
                        placeholder="Masukkan kata sandi saat ini"
                        required
                        disabled={isSubmitting}
                        value={currentPassword}
                        onChange={(e) => {
                          setCurrentPassword(e.target.value);
                          if (fieldErrors.currentPassword) {
                            setFieldErrors((prev) => ({ ...prev, currentPassword: undefined }));
                          }
                        }}
                        errorMessage={fieldErrors.currentPassword}
                      />

                      <div>
                        <PasswordField
                          id="new_password"
                          label="Kata Sandi Baru"
                          placeholder="Minimal 8 karakter"
                          required
                          disabled={isSubmitting}
                          value={newPassword}
                          onChange={(e) => {
                            setNewPassword(e.target.value);
                            if (fieldErrors.newPassword) {
                              setFieldErrors((prev) => ({ ...prev, newPassword: undefined }));
                            }
                          }}
                          errorMessage={fieldErrors.newPassword}
                          helperText="Minimal 8 dan maksimal 128 karakter. Harus berbeda dari kata sandi saat ini."
                        />
                      </div>

                      <PasswordField
                        id="confirm_password"
                        label="Konfirmasi Kata Sandi Baru"
                        placeholder="Ulangi kata sandi baru"
                        required
                        disabled={isSubmitting}
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (fieldErrors.confirmPassword) {
                            setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                          }
                        }}
                        errorMessage={fieldErrors.confirmPassword}
                      />

                      <div className="pt-2">
                        <Button
                          type="submit"
                          variant="primary"
                          className="w-full"
                          isLoading={isSubmitting}
                          disabled={isSubmitting}
                        >
                          Simpan Kata Sandi Baru
                        </Button>
                      </div>
                    </form>
                  )}
                </CardContent>
              </Card>
            </div>
          </PageContainer>
        </main>

        <Footer />
      </div>

      {/* Unsaved Password Form Warning Confirmation Dialog */}
      {confirmDialog}
    </ProtectedRoute>
  );
}
