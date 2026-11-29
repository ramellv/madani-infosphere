import type {
  AuthUser,
  LoginCredentials,
  ApiSuccessResponse,
  ApiErrorPayload,
  ApiErrorDetail,
  Section,
  Category,
  CategoryCreatePayload,
  CategoryUpdatePayload,
  CategoryDeleteResponse,
  Tag,
  TagCreatePayload,
  TagUpdatePayload,
  TagDeleteResponse,
  DocumentItem,
  DocumentListResponse,
  DocumentFilterParams,
  DocumentUploadResponse,
  DocumentUpdatePayload,
  DocumentUpdateResponse,
  DocumentFileReplacementResponse,
  DocumentDeleteResponse,
  TrashListResponse,
  TrashFilterParams,
  DocumentRestoreResponse,
  DescriptionSuggestionResponse,
  DocumentModule,
  ContactPerson,
  ContactPersonListResponse,
  ContactReferenceData,
  ContactPersonCreatePayload,
  ContactPersonUpdatePayload,
  ContactPersonDeleteResponse,
  DashboardStats,
  DashboardRecentDocumentsResponse,
  SystemUser,
  Division,
  Role,
  UserCreatePayload,
  UserUpdatePayload,
  UserStatusUpdatePayload,
  UserResetPasswordPayload,
  UserResetPasswordResponse,
  ChangePasswordPayload,
  ChangePasswordResponse,
  WeeklyMeetingItem,
  WeeklyMeetingListResponse,
  WeeklyMeetingMutationResponse,
  PhotoDeleteResponse,
  MeetingDocument,
  MeetingDocumentMutationResponse,
  MeetingDocumentDeleteResponse,
  DocumentAuditTrailItem,
  DocumentPhoto,
  DocumentPhotoDeleteResponse,
} from "@/types";

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: ApiErrorDetail[] | string;

  constructor(status: number, code: string, message: string, details?: ApiErrorDetail[] | string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const rawBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
export const API_BASE_URL = (rawBaseUrl !== undefined ? rawBaseUrl.trim() : "").replace(/\/+$/, "");

/**
 * Normalizes and builds the target API URL.
 * - Preserves absolute URLs (starting with http:// or https://) untouched.
 * - When API_BASE_URL is empty, resolves to clean same-origin relative path (e.g. '/api/auth/login').
 * - Prevents duplicate '/api/api/...' if both base URL and endpoint contain '/api'.
 */
export function buildApiUrl(endpoint: string): string {
  if (endpoint.startsWith("http://") || endpoint.startsWith("https://")) {
    return endpoint;
  }

  const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;

  if (!API_BASE_URL) {
    return cleanEndpoint;
  }

  if (API_BASE_URL.endsWith("/api") && cleanEndpoint.startsWith("/api")) {
    return `${API_BASE_URL.slice(0, -4)}${cleanEndpoint}`;
  }

  return `${API_BASE_URL}${cleanEndpoint}`;
}

/**
 * In-memory access token storage (Security requirement: never store in localStorage/sessionStorage)
 */
let inMemoryAccessToken: string | null = null;

export function setInMemoryAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getInMemoryAccessToken(): string | null {
  return inMemoryAccessToken;
}

import {
  broadcastSessionMessage,
  withCrossTabRefreshLock,
} from "@/lib/auth/session-sync";

// Centralized handler and event for unauthorized session expiration
type UnauthorizedHandler = (reason?: string) => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;
let isNotifyingUnauthorized = false;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

export function notifyUnauthorized(reason?: string): void {
  setInMemoryAccessToken(null);

  if (isNotifyingUnauthorized) {
    return;
  }
  isNotifyingUnauthorized = true;

  try {
    if (unauthorizedHandler) {
      unauthorizedHandler(reason);
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("auth:unauthorized", { detail: { reason } })
      );
    }
    broadcastSessionMessage({
      type: "SESSION_INVALID",
      timestamp: Date.now(),
      reason,
    });
  } finally {
    // Debounce to prevent multiple concurrent 401 requests from spamming events
    setTimeout(() => {
      isNotifyingUnauthorized = false;
    }, 500);
  }
}

/**
 * Tracks the most recent live backend contact across all tabs.
 * Allows ActivityTracker to skip redundant keep-alives when normal API requests are active.
 */
let lastServerContactTimestamp: number = Date.now();

export function recordServerContact(): void {
  lastServerContactTimestamp = Date.now();
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem("madani_last_server_contact", String(lastServerContactTimestamp));
    } catch {
      // Ignore storage errors
    }
  }
}

