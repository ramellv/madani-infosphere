"use client";

import React, { useState, useEffect, useMemo, useCallback, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth";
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
  Modal,
} from "@/components/ui";
import {
  sectionApi,
  categoryApi,
  documentApi,
  contactPersonApi,
  ApiClientError,
} from "@/lib/api-client";
import type {
  Section,
  Category,
  DocumentItem,
  DocumentPagination,
  ContactPerson,
  ContactPersonPagination,
} from "@/types";

// Curated metadata and descriptions for the Knowledge Center tabs
interface TabMetadata {
  key: string;
  sectionId?: number; // mapped to DB section_id
  title: string;
  shortTitle: string;
  description: string;
  iconType: "report" | "publication-internal" | "publication-external" | "media" | "contact";
}

const TAB_DEFINITIONS: TabMetadata[] = [
  {
    key: "publikasi-internal",
    sectionId: 5,
    title: "Publikasi Internal",
    shortTitle: "Publikasi Internal",
    description:
      "Telusuri newsletter, buku panduan, dan materi publikasi internal untuk pemangku kepentingan dan masyarakat umum.",
    iconType: "publication-internal",
  },
  {
    key: "publikasi-eksternal",
    sectionId: 11,
    title: "Publikasi Eksternal",
    shortTitle: "Publikasi Eksternal",
    description:
      "Telusuri newsletter, buku panduan, dan materi publikasi eksternal untuk pemangku kepentingan dan masyarakat umum.",
    iconType: "publication-external",
  },
  {
    key: "riset-dan-laporan",
    sectionId: 7,
    title: "Riset dan Laporan",
    shortTitle: "Riset & Laporan",
    description:
      "Akses laporan ilmiah mendalam, analisis data, dan wawasan berbasis riset yang mendukung advokasi lingkungan.",
    iconType: "report",
  },
  {
    key: "media-dan-komunikasi",
    sectionId: 6,
    title: "Media dan Komunikasi",
    shortTitle: "Media & Komunikasi",
    description:
      "Kumpulan siaran pers, materi kampanye visual, infografis, dan aset media untuk kebutuhan komunikasi strategis.",
    iconType: "media",
  },
  {
    key: "kontak",
    title: "Direktori Kontak",
    shortTitle: "Direktori Kontak",
    description:
      "Kumpulan kontak, identitas, serta relasi internal maupun eksternal Madani Berkelanjutan.",
    iconType: "contact",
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
 * Tab/Category Icon Renderer matching UI/UX Mockups
 */
function CategoryThematicIcon({
  iconType,
  className = "w-6 h-6",
}: {
  iconType: TabMetadata["iconType"];
  className?: string;
}) {
  switch (iconType) {
    case "report":
      // Document / Scientific Report (Green)
      return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M14 2H6c-1.1 0-1.99.9-1.99 2L4 20c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z" />
        </svg>
      );
    case "publication-internal":
    case "publication-external":
      // Open Book / Publishing (Earth / Warm Brown)
      return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 4h5v8l-2.5-1.5L6 12V4z" />
        </svg>
      );
    case "media":
      // Media & Komunikasi (Campaign / Megaphone / Broadcast Siaran Pers)
      return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18 11v2h4v-2h-4zm-2 6.61c.96.71 2.21 1.65 3.2 2.39.4-.53.8-1.07 1.2-1.6-.99-.74-2.24-1.68-3.2-2.4-.4.54-.8 1.08-1.2 1.61zM20.4 5.6c-.4-.53-.8-1.07-1.2-1.6-.99.74-2.24 1.68-3.2 2.4.4.53.8 1.07 1.2 1.6.96-.72 2.21-1.65 3.2-2.4zM4 9c-1.1 0-2 .9-2 2v2c0 1.1.9 2 2 2h1v4c0 .55.45 1 1 1h2c.55 0 1-.45 1-1v-4h1l5 3V6L9 9H4z" />
        </svg>
      );
    case "contact":
      // Contact Badge / Address Book
      return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5S13.93 13 12 13s-3.5-1.57-3.5-3.5S10.07 6 12 6zm7 13H5v-.23c0-.62.28-1.2.76-1.58C7.47 15.82 9.64 15 12 15s4.53.82 6.24 2.19c.48.38.76.97.76 1.58V19z" />
        </svg>
      );
  }
}

