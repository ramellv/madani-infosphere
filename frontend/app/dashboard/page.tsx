"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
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
import { searchApi, documentApi, ApiClientError } from "@/lib/api-client";
import type {
  DocumentItem,
  DocumentPagination,
  DocumentModule,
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

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const router = useRouter();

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

  // Debounce search input (350ms)
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setCurrentPage(1);
    }, 350);

    return () => clearTimeout(handler);
  }, [searchInput]);

  // Execute global search when debouncedSearch, selectedModule, or currentPage changes
  useEffect(() => {
    if (!debouncedSearch) {
      setSearchResults([]);
      setPagination(null);
      setIsLoadingSearch(false);
      setSearchError(null);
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
      alert("Gagal mengunduh berkas fisik.");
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
              {/* Right Decorative Image */}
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

            {/* Global Search Section (Module 3B / Module 9) */}
            <Card className="p-6 sm:p-8 flex flex-col gap-6">
              <div className="flex flex-col gap-1">
                <h2 className="font-heading font-bold text-xl sm:text-2xl text-text-primary">
                  Pencarian Konten & Pengetahuan
                </h2>
                <p className="text-sm text-text-muted">
                  Cari dokumen di seluruh modul berdasarkan isi berkas (TF-IDF & Cosine Similarity) maupun metadata (judul, deskripsi, tag).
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
                    onChange={(e) => setSelectedModule(e.target.value as DocumentModule | "")}
                    options={[
                      { value: "", label: "Semua Modul" },
                      { value: "program", label: "Program" },
                      { value: "knowledge_center", label: "Knowledge Center" },
                      { value: "sop", label: "SOP & Guidelines" },
                    ]}
                  />
                </div>
              </div>

              {/* Error Alert */}
              {searchError && (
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
                  <p className="text-sm">Menghitung relevansi Cosine Similarity...</p>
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

                      return (
                        <div
                          key={doc.document_id}
                          onClick={() => router.push(`/program/dokumen/${doc.document_id}`)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              router.push(`/program/dokumen/${doc.document_id}`);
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
                                  title={`Skor: ${doc.similarity_score} (tipe: ${doc.match_type || "hybrid"})`}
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
              ) : (
                <div className="py-8 text-center text-sm text-text-muted bg-gray-50/70 rounded-xl border border-dashed border-border-default">
                  <p className="font-medium text-text-primary mb-1">
                    Ketik kata kunci untuk memulai pencarian konten
                  </p>
                  <p className="text-xs">
                    Sistem akan memproses stemming bahasa Indonesia (PySastrawi), membandingkan vektor TF-IDF dokumen, dan menghitung Cosine Similarity secara real-time.
                  </p>
                </div>
              )}
            </Card>
          </PageContainer>
        </main>

        {/* Application Footer */}
        <Footer />
      </div>
    </ProtectedRoute>
  );
}