export function getLastServerContact(): number {
  if (typeof window !== "undefined") {
    try {
      const stored = localStorage.getItem("madani_last_server_contact");
      if (stored) {
        const parsed = Number(stored);
        if (Number.isFinite(parsed) && parsed > lastServerContactTimestamp) {
          lastServerContactTimestamp = parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  return lastServerContactTimestamp;
}

interface RequestOptions extends RequestInit {
  _retry?: boolean;
  isBootstrapProbe?: boolean;
}

/**
 * Domain-level HTTP 401 error codes returned when an authenticated user provides
 * an incorrect confirmation password or current password.
 * These errors DO NOT indicate session expiration and must never trigger
 * silent token refresh, mutation retry, or session termination.
 */
const DOMAIN_LEVEL_401_CODES = new Set<string>([
  "INVALID_CONFIRMATION_PASSWORD",
  "INVALID_CURRENT_PASSWORD",
]);

export function isDomainLevelUnauthorizedCode(code?: string | null): boolean {
  return typeof code === "string" && DOMAIN_LEVEL_401_CODES.has(code);
}

/**
 * Single-flight promise queue for silent token refresh.
 * Ensures only one refresh HTTP request is in-flight across the tab and coordinates
 * cross-tab concurrency via Web Locks API / resilient timestamp locking.
 */
let activeRefreshPromise: Promise<{ user: AuthUser }> | null = null;

export async function executeSingleFlightRefresh(): Promise<{ user: AuthUser }> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = withCrossTabRefreshLock(async () => {
    try {
      // Check if another tab recently (< 3000ms) refreshed the token; avoid duplicate HTTP requests
      if (typeof window !== "undefined") {
        try {
          const lastRefreshStr = localStorage.getItem("madani_last_refresh_ts");
          const lastUserStr = localStorage.getItem("madani_last_refresh_user");
          if (lastRefreshStr && lastUserStr) {
            const lastRefreshTime = Number(lastRefreshStr);
            if (Number.isFinite(lastRefreshTime) && Date.now() - lastRefreshTime < 3000) {
              const cachedUser = JSON.parse(lastUserStr) as AuthUser;
              if (cachedUser && cachedUser.user_id) {
                setInMemoryAccessToken(null); // Fresh cookie is already in the browser jar
                return { user: cachedUser };
              }
            }
          }
        } catch {
          // Fallback to network refresh if storage parse fails
        }
      }

      const url = buildApiUrl("/api/auth/refresh");
      let response: Response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include", // Sends HttpOnly refresh_token cookie
        });
      } catch {
        throw new ApiClientError(
          0,
          "NETWORK_ERROR",
          "Terjadi kesalahan saat menghubungkan ke server. Silakan periksa koneksi Anda dan coba lagi."
        );
      }

      let json: unknown;
      try {
        json = await response.json();
      } catch {
        json = null;
      }

      if (!response.ok) {
        const errorPayload = json as ApiErrorPayload | null;
        const errorObj = errorPayload?.error;
        const code = errorObj?.code || "SESSION_INVALID";
        const message = errorObj?.message || "Sesi tidak valid atau telah kedaluwarsa.";
        const details = errorObj?.details;

        // Disambiguate session termination reason
        let reason = "expired";
        if (/tidak ada aktivitas selama 30 menit/i.test(message)) {
          reason = "idle_timeout";
        } else if (/telah dicabut/i.test(message)) {
          reason = "revoked";
        } else if (response.status === 403 || code === "ACCOUNT_INACTIVE") {
          reason = "account_inactive";
        }

        // Only clear tokens and broadcast unauthorized if the session is genuinely rejected (401 / 403)
        // Never clear session or treat as invalid on transient server 5xx errors
        if (response.status === 401 || response.status === 403) {
          setInMemoryAccessToken(null);
          notifyUnauthorized(reason);
        }

        throw new ApiClientError(response.status, code, message, details);
      }

      const successPayload = json as ApiSuccessResponse<{ user: AuthUser; accessToken?: string }>;
      const user = successPayload.data.user;

      if (successPayload.data.accessToken) {
        setInMemoryAccessToken(successPayload.data.accessToken);
      } else {
        // Backend stores token in HttpOnly access_token cookie
        setInMemoryAccessToken(null);
      }

      recordServerContact();

      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("madani_last_refresh_ts", String(Date.now()));
          localStorage.setItem("madani_last_refresh_user", JSON.stringify(user));
        } catch {
          // Ignore storage errors
        }
      }

      // Notify other tabs that token was refreshed
      broadcastSessionMessage({
        type: "TOKEN_REFRESHED",
        timestamp: Date.now(),
      });

      return { user };
    } finally {
      activeRefreshPromise = null;
    }
  });

  return activeRefreshPromise;
}

/**
 * Generic request helper with automatic cookie credentials, single-flight silent refresh on TOKEN_EXPIRED or UNAUTHENTICATED,
 * single request retry, and error envelope parsing.
 */