function CategoryIconContainer({
  iconType,
}: {
  iconType: TabMetadata["iconType"];
}) {
  const isPublication =
    iconType === "publication-internal" || iconType === "publication-external";

  return (
    <div
      className={`w-11 h-11 rounded-xl flex items-center justify-center transition-transform group-hover:scale-105 ${
        isPublication
          ? "bg-[#F7EFE9] text-[#805433]"
          : "bg-[#EAF3DC] text-[#366B14]"
      }`}
    >
      <CategoryThematicIcon iconType={iconType} className="w-6 h-6" />
    </div>
  );
}

function KnowledgeCenterContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, logout } = useAuth();

  const isAdmin = user?.role?.role_id === 1;
  const isStaff = user?.role?.role_id === 2;

  const isUserDivision = useCallback(
    (secId: number | undefined) => {
      if (!isStaff || !user?.division || !secId) return false;
      const divId = user.division.division_id;
      // Staff Division 7 (Komunikasi) -> Section 6
      if (divId === 7 && secId === 6) return true;
      // Staff Division 9 (Knowledge Management) -> Section 5, 7, 11
      if (divId === 9 && [5, 7, 11].includes(secId)) return true;
      return false;
    },
    [isStaff, user]
  );

  // Master data state
  const [sections, setSections] = useState<Section[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sectionDocCounts, setSectionDocCounts] = useState<Record<number, number | null>>({});
  const [contactTotalCount, setContactTotalCount] = useState<number | null>(null);
  const [isLoadingMaster, setIsLoadingMaster] = useState(true);
  const [masterError, setMasterError] = useState<string | null>(null);

  // Active Tab state: null = Overview Mode, or key string e.g. "publikasi-internal", "kontak"
  const sectionParam = searchParams.get("section");
  const tabParam = searchParams.get("tab");

  const activeTabKey = useMemo(() => {
    if (tabParam === "kontak" || tabParam === "direktori-kontak") return "kontak";
    if (sectionParam) {
      const parsedId = parseInt(sectionParam, 10);
      const match = TAB_DEFINITIONS.find((t) => t.sectionId === parsedId);
      if (match) return match.key;
    }
    if (tabParam) {
      const match = TAB_DEFINITIONS.find((t) => t.key === tabParam);
      if (match) return match.key;
    }
    return null;
  }, [sectionParam, tabParam]);

  // Document Catalog State (for document tabs)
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

  // Contact Persons State (for Direktori Kontak tab)
  const [contactSearchInput, setContactSearchInput] = useState("");
  const [debouncedContactSearch, setDebouncedContactSearch] = useState("");
  const [contactPage, setContactPage] = useState<number>(1);
  const [contactPersons, setContactPersons] = useState<ContactPerson[]>([]);
  const [contactPagination, setContactPagination] = useState<ContactPersonPagination | null>(null);
  const [isLoadingContacts, setIsLoadingContacts] = useState<boolean>(false);
  const [contactError, setContactError] = useState<string | null>(null);
  const [retryContactCount, setRetryContactCount] = useState<number>(0);
  const [selectedContactForDetail, setSelectedContactForDetail] = useState<ContactPerson | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  // Success / Action Alerts
  const [actionSuccess, setActionSuccess] = useState<string | null>(() => {
    if (searchParams.get("uploaded") === "true") return "Dokumen baru berhasil diunggah.";
    if (searchParams.get("deleted") === "true") return "Dokumen berhasil dihapus.";
    return null;
  });
  const [actionError, setActionError] = useState<string | null>(null);

  // Auto-dismiss alerts
  useEffect(() => {
    if (!actionSuccess) return;
    const timer = setTimeout(() => {
      setActionSuccess(null);
    }, 5000);
    return () => clearTimeout(timer);
  }, [actionSuccess]);

  // Debounce document search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(handler);
  }, [searchInput]);

  // Debounce contact search
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedContactSearch(contactSearchInput.trim());
      setContactPage(1);
    }, 350);
    return () => clearTimeout(handler);
  }, [contactSearchInput]);

  // Load master data on mount
  useEffect(() => {
    let isMounted = true;

    async function loadMasterData() {
      try {
        setIsLoadingMaster(true);
        setMasterError(null);

        const [sectionsData, categoriesData] = await Promise.all([
          sectionApi.getSections("knowledge_center"),
          categoryApi.getCategories(),
        ]);

        if (!isMounted) return;

        setSections(sectionsData);
        setCategories(categoriesData);

        // Fetch dynamic counts for document sections
        const countsMap: Record<number, number | null> = {};
        for (const s of sectionsData) {
          countsMap[s.section_id] = null;
        }
        setSectionDocCounts(countsMap);

        sectionsData.forEach(async (sec) => {
          try {
            const res = await documentApi.getDocuments({
              module: "knowledge_center",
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

        // Fetch contact count for Direktori Kontak
        try {
          const contactRes = await contactPersonApi.getContactPersons({ limit: 1 });
          if (isMounted) {
            setContactTotalCount(contactRes.pagination.total_items);
          }
        } catch {
          if (isMounted) {
            setContactTotalCount(0);
          }
        }
      } catch (err) {
        if (!isMounted) return;
        setMasterError(
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat master data Knowledge Center."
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

  // Active Tab Metadata Object
  const currentTab = useMemo(() => {
    if (!activeTabKey) return null;
    return TAB_DEFINITIONS.find((t) => t.key === activeTabKey) || null;
  }, [activeTabKey]);

  // Active Section Object if on document tab
  const activeSection = useMemo(() => {
    if (!currentTab?.sectionId) return null;
    return sections.find((s) => s.section_id === currentTab.sectionId) || null;
  }, [currentTab, sections]);

  // Tab switching handler
  const handleSelectTab = useCallback(
    (key: string | null) => {
      setSearchInput("");
      setDebouncedSearch("");
      setSelectedCategoryId("");
      setSelectedYear("");
      setCurrentPage(1);
      setContactSearchInput("");
      setDebouncedContactSearch("");
      setContactPage(1);

      if (!key) {
        router.push("/knowledge-center");
      } else {
        const tab = TAB_DEFINITIONS.find((t) => t.key === key);
        if (tab?.sectionId) {
          router.push(`/knowledge-center?section=${tab.sectionId}`);
        } else {
          router.push(`/knowledge-center?tab=${key}`);
        }
      }
    },
    [router]
  );

  // Fetch documents when active document tab changes
  useEffect(() => {
    if (!currentTab || currentTab.key === "kontak" || !currentTab.sectionId) {
      return;
    }

    let isMounted = true;

    async function fetchDocs() {
      try {
        setIsLoadingDocs(true);
        setDocsError(null);

        const params: {
          module: "knowledge_center";
          section_id: number;
          category_id?: number;
          year?: number;
          search?: string;
          page: number;
          limit: number;
        } = {
          module: "knowledge_center",
          section_id: currentTab!.sectionId!,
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
        setDocuments(res.items);
        setPagination(res.pagination);
      } catch (err) {
        if (!isMounted) return;
        setDocsError(
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat dokumen dari server."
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
    currentTab,
    debouncedSearch,
    selectedCategoryId,
    selectedYear,
    currentPage,
    retryDocCount,
  ]);

  // Fetch contacts when on Direktori Kontak tab
  useEffect(() => {
    if (activeTabKey !== "kontak") {
      return;
    }

    let isMounted = true;

    async function fetchContacts() {
      try {
        setIsLoadingContacts(true);
        setContactError(null);

        const res = await contactPersonApi.getContactPersons({
          search: debouncedContactSearch || undefined,
          page: contactPage,
          limit: 9,
        });

        if (!isMounted) return;
        setContactPersons(res.items);
        setContactPagination(res.pagination);
      } catch (err) {
        if (!isMounted) return;
        setContactError(
          err instanceof ApiClientError
            ? err.message
            : "Gagal memuat data kontak."
        );
      } finally {
        if (isMounted) setIsLoadingContacts(false);
      }
    }

    fetchContacts();

    return () => {
      isMounted = false;
    };
  }, [activeTabKey, debouncedContactSearch, contactPage, retryContactCount]);

  // Permissions logic
  const canUploadToCurrentSection = useMemo(() => {
    if (!activeSection || !user) return false;
    if (isAdmin) return true;
    if (isStaff && user.division) {
      return isUserDivision(activeSection.section_id);
    }
    return false;
  }, [activeSection, user, isAdmin, isStaff, isUserDivision]);

  const canEditDocument = (doc: DocumentItem): boolean => {
    if (!user) return false;
    if (isAdmin) return true;
    if (isStaff) {
      const isUploader = user.user_id === doc.uploader.user_id;
      return Boolean(isUploader && isUserDivision(doc.section.section_id));
    }
    return false;
  };

  // Download handler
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
          : "Gagal mengunduh berkas fisik dokumen."
      );
    } finally {
      setDownloadingDocId(null);
    }
  };

  // Copy to clipboard helper
  const handleCopyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopyFeedback(`${label} disalin ke clipboard!`);
    setTimeout(() => setCopyFeedback(null), 2500);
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

            {/* Header: Mode 1 (Overview) vs Mode 2 (Category/Tab View) */}
            {activeTabKey !== null && currentTab ? (
              <div className="flex flex-col gap-4">
                {/* Breadcrumbs matching Mockup */}
                <nav
                  aria-label="Breadcrumb"
                  className="flex items-center gap-2 text-xs font-sans text-text-muted"
                >
                  <button
                    type="button"
                    onClick={() => handleSelectTab(null)}
                    className="hover:text-primary-dark transition-colors font-medium cursor-pointer"
                  >
                    Knowledge Center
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
                    {currentTab.key !== "kontak" && canUploadToCurrentSection && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() =>
                          router.push(`/knowledge-center/unggah?section=${currentTab.sectionId}`)
                        }
                        leftIcon={
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
                          </svg>
                        }
                      >
                        Unggah Dokumen
                      </Button>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSelectTab(null)}
                    >
                      Semua Kategori
                    </Button>
                  </div>
                </div>

                {/* Quick Tab Switcher Pills */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 no-scrollbar">
                  {TAB_DEFINITIONS.map((tab) => {
                    const isActive = tab.key === activeTabKey;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => handleSelectTab(tab.key)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-150 select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                          isActive
                            ? "bg-[#2E5124] text-white shadow-xs"
                            : "bg-white text-text-primary border border-border-default/70 hover:bg-[#F2F7E9] hover:border-primary/40"
                        }`}
                      >
                        <CategoryThematicIcon iconType={tab.iconType} className="w-3.5 h-3.5 shrink-0" />
                        <span>{tab.shortTitle}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Overview Header matching Knowledge Center Overview.png */
              <div className="flex flex-col gap-1 pb-2 border-b border-border-default/60">
                <h1 className="font-heading font-bold text-2xl sm:text-3xl text-brown tracking-tight">
                  Knowledge Center
                </h1>
                <p className="font-sans text-sm text-text-muted mt-1 max-w-2xl leading-relaxed">
                  Pilih kategori untuk mulai menjelajahi dokumen dan laporan kami.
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
            {/* VIEW MODE 1: KNOWLEDGE CENTER OVERVIEW (GRID 5 KARTU)           */}
            {/* ============================================================== */}
            {activeTabKey === null && (
              <>
                {isLoadingMaster ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {[1, 2, 3, 4, 5].map((i) => (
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
                    {/* Card 1: Riset & Laporan */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectTab("riset-dan-laporan")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectTab("riset-dan-laporan");
                        }
                      }}
                      className="group relative bg-white rounded-2xl p-7 border border-border-default/80 shadow-xs hover:shadow-md hover:border-primary/50 transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[200px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-4 mb-3.5">
                          <CategoryIconContainer iconType="report" />
                          {isUserDivision(7) && (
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
                          Riset & Laporan
                        </h2>
                        <p className="font-sans text-sm text-text-muted mt-2 leading-relaxed">
                          Akses laporan ilmiah mendalam, analisis data, dan wawasan berbasis riset yang mendukung advokasi lingkungan.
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
                            {sectionDocCounts[7] === null
                              ? "Memuat..."
                              : `${sectionDocCounts[7] ?? 0} dokumen`}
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

                    {/* Card 2: Publikasi Internal */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectTab("publikasi-internal")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectTab("publikasi-internal");
                        }
                      }}
                      className="group relative bg-white rounded-2xl p-7 border border-border-default/80 shadow-xs hover:shadow-md hover:border-primary/50 transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[200px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-4 mb-3.5">
                          <CategoryIconContainer iconType="publication-internal" />
                          {isUserDivision(5) && (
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
                          Publikasi Internal
                        </h2>
                        <p className="font-sans text-sm text-text-muted mt-2 leading-relaxed">
                          Telusuri newsletter, buku panduan, dan materi publikasi internal untuk pemangku kepentingan dan masyarakat umum.
                        </p>
                      </div>
                      <div className="pt-6 flex items-center justify-between border-t border-border-default/50 mt-5">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#F7EFE9] text-[#805433] border border-[#ECD9CB] select-none">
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
                            {sectionDocCounts[5] === null
                              ? "Memuat..."
                              : `${sectionDocCounts[5] ?? 0} dokumen`}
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

                    {/* Card 3: Publikasi Eksternal */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectTab("publikasi-eksternal")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectTab("publikasi-eksternal");
                        }
                      }}
                      className="group relative bg-white rounded-2xl p-7 border border-border-default/80 shadow-xs hover:shadow-md hover:border-primary/50 transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[200px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-4 mb-3.5">
                          <CategoryIconContainer iconType="publication-external" />
                          {isUserDivision(11) && (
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
                          Publikasi Eksternal
                        </h2>
                        <p className="font-sans text-sm text-text-muted mt-2 leading-relaxed">
                          Telusuri newsletter, buku panduan, dan materi publikasi eksternal untuk pemangku kepentingan dan masyarakat umum.
                        </p>
                      </div>
                      <div className="pt-6 flex items-center justify-between border-t border-border-default/50 mt-5">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#F7EFE9] text-[#805433] border border-[#ECD9CB] select-none">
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
                            {sectionDocCounts[11] === null
                              ? "Memuat..."
                              : `${sectionDocCounts[11] ?? 0} dokumen`}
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

                    {/* Card 4: Media & Komunikasi */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectTab("media-dan-komunikasi")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectTab("media-dan-komunikasi");
                        }
                      }}
                      className="group relative bg-white rounded-2xl p-7 border border-border-default/80 shadow-xs hover:shadow-md hover:border-primary/50 transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[200px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-4 mb-3.5">
                          <CategoryIconContainer iconType="media" />
                          {isUserDivision(6) && (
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
                          Media & Komunikasi
                        </h2>
                        <p className="font-sans text-sm text-text-muted mt-2 leading-relaxed">
                          Kumpulan siaran pers, materi kampanye visual, infografis, dan aset media untuk kebutuhan komunikasi strategis.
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
                            {sectionDocCounts[6] === null
                              ? "Memuat..."
                              : `${sectionDocCounts[6] ?? 0} dokumen`}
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

                    {/* Card 5: Direktori Kontak */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectTab("kontak")}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectTab("kontak");
                        }
                      }}
                      className="group relative bg-white rounded-2xl p-7 border border-border-default/80 shadow-xs hover:shadow-md hover:border-primary/50 transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[200px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary md:col-span-1"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-4 mb-3.5">
                          <CategoryIconContainer iconType="contact" />
                        </div>
                        <h2 className="font-heading font-bold text-xl text-text-primary group-hover:text-primary-dark transition-colors">
                          Direktori Kontak
                        </h2>
                        <p className="font-sans text-sm text-text-muted mt-2 leading-relaxed">
                          Kumpulan kontak, identitas, serta relasi internal maupun eksternal Madani Berkelanjutan.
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
                              d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                            />
                          </svg>
                          <span>
                            {contactTotalCount === null
                              ? "Memuat..."
                              : `${contactTotalCount ?? 0} Kontak`}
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
                  </div>
                )}
              </>
            )}

            {/* ============================================================== */}
            {/* VIEW MODE 2A: DOCUMENT TABS (Publikasi / Riset / Media)        */}
            {/* ============================================================== */}
            {activeTabKey !== null && currentTab && currentTab.key !== "kontak" && (
              <div className="flex flex-col gap-6">
                {/* Search & Filter Bar matching Category Detail_ Riset & Laporan.png */}
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-border-default/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center gap-3">
                  {/* Search Input */}
                  <div className="flex-1">
                    <TextField
                      id="doc-search-input"
                      placeholder={`Cari dokumen ${currentTab.shortTitle}...`}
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

                  {/* Category Filter */}
                  <div className="w-full md:w-56 shrink-0">
                    <Select
                      id="doc-category-filter"
                      value={selectedCategoryId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedCategoryId(val === "" ? "" : Number(val));
                        setCurrentPage(1);
                      }}
                    >
                      <option value="">Tipe Dokumen</option>
                      {categories.map((cat) => (
                        <option key={cat.category_id} value={cat.category_id}>
                          {cat.category_name}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {/* Year Filter */}
                  <div className="w-full md:w-36 shrink-0">
                    <Select
                      id="doc-year-filter"
                      value={selectedYear}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedYear(val === "" ? "" : Number(val));
                        setCurrentPage(1);
                      }}
                    >
                      <option value="">Tahun</option>
                      {filterYears.map((yr) => (
                        <option key={yr} value={yr}>
                          {yr}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {/* Reset Filters */}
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
                        onClick={() => setRetryDocCount((prev) => prev + 1)}
                      >
                        Coba Lagi
                      </Button>
                    </div>
                  </InlineAlert>
                )}

                {/* Documents Grid / Skeletons / Empty */}
                {isLoadingDocs ? (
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
                  <Card className="p-8 sm:p-12 text-center">
                    {hasActiveDocFilters ? (
                      <EmptyState
                        title="Dokumen Tidak Ditemukan"
                        description="Tidak ada dokumen yang cocok dengan kata kunci pencarian atau filter yang Anda terapkan."
                        action={
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={handleResetDocFilters}
                          >
                            Reset Filter Pencarian
                          </Button>
                        }
                      />
                    ) : (
                      <EmptyState
                        title={`Belum Ada Dokumen di ${currentTab.shortTitle}`}
                        description={`Saat ini belum ada berkas dokumen yang tercatat pada kategori ${currentTab.title}.`}
                        action={
                          canUploadToCurrentSection ? (
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() =>
                                router.push(`/knowledge-center/unggah?section=${currentTab.sectionId}`)
                              }
                              leftIcon={
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 4v16m8-8H4" />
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
                  /* Documents Cards Grid */
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {documents.map((doc) => {
                      const uploaderInitial =
                        doc.uploader.full_name?.charAt(0).toUpperCase() || "M";

                      return (
                        <div
                          key={doc.document_id}
                          onClick={() => router.push(`/knowledge-center/dokumen/${doc.document_id}`)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              router.push(`/knowledge-center/dokumen/${doc.document_id}`);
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

                              {doc.similarity_score !== undefined && (
                                <Badge
                                  variant="primary"
                                  size="sm"
                                  className="bg-primary/10 text-primary border-primary/20 text-[10px]"
                                  title={`Skor relevansi: ${doc.similarity_score} (tipe: ${doc.match_type || "hybrid"})`}
                                >
                                  {Math.round(doc.similarity_score * 100)}% relevan
                                </Badge>
                              )}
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

                            {/* Document Card Actions: Unduh & Edit */}
                            <div className="flex items-center gap-1.5 shrink-0">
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

                              {canEditDocument(doc) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    router.push(`/knowledge-center/dokumen/${doc.document_id}/edit`);
                                  }}
                                  className="px-2.5 py-1.5 text-xs font-semibold text-text-secondary hover:text-amber-800 hover:bg-amber-50 rounded-lg transition-colors inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                                  title="Edit Metadata Dokumen"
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

            {/* ============================================================== */}
            {/* VIEW MODE 2B: DIREKTORI KONTAK TAB (READ-ONLY)                */}
            {/* ============================================================== */}
            {activeTabKey === "kontak" && (
              <div className="flex flex-col gap-6">
                {/* Search Bar for Contacts */}
                <div className="bg-white rounded-2xl p-4 sm:p-5 border border-border-default/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center gap-3">
                  <div className="flex-1">
                    <TextField
                      id="contact-search-input"
                      placeholder="Cari kontak berdasarkan nama, organisasi, jabatan, atau email..."
                      value={contactSearchInput}
                      onChange={(e) => setContactSearchInput(e.target.value)}
                      leftIcon={
                        <svg className="w-4 h-4 text-text-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                      }
                      rightIcon={
                        contactSearchInput ? (
                          <button
                            type="button"
                            onClick={() => setContactSearchInput("")}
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

                  {debouncedContactSearch && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setContactSearchInput("");
                        setDebouncedContactSearch("");
                        setContactPage(1);
                      }}
                      className="text-xs text-text-muted hover:text-text-primary whitespace-nowrap self-end md:self-center"
                    >
                      Reset Pencarian
                    </Button>
                  )}
                </div>

                {/* Contacts Error Banner */}
                {contactError && (
                  <InlineAlert
                    variant="error"
                    title="Gagal Memuat Kontak"
                    onClose={() => setContactError(null)}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-1">
                      <span>{contactError}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isLoadingContacts}
                        onClick={() => setRetryContactCount((prev) => prev + 1)}
                      >
                        Coba Lagi
                      </Button>
                    </div>
                  </InlineAlert>
                )}

                {/* Copy Feedback Toast */}
                {copyFeedback && (
                  <InlineAlert variant="success" title="Tersalin">
                    {copyFeedback}
                  </InlineAlert>
                )}

                {/* Contact Cards Grid */}
                {isLoadingContacts ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {[1, 2, 3, 4, 5, 6].map((i) => (
                      <div
                        key={i}
                        className="bg-white rounded-2xl p-6 border border-border-default/80 shadow-xs animate-pulse flex flex-col justify-between min-h-[220px]"
                      >
                        <div>
                          <div className="w-10 h-10 rounded-full bg-gray-200 mb-3" />
                          <div className="h-5 w-3/4 bg-gray-200 rounded mb-2" />
                          <div className="h-4 w-1/2 bg-gray-200 rounded mb-4" />
                          <div className="h-4 w-full bg-gray-200 rounded mb-2" />
                        </div>
                        <div className="h-8 bg-gray-200 rounded mt-4" />
                      </div>
                    ))}
                  </div>
                ) : contactPersons.length === 0 ? (
                  <Card className="p-8 sm:p-12 text-center">
                    <EmptyState
                      title="Kontak Tidak Ditemukan"
                      description={
                        debouncedContactSearch
                          ? `Tidak ada kontak yang cocok dengan kata kunci "${debouncedContactSearch}".`
                          : "Saat ini belum ada data kontak dalam direktori."
                      }
                      action={
                        debouncedContactSearch ? (
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => {
                              setContactSearchInput("");
                              setDebouncedContactSearch("");
                              setContactPage(1);
                            }}
                          >
                            Reset Pencarian
                          </Button>
                        ) : undefined
                      }
                    />
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {contactPersons.map((contact) => {
                      const initial = contact.name.charAt(0).toUpperCase();

                      return (
                        <div
                          key={contact.contact_id}
                          className="bg-white rounded-2xl p-6 border border-border-default/80 shadow-xs hover:shadow-md hover:border-[#1B4D3E]/40 transition-all duration-200 flex flex-col justify-between"
                        >
                          <div>
                            {/* Avatar & Name */}
                            <div className="flex items-start gap-3.5 mb-4">
                              <div className="w-12 h-12 rounded-xl bg-[#E0F2F1] text-[#004D40] flex items-center justify-center font-heading font-bold text-lg shrink-0">
                                {initial}
                              </div>
                              <div className="min-w-0">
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

                          {/* Action Button: Detail Modal */}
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

                {/* Contacts Pagination */}
                {contactPagination && contactPagination.total_pages > 1 && (
                  <div className="mt-4 flex justify-center">
                    <Pagination
                      page={contactPagination.page}
                      totalPages={contactPagination.total_pages}
                      onPageChange={(p) => setContactPage(p)}
                    />
                  </div>
                )}
              </div>
            )}
          </PageContainer>
        </main>

        {/* Contact Person Detail Modal (Read-Only) */}
        <Modal
          isOpen={Boolean(selectedContactForDetail)}
          onClose={() => setSelectedContactForDetail(null)}
          title="Detail Kontak Person"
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
                  {selectedContactForDetail.name.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h3 className="font-heading font-bold text-lg text-text-primary leading-snug">
                    {selectedContactForDetail.name}
                  </h3>
                  <p className="text-sm font-semibold text-primary-dark">
                    {selectedContactForDetail.position || "Posisi / Jabatan Tidak Ditentukan"}
                  </p>
                  <p className="text-xs text-text-muted">
                    {selectedContactForDetail.organization || "Yayasan Madani Berkelanjutan"}
                  </p>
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
              </div>

              <div className="text-xs text-text-muted italic bg-gray-50 p-3 rounded-lg border border-gray-200/60">
                Direktori kontak ini bersifat hanya-baca. Untuk memperbarui informasi kontak resmi, hubungi Administrator Sistem.
              </div>
            </div>
          )}
        </Modal>

        <Footer />
      </div>
    </ProtectedRoute>
  );
}

export default function KnowledgeCenterPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-canvas">
          <div className="flex flex-col items-center gap-3">
            <div className="w-8 h-8 border-3 border-primary border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-text-muted font-medium">
              Memuat Knowledge Center...
            </span>
          </div>
        </div>
      }
    >
      <KnowledgeCenterContent />
    </Suspense>
  );
}
