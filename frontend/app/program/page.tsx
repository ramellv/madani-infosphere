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
  Section,
  Category,
  DocumentItem,
  DocumentPagination,
} from "@/types";

// Fallback thematic descriptions for the 4 Program pillars if not provided in DB
const SECTION_DEFAULTS: Record<string, { description: string }> = {
  "hutan dan iklim": {
    description:
      "Fokus pada pelestarian hutan tropis, mitigasi perubahan iklim, dan perlindungan ekosistem penting bagi keberlanjutan hidup.",
  },
  "komoditas berkelanjutan": {
    description:
      "Mendorong rantai pasok komoditas yang ramah lingkungan, adil secara sosial, dan berkelanjutan secara ekonomi.",
  },
  "pembangunan hijau": {
    description:
      "Mendukung kebijakan dan implementasi infrastruktur ramah lingkungan yang mengedepankan keseimbangan ekologis.",
  },
  "bio energi": {
    description:
      "Mengembangkan potensi bioenergi berbasis masyarakat yang berkeadilan, inklusif, dan tidak merusak hutan alam.",
  },
  bioenergi: {
    description:
      "Mengembangkan potensi bioenergi berbasis masyarakat yang berkeadilan, inklusif, dan tidak merusak hutan alam.",
  },
};

/**
 * Format ISO 8601 UTC date string to Indonesian formatted date (e.g. "12 Okt 2026")
 */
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

/**
 * Get distinct years for filter dropdown
 */
function getFilterYears(): number[] {
  const currentYear = new Date().getFullYear();
  const years: number[] = [];
  for (let y = currentYear; y >= currentYear - 6; y--) {
    years.push(y);
  }
  return years;
}

/**
 * Icons corresponding to the 4 thematic programs
 */
function SectionThematicIcon({
  sectionName,
  className = "w-6 h-6",
}: {
  sectionName: string;
  className?: string;
}) {
  const normalized = sectionName.toLowerCase().trim();

  if (normalized.includes("hutan") || normalized.includes("iklim")) {
    // Pine / Forest Icon (Green)
    return (
      <svg
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M12 2L4 14h3.5l-2.5 5h14l-2.5-5H20L12 2zm-1 18h2v2h-2v-2z" />
      </svg>
    );
  }

  if (normalized.includes("komoditas")) {
    // Leaf / Sprout Icon (Earth / Brown)
    return (
      <svg
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M17 8C8 10 5.9 16.17 3.82 21.34l1.89.66C7.54 17.5 9.4 13.5 17 12V8zm3.5-6C14 2 8.5 6.5 8.5 12c0 .87.14 1.7.38 2.5C12.87 13.8 17.2 12.3 20.5 7V2z" />
      </svg>
    );
  }

  if (normalized.includes("pembangunan") || normalized.includes("hijau")) {
    // Sustainable Infrastructure / Eco-building Icon (Green)
    return (
      <svg
        className={className}
        viewBox="0 0 24 24"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M19 2H9c-1.1 0-2 .9-2 2v2H5c-1.1 0-2 .9-2 2v14h18V4c0-1.1-.9-2-2-2zM7 20H5v-2h2v2zm0-4H5v-2h2v2zm0-4H5v-2h2v2zm6 8h-2v-2h2v2zm0-4h-2v-2h2v2zm0-4h-2v-2h2v2zm0-4h-2V6h2v2zm6 12h-2v-2h2v2zm0-4h-2v-2h2v2zm0-4h-2v-2h2v2zm0-4h-2V6h2v2z" />
      </svg>
    );
  }

  // Bioenergi / Energy Icon (Lightning)
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M11 21h-1l1-7H7.5c-.88 0-.33-.75-.31-.78C8.48 10.9 11.3 5.86 13 3h1l-1 7h4.5c.65 0 .8.55.67.78L11 21z" />
    </svg>
  );
}

function SectionIconContainer({
  sectionName,
}: {
  sectionName: string;
}) {
  const normalized = sectionName.toLowerCase().trim();
  const isCommodity = normalized.includes("komoditas");

  return (
    <div
      className={`w-11 h-11 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
        isCommodity
          ? "bg-[#F7EFE9] text-[#805433]"
          : "bg-[#EAF3DC] text-[#366B14]"
      }`}
    >
      <SectionThematicIcon sectionName={sectionName} className="w-6 h-6" />
    </div>
  );
}

function ProgramContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, logout } = useAuth();

  // Role and authorization details
  const isAdmin = isAdminEquivalent(user);
  const isStaffUser = isStaff(user);

  const isUserDivision = useCallback(
    (sec: Section | null) => {
      if (!sec || !user?.division) return false;
      if (user.division.section_id !== undefined && user.division.section_id !== null) {
        return user.division.section_id === sec.section_id;
      }
      const divName = user.division.division_name?.toLowerCase() || "";
      return divName.includes(sec.section_name.toLowerCase());
    },
    [user]
  );

  // Master data state
  const [sections, setSections] = useState<Section[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sectionDocCounts, setSectionDocCounts] = useState<
    Record<number, number | null>
  >({});
  const [isLoadingMaster, setIsLoadingMaster] = useState(true);
  const [masterError, setMasterError] = useState<string | null>(null);

  // Active section selection (null = Overview Mode, number = Catalog Mode)
  const initialSectionParam = searchParams.get("section");
  const [activeSectionId, setActiveSectionId] = useState<number | null>(
    initialSectionParam ? parseInt(initialSectionParam, 10) : null
  );

  // Filters & Search state
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | "">("");
  const [selectedYear, setSelectedYear] = useState<number | "">("");
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Documents catalog state
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [pagination, setPagination] = useState<DocumentPagination | null>(null);
  const [isLoadingDocs, setIsLoadingDocs] = useState<boolean>(false);
  const [docsError, setDocsError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState<number>(0);

  // Document actions state
  const [downloadingDocId, setDownloadingDocId] = useState<number | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(() => {
    if (searchParams.get("uploaded") === "true") return "Dokumen baru berhasil diunggah.";
    if (searchParams.get("deleted") === "true") return "Dokumen berhasil dihapus.";
    return null;
  });
  const [actionError, setActionError] = useState<string | null>(null);

  // Auto-dismiss action success alert after 5 seconds
  useEffect(() => {
    if (!actionSuccess) return;
    const timer = setTimeout(() => {
      setActionSuccess(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [actionSuccess]);

  // 1. Debounce search input (350ms)
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setCurrentPage(1); // Reset page on new search term
    }, 350);

    return () => clearTimeout(handler);
  }, [searchInput]);

  // 2. Fetch Master Sections, Categories, and Tags on mount
  useEffect(() => {
    let isMounted = true;

    async function loadMasterData() {
      try {
        setIsLoadingMaster(true);
        setMasterError(null);

        const [sectionsData, categoriesData] = await Promise.all([
          sectionApi.getSections("program"),
          categoryApi.getCategories(),
        ]);

        if (!isMounted) return;

        setSections(sectionsData);
        setCategories(categoriesData);

        // Set initial active section if query param is valid
        if (initialSectionParam) {
          const parsed = parseInt(initialSectionParam, 10);
          if (sectionsData.some((s) => s.section_id === parsed)) {
            setActiveSectionId(parsed);
          }
        }

        // Fetch dynamic document counts for each section (Gap remediation: no hardcoded numbers)
        const countsMap: Record<number, number | null> = {};
        for (const s of sectionsData) {
          countsMap[s.section_id] = null;
        }
        setSectionDocCounts(countsMap);

        // Fetch counts in background
        sectionsData.forEach(async (sec) => {
          try {
            const res = await documentApi.getDocuments({
              module: "program",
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
        const msg =
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat master data program.";
        setMasterError(msg);
      } finally {
        if (isMounted) {
          setIsLoadingMaster(false);
        }
      }
    }

    loadMasterData();

    return () => {
      isMounted = false;
    };
  }, [initialSectionParam]);

  // 3. Sync activeSectionId changes to URL
  const handleSelectSection = (sectionId: number | null) => {
    setActiveSectionId(sectionId);
    setSearchInput("");
    setDebouncedSearch("");
    setSelectedCategoryId("");
    setSelectedYear("");
    setCurrentPage(1);

    if (sectionId !== null) {
      router.push(`/program?section=${sectionId}`, { scroll: false });
    } else {
      router.push("/program", { scroll: false });
    }
  };

  // 4. Fetch documents catalog whenever active section, filters, page, or retry count change
  useEffect(() => {
    if (activeSectionId === null) return;

    let isMounted = true;

    async function fetchDocumentsCatalog() {
      try {
        setIsLoadingDocs(true);
        setDocsError(null);

        const res = await documentApi.getDocuments({
          module: "program",
          section_id: activeSectionId ?? undefined,
          category_id: selectedCategoryId !== "" ? selectedCategoryId : undefined,
          year: selectedYear !== "" ? selectedYear : undefined,
          search: debouncedSearch !== "" ? debouncedSearch : undefined,
          page: currentPage,
          limit: 9, // 3 columns x 3 rows optimal grid
        });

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
        const msg =
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat katalog dokumen program.";
        setDocsError(msg);
      } finally {
        if (isMounted) {
          setIsLoadingDocs(false);
        }
      }
    }

    fetchDocumentsCatalog();

    return () => {
      isMounted = false;
    };
  }, [
    activeSectionId,
    debouncedSearch,
    selectedCategoryId,
    selectedYear,
    currentPage,
    retryCount,
  ]);

  // Selected active section object
  const activeSection = useMemo(() => {
    return sections.find((s) => s.section_id === activeSectionId) || null;
  }, [sections, activeSectionId]);

  const activeSectionDescription = useMemo(() => {
    if (!activeSection) return "";
    if (activeSection.description) return activeSection.description;
    const key = activeSection.section_name.toLowerCase().trim();
    return (
      SECTION_DEFAULTS[key]?.description ||
      "Dokumentasi dan arsip program kerja Yayasan Madani Berkelanjutan."
    );
  }, [activeSection]);

  const filterYears = useMemo(() => getFilterYears(), []);

  const hasActiveFilters = Boolean(
    debouncedSearch || selectedCategoryId !== "" || selectedYear !== ""
  );

  const handleResetFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setSelectedCategoryId("");
    setSelectedYear("");
    setCurrentPage(1);
  };

  // Permissions logic
  const canUpload = useMemo(() => {
    if (!activeSection || !user) return false;
    if (isAdmin) return true;
    if (isStaffUser) return isUserDivision(activeSection);
    return false;
  }, [activeSection, user, isAdmin, isStaffUser, isUserDivision]);

  const canEditDocument = (doc: DocumentItem): boolean => {
    if (!user) return false;
    if (isAdmin) return true;
    if (isStaffUser) {
      const isUploader = user.user_id === doc.uploader.user_id;
      const isAuthorizedSection =
        user.division?.section_id !== undefined && user.division?.section_id !== null
          ? user.division.section_id === doc.section.section_id
          : (user.division?.division_name?.toLowerCase() || "").includes(
              doc.section.section_name.toLowerCase()
            );
      return Boolean(isUploader && isAuthorizedSection);
    }
    return false;
  };

  const handleDownload = async (
    e: React.MouseEvent,
    doc: DocumentItem
  ) => {
    e.stopPropagation();
    if (downloadingDocId !== null) return;
    try {
      setDownloadingDocId(doc.document_id);
      setActionError(null);
      await documentApi.downloadDocument(doc.document_id, doc.file_name);
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Gagal mengunduh berkas dokumen.";
      setActionError(msg);
    } finally {
      setDownloadingDocId(null);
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
            {/* Header / Breadcrumb Area */}
            {activeSection ? (
              <div className="flex flex-col gap-3">
                {/* Breadcrumbs */}
                <nav
                  aria-label="Breadcrumb"
                  className="flex items-center gap-2 text-xs font-sans text-text-muted"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectSection(null)}
                    className="hover:text-primary-dark transition-colors font-medium flex items-center gap-1"
                  >
                    <span>Program</span>
                  </button>
                  <span className="text-gray-400 select-none" aria-hidden="true">
                    /
                  </span>
                  <span
                    className="text-primary-dark font-semibold select-none"
                    aria-current="page"
                  >
                    {activeSection.section_name}
                  </span>
                </nav>

                {/* Section Title & Description */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-border-default/60">
                  <div className="max-w-3xl">
                    <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                      {activeSection.section_name}
                    </h1>
                    <p className="font-sans text-sm text-text-muted mt-1 leading-relaxed">
                      {activeSectionDescription}
                    </p>
                  </div>

                  {/* Actions: Unggah Dokumen (if permitted) & Return to Overview */}
                  <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
                    {canUpload && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          router.push(`/program/unggah?section=${activeSection.section_id}`)
                        }
                        leftIcon={
                          <svg
                            className="w-4 h-4"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                            aria-hidden="true"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth="2"
                              d="M12 4v16m8-8H4"
                            />
                          </svg>
                        }
                      >
                        Unggah Dokumen
                      </Button>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSelectSection(null)}
                    >
                      Semua Program
                    </Button>
                  </div>
                </div>

                {/* Section Navigation Tabs (Quick Switcher) */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 no-scrollbar">
                  {sections.map((sec) => {
                    const isActive = sec.section_id === activeSection.section_id;
                    const isUserDiv = isStaffUser && isUserDivision(sec);

                    return (
                      <button
                        key={sec.section_id}
                        type="button"
                        onClick={() => handleSelectSection(sec.section_id)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-150 select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          isActive
                            ? "bg-[#2E5124] text-white shadow-xs"
                            : "bg-white text-text-primary border border-border-default/70 hover:bg-[#F2F7E9] hover:border-primary/40"
                        }`}
                      >
                        <SectionThematicIcon
                          sectionName={sec.section_name}
                          className="w-3.5 h-3.5 shrink-0"
                        />
                        <span>{sec.section_name}</span>
                        {isUserDiv && !isActive && (
                          <span
                            className="w-2 h-2 rounded-full bg-primary shrink-0"
                            title="Divisi Anda"
                            aria-label="Divisi Anda"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Overview Header */
              <div className="flex flex-col gap-1 pb-2 border-b border-border-default/60">
                <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                  Program
                </h1>
                <p className="font-sans text-sm text-text-muted mt-1 max-w-2xl leading-relaxed">
                  Empat fokus utama MADANI Berkelanjutan dalam mengawal keadilan iklim dan tata kelola sumber daya alam.
                </p>
              </div>
            )}

            {/* Master Data Error Banner */}
            {masterError && (
              <InlineAlert
                variant="error"
                title="Gagal Memuat Data Program"
                onClose={() => setMasterError(null)}
              >
                {masterError}
              </InlineAlert>
            )}

            {/* View Mode 1: Program Overview (Grid 4 Kartu) */}
            {activeSectionId === null && (
              <>
                {isLoadingMaster ? (
                  /* Loading Skeletons for Overview Cards */
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {[1, 2, 3, 4].map((i) => (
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
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {sections.map((sec) => {
                      const count = sectionDocCounts[sec.section_id];
                      const normalizedName = sec.section_name.toLowerCase().trim();
                      const desc =
                        sec.description ||
                        SECTION_DEFAULTS[normalizedName]?.description ||
                        "Fokus inisiatif program kerja tematik Yayasan Madani Berkelanjutan.";
                      const isUserDivisionMatch = isStaffUser && isUserDivision(sec);

                      return (
                        <div
                          key={sec.section_id}
                          onClick={() => handleSelectSection(sec.section_id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleSelectSection(sec.section_id);
                            }
                          }}
                          className="group relative bg-white rounded-2xl p-7 border border-border-default/80 shadow-xs hover:shadow-md hover:border-primary/50 transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[200px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-4 mb-3.5">
                              <SectionIconContainer sectionName={sec.section_name} />
                              {isUserDivisionMatch && (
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
                              {sec.section_name}
                            </h2>
                            <p className="font-sans text-sm text-text-muted mt-2 leading-relaxed">
                              {desc}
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
                                  : `${count} dokumen`}
                              </span>
                            </span>

                            <span className="text-xs font-semibold text-text-muted group-hover:text-primary-dark transition-colors inline-flex items-center" aria-hidden="true">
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

            {/* View Mode 2: Detail Catalog View */}
            {activeSection && (
              <div className="flex flex-col gap-6">
                {/* Action Feedback Alerts */}
                {actionSuccess && (
                  <InlineAlert
                    variant="success"
                    title="Berhasil"
                    onClose={() => setActionSuccess(null)}
                  >
                    {actionSuccess}
                  </InlineAlert>
                )}

                {actionError && (
                  <InlineAlert
                    variant="error"
                    title="Terjadi Kesalahan"
                    onClose={() => setActionError(null)}
                  >
                    {actionError}
                  </InlineAlert>
                )}

                {/* Search & Filter Bar Container */}
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-border-default/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center gap-3">
                  {/* Title Search Input */}
                  <div className="flex-1 relative">
                    <TextField
                      id="catalog-search-input"
                      placeholder={`Cari dokumen ${activeSection.section_name}...`}
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      leftIcon={
                        <svg
                          className="w-4 h-4"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                          aria-hidden="true"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                          />
                        </svg>
                      }
                      rightIcon={
                        searchInput ? (
                          <button
                            type="button"
                            onClick={() => setSearchInput("")}
                            className="p-1 hover:text-text-primary rounded"
                            aria-label="Bersihkan pencarian"
                          >
                            <svg
                              className="w-3.5 h-3.5"
                              fill="none"
                              stroke="currentColor"
                              viewBox="0 0 24 24"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth="2"
                                d="M6 18L18 6M6 6l12 12"
                              />
                            </svg>
                          </button>
                        ) : undefined
                      }
                    />
                  </div>

                  {/* Category Filter Dropdown */}
                  <div className="w-full md:w-56 shrink-0">
                    <Select
                      id="catalog-category-filter"
                      value={selectedCategoryId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedCategoryId(val === "" ? "" : Number(val));
                        setCurrentPage(1);
                      }}
                    >
                      <option value="">Semua Kategori</option>
                      {categories.map((cat) => (
                        <option key={cat.category_id} value={cat.category_id}>
                          {cat.category_name}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {/* Year Filter Dropdown */}
                  <div className="w-full md:w-36 shrink-0">
                    <Select
                      id="catalog-year-filter"
                      value={selectedYear}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedYear(val === "" ? "" : Number(val));
                        setCurrentPage(1);
                      }}
                    >
                      <option value="">Semua Tahun</option>
                      {filterYears.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {/* Reset Filter Button if active */}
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
                </div>

                {/* Docs Error Banner */}
                {docsError && (
                  <InlineAlert
                    variant="error"
                    title="Gagal Memuat Dokumen"
                    onClose={() => setDocsError(null)}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-1">
                      <span>{docsError}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isLoadingDocs}
                        onClick={() => setRetryCount((prev) => prev + 1)}
                      >
                        Coba Lagi
                      </Button>
                    </div>
                  </InlineAlert>
                )}

                {/* Documents Grid / States */}
                {isLoadingDocs ? (
                  /* Loading Skeletons */
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                      <div
                        key={i}
                        className="bg-white rounded-2xl p-6 border border-border-default/80 shadow-xs animate-pulse flex flex-col justify-between min-h-[220px]"
                      >
                        <div>
                          <div className="h-5 w-4/5 bg-gray-200 rounded-md mb-3" />
                          <div className="h-4 w-full bg-gray-200 rounded-md mb-2" />
                          <div className="h-4 w-2/3 bg-gray-200 rounded-md mb-4" />
                          <div className="flex gap-2">
                            <div className="h-5 w-16 bg-gray-200 rounded-full" />
                            <div className="h-5 w-14 bg-gray-200 rounded-full" />
                          </div>
                        </div>
                        <div className="border-t border-border-default/50 pt-4 mt-6 flex justify-between items-center">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 rounded-full bg-gray-200" />
                            <div className="w-20 h-4 bg-gray-200 rounded" />
                          </div>
                          <div className="w-16 h-4 bg-gray-200 rounded" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : documents.length === 0 ? (
                  /* Empty State */
                  <Card className="p-8 sm:p-12 text-center">
                    {hasActiveFilters ? (
                      <EmptyState
                        title="Dokumen Tidak Ditemukan"
                        description="Tidak ada dokumen yang cocok dengan kata kunci pencarian atau filter yang Anda terapkan."
                        action={
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={handleResetFilters}
                          >
                            Reset Filter Pencarian
                          </Button>
                        }
                      />
                    ) : (
                      <EmptyState
                        title={`Belum Ada Dokumen di ${activeSection.section_name}`}
                        description={`Saat ini belum ada berkas dokumen yang tercatat pada program ${activeSection.section_name}.`}
                        action={
                          canUpload ? (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() =>
                                router.push(`/program/unggah?section=${activeSection.section_id}`)
                              }
                              leftIcon={
                                <svg
                                  className="w-4 h-4"
                                  fill="none"
                                  stroke="currentColor"
                                  viewBox="0 0 24 24"
                                  aria-hidden="true"
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth="2"
                                    d="M12 4v16m8-8H4"
                                  />
                                </svg>
                              }
                            >
                              Unggah Dokumen Pertama
                            </Button>
                          ) : undefined
                        }
                      />
                    )}
                  </Card>
                ) : (
                  /* Documents Catalog Cards Grid */
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {documents.map((doc) => {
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
                                  title={`${doc.uploader.full_name} (${doc.uploader.division_name})`}
                                  className="font-semibold text-text-primary truncate block max-w-[110px] sm:max-w-[130px]"
                                >
                                  {doc.uploader.full_name}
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
                                    router.push(`/program/dokumen/${doc.document_id}/edit`);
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
                  <div className="pt-4 pb-2 flex justify-center">
                    <Pagination
                      page={currentPage}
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

export default function ProgramPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-canvas">
          <div className="w-8 h-8 rounded-full border-4 border-primary border-t-transparent animate-spin" />
        </div>
      }
    >
      <ProgramContent />
    </Suspense>
  );
}