export async function apiRequest<T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const url = buildApiUrl(endpoint);

  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;

  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers as Record<string, string>),
  };

  const currentToken = inMemoryAccessToken;
  if (currentToken) {
    headers["Authorization"] = `Bearer ${currentToken}`;
  } else if ("Authorization" in headers) {
    delete headers["Authorization"];
  }

  const fetchOptions: RequestInit = {
    ...options,
    headers,
    credentials: "include", // Required for HttpOnly cookies
  };

  let response: Response;

  try {
    response = await fetch(url, fetchOptions);
  } catch {
    // Network or server down error (e.g. backend offline)
    throw new ApiClientError(
      0,
      "NETWORK_ERROR",
      "Terjadi kesalahan saat menghubungkan ke server. Silakan periksa koneksi Anda dan coba lagi."
    );
  }

  // Parse response JSON envelope
  let json: unknown;
  try {
    json = await response.json();
  } catch {
    json = null;
  }

  if (!response.ok) {
    const errorPayload = json as ApiErrorPayload | null;
    const errorObj = errorPayload?.error;

    const code = errorObj?.code || (response.status === 401 ? "UNAUTHENTICATED" : "API_ERROR");
    const message =
      errorObj?.message ||
      (response.status === 401
        ? "Sesi Anda telah kedaluwarsa. Silakan masuk kembali."
        : "Terjadi kesalahan pada sistem. Silakan coba lagi.");
    const details = errorObj?.details;

    // Domain-level 401 errors (e.g. wrong confirmation password or current password)
    // mean the request was authenticated and reached the business logic layer.
    // Record server contact and surface the error directly to the caller without
    // triggering silent refresh, retry, or session invalidation.
    if (response.status === 401 && isDomainLevelUnauthorizedCode(code)) {
      recordServerContact();
      throw new ApiClientError(response.status, code, message, details);
    }

    // Check if eligible for single-flight silent refresh retry:
    // 1. Status is 401 and code is TOKEN_EXPIRED or UNAUTHENTICATED
    // 2. Not already a retry attempt
    // 3. Not an auth bypass endpoint (login, refresh, logout)
    // 4. Request body is replayable (not a locked stream)
    const isAuthBypassEndpoint =
      endpoint.includes("/api/auth/login") ||
      endpoint.includes("/api/auth/refresh") ||
      endpoint.includes("/api/auth/logout");

    const isStreamBody =
      options.body !== null &&
      options.body !== undefined &&
      typeof (options.body as unknown as { getReader?: unknown }).getReader === "function";

    if (
      response.status === 401 &&
      (code === "TOKEN_EXPIRED" || code === "UNAUTHENTICATED") &&
      !options._retry &&
      !isAuthBypassEndpoint &&
      !isStreamBody &&
      !options.isBootstrapProbe
    ) {
      await executeSingleFlightRefresh();
      return apiRequest<T>(endpoint, {
        ...options,
        _retry: true,
      });
    }

    // Handle 401 Unauthorized for non-expired or failed-retry tokens
    // When isBootstrapProbe is true (e.g. initial Stage 1 getMe check), suppress unauthorized broadcast
    // so active tabs are NOT terminated if Stage 2 refresh can recover the session
    if (response.status === 401 && !isAuthBypassEndpoint && !options.isBootstrapProbe) {
      let reason = "expired";
      if (/tidak ada aktivitas selama 30 menit/i.test(message)) {
        reason = "idle_timeout";
      } else if (/telah dicabut/i.test(message)) {
        reason = "revoked";
      }
      notifyUnauthorized(reason);
    } else if (response.status === 403 && code === "ACCOUNT_INACTIVE" && !options.isBootstrapProbe) {
      notifyUnauthorized("account_inactive");
    }

    throw new ApiClientError(response.status, code, message, details);
  }

  recordServerContact();
  const successPayload = json as ApiSuccessResponse<T>;
  return successPayload.data;
}

/**
 * Shared binary fetch helper with credentials, single-flight refresh on 401 TOKEN_EXPIRED or UNAUTHENTICATED,
 * single retry, and proper network/5xx error isolation.
 */
export async function apiBinaryRequest(
  url: string,
  options: RequestInit = {},
  isRetry = false
): Promise<Response> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  const token = getInMemoryAccessToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  } else if ("Authorization" in headers) {
    delete headers["Authorization"];
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
      credentials: "include",
    });
  } catch {
    throw new ApiClientError(
      0,
      "NETWORK_ERROR",
      "Terjadi kesalahan saat menghubungkan ke server. Silakan periksa koneksi Anda dan coba lagi."
    );
  }

  if (response.status === 401) {
    let errorObj: { code?: string; message?: string; details?: unknown } | null = null;
    try {
      const cloned = response.clone();
      const json = await cloned.json();
      errorObj = (json as ApiErrorPayload)?.error;
    } catch {
      errorObj = null;
    }

    const code = errorObj?.code || "UNAUTHENTICATED";
    const message = errorObj?.message || "Sesi Anda telah kedaluwarsa. Silakan masuk kembali.";

    if (isDomainLevelUnauthorizedCode(code)) {
      recordServerContact();
      throw new ApiClientError(
        401,
        code,
        message,
        errorObj?.details as ApiErrorDetail[] | string | undefined
      );
    }

    const isAuthBypassEndpoint =
      url.includes("/api/auth/login") ||
      url.includes("/api/auth/refresh") ||
      url.includes("/api/auth/logout");

    if (
      (code === "TOKEN_EXPIRED" || code === "UNAUTHENTICATED") &&
      !isRetry &&
      !isAuthBypassEndpoint
    ) {
      await executeSingleFlightRefresh();
      return apiBinaryRequest(url, options, true);
    }

    let reason = "expired";
    if (/tidak ada aktivitas selama 30 menit/i.test(message)) {
      reason = "idle_timeout";
    } else if (/telah dicabut/i.test(message)) {
      reason = "revoked";
    }

    notifyUnauthorized(reason);
    throw new ApiClientError(
      401,
      code,
      message,
      errorObj?.details as ApiErrorDetail[] | string | undefined
    );
  }

  if (response.ok) {
    recordServerContact();
  }

  return response;
}

/**
 * Authentication API methods mapped to backend endpoints
 */
export const authApi = {
  /**
   * POST /api/auth/login
   */
  async login(credentials: LoginCredentials): Promise<{ user: AuthUser }> {
    const data = await apiRequest<{ user: AuthUser; accessToken?: string }>(
      "/api/auth/login",
      {
        method: "POST",
        body: JSON.stringify({
          email: credentials.email.trim().toLowerCase(),
          password: credentials.password,
        }),
      }
    );

    if (data.accessToken) {
      setInMemoryAccessToken(data.accessToken);
    }

    return { user: data.user };
  },

  /**
   * POST /api/auth/refresh
   * Silently refreshes active session using single-flight queue.
   */
  async refresh(): Promise<{ user: AuthUser }> {
    return executeSingleFlightRefresh();
  },

  /**
   * POST /api/auth/logout
   */
  async logout(): Promise<void> {
    try {
      await apiRequest<{ message: string }>("/api/auth/logout", {
        method: "POST",
      });
    } finally {
      setInMemoryAccessToken(null);
      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem("madani_last_refresh_ts");
          localStorage.removeItem("madani_last_refresh_user");
        } catch {
          // Ignore storage errors
        }
      }
      broadcastSessionMessage({
        type: "LOGOUT",
        timestamp: Date.now(),
        reason: "logged_out",
      });
    }
  },

  /**
   * GET /api/auth/me
   */
  async getMe(options?: { isBootstrapProbe?: boolean }): Promise<AuthUser> {
    const data = await apiRequest<{ user: AuthUser }>("/api/auth/me", {
      method: "GET",
      isBootstrapProbe: options?.isBootstrapProbe,
    });
    return data.user;
  },
};

