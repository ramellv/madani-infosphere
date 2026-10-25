"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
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
  EmptyState,
  Badge,
  Button,
  TextField,
  Select,
  Pagination,
  InlineAlert,
} from "@/components/ui";
import { searchApi, documentApi, dashboardApi, ApiClientError } from "@/lib/api-client";
import type {
  DocumentItem,
  DocumentPagination,
  DocumentModule,
  DashboardStats,
  RecentDocumentItem,
} from "@/types";

function formatIndonesianDate(isoDate: string): string {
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

function getDocumentDetailPath(doc: { document_id: number; module: DocumentModule; detail_path?: string }): string {
  if (doc.detail_path) return doc.detail_path;
  if (doc.module === "knowledge_center") return `/knowledge-center/dokumen/${doc.document_id}`;
  if (doc.module === "sop") return `/sop/dokumen/${doc.document_id}`;
  return `/program/dokumen/${doc.document_id}`;
}

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const router = useRouter();

  const isAdmin = user?.role?.role_id === 1 || user?.role?.role_name?.toUpperCase() === "ADMIN";

  // Search state
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedModule, setSelectedModule] = useState<DocumentModule | "">("");
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Results state
  const [searchResults, setSearchResults] = useState<DocumentItem[]>([]);
  const [pagination, setPagination] = useState<DocumentPagination | null>(null);
  const [isLoadingSearch, setIsLoadingSearch] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [downloadingDocId, setDownloadingDocId] = useState<number | null>(null);

  // Dashboard Stats & Recent Documents state
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoadingStats, setIsLoadingStats] = useState<boolean>(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [recentDocs, setRecentDocs] = useState<RecentDocumentItem[]>([]);
  const [isLoadingRecentDocs, setIsLoadingRecentDocs] = useState<boolean>(true);
  const [recentDocsError, setRecentDocsError] = useState<string | null>(null);

  // Fetch Dashboard aggregate statistics & recent documents
  useEffect(() => {
    let isMounted = true;

    async function loadDashboardData() {
      // 1. Fetch Stats
      try {
        setIsLoadingStats(true);
        setStatsError(null);
        const statsData = await dashboardApi.getStats();
        if (isMounted) {
          setStats(statsData);
        }
      } catch (err) {
        if (isMounted) {
          const msg =
            err instanceof ApiClientError
              ? err.message
              : "Gagal memuat statistik dashboard.";
          setStatsError(msg);
        }
      } finally {
        if (isMounted) {
          setIsLoadingStats(false);
        }
      }

      // 2. Fetch Recent Documents
      try {
        setIsLoadingRecentDocs(true);
        setRecentDocsError(null);
        const docsData = await dashboardApi.getRecentDocuments({ limit: 5 });
        if (isMounted) {
          setRecentDocs(docsData.items || []);
        }
      } catch (err) {
        if (isMounted) {
          const msg =
            err instanceof ApiClientError
              ? err.message
              : "Gagal memuat daftar dokumen terbaru.";
          setRecentDocsError(msg);
        }
      } finally {
        if (isMounted) {
          setIsLoadingRecentDocs(false);
        }
      }
    }

    loadDashboardData();

    return () => {
      isMounted = false;
    };
  }, []);

  // Debounce search input (350ms)
  useEffect(() => {
    const handler = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch(trimmed);
      setCurrentPage(1);
      if (!trimmed) {
        setSearchResults([]);
        setPagination(null);
        setIsLoadingSearch(false);
        setSearchError(null);
      }
    }, 350);

    return () => clearTimeout(handler);
  }, [searchInput]);

  // Execute global search when debouncedSearch, selectedModule, or currentPage changes
  useEffect(() => {
    if (!debouncedSearch) {
      return;
    }

    let isMounted = true;

    async function executeSearch() {
      try {
        setIsLoadingSearch(true);
        setSearchError(null);

        const res = await searchApi.searchDocuments({
          q: debouncedSearch,
          module: selectedModule !== "" ? selectedModule : undefined,
          page: currentPage,
          limit: 6,
        });

        if (!isMounted) return;

        setSearchResults(res.items);
        setPagination(res.pagination);
      } catch (err) {
        if (!isMounted) return;
        const msg =
          err instanceof ApiClientError
            ? err.message
            : "Gagal memproses pencarian dokumen.";
        setSearchError(msg);
      } finally {
        if (isMounted) {
          setIsLoadingSearch(false);
        }
      }
    }

    executeSearch();

    return () => {
      isMounted = false;
    };
  }, [debouncedSearch, selectedModule, currentPage]);

  const handleDownload = async (doc: DocumentItem, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      setDownloadingDocId(doc.document_id);
      await documentApi.downloadDocument(doc.document_id, doc.file_name);
    } catch {
      alert("Gagal mengunduh berkas dokumen.");
    } finally {
      setDownloadingDocId(null);
    }
  };

  return (
    <ProtectedRoute>
      <div className="min-h-screen flex flex-col bg-canvas text-text-primary">
        {/* Top Navbar with authenticated user identity */}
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

        {/* Dashboard Shell Content */}
        <main className="flex-1 py-8">
          <PageContainer className="flex flex-col gap-8">
            {/* Hero Welcome Banner */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#5E8728] via-[#6D9730] to-[#7BA639] text-white p-6 sm:p-10 shadow-sm flex flex-col md:flex-row items-center justify-between gap-6 min-h-[190px]">
              {/* Right Decorative Image (Approved Fallback: /bg-header.jpg) */}
              <div
                className="absolute right-0 top-0 bottom-0 hidden sm:block sm:w-[32%] lg:w-[25%] pointer-events-none select-none overflow-hidden"
                aria-hidden="true"
                style={{
                  maskImage:
                    "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.3) 25%, rgba(0,0,0,0.85) 60%, black 100%)",
                  WebkitMaskImage:
                    "linear-gradient(to right, transparent 0%, rgba(0,0,0,0.3) 25%, rgba(0,0,0,0.85) 60%, black 100%)",
                }}
              >
                <Image
                  src="/bg-header.jpg"
                  alt="Lansekap Gambut dan Komunitas Madani"
                  fill
                  priority
                  sizes="(max-width: 1024px) 32vw, 25vw"
                  className="object-cover object-right"
                />
              </div>

              {/* Left Content */}
              <div className="relative z-10 max-w-2xl">
                <div className="flex items-center gap-2 mb-3">
                  <Badge
                    variant="primary"
                    className="bg-white/20 text-white border-white/30 text-[10px] backdrop-blur-xs"
                  >
                    {user?.division?.division_name || "Yayasan Madani Berkelanjutan"}
                  </Badge>
                  <Badge variant="admin" className="text-[10px] backdrop-blur-xs">
                    {user?.role?.role_name || "User"}
                  </Badge>
                </div>
                <h1 className="font-heading font-bold text-2xl sm:text-3xl lg:text-4xl leading-tight drop-shadow-xs">
                  Selamat Datang, {user?.full_name || "Sobat Madani"}!
                </h1>
                <p className="font-sans text-sm sm:text-base text-white/95 mt-2 leading-relaxed max-w-xl lg:max-w-2xl text-pretty drop-shadow-xs">
                  Pusat manajemen pengetahuan dan kolaborasi untuk mendukung pelestarian lingkungan yang berkelanjutan.
                </p>
              </div>
            </div>

            {/* Global Search Section (Maintained from User's original design) */}
            <Card className="p-6 sm:p-8 flex flex-col gap-6">
              <div className="flex flex-col gap-1">
                <h2 className="font-heading font-bold text-xl sm:text-2xl text-text-primary">
                  Pencarian Konten & Pengetahuan
                </h2>
                <p className="text-sm text-text-muted">
                  Cari dokumen di seluruh modul berdasarkan isi berkas maupun informasi dokumen (judul, deskripsi, dan tag).
                </p>
              </div>

              {/* Search Bar & Module Filter Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
                <div className="sm:col-span-3">
                  <TextField
                    id="dashboard-search-input"
                    label="Kata Kunci Pencarian"
                    placeholder="Contoh: restorasi gambut, perlindungan hutan, deforestasi, bioenergi..."
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-1">
                  <Select
                    id="dashboard-module-filter"
                    label="Modul Dokumen"
                    value={selectedModule}
                    onChange={(e) => {
                      setSelectedModule(e.target.value as DocumentModule | "");
                      setCurrentPage(1);
                    }}
                    options={[
                      { value: "", label: "Semua Modul" },
                      { value: "program", label: "Program" },
                      { value: "knowledge_center", label: "Knowledge Center" },
                      { value: "sop", label: "SOP & Guidelines" },
                    ]}
                  />
                </div>
              </div>

              {/* Quick Search Suggestions */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                <span className="font-medium text-text-primary">Sering dicari:</span>
                {[
                  { label: "Laporan Tahunan", query: "Laporan Tahunan" },
                  { label: "Panduan Lapangan", query: "Panduan Lapangan" },
                  { label: "SOP Keuangan", query: "SOP Keuangan", module: "sop" as DocumentModule },
                  { label: "Restorasi Gambut", query: "Restorasi Gambut" },
                ].map((pill) => (
                  <button
                    key={pill.label}
                    type="button"
                    onClick={() => {
                      setSearchInput(pill.query);
                      setDebouncedSearch(pill.query.trim());
                      setSelectedModule(pill.module || "");
                      setCurrentPage(1);
                    }}
                    className="inline-flex items-center px-3 py-1 rounded-full bg-[#E4FFD2]/60 hover:bg-[#E4FFD2] text-[#366B14] font-medium border border-[#88AE41]/30 transition-colors cursor-pointer"
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              {/* Error Alert */}
              {debouncedSearch && searchError && (
                <InlineAlert
                  variant="error"
                  title="Pencarian Gagal"
                >
                  {searchError}
                </InlineAlert>
              )}

              {/* Live Search Results */}
              {isLoadingSearch ? (
                <div className="flex flex-col items-center justify-center py-12 gap-3 text-text-muted">
                  <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
                  <p className="text-sm">Mencari dan mencocokkan dokumen...</p>
                </div>
              ) : debouncedSearch && searchResults.length === 0 ? (
                <EmptyState
                  title="Tidak Ada Dokumen Ditemukan"
                  description={`Tidak ada dokumen yang cocok dengan kata kunci "${debouncedSearch}". Coba gunakan variasi kata kunci lain atau periksa filter modul.`}
                />
              ) : debouncedSearch && searchResults.length > 0 ? (
                <div className="flex flex-col gap-6">
                  <div className="flex items-center justify-between text-xs text-text-muted font-medium">
                    <span>
                      Ditemukan {pagination?.total_items || searchResults.length} dokumen relevan
                    </span>
                    <span>Urutan berdasarkan skor kemiripan tertinggi</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {searchResults.map((doc) => {
                      const uploaderInitial =
                        doc.uploader.full_name?.charAt(0).toUpperCase() || "M";
                      const detailHref = getDocumentDetailPath(doc);

                      return (
                        <div
                          key={doc.document_id}
                          onClick={() => router.push(detailHref)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              router.push(detailHref);
                            }
                          }}
                          tabIndex={0}
                          role="button"
                          aria-label={`Buka detail dokumen ${doc.title}`}
                          className="group relative bg-white rounded-2xl p-6 border border-border-default/80 shadow-xs hover:shadow-md hover:border-primary/50 transition-all duration-200 cursor-pointer flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary text-left"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <Badge variant="primary" size="sm" className="uppercase text-[10px]">
                                {doc.module.replace("_", " ")}
                              </Badge>

                              {doc.similarity_score !== undefined && (
                                <Badge
                                  variant="primary"
                                  size="sm"
                                  className="bg-primary/10 text-primary border-primary/20 text-[10px]"
                                  title={`Tingkat kesesuaian: ${Math.round(doc.similarity_score * 100)}% (berdasarkan ${doc.match_type === "content" ? "isi berkas" : doc.match_type === "metadata" ? "judul & deskripsi" : "isi dan informasi berkas"})`}
                                >
                                  {Math.round(doc.similarity_score * 100)}% relevan
                                </Badge>
                              )}
                            </div>

                            <h3
                              title={doc.title}
                              className="font-heading font-bold text-base sm:text-lg text-text-primary leading-snug line-clamp-2 group-hover:text-brown transition-colors"
                            >
                              {doc.title}
                            </h3>

                            <p
                              title={doc.description || undefined}
                              className="font-sans text-sm text-text-muted line-clamp-3 mt-2.5 mb-4 leading-relaxed"
                            >
                              {doc.description || "Tidak ada deskripsi singkat untuk dokumen ini."}
                            </p>

                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Badge variant="neutral" size="sm">
                                {doc.category.category_name}
                              </Badge>

                              {doc.tags.slice(0, 2).map((tag) => (
                                <Badge
                                  key={tag.tag_id}
                                  variant="primary"
                                  size="sm"
                                  className="lowercase"
                                >
                                  #{tag.tag_name}
                                </Badge>
                              ))}

                              {doc.tags.length > 2 && (
                                <span className="text-[11px] font-semibold text-text-muted px-1.5 py-0.5 rounded-full bg-gray-100">
                                  +{doc.tags.length - 2}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mt-5 pt-4 border-t border-border-default/60 flex items-center justify-between text-xs text-text-muted">
                            <div className="flex items-center gap-2 overflow-hidden">
                              <div className="w-6 h-6 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold text-[11px] shrink-0">
                                {uploaderInitial}
                              </div>
                              <span className="truncate max-w-[110px]" title={doc.uploader.full_name}>
                                {doc.uploader.full_name}
                              </span>
                              <span>•</span>
                              <span>{formatIndonesianDate(doc.created_at)}</span>
                            </div>

                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2.5 text-xs text-text-muted hover:text-primary"
                              disabled={downloadingDocId === doc.document_id}
                              onClick={(e) => handleDownload(doc, e)}
                              aria-label={`Unduh berkas ${doc.file_name}`}
                            >
                              {downloadingDocId === doc.document_id ? "..." : "Unduh"}
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {pagination && pagination.total_pages > 1 && (
                    <div className="mt-4 flex justify-center">
                      <Pagination
                        page={currentPage}
                        totalPages={pagination.total_pages}
                        onPageChange={setCurrentPage}
                      />
                    </div>
                  )}
                </div>
              ) : null}
            </Card>

            {/* Metric / Stat Cards Section */}
            <section aria-label="Statistik Modul Utama">
              {statsError && (
                <div className="mb-4">
                  <InlineAlert variant="warning" title="Peringatan Statistik">
                    {statsError}
                  </InlineAlert>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {/* 1. What's up Madani */}
                <Link
                  href="/dashboard/whats-up-madani"
                  className="bg-white rounded-2xl p-5 border border-border-default/80 shadow-xs relative overflow-hidden flex flex-col justify-between min-h-[120px] transition-all hover:shadow-md hover:border-[#88AE41]/60 group text-left cursor-pointer"
                >
                  <div className="absolute top-0 left-0 right-0 h-1 bg-[#88AE41]" aria-hidden="true" />
                  <div className="flex items-center justify-between gap-4">
                    <div
                      className="w-12 h-12 rounded-xl bg-[#88AE41]/15 text-[#366B14] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform"
                      aria-hidden="true"
                    >
                      {/* Megaphone / Announce SVG Icon */}
                      <svg
                        className="w-6 h-6"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"
                        />
                      </svg>
                    </div>

                    <div className="text-right">
                      {isLoadingStats ? (
                        <div className="h-9 w-16 bg-gray-200 animate-pulse rounded ml-auto" />
                      ) : (
                        <span className="font-heading font-bold text-3xl sm:text-4xl text-text-primary">
                          {stats?.whats_up_count ?? 0}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4">
                    <h3 className="font-heading font-bold text-base text-text-primary group-hover:text-[#366B14] transition-colors leading-tight">
                      What&apos;s up Madani
                    </h3>
                    <p className="text-xs text-text-muted mt-0.5">Berita & Notulen Rapat</p>
                  </div>
                </Link>

                {/* 2. Program */}
                <Link
                  href="/program"
                  className="bg-white rounded-2xl p-5 border border-border-default/80 shadow-xs relative overflow-hidden flex flex-col justify-between min-h-[120px] transition-all hover:shadow-md hover:border-primary/50 group text-left cursor-pointer"
                >
                  <div className="absolute top-0 left-0 right-0 h-1 bg-[#366B14]" aria-hidden="true" />
                  <div className="flex items-center justify-between gap-4">
                    <div
                      className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform"
                      aria-hidden="true"
                    >
                      {/* Tree / Forest SVG Icon */}
                      <svg
                        className="w-6 h-6"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M5 19h14M12 2l7 10h-4l3 7H6l3-7H5l7-10z"
                        />
                      </svg>
                    </div>

                    <div className="text-right">
                      {isLoadingStats ? (
                        <div className="h-9 w-16 bg-gray-200 animate-pulse rounded ml-auto" />
                      ) : (
                        <span className="font-heading font-bold text-3xl sm:text-4xl text-text-primary">
                          {stats?.program_inisiatif_count ?? 0}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4">
                    <h3 className="font-heading font-bold text-base text-text-primary group-hover:text-primary transition-colors leading-tight">
                      Program
                    </h3>
                    <p className="text-xs text-text-muted mt-0.5">Inisiatif Aktif</p>
                  </div>
                </Link>

                {/* 3. Knowledge Center */}
                <Link
                  href="/knowledge-center"
                  className="bg-white rounded-2xl p-5 border border-border-default/80 shadow-xs relative overflow-hidden flex flex-col justify-between min-h-[120px] transition-all hover:shadow-md hover:border-sky-500/50 group text-left cursor-pointer"
                >
                  <div className="absolute top-0 left-0 right-0 h-1 bg-[#0288D1]" aria-hidden="true" />
                  <div className="flex items-center justify-between gap-4">
                    <div
                      className="w-12 h-12 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform"
                      aria-hidden="true"
                    >
                      {/* Book / Document SVG Icon */}
                      <svg
                        className="w-6 h-6"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
                        />
                      </svg>
                    </div>

                    <div className="text-right">
                      {isLoadingStats ? (
                        <div className="h-9 w-16 bg-gray-200 animate-pulse rounded ml-auto" />
                      ) : (
                        <span className="font-heading font-bold text-3xl sm:text-4xl text-text-primary">
                          {stats?.knowledge_center_count ?? 0}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4">
                    <h3 className="font-heading font-bold text-base text-text-primary group-hover:text-sky-700 transition-colors leading-tight">
                      Knowledge Center
                    </h3>
                    <p className="text-xs text-text-muted mt-0.5">Dokumen & Riset</p>
                  </div>
                </Link>

                {/* 4. Direktori Kontak */}
                <Link
                  href="/knowledge-center?tab=kontak"
                  className="bg-white rounded-2xl p-5 border border-border-default/80 shadow-xs relative overflow-hidden flex flex-col justify-between min-h-[120px] transition-all hover:shadow-md hover:border-[#805534]/50 group text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#805534]"
                >
                  <div className="absolute top-0 left-0 right-0 h-1 bg-[#805534]" aria-hidden="true" />
                  <div className="flex items-center justify-between gap-4">
                    <div
                      className="w-12 h-12 rounded-xl bg-[#805534]/15 text-[#805534] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform"
                      aria-hidden="true"
                    >
                      {/* Identification / Contact Card SVG Icon */}
                      <svg
                        className="w-6 h-6"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth="2"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0m-5 8a2 2 0 100-4 2 2 0 000 4zm0 0c1.306 0 2.417.835 2.83 2M9 14a3.001 3.001 0 00-2.83 2M15 11h3m-3 4h2"
                        />
                      </svg>
                    </div>

                    <div className="text-right">
                      {isLoadingStats ? (
                        <div className="h-9 w-16 bg-gray-200 animate-pulse rounded ml-auto" />
                      ) : (
                        <span className="font-heading font-bold text-3xl sm:text-4xl text-text-primary">
                          {stats?.contacts_count ?? 0}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4">
                    <h3 className="font-heading font-bold text-base text-text-primary group-hover:text-[#805534] transition-colors leading-tight">
                      Direktori Kontak
                    </h3>
                    <p className="text-xs text-text-muted mt-0.5">Mitra & Staf</p>
                  </div>
                </Link>
              </div>
            </section>

            {/* Bottom Row: Dokumen Terbaru (Cross-Module) & Kalender Madani */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
              {/* Dokumen Terbaru — 2 Col Width */}
              <Card className="lg:col-span-2 p-6 flex flex-col gap-5">
                <div className="flex items-center justify-between pb-3 border-b border-border-default/60">
                  <div>
                    <h2 className="font-heading font-bold text-xl text-text-primary">
                      Dokumen Terbaru
                    </h2>
                    <p className="text-xs text-text-muted mt-0.5">
                      Daftar 5 dokumen terbaru yang diunggah lintas modul
                    </p>
                  </div>

                  <Link
                    href="/program"
                    className="text-xs font-semibold text-[#805534] hover:text-[#5E3A1C] hover:underline flex items-center gap-1 transition-colors"
                  >
                    <span>Lihat Semua</span>
                    <svg
                      className="w-3.5 h-3.5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      aria-hidden="true"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                </div>

                {recentDocsError && (
                  <InlineAlert variant="error" title="Gagal Memuat Dokumen">
                    {recentDocsError}
                  </InlineAlert>
                )}

                {isLoadingRecentDocs ? (
                  <div className="space-y-4 py-2">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="p-4 rounded-xl border border-border-default/60 flex items-start gap-4 animate-pulse"
                      >
                        <div className="w-10 h-10 rounded-lg bg-gray-200 shrink-0" />
                        <div className="flex-1 space-y-2">
                          <div className="h-4 bg-gray-200 rounded w-3/4" />
                          <div className="h-3 bg-gray-200 rounded w-1/2" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : recentDocs.length === 0 ? (
                  <div className="py-8">
                    <EmptyState
                      title="Belum Ada Dokumen Tersedia"
                      description="Belum ada dokumen yang diunggah atau dibagikan ke dalam sistem. Mulai tambahkan dokumen pertama."
                    />
                  </div>
                ) : (
                  <div className="divide-y divide-border-default/60">
                    {recentDocs.map((doc) => {
                      const detailHref = getDocumentDetailPath(doc);
                      const isDownloading = downloadingDocId === doc.document_id;

                      let moduleBadgeLabel = "PROGRAM";
                      let moduleBadgeClass = "bg-[#88AE41]/10 text-[#366B14] border-[#88AE41]/30";
                      if (doc.module === "knowledge_center") {
                        moduleBadgeLabel = "KNOWLEDGE CENTER";
                        moduleBadgeClass = "bg-sky-50 text-sky-800 border-sky-200";
                      } else if (doc.module === "sop") {
                        moduleBadgeLabel = "SOP & GUIDELINES";
                        moduleBadgeClass = "bg-amber-50 text-amber-800 border-amber-200";
                      }

                      return (
                        <div
                          key={doc.document_id}
                          className="group py-4.5 first:pt-2 last:pb-2 flex items-start justify-between gap-4 transition-colors hover:bg-gray-50/70 rounded-xl px-3"
                        >
                          <div className="flex items-start gap-3.5 min-w-0">
                            {/* Document File Icon */}
                            <div
                              className="w-10 h-10 rounded-xl bg-gray-100 text-text-muted flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-[#E4FFD2]/80 group-hover:text-[#366B14] transition-colors"
                              aria-hidden="true"
                            >
                              <svg
                                className="w-5 h-5"
                                fill="none"
                                viewBox="0 0 24 24"
                                stroke="currentColor"
                                strokeWidth="2"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z"
                                />
                              </svg>
                            </div>

                            {/* Info */}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <Link
                                  href={detailHref}
                                  className="font-heading font-semibold text-base text-text-primary group-hover:text-[#805534] transition-colors hover:underline truncate"
                                  title={doc.title}
                                >
                                  {doc.title}
                                </Link>

                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${moduleBadgeClass}`}
                                >
                                  {moduleBadgeLabel}
                                </span>
                              </div>

                              {doc.description && (
                                <p className="text-xs text-text-muted line-clamp-1 mb-1.5 leading-relaxed">
                                  {doc.description}
                                </p>
                              )}

                              <div className="flex items-center gap-2 text-[11px] text-text-muted flex-wrap">
                                <span>Diunggah oleh <strong className="font-medium text-text-primary">{doc.uploader.full_name}</strong></span>
                                <span>•</span>
                                <span>{formatIndonesianDate(doc.created_at)}</span>
                                {doc.category?.category_name && (
                                  <>
                                    <span>•</span>
                                    <span className="text-text-primary font-medium">{doc.category.category_name}</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Right Action Button */}
                          <div className="flex items-center gap-2 shrink-0 self-center">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-8 px-2.5 text-xs text-text-muted hover:text-primary"
                              disabled={isDownloading}
                              onClick={(e) => handleDownload(doc, e)}
                              aria-label={`Unduh ${doc.file_name}`}
                            >
                              {isDownloading ? "..." : "Unduh"}
                            </Button>

                            <Link
                              href={detailHref}
                              className="inline-flex items-center justify-center h-8 px-3 rounded-lg text-xs font-semibold bg-[#805534] text-white hover:bg-[#684328] transition-colors"
                            >
                              Detail
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              {/* Kalender Madani — 1 Col Width (Empty state maintained as instructed) */}
              <Card className="lg:col-span-1 p-6 flex flex-col gap-5">
                <div className="pb-3 border-b border-border-default/60">
                  <h2 className="font-heading font-bold text-xl text-text-primary">
                    Kalender Madani
                  </h2>
                  <p className="text-xs text-text-muted mt-0.5">
                    Agenda kegiatan dan pertemuan yayasan
                  </p>
                </div>

                <div className="py-10 flex flex-col items-center justify-center text-center">
                  <EmptyState
                    title="Belum Ada Aktivitas"
                    description="Belum ada jadwal maupun kegiatan yang tercatat pada kalender ini"
                  />
                </div>
              </Card>
            </div>
          </PageContainer>
        </main>

        {/* Application Footer */}
        <Footer />
      </div>
    </ProtectedRoute>
  );
}
