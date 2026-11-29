"use client";

import React, { useState, useEffect, Suspense } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { ApiClientError } from "@/lib/api-client";
import {
  TextField,
  PasswordField,
  Button,
  InlineAlert,
  BrandLogo,
} from "@/components/ui";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isPasswordUpdated = searchParams.get("status") === "password_updated";
  const { login, isAuthenticated, isLoading } = useAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // If already authenticated, redirect to /dashboard
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace("/dashboard");
    }
  }, [isLoading, isAuthenticated, router]);

  const validateForm = (): boolean => {
    const errors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = "Email wajib diisi.";
    } else if (trimmedEmail.length > 255) {
      errors.email = "Email maksimal 255 karakter.";
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      errors.email = "Format email tidak valid.";
    }

    if (!password) {
      errors.password = "Kata sandi wajib diisi.";
    } else if (password.length > 128) {
      errors.password = "Kata sandi maksimal 128 karakter.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    setGeneralError(null);

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);

    try {
      await login({
        email: email.trim().toLowerCase(),
        password,
      });

      router.replace("/dashboard");
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === "INVALID_CREDENTIALS") {
          setGeneralError("Email atau kata sandi tidak valid.");
        } else if (err.code === "ACCOUNT_INACTIVE") {
          setGeneralError("Akun Anda tidak aktif. Silakan hubungi Admin IT.");
        } else if (err.code === "RATE_LIMIT_EXCEEDED") {
          setGeneralError("Terlalu banyak percobaan masuk. Silakan tunggu 15 menit dan coba lagi.");
        } else if (err.code === "NETWORK_ERROR") {
          setGeneralError("Terjadi kesalahan saat menghubungkan ke server. Silakan coba lagi.");
        } else if (err.code === "VALIDATION_ERROR" && Array.isArray(err.details)) {
          const newErrors: { email?: string; password?: string } = {};
          for (const d of err.details) {
            if (d.field === "email") newErrors.email = d.message;
            if (d.field === "password") newErrors.password = d.message;
          }
          setFieldErrors(newErrors);
        } else {
          setGeneralError(err.message || "Terjadi kesalahan saat masuk. Silakan coba lagi.");
        }
      } else {
        setGeneralError("Terjadi kesalahan saat menghubungkan ke server. Silakan coba lagi.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col lg:flex-row bg-white">
      {/* Left Column: Forest Background & Brand Typography (Desktop & Tablet) */}
      <div className="relative hidden lg:flex lg:w-1/2 xl:w-7/12 min-h-screen overflow-hidden bg-[#1E2D12]">
        <Image
          src="/background-login.jpg"
          alt="Hutan Tropis Indonesia - Yayasan Madani Berkelanjutan"
          fill
          priority
          sizes="(max-width: 1024px) 100vw, 60vw"
          className="object-cover object-center"
        />
        {/* Soft dark vignette gradient overlay */}
        <div
          className="absolute inset-0 bg-black/40 bg-gradient-to-t from-black/85 via-black/45 to-black/30"
          aria-hidden="true"
        />

        {/* Hero Narrative Overlay (Vertically Centered) */}
        <div className="relative z-10 flex flex-col justify-center p-8 lg:p-10 xl:p-16 text-white max-w-xl xl:max-w-2xl my-auto">
          <h1 className="font-heading font-bold text-3xl sm:text-4xl xl:text-[44px] leading-tight tracking-tight drop-shadow-md">
            Halo Sobat Madani!
          </h1>
          <p className="font-heading font-light text-2xl sm:text-3xl xl:text-[34px] leading-snug mt-2 mb-3 text-white/95 drop-shadow-sm max-w-md">
            Senang Bertemu<br />
            Denganmu Kembali!
          </p>
          <div className="font-sans text-sm sm:text-[15px] xl:text-[17px] leading-relaxed text-[#9FD347] drop-shadow-sm">
            <p className="whitespace-normal lg:whitespace-nowrap">
              Sistem manajemen pengetahuan dan dokumentasi internal
            </p>
            <p className="font-semibold">Yayasan Madani Berkelanjutan</p>
          </div>
        </div>
      </div>

      {/* Right Column: Clean Login Form Container */}
      <div className="w-full lg:w-1/2 xl:w-5/12 flex items-center justify-center p-6 sm:p-10 lg:p-12 xl:p-16 min-h-screen">
        <div className="w-full max-w-md mx-auto flex flex-col">
          {/* Brand Logo Centered */}
          <div className="flex justify-center mb-6">
            <BrandLogo size="lg" withLabel={false} />
          </div>

          {/* Form Header */}
          <div className="text-center mb-8">
            <h2 className="font-heading font-bold text-3xl sm:text-[32px] text-text-primary tracking-tight">
              Selamat Datang Kembali
            </h2>
            <p className="font-sans text-base text-text-muted mt-2">
              Masuk untuk mengakses Madani Infosphere
            </p>
          </div>

          {/* Alert for Successful Self Password Change */}
          {isPasswordUpdated && !generalError && (
            <div className="mb-6 animate-fadeIn">
              <InlineAlert
                variant="success"
                title="Kata Sandi Berhasil Diperbarui"
              >
                Kata sandi Anda telah berhasil diubah. Silakan masuk menggunakan kata sandi baru Anda.
              </InlineAlert>
            </div>
          )}

          {/* Inline Alert for General / Server Errors */}
          {generalError && (
            <div className="mb-6 animate-fadeIn">
              <InlineAlert
                variant="error"
                title="Gagal Masuk"
                onClose={() => setGeneralError(null)}
              >
                {generalError}
              </InlineAlert>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
            <TextField
              label="Email atau Username"
              required
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="Masukkan email Anda"
              value={email}
              disabled={isSubmitting}
              errorMessage={fieldErrors.email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) {
                  setFieldErrors((prev) => ({ ...prev, email: undefined }));
                }
              }}
              rightIcon={
                <svg
                  className="w-4 h-4 text-text-subtle"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                    d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                  />
                </svg>
              }
            />

            <PasswordField
              label="Kata Sandi"
              required
              id="login-password"
              name="password"
              autoComplete="current-password"
              placeholder="Masukkan kata sandi"
              value={password}
              disabled={isSubmitting}
              errorMessage={fieldErrors.password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) {
                  setFieldErrors((prev) => ({ ...prev, password: undefined }));
                }
              }}
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              isLoading={isSubmitting}
              disabled={isSubmitting}
              className="w-full mt-2 text-base font-semibold shadow-sm"
            >
              Masuk
            </Button>
          </form>

          {/* Help Contact */}
          <div className="mt-8 text-center text-xs font-sans text-text-muted">
            Butuh bantuan?{" "}
            <a
              href="https://wa.me/62895412731164"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary-dark font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brown rounded"
            >
              Hubungi Tim IT
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white" />}>
      <LoginFormContent />
    </Suspense>
  );
}