/**
 * Sections API methods
 */
export const sectionApi = {
  /**
   * GET /api/sections
   */
  async getSections(moduleName?: DocumentModule): Promise<Section[]> {
    const endpoint = moduleName
      ? `/api/sections?module=${encodeURIComponent(moduleName)}`
      : "/api/sections";
    return apiRequest<Section[]>(endpoint, { method: "GET" });
  },
};

/**
 * Categories API methods (Module 5A CRUD)
 */
export const categoryApi = {
  /**
   * GET /api/categories
   */
  async getCategories(): Promise<Category[]> {
    return apiRequest<Category[]>("/api/categories", { method: "GET" });
  },

  /**
   * GET /api/categories/:id
   */
  async getCategoryById(id: number): Promise<Category> {
    return apiRequest<Category>(`/api/categories/${id}`, { method: "GET" });
  },

  /**
   * POST /api/categories (Admin only)
   */
  async createCategory(payload: CategoryCreatePayload): Promise<Category> {
    return apiRequest<Category>("/api/categories", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  /**
   * PUT /api/categories/:id (Admin only)
   */
  async updateCategory(id: number, payload: CategoryUpdatePayload): Promise<Category> {
    return apiRequest<Category>(`/api/categories/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  /**
   * DELETE /api/categories/:id (Admin only)
   */
  async deleteCategory(id: number): Promise<CategoryDeleteResponse> {
    return apiRequest<CategoryDeleteResponse>(`/api/categories/${id}`, {
      method: "DELETE",
    });
  },
};

/**
 * Tags API methods (Module 5A CRUD)
 */
export const tagApi = {
  /**
   * GET /api/tags
   */
  async getTags(): Promise<Tag[]> {
    return apiRequest<Tag[]>("/api/tags", { method: "GET" });
  },

  /**
   * GET /api/tags/:id
   */
  async getTagById(id: number): Promise<Tag> {
    return apiRequest<Tag>(`/api/tags/${id}`, { method: "GET" });
  },

  /**
   * POST /api/tags (Admin only)
   */
  async createTag(payload: TagCreatePayload): Promise<Tag> {
    return apiRequest<Tag>("/api/tags", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  /**
   * PUT /api/tags/:id (Admin only)
   */
  async updateTag(id: number, payload: TagUpdatePayload): Promise<Tag> {
    return apiRequest<Tag>(`/api/tags/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  /**
   * DELETE /api/tags/:id (Admin only)
   */
  async deleteTag(id: number): Promise<TagDeleteResponse> {
    return apiRequest<TagDeleteResponse>(`/api/tags/${id}`, {
      method: "DELETE",
    });
  },
};

/**
 * Metadata contract for Google Drive document preview (Phase 2A).
 */
export interface DocumentPreviewMetadata {
  source_type: string;
  preview_url: string;
  external_url: string;
  title: string;
  module: DocumentModule;
}

/**
 * Documents API methods (Module 2)
 */
export const documentApi = {
  /**
   * GET /api/documents
   */
  async getDocuments(params: DocumentFilterParams = {}): Promise<DocumentListResponse> {
    const query = new URLSearchParams();
    if (params.module) query.set("module", params.module);
    if (params.section_id !== undefined && params.section_id !== null) {
      query.set("section_id", String(params.section_id));
    }
    if (params.category_id !== undefined && params.category_id !== null) {
      query.set("category_id", String(params.category_id));
    }
    if (params.year !== undefined && params.year !== null) {
      query.set("year", String(params.year));
    }
    if (params.search && params.search.trim() !== "") {
      query.set("search", params.search.trim());
    }
    if (params.page !== undefined && params.page !== null) {
      query.set("page", String(params.page));
    }
    if (params.limit !== undefined && params.limit !== null) {
      query.set("limit", String(params.limit));
    }

    const qs = query.toString();
    const endpoint = `/api/documents${qs ? `?${qs}` : ""}`;
    return apiRequest<DocumentListResponse>(endpoint, { method: "GET" });
  },

  /**
   * GET /api/documents/:id
   */
  async getDocumentById(id: number): Promise<DocumentItem> {
    return apiRequest<DocumentItem>(`/api/documents/${id}`, { method: "GET" });
  },

  /**
   * POST /api/documents (multipart/form-data)
   */
  async uploadDocument(formData: FormData): Promise<DocumentUploadResponse> {
    return apiRequest<DocumentUploadResponse>("/api/documents", {
      method: "POST",
      body: formData,
    });
  },

  /**
   * POST /api/documents/suggest-description (Module 10)
   * Requests extractive description suggestion from backend for an uploaded file.
   */
  async suggestDescription(file: File): Promise<DescriptionSuggestionResponse> {
    const formData = new FormData();
    formData.append("file", file);
    return apiRequest<DescriptionSuggestionResponse>("/api/documents/suggest-description", {
      method: "POST",
      body: formData,
    });
  },


  /**
   * PATCH /api/documents/:id (metadata update)
   */
  async updateDocument(
    id: number,
    payload: DocumentUpdatePayload
  ): Promise<DocumentUpdateResponse> {
    return apiRequest<DocumentUpdateResponse>(`/api/documents/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  /**
   * DELETE /api/documents/:id (Admin only)
   */
  async deleteDocument(id: number): Promise<DocumentDeleteResponse> {
    return apiRequest<DocumentDeleteResponse>(`/api/documents/${id}`, {
      method: "DELETE",
    });
  },

  /**
   * GET /api/documents/trash (Super Admin only - Revision 1)
   */
  async getTrashDocuments(params: TrashFilterParams = {}): Promise<TrashListResponse> {
    const query = new URLSearchParams();
    if (params.search && params.search.trim() !== "") {
      query.set("search", params.search.trim());
    }
    if (params.page !== undefined && params.page !== null) {
      query.set("page", String(params.page));
    }
    if (params.limit !== undefined && params.limit !== null) {
      query.set("limit", String(params.limit));
    }

    const qs = query.toString();
    const endpoint = `/api/documents/trash${qs ? `?${qs}` : ""}`;
    return apiRequest<TrashListResponse>(endpoint, { method: "GET" });
  },

  /**
   * POST /api/documents/:id/restore (Super Admin only - Revision 1)
   */
  async restoreDocument(id: number): Promise<DocumentRestoreResponse> {
    return apiRequest<DocumentRestoreResponse>(`/api/documents/${id}/restore`, {
      method: "POST",
    });
  },

  /**
   * GET /api/documents/:id/audit-trail
   * Retrieves complete lifecycle audit trail for a document
   */
  async getDocumentAuditTrail(id: number): Promise<DocumentAuditTrailItem[]> {
    return apiRequest<DocumentAuditTrailItem[]>(`/api/documents/${id}/audit-trail`, {
      method: "GET",
    });
  },

  /**
   * Safe document file download helper
   */
  async downloadDocument(id: number, fallbackFileName?: string | null): Promise<void> {
    const url = buildApiUrl(`/api/documents/${id}/download`);
    const response = await apiBinaryRequest(url, { method: "GET" });

    if (!response.ok) {
      let errorMsg = "Gagal mengunduh berkas fisik dokumen.";
      try {
        const errJson = (await response.json()) as ApiErrorPayload;
        if (errJson?.error?.message) {
          errorMsg = errJson.error.message;
        }
      } catch {
        // ignore if not json
      }
      throw new ApiClientError(
        response.status,
        "DOWNLOAD_FAILED",
        errorMsg
      );
    }

    const blob = await response.blob();
    const disposition = response.headers.get("content-disposition");
    let fileName = fallbackFileName || `document-${id}`;
    if (disposition) {
      const matchUtf8 = disposition.match(/filename\*=UTF-8''([^;]+)/i);
      const matchNormal = disposition.match(/filename="?([^";]+)"?/i);
      if (matchUtf8 && matchUtf8[1]) {
        fileName = decodeURIComponent(matchUtf8[1]);
      } else if (matchNormal && matchNormal[1]) {
        fileName = matchNormal[1];
      }
    }

    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(blobUrl);
  },

  /**
   * Safe document preview binary stream helper (Phase 2A)
   * Fetches binary file (e.g. PDF, CSV) from GET /api/documents/:id/preview as a raw Blob.
   * Does NOT create an Object URL; Object URL lifecycle is managed by consumer components.
   */
  async getDocumentPreviewBlob(id: number): Promise<Blob> {
    const url = buildApiUrl(`/api/documents/${id}/preview`);
    const response = await apiBinaryRequest(url, { method: "GET" });

    if (!response.ok) {
      let errorPayload: ApiErrorPayload | null = null;
      try {
        errorPayload = (await response.json()) as ApiErrorPayload;
      } catch {
        errorPayload = null;
      }

      const errorObj = errorPayload?.error;
      const code =
        errorObj?.code ||
        (response.status === 401
          ? "UNAUTHENTICATED"
          : response.status === 403
            ? "FORBIDDEN"
            : response.status === 404
              ? "NOT_FOUND"
              : "PREVIEW_FAILED");
      const message =
        errorObj?.message ||
        (response.status === 401
          ? "Sesi Anda telah kedaluwarsa. Silakan masuk kembali."
          : response.status === 403
            ? "Anda tidak memiliki akses ke berkas ini."
            : response.status === 404
              ? "Berkas dokumen tidak ditemukan."
              : "Gagal memuat pratinjau dokumen.");
      const details = errorObj?.details;

      throw new ApiClientError(response.status, code, message, details);
    }

    return await response.blob();
  },

  /**
   * Google Drive document preview metadata helper (Phase 2A)
   * Requests JSON preview contract from GET /api/documents/:id/preview using Accept: application/json.
   */
  async getDocumentPreviewMetadata(id: number): Promise<DocumentPreviewMetadata> {
    return apiRequest<DocumentPreviewMetadata>(`/api/documents/${id}/preview`, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
    });
  },

  /**
   * GET /api/documents/:documentId/photos
   * Retrieves metadata list of photos attached to an active document.
   */
  async getDocumentPhotos(documentId: number): Promise<DocumentPhoto[]> {
    return apiRequest<DocumentPhoto[]>(`/api/documents/${documentId}/photos`, {
      method: "GET",
    });
  },

  /**
   * GET /api/documents/:documentId/photos/:photoId
   * Securely streams authenticated photo binary as a raw Blob.
   * Handles 401 unauthorized session expiration via notifyUnauthorized.
   */
  async getDocumentPhotoBlob(documentId: number, photoId: number): Promise<Blob> {
    const url = buildApiUrl(`/api/documents/${documentId}/photos/${photoId}`);
    const response = await apiBinaryRequest(url, { method: "GET" });

    if (!response.ok) {
      let errorPayload: ApiErrorPayload | null = null;
      try {
        errorPayload = (await response.json()) as ApiErrorPayload;
      } catch {
        errorPayload = null;
      }

      const errorObj = errorPayload?.error;
      const code =
        errorObj?.code ||
        (response.status === 401
          ? "UNAUTHENTICATED"
          : response.status === 403
            ? "FORBIDDEN"
            : response.status === 404
              ? "NOT_FOUND"
              : "PHOTO_FETCH_FAILED");
      const message =
        errorObj?.message ||
        (response.status === 401
          ? "Sesi Anda telah kedaluwarsa. Silakan masuk kembali."
          : response.status === 403
            ? "Anda tidak memiliki akses ke foto dokumen ini."
            : response.status === 404
              ? "Berkas foto lampiran tidak ditemukan."
              : "Gagal memuat berkas foto lampiran.");
      const details = errorObj?.details;

      throw new ApiClientError(response.status, code, message, details);
    }

    return await response.blob();
  },

  /**
   * POST /api/documents/:documentId/photos (multipart/form-data)
   * Uploads 1-5 attachment photos to an active document.
   */
  async uploadDocumentPhotos(documentId: number, files: File[]): Promise<DocumentPhoto[]> {
    const formData = new FormData();
    for (const file of files) {
      formData.append("photos", file);
    }

    return apiRequest<DocumentPhoto[]>(`/api/documents/${documentId}/photos`, {
      method: "POST",
      body: formData,
    });
  },

  /**
   * DELETE /api/documents/:documentId/photos/:photoId
   * Deletes a single photo attachment from an active document.
   */
  async deleteDocumentPhoto(
    documentId: number,
    photoId: number
  ): Promise<DocumentPhotoDeleteResponse> {
    return apiRequest<DocumentPhotoDeleteResponse>(
      `/api/documents/${documentId}/photos/${photoId}`,
      {
        method: "DELETE",
      }
    );
  },

  /**
   * PUT /api/documents/:id/file (multipart/form-data)
   * In-place document physical file replacement (Admin / Super Admin only).
   */
  async replaceDocumentFile(
    documentId: number,
    file: File
  ): Promise<DocumentFileReplacementResponse> {
    const formData = new FormData();
    formData.append("file", file);

    return apiRequest<DocumentFileReplacementResponse>(
      `/api/documents/${documentId}/file`,
      {
        method: "PUT",
        body: formData,
      }
    );
  },

  /**
   * POST /api/documents/:id/index
   * Re-indexes a document in the search service (FastAPI).
   */
  async reindexDocument(
    documentId: number
  ): Promise<{ document_id: number; index_status: string; result?: any }> {
    return apiRequest<{ document_id: number; index_status: string; result?: any }>(
      `/api/documents/${documentId}/index`,
      {
        method: "POST",
      }
    );
  },
};

/**
 * Search API methods (Module 3B)
 */
export const searchApi = {
  /**
   * GET /api/documents/search
   */
  async searchDocuments(
    params: DocumentFilterParams & { q?: string } = {}
  ): Promise<DocumentListResponse> {
    const query = new URLSearchParams();
    const q = params.search || params.q;
    if (q && q.trim() !== "") {
      query.set("q", q.trim());
    }
    if (params.module) query.set("module", params.module);
    if (params.section_id !== undefined && params.section_id !== null) {
      query.set("section_id", String(params.section_id));
    }
    if (params.category_id !== undefined && params.category_id !== null) {
      query.set("category_id", String(params.category_id));
    }
    if (params.year !== undefined && params.year !== null) {
      query.set("year", String(params.year));
    }
    if (params.page !== undefined && params.page !== null) {
      query.set("page", String(params.page));
    }
    if (params.limit !== undefined && params.limit !== null) {
      query.set("limit", String(params.limit));
    }

    const qs = query.toString();
    const endpoint = `/api/documents/search${qs ? `?${qs}` : ""}`;
    return apiRequest<DocumentListResponse>(endpoint, { method: "GET" });
  },

  /**
   * POST /api/documents/reindex-corpus (Admin only)
   */
  async reindexCorpus(moduleName?: DocumentModule): Promise<{
    success: boolean;
    total_processed: number;
    reindexed_documents: number;
    total_terms_indexed?: number;
  }> {
    return apiRequest("/api/documents/reindex-corpus", {
      method: "POST",
      body: JSON.stringify({ module: moduleName }),
    });
  },
};

/**
 * Contact Persons API methods (Module 8: Contact Person Directory & CRUD)
 */
export const contactPersonApi = {
  /**
   * GET /api/contact-persons
   * Retrieves paginated contact persons with optional keyword search and category filter.
   */
  async getContactPersons(
    params: {
      search?: string;
      q?: string;
      category?: string;
      page?: number;
      limit?: number;
    } = {}
  ): Promise<ContactPersonListResponse> {
    const query = new URLSearchParams();
    const searchVal = params.search || params.q;
    if (searchVal && searchVal.trim() !== "") {
      query.set("search", searchVal.trim());
    }
    if (params.category && params.category.trim() !== "") {
      query.set("category", params.category.trim());
    }
    if (params.page !== undefined && params.page !== null) {
      query.set("page", String(params.page));
    }
    if (params.limit !== undefined && params.limit !== null) {
      query.set("limit", String(params.limit));
    }

    const qs = query.toString();
    const endpoint = `/api/contact-persons${qs ? `?${qs}` : ""}`;
    return apiRequest<ContactPersonListResponse>(endpoint, { method: "GET" });
  },

  /**
   * GET /api/contact-persons/reference-data
   * Retrieves official categories and ISO 3166-1 alpha-2 country reference list.
   */
  async getContactReferenceData(): Promise<ContactReferenceData> {
    return apiRequest<ContactReferenceData>("/api/contact-persons/reference-data", {
      method: "GET",
    });
  },

  /**
   * GET /api/contact-persons/:id
   * Retrieves single contact person detail by ID.
   */
  async getContactPersonById(id: number): Promise<ContactPerson> {
    return apiRequest<ContactPerson>(`/api/contact-persons/${id}`, { method: "GET" });
  },

  /**
   * POST /api/contact-persons
   * Creates a new contact person (Admin only).
   */
  async createContactPerson(payload: ContactPersonCreatePayload): Promise<ContactPerson> {
    return apiRequest<ContactPerson>("/api/contact-persons", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  /**
   * PUT /api/contact-persons/:id
   * Updates an existing contact person (Admin only).
   */
  async updateContactPerson(
    id: number,
    payload: ContactPersonUpdatePayload
  ): Promise<ContactPerson> {
    return apiRequest<ContactPerson>(`/api/contact-persons/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  /**
   * DELETE /api/contact-persons/:id
   * Deletes a contact person by ID (Admin only).
   */
  async deleteContactPerson(id: number): Promise<ContactPersonDeleteResponse> {
    return apiRequest<ContactPersonDeleteResponse>(`/api/contact-persons/${id}`, {
      method: "DELETE",
    });
  },
};

/**
 * Dashboard API methods (Module 4 Extension)
 */
export const dashboardApi = {
  /**
   * GET /api/dashboard/stats
   */
  async getStats(): Promise<DashboardStats> {
    return apiRequest<DashboardStats>("/api/dashboard/stats", { method: "GET" });
  },

  /**
   * GET /api/dashboard/recent-documents
   */
  async getRecentDocuments(
    params: { page?: number; limit?: number } = {}
  ): Promise<DashboardRecentDocumentsResponse> {
    const query = new URLSearchParams();
    if (params.page !== undefined && params.page !== null) {
      query.set("page", String(params.page));
    }
    if (params.limit !== undefined && params.limit !== null) {
      query.set("limit", String(params.limit));
    }
    const qs = query.toString();
    const endpoint = `/api/dashboard/recent-documents${qs ? `?${qs}` : ""}`;
    return apiRequest<DashboardRecentDocumentsResponse>(endpoint, { method: "GET" });
  },
};

/**
 * Divisions API methods (Module 5B Reference Data)
 */
export const divisionApi = {
  /**
   * GET /api/divisions (Admin only)
   */
  async getDivisions(): Promise<Division[]> {
    return apiRequest<Division[]>("/api/divisions", { method: "GET" });
  },

  /**
   * GET /api/divisions/:id (Admin only)
   */
  async getDivisionById(id: number): Promise<Division> {
    return apiRequest<Division>(`/api/divisions/${id}`, { method: "GET" });
  },
};

/**
 * Roles API methods (Module 5B Reference Data)
 */
export const roleApi = {
  /**
   * GET /api/roles (Admin only)
   */
  async getRoles(): Promise<Role[]> {
    return apiRequest<Role[]>("/api/roles", { method: "GET" });
  },

  /**
   * GET /api/roles/:id (Admin only)
   */
  async getRoleById(id: number): Promise<Role> {
    return apiRequest<Role>(`/api/roles/${id}`, { method: "GET" });
  },
};

/**
 * User Management API methods (Module 5B CRUD & Account Operations)
 */
export const userApi = {
  /**
   * GET /api/users (Admin only)
   */
  async getUsers(): Promise<SystemUser[]> {
    return apiRequest<SystemUser[]>("/api/users", { method: "GET" });
  },

  /**
   * GET /api/users/:id (Admin only)
   */
  async getUserById(id: number): Promise<SystemUser> {
    return apiRequest<SystemUser>(`/api/users/${id}`, { method: "GET" });
  },

  /**
   * POST /api/users (Admin only)
   */
  async createUser(payload: UserCreatePayload): Promise<SystemUser> {
    return apiRequest<SystemUser>("/api/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  /**
   * PUT /api/users/:id (Admin only)
   */
  async updateUser(id: number, payload: UserUpdatePayload): Promise<SystemUser> {
    return apiRequest<SystemUser>(`/api/users/${id}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  /**
   * PATCH /api/users/:id/status (Admin only)
   */
  async updateUserStatus(
    id: number,
    statusPayload: boolean | UserStatusUpdatePayload
  ): Promise<SystemUser> {
    const isActive = typeof statusPayload === "boolean" ? statusPayload : statusPayload.is_active;
    return apiRequest<SystemUser>(`/api/users/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ is_active: isActive }),
    });
  },

  /**
   * POST /api/users/:id/reset-password (Admin only)
   */
  async resetPassword(
    id: number,
    payload: UserResetPasswordPayload
  ): Promise<UserResetPasswordResponse> {
    return apiRequest<UserResetPasswordResponse>(`/api/users/${id}/reset-password`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

/**
 * Weekly Meeting API methods (Module 7: "What's up Madani")
 */
export const weeklyMeetingApi = {
  /**
   * GET /api/weekly-meetings
   * Fetches paginated weekly meetings.
   */
  async getWeeklyMeetings(params: { page?: number; limit?: number } = {}): Promise<WeeklyMeetingListResponse> {
    const searchParams = new URLSearchParams();
    if (params.page) searchParams.set("page", String(params.page));
    if (params.limit) searchParams.set("limit", String(params.limit));
    const query = searchParams.toString();
    const endpoint = query ? `/api/weekly-meetings?${query}` : "/api/weekly-meetings";
    return apiRequest<WeeklyMeetingListResponse>(endpoint, { method: "GET" });
  },

  /**
   * GET /api/weekly-meetings/:id
   * Fetches single weekly meeting detail by ID.
   */
  async getWeeklyMeetingById(id: number): Promise<WeeklyMeetingItem> {
    return apiRequest<WeeklyMeetingItem>(`/api/weekly-meetings/${id}`, { method: "GET" });
  },

  /**
   * POST /api/weekly-meetings
   * Creates a new weekly meeting with optional photos (Admin only).
   */
  async createWeeklyMeeting(formData: FormData): Promise<WeeklyMeetingMutationResponse> {
    return apiRequest<WeeklyMeetingMutationResponse>("/api/weekly-meetings", {
      method: "POST",
      body: formData,
    });
  },

  /**
   * PUT /api/weekly-meetings/:id
   * Updates weekly meeting metadata and photos (Admin only).
   */
  async updateWeeklyMeeting(id: number, formData: FormData): Promise<WeeklyMeetingMutationResponse> {
    return apiRequest<WeeklyMeetingMutationResponse>(`/api/weekly-meetings/${id}`, {
      method: "PUT",
      body: formData,
    });
  },

  /**
   * DELETE /api/weekly-meetings/:id
   * Deletes a weekly meeting and all its photos (Admin only).
   */
  async deleteWeeklyMeeting(id: number): Promise<WeeklyMeetingMutationResponse> {
    return apiRequest<WeeklyMeetingMutationResponse>(`/api/weekly-meetings/${id}`, {
      method: "DELETE",
    });
  },

  /**
   * DELETE /api/weekly-meetings/photos/:photoId
   * Deletes a single meeting photo (Admin only).
   */
  async deletePhoto(photoId: number): Promise<PhotoDeleteResponse> {
    return apiRequest<PhotoDeleteResponse>(`/api/weekly-meetings/photos/${photoId}`, {
      method: "DELETE",
    });
  },

  /**
   * GET /api/weekly-meetings/photos/:photoId
   * Securely downloads photo as a binary Blob with JWT authentication and single-retry on 401.
   */
  async getPhotoBlob(photoId: number): Promise<Blob> {
    const url = buildApiUrl(`/api/weekly-meetings/photos/${photoId}`);
    const response = await apiBinaryRequest(url, { method: "GET" });

    if (!response.ok) {
      throw new ApiClientError(
        response.status,
        "PHOTO_FETCH_FAILED",
        "Gagal memuat berkas foto pertemuan."
      );
    }

    return response.blob();
  },

  /**
   * PUT /api/weekly-meetings/:id/document
   * Uploads or replaces meeting document attachment (Admin only).
   */
  async uploadDocument(meetingId: number, file: File): Promise<MeetingDocumentMutationResponse> {
    const formData = new FormData();
    formData.append("file", file);

    return apiRequest<MeetingDocumentMutationResponse>(`/api/weekly-meetings/${meetingId}/document`, {
      method: "PUT",
      body: formData,
    });
  },

  /**
   * GET /api/weekly-meetings/:id/document/download
   * Securely downloads meeting document with token refresh and Content-Disposition parsing.
   */
  async downloadDocument(meetingId: number, fallbackFileName?: string): Promise<void> {
    const url = buildApiUrl(`/api/weekly-meetings/${meetingId}/document/download`);
    const response = await apiBinaryRequest(url, { method: "GET" });

    if (!response.ok) {
      let errorMsg = "Gagal mengunduh berkas dokumen notulensi.";
      try {
        const errJson = (await response.json()) as ApiErrorPayload;
        if (errJson?.error?.message) {
          errorMsg = errJson.error.message;
        }
      } catch {
        // ignore if not json
      }
      throw new ApiClientError(
        response.status,
        "DOWNLOAD_FAILED",
        errorMsg
      );
    }

    const blob = await response.blob();
    const disposition = response.headers.get("content-disposition");
    let fileName = fallbackFileName || `notulensi-meeting-${meetingId}`;
    if (disposition) {
      const matchUtf8 = disposition.match(/filename\*=UTF-8''([^;]+)/i);
      const matchNormal = disposition.match(/filename="?([^";]+)"?/i);
      if (matchUtf8 && matchUtf8[1]) {
        fileName = decodeURIComponent(matchUtf8[1]);
      } else if (matchNormal && matchNormal[1]) {
        fileName = matchNormal[1];
      }
    }

    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(blobUrl);
  },

  /**
   * DELETE /api/weekly-meetings/:id/document
   * Deletes meeting document attachment (Admin only).
   */
  async deleteDocument(meetingId: number): Promise<MeetingDocumentDeleteResponse> {
    return apiRequest<MeetingDocumentDeleteResponse>(`/api/weekly-meetings/${meetingId}/document`, {
      method: "DELETE",
    });
  },
};

/**
 * Account API methods mapped to backend self-service endpoints (Sub-Tahap 1E)
 */
export const accountApi = {
  /**
   * PUT /api/account/password
   * Changes authenticated user's own password and revokes all active sessions.
   */
  async changePassword(payload: ChangePasswordPayload): Promise<ChangePasswordResponse> {
    return apiRequest<ChangePasswordResponse>("/api/account/password", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },
};
