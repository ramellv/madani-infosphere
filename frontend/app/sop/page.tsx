"use client";

import React, { useState, useEffect, useMemo, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth, isAdminEquivalent, isStaff } from "@/lib/auth";
import {
  ProtectedRoute,
  TopNavbar,
  PageContainer,
  Footer,
} from "@/components/layout";
import {
  Card,
  Badge,
  EmptyState,
  Button,
  TextField,
  Select,
  Pagination,
  InlineAlert,
} from "@/components/ui";
import {
  sectionApi,
  categoryApi,
  documentApi,
  ApiClientError,
} from "@/lib/api-client";
import { formatRelevancePercentage } from "@/lib/document-utils";
import type {
  Category,
  DocumentItem,
  DocumentPagination,
} from "@/types";

interface SopTabMetadata {
  key: string;
  sectionId: number;
  title: string;
  shortTitle: string;
  description: string;
  iconType: "finance" | "hrga" | "communication";
}

const SOP_TAB_DEFINITIONS: SopTabMetadata[] = [
  {
    key: "keuangan",
    sectionId: 8,
    title: "SOP Keuangan",
    shortTitle: "Keuangan",
    description:
      "Standar operasional prosedur pengelolaan anggaran, pencairan dana, pengadaan, dan pelaporan keuangan yayasan.",
    iconType: "finance",
  },
  {
    key: "hrga",
    sectionId: 9,
    title: "SOP HRGA",
    shortTitle: "HR & GA",
    description:
      "Panduan manajemen sumber daya manusia, tata kelola fasilitas kantor, inventaris umum, dan administrasi operasional.",
    iconType: "hrga",
  },
  {
    key: "komunikasi",
    sectionId: 10,
    title: "SOP Komunikasi",
    shortTitle: "Komunikasi",
    description:
      "Pedoman identitas merek, protokoler publikasi media, siaran pers, dan alur komunikasi eksternal yayasan.",
    iconType: "communication",
  },
];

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

function getFilterYears(): number[] {
  const currentYear = new Date().getFullYear();
  const years: number[] = [];
  for (let y = currentYear; y >= currentYear - 6; y--) {
    years.push(y);
  }
  return years;
}

/**
 * Thematic icon renderer for SOP Sections
 */
function SopThematicIcon({
  iconType,
  className = "w-6 h-6",
}: {
  iconType: SopTabMetadata["iconType"];
  className?: string;
}) {
  switch (iconType) {
    case "finance":
      // Ledger / Banknote / Calculator icon (Brown / Earth)
      return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M21 18v1c0 1.1-.9 2-2 2H5c-1.11 0-2-.9-2-2V5c0-1.1.89-2 2-2h14c1.1 0 2 .9 2 2v1h-9c-1.11 0-2 .9-2 2v8c0 1.1.89 2 2 2h9zm-9-2h10V8H12v8zm4-2.5c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z" />
        </svg>
      );
    case "hrga":
      // People / Team / Office administration (Green)
      return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
        </svg>
      );
    case "communication":
      // Megaphone / Campaign / Public Relations (Green / Earth)
      return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18 11v2h4v-2h-4zm-2 6.61c.96.71 2.21 1.65 3.2 2.39.4-.53.8-1.07 1.2-1.6-.99-.74-2.24-1.68-3.2-2.4-.4.54-.8 1.08-1.2 1.61zM20.4 5.6c-.4-.53-.8-1.07-1.2-1.6-.99.74-2.24 1.68-3.2 2.4.4.53.8 1.07 1.2 1.6.96-.72 2.21-1.65 3.2-2.4zM4 9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v4c0 .55.45 1 1 1h2c.55 0 1-.45 1-1v-4h1l5 3V6L9 9H4z" />
        </svg>
      );
  }
}

function SopIconContainer({
  iconType,
}: {
  iconType: SopTabMetadata["iconType"];
}) {
  const isFinance = iconType === "finance";

  return (
    <div
      className={`w-11 h-11 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
        isFinance
          ? "bg-[#F7EFE9] text-[#805433]"
          : "bg-[#EAF3DC] text-[#366B14]"
      }`}
    >
      <SopThematicIcon iconType={iconType} className="w-6 h-6" />
    </div>
  );
}

function SopContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, logout } = useAuth();

  const isAdmin = isAdminEquivalent(user);
  const isStaffUser = isStaff(user);

  /**
   * Evaluates upload authority for Staff based on actual backend permissions matrix:
   * - Div 5 (Keuangan) -> Section 8 (Keuangan)
   * - Div 6 (General Affair) & Div 8 (Human Resources) -> Section 9 (HRGA)
   * - Div 7 (Komunikasi) -> Section 10 (Komunikasi)
   */
  const isUserDivision = useCallback(
    (secId: number | undefined) => {
      if (!isStaffUser || !user?.division || !secId) return false;
      const divId = user.division.division_id;
      if (divId === 5 && secId === 8) return true;
      if ((divId === 6 || divId === 8) && secId === 9) return true;
      if (divId === 7 && secId === 10) return true;
      return false;
    },
    [isStaffUser, user]
  );

  // Master data state
  const [categories, setCategories] = useState<Category[]>([]);
  const [sectionDocCounts, setSectionDocCounts] = useState<Record<number, number | null>>({});
  const [isLoadingMaster, setIsLoadingMaster] = useState(true);
  const [masterError, setMasterError] = useState<string | null>(null);

  // Active section selection (derived directly from URL parameters)
  const sectionParam = searchParams.get("section");
  const tabParam = searchParams.get("tab");

  const activeSectionId = useMemo(() => {
    if (sectionParam) {
      const parsed = parseInt(sectionParam, 10);
      const match = SOP_TAB_DEFINITIONS.find((t) => t.sectionId === parsed);
      if (match) return match.sectionId;
    }
    if (tabParam) {
      const match = SOP_TAB_DEFINITIONS.find((t) => t.key === tabParam);
      if (match) return match.sectionId;
    }
    return null;
  }, [sectionParam, tabParam]);

  // Document catalog state
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | "">("");
  const [selectedYear, setSelectedYear] = useState<number | "">("");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [pagination, setPagination] = useState<DocumentPagination | null>(null);
  const [isLoadingDocs, setIsLoadingDocs] = useState<boolean>(false);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [retryDocCount, setRetryDocCount] = useState<number>(0);
  const [downloadingDocId, setDownloadingDocId] = useState<number | null>(null);

  // Action / Success alerts
  const [actionSuccess, setActionSuccess] = useState<string | null>(() => {
    if (searchParams.get("uploaded") === "true") return "Dokumen SOP baru berhasil diunggah.";
    if (searchParams.get("deleted") === "true") return "Dokumen SOP berhasil dihapus.";
    return null;
  });
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!actionSuccess) return;
    const timer = setTimeout(() => {
      setActionSuccess(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [actionSuccess]);

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(handler);
  }, [searchInput]);

  // Load master data on mount
  useEffect(() => {
    let isMounted = true;

    async function loadMasterData() {
      try {
        setIsLoadingMaster(true);
        setMasterError(null);

        const [sectionsData, categoriesData] = await Promise.all([
          sectionApi.getSections("sop"),
          categoryApi.getCategories(),
        ]);

        if (!isMounted) return;

        setCategories(categoriesData);

        // Initialize count map
        const countsMap: Record<number, number | null> = {};
        for (const s of sectionsData) {
          countsMap[s.section_id] = null;
        }
        setSectionDocCounts(countsMap);

        // Load document counts per section asynchronously
        sectionsData.forEach(async (sec) => {
          try {
            const res = await documentApi.getDocuments({
              module: "sop",
              section_id: sec.section_id,
              limit: 1,
            });
            if (isMounted) {
              setSectionDocCounts((prev) => ({
                ...prev,
                [sec.section_id]: res.pagination.total_items,
              }));
            }
          } catch {
            if (isMounted) {
              setSectionDocCounts((prev) => ({
                ...prev,
                [sec.section_id]: 0,
              }));
            }
          }
        });
      } catch (err) {
        if (!isMounted) return;
        setMasterError(
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat master data SOP & Guidelines."
        );
      } finally {
        if (isMounted) setIsLoadingMaster(false);
      }
    }

    loadMasterData();

    return () => {
      isMounted = false;
    };
  }, []);

  // Active Tab metadata
  const currentTab = useMemo(() => {
    if (!activeSectionId) return null;
    return SOP_TAB_DEFINITIONS.find((t) => t.sectionId === activeSectionId) || null;
  }, [activeSectionId]);

  // Tab switching handler
  const handleSelectSection = useCallback(
    (secId: number | null) => {
      setSearchInput("");
      setDebouncedSearch("");
      setSelectedCategoryId("");
      setSelectedYear("");
      setCurrentPage(1);
      if (!secId) {
        router.push("/sop");
      } else {
        router.push(`/sop?section=${secId}`);
      }
    },
    [router]
  );

  // Fetch documents for the active section
  useEffect(() => {
    if (!activeSectionId) {
      return;
    }

    let isMounted = true;

    async function fetchDocs() {
      try {
        setIsLoadingDocs(true);
        setDocsError(null);

        const params: {
          module: "sop";
          section_id: number;
          category_id?: number;
          year?: number;
          search?: string;
          page: number;
          limit: number;
        } = {
          module: "sop",
          section_id: activeSectionId!,
          page: currentPage,
          limit: 9,
        };

        if (selectedCategoryId !== "") {
          params.category_id = Number(selectedCategoryId);
        }
        if (selectedYear !== "") {
          params.year = Number(selectedYear);
        }
        if (debouncedSearch) {
          params.search = debouncedSearch;
        }

        const res = await documentApi.getDocuments(params);

        if (!isMounted) return;
        const validItems = debouncedSearch
          ? (res.items || []).filter(
              (item) =>
                item.similarity_score === undefined ||
                formatRelevancePercentage(item.similarity_score) !== null
            )
          : res.items;
        setDocuments(validItems);
        setPagination(res.pagination);
      } catch (err) {
        if (!isMounted) return;
        setDocsError(
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat dokumen SOP dari server."
        );
      } finally {
        if (isMounted) setIsLoadingDocs(false);
      }
    }

    fetchDocs();

    return () => {
      isMounted = false;
    };
  }, [
    activeSectionId,
    debouncedSearch,
    selectedCategoryId,
    selectedYear,
    currentPage,
    retryDocCount,
  ]);

  // Upload permission guard
  const canUploadToCurrentSection = useMemo(() => {
    if (!activeSectionId || !user) return false;
    if (isAdmin) return true;
    if (isStaffUser && user.division) {
      return isUserDivision(activeSectionId);
    }
    return false;
  }, [activeSectionId, user, isAdmin, isStaffUser, isUserDivision]);

  const canEditDocument = (doc: DocumentItem): boolean => {
    if (!user) return false;
    if (isAdmin) return true;
    if (isStaffUser) {
      const isUploader = user.user_id === doc.uploader.user_id;
      return Boolean(isUploader && isUserDivision(doc.section.section_id));
    }
    return false;
  };

  // File download handler
  const handleDownload = async (e: React.MouseEvent, doc: DocumentItem) => {
    e.stopPropagation();
    if (downloadingDocId !== null) return;
    try {
      setDownloadingDocId(doc.document_id);
      setActionError(null);
      await documentApi.downloadDocument(doc.document_id, doc.file_name);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengunduh berkas dokumen."
      );
    } finally {
      setDownloadingDocId(null);
    }
  };

  const filterYears = useMemo(() => getFilterYears(), []);
  const hasActiveDocFilters = Boolean(
    debouncedSearch || selectedCategoryId !== "" || selectedYear !== ""
  );

  const handleResetDocFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setSelectedCategoryId("");
    setSelectedYear("");
    setCurrentPage(1);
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
            {/* Global Success Alert */}
            {actionSuccess && (
              <InlineAlert
                variant="success"
                title="Berhasil"
                onClose={() => setActionSuccess(null)}
              >
                {actionSuccess}
              </InlineAlert>
            )}

            {/* Global Action Error Alert */}
            {actionError && (
              <InlineAlert
                variant="error"
                title="Operasi Gagal"
                onClose={() => setActionError(null)}
              >
                {actionError}
              </InlineAlert>
            )}

            {/* Header: Mode 1 (Overview) vs Mode 2 (Section Detail View) */}
            {activeSectionId !== null && currentTab ? (
              <div className="flex flex-col gap-4">
                {/* Breadcrumbs matching design system */}
                <nav
                  aria-label="Breadcrumb"
                  className="flex items-center gap-2 text-xs font-sans text-text-muted"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSection(null)}
                    className="hover:text-primary-dark transition-colors font-medium cursor-pointer"
                  >
                    SOP &amp; Guidelines
                  </button>
                  <span className="text-gray-400 select-none" aria-hidden="true">
                    ›
                  </span>
                  <span
                    className="text-primary-dark font-semibold select-none"
                    aria-current="page"
                  >
                    {currentTab.shortTitle}
                  </span>
                </nav>

                {/* Section Title & Description */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border-default/60">
                  <div className="max-w-3xl">
                    <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                      {currentTab.title}
                    </h1>
                    <p className="font-sans text-sm text-text-muted mt-1 leading-relaxed">
                      {currentTab.description}
                    </p>
                  </div>

                  {/* Actions Row */}
                  <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                    {canUploadToCurrentSection && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          router.push(`/sop/unggah?section=${currentTab.sectionId}`)
                        }
                        leftIcon={
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                          </svg>
                        }
                      >
                        Unggah SOP
                      </Button>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSelectSection(null)}
                    >
                      Semua Bagian SOP
                    </Button>
                  </div>
                </div>

                {/* Quick Section Switcher Pills */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 no-scrollbar">
                  {SOP_TAB_DEFINITIONS.map((tab) => {
                    const isActive = tab.sectionId === activeSectionId;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => handleSelectSection(tab.sectionId)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-150 select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          isActive
                            ? "bg-[#2E5124] text-white shadow-xs"
                            : "bg-white text-text-primary border border-border-default/70 hover:bg-[#F2F7E9] hover:border-primary/40"
                        }`}
                      >
                        <SopThematicIcon iconType={tab.iconType} className="w-3.5 h-3.5 shrink-0" />
                        <span>{tab.shortTitle}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Overview Header matching Mockups */
              <div className="flex flex-col gap-1 pb-2 border-b border-border-default/60">
                <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                  SOP &amp; Guidelines
                </h1>
                <p className="font-sans text-sm text-text-muted mt-1 max-w-2xl leading-relaxed">
                  Pilih bagian operasional untuk menelusuri standar prosedur, regulasi, dan panduan kerja Yayasan Madani Berkelanjutan.
                </p>
              </div>
            )}

            {/* Master Data Error Banner */}
            {masterError && (
              <InlineAlert
                variant="error"
                title="Gagal Memuat Data Master"
                onClose={() => setMasterError(null)}
              >
                {masterError}
              </InlineAlert>
            )}

            {/* ============================================================== */}
            {/* VIEW MODE 1: SOP OVERVIEW (GRID 3 BAGIAN)                      */}
            {/* ============================================================== */}
            {activeSectionId === null && (
              <>
                {isLoadingMaster ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {[1, 2, 3].map((i) => (
                      <div
                        key={i}
                        className="bg-white rounded-2xl p-7 border border-border-default/80 shadow-xs animate-pulse flex flex-col justify-between min-h-[190px]"
                      >
                        <div>
                          <div className="w-11 h-11 rounded-xl bg-gray-200 mb-4" />
                          <div className="h-6 w-1/2 bg-gray-200 rounded-md mb-2.5" />
                          <div className="h-4 w-full bg-gray-200 rounded-md mb-1.5" />
                          <div className="h-4 w-4/5 bg-gray-200 rounded-md" />
                        </div>
                        <div className="h-7 w-28 bg-gray-200 rounded-full mt-6" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {SOP_TAB_DEFINITIONS.map((tab) => {
                      const count = sectionDocCounts[tab.sectionId];
                      const isOwnerDivision = isUserDivision(tab.sectionId);

                      return (
                        <div
                          key={tab.key}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleSelectSection(tab.sectionId)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleSelectSection(tab.sectionId);
                            }
                          }}
                          className="group relative bg-white rounded-2xl p-7 border border-border-default/80 shadow-xs hover:shadow-md hover:border-primary/50 transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[200px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-4 mb-3.5">
                              <SopIconContainer iconType={tab.iconType} />
                              {isOwnerDivision && (
                                <Badge
                                  variant="success"
                                  size="sm"
                                  className="bg-green-100 text-[#2E7D32] border-green-200"
                                >
                                  DIVISI ANDA
                                </Badge>
                              )}
                            </div>
                            <h2 className="font-heading font-bold text-xl text-text-primary group-hover:text-primary-dark transition-colors">
                              {tab.title}
                            </h2>
                            <p className="font-sans text-sm text-text-muted mt-2 leading-relaxed">
                              {tab.description}
                            </p>
                          </div>
                          <div className="pt-6 flex items-center justify-between border-t border-border-default/50 mt-5">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#F4F8EC] text-[#366B14] border border-[#DCE8CC] select-none">
                              <svg
                                className="w-3.5 h-3.5 shrink-0"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth="2"
                                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.5L19 7.5V19a2 2 0 01-2 2z"
                                />
                              </svg>
                              <span>
                                {count === null
                                  ? "Memuat..."
                                  : `${count ?? 0} dokumen`}
                              </span>
                            </span>
                            <span
                              className="text-xs font-semibold text-text-muted group-hover:text-primary-dark transition-colors inline-flex items-center"
                              aria-hidden="true"
                            >
                              <svg
                                className="w-4 h-4 transform group-hover:translate-x-0.5 transition-transform"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth="2"
                                  d="M9 5l7 7-7 7"
                                />
                              </svg>
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* ============================================================== */}
            {/* VIEW MODE 2: SECTION DOCUMENT CATALOG & FILTERING             */}
            {/* ============================================================== */}
            {activeSectionId !== null && (
              <div className="flex flex-col gap-6">
                {/* Search & Filter Bar */}
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-border-default/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center gap-3">
                  {/* Search Input */}
                  <div className="flex-1">
                    <TextField
                      id="sop-doc-search-input"
                      placeholder={`Cari dokumen ${currentTab?.shortTitle || "SOP"} berdasarkan judul...`}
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

                  {/* Category Dropdown Filter */}
                  <div className="w-full md:w-52">
                    <Select
                      id="sop-category-filter"
                      value={selectedCategoryId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedCategoryId(val === "" ? "" : Number(val));
                        setCurrentPage(1);
                      }}
                    >
                      <option value="">Semua Kategori</option>
                      {categories.map((c) => (
                        <option key={c.category_id} value={c.category_id}>
                          {c.category_name}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {/* Year Dropdown Filter */}
                  <div className="w-full md:w-40">
                    <Select
                      id="sop-year-filter"
                      value={selectedYear}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedYear(val === "" ? "" : Number(val));
                        setCurrentPage(1);
                      }}
                    >
                      <option value="">Semua Tahun</option>
                      {filterYears.map((y) => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {/* Reset Filter Button */}
                  {hasActiveDocFilters && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleResetDocFilters}
                      className="text-xs text-text-muted hover:text-text-primary whitespace-nowrap self-end md:self-center"
                    >
                      Reset Filter
                    </Button>
                  )}
                </div>

                {/* Error Loading Documents Banner */}
                {docsError && (
                  <InlineAlert
                    variant="error"
                    title="Gagal Memuat Dokumen"
                    onClose={() => setDocsError(null)}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-1">
                      <span>{docsError}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setRetryDocCount((prev) => prev + 1)}
                      >
                        Coba Lagi
                      </Button>
                    </div>
                  </InlineAlert>
                )}

                {/* Loading Skeleton */}
                {isLoadingDocs ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                      <div
                        key={i}
                        className="bg-white rounded-2xl p-6 border border-border-default/80 shadow-xs animate-pulse flex flex-col justify-between min-h-[220px]"
                      >
                        <div>
                          <div className="flex items-center gap-2 mb-3">
                            <div className="h-5 w-20 bg-gray-200 rounded-md" />
                            <div className="h-5 w-16 bg-gray-200 rounded-md" />
                          </div>
                          <div className="h-6 w-3/4 bg-gray-200 rounded-md mb-2" />
                          <div className="h-4 w-full bg-gray-200 rounded-md mb-1.5" />
                          <div className="h-4 w-2/3 bg-gray-200 rounded-md" />
                        </div>
                        <div className="border-t border-border-default/50 pt-4 mt-4 flex items-center justify-between">
                          <div className="h-4 w-28 bg-gray-200 rounded-md" />
                          <div className="h-4 w-16 bg-gray-200 rounded-md" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : documents.length === 0 ? (
                  /* Empty State */
                  <Card>
                    {hasActiveDocFilters ? (
                      <EmptyState
                        title="Tidak Ada Dokumen yang Cocok"
                        description="Tidak ditemukan dokumen SOP yang sesuai dengan filter atau kata kunci pencarian Anda."
                        action={
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleResetDocFilters}
                          >
                            Reset Filter Pencarian
                          </Button>
                        }
                      />
                    ) : (
                      <EmptyState
                        title="Belum Ada Dokumen SOP"
                        description={`Bagian ${currentTab?.shortTitle || "ini"} belum memiliki dokumen standar operasional atau panduan kerja terunggah.`}
                        action={
                          canUploadToCurrentSection ? (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() =>
                                router.push(`/sop/unggah?section=${currentTab?.sectionId}`)
                              }
                            >
                              Unggah Dokumen SOP Pertama
                            </Button>
                          ) : undefined
                        }
                      />
                    )}
                  </Card>
                ) : (
                  /* Documents Cards Grid */
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {documents.map((doc) => {
                      const uploaderInitial =
                        doc.uploader?.full_name?.charAt(0).toUpperCase() || "M";

                      return (
                        <div
                          key={doc.document_id}
                          onClick={() => router.push(`/sop/dokumen/${doc.document_id}`)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              router.push(`/sop/dokumen/${doc.document_id}`);
                            }
                          }}
                          tabIndex={0}
                          role="button"
                          aria-label={`Buka detail dokumen ${doc.title}`}
                          className="group relative bg-white rounded-2xl p-6 border border-border-default/80 shadow-xs hover:shadow-md hover:border-primary/50 transition-all duration-200 cursor-pointer flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary text-left"
                        >
                          {/* Card Top: Title, Description, and Badges */}
                          <div>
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

                            {/* Badges: Category & Tags */}
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Badge variant="neutral" size="sm">
                                {doc.category?.category_name || "SOP"}
                              </Badge>

                              {doc.tags?.slice(0, 2).map((tag) => (
                                <Badge
                                  key={tag.tag_id}
                                  variant="primary"
                                  size="sm"
                                  className="lowercase"
                                >
                                  #{tag.tag_name}
                                </Badge>
                              ))}

                              {doc.tags && doc.tags.length > 2 && (
                                <span className="text-[11px] font-semibold text-text-muted px-1.5 py-0.5 rounded-full bg-gray-100">
                                  +{doc.tags.length - 2}
                                </span>
                              )}

                              {(() => {
                                const relevancePercent = formatRelevancePercentage(
                                  doc.similarity_score
                                );
                                if (relevancePercent === null) return null;
                                return (
                                  <Badge
                                    variant="primary"
                                    size="sm"
                                    className="bg-primary/10 text-primary border-primary/20 text-[10px]"
                                    title={`Tingkat kesesuaian: ${relevancePercent}% (berdasarkan ${doc.match_type === "content" ? "isi berkas" : doc.match_type === "metadata" ? "judul & deskripsi" : "isi dan informasi berkas"})`}
                                  >
                                    {relevancePercent}% relevan
                                  </Badge>
                                );
                              })()}
                            </div>
                          </div>

                          {/* Card Bottom: Divider, Uploader Metadata & Actions */}
                          <div className="pt-4 border-t border-border-default/60 mt-5 flex items-center justify-between text-xs text-text-muted gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div
                                className="w-7 h-7 rounded-full bg-[#EAF3DC] text-[#366B14] font-bold text-xs flex items-center justify-center shrink-0 border border-primary/20 select-none"
                                aria-hidden="true"
                              >
                                {uploaderInitial}
                              </div>
                              <div className="min-w-0">
                                <span
                                  title={`${doc.uploader?.full_name || "Madani"} (${doc.uploader?.division_name || ""})`}
                                  className="font-semibold text-text-primary truncate block max-w-[110px] sm:max-w-[130px]"
                                >
                                  {doc.uploader?.full_name || "Madani"}
                                </span>
                                <time
                                  dateTime={doc.created_at}
                                  className="text-[11px] text-text-muted font-normal block"
                                >
                                  {formatIndonesianDate(doc.created_at)}
                                </time>
                              </div>
                            </div>

                            {/* Document Card Actions: Unduh / Buka & Edit */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              {doc.source_type === "google_drive" && doc.external_url ? (
                                <a
                                  href={doc.external_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:text-blue-800 hover:bg-blue-50 rounded-lg transition-colors inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-500"
                                  title="Buka di Google Drive"
                                >
                                  <svg
                                    className="w-3.5 h-3.5"
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                    aria-hidden="true"
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth="2"
                                      d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                                    />
                                  </svg>
                                  <span>Buka di Google Drive</span>
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => handleDownload(e, doc)}
                                  disabled={downloadingDocId === doc.document_id}
                                  className="px-2.5 py-1.5 text-xs font-semibold text-text-secondary hover:text-[#805534] hover:bg-[#FAF4F0] rounded-lg transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                                  title="Unduh Berkas Dokumen"
                                >
                                  {downloadingDocId === doc.document_id ? (
                                    <svg
                                      className="w-3.5 h-3.5 animate-spin text-[#805534]"
                                      fill="none"
                                      viewBox="0 0 24 24"
                                      aria-hidden="true"
                                    >
                                      <circle
                                        className="opacity-25"
                                        cx="12"
                                        cy="12"
                                        r="10"
                                        stroke="currentColor"
                                        strokeWidth="4"
                                      />
                                      <path
                                        className="opacity-75"
                                        fill="currentColor"
                                        d="M4 12a8 8 0 018-8v8H4z"
                                      />
                                    </svg>
                                  ) : (
                                    <svg
                                      className="w-3.5 h-3.5"
                                      fill="none"
                                      stroke="currentColor"
                                      viewBox="0 0 24 24"
                                      aria-hidden="true"
                                    >
                                      <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        strokeWidth="2"
                                        d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
                                      />
                                    </svg>
                                  )}
                                  <span>
                                    {downloadingDocId === doc.document_id
                                      ? "Mengunduh..."
                                      : "Unduh"}
                                  </span>
                                </button>
                              )}

                              {canEditDocument(doc) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    router.push(`/sop/dokumen/${doc.document_id}/edit`);
                                  }}
                                  className="px-2.5 py-1.5 text-xs font-semibold text-text-secondary hover:text-amber-800 hover:bg-amber-50 rounded-lg transition-colors inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                                  title="Edit Informasi Dokumen"
                                >
                                  <svg
                                    className="w-3.5 h-3.5"
                                    fill="none"
                                    stroke="currentColor"
                                    viewBox="0 0 24 24"
                                    aria-hidden="true"
                                  >
                                    <path
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      strokeWidth="2"
                                      d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                                    />
                                  </svg>
                                  <span>Edit</span>
                                </button>
                              )}
                            </div>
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
              </div>
            )}
          </PageContainer>
        </main>

        <Footer />
      </div>
    </ProtectedRoute>
  );
}

export default function SopPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-canvas">
          <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <SopContent />
    </Suspense>
  );
}
