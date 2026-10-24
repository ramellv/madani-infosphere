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
  DocumentDeleteResponse,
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
  WeeklyMeetingItem,
  WeeklyMeetingListResponse,
  WeeklyMeetingMutationResponse,
  PhotoDeleteResponse,
  MeetingDocument,
  MeetingDocumentMutationResponse,
  MeetingDocumentDeleteResponse,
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

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000"
).replace(/\/+$/, "");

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

// Global promise to coalesce multiple concurrent refresh requests
let refreshPromise: Promise<boolean> | null = null;

interface RequestOptions extends RequestInit {
  _retry?: boolean;
}

/**
 * Generic request helper with automatic cookie credentials, error envelope parsing,
 * and single-retry token refresh mechanism.
 */
export async function apiRequest<T>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<T> {
  const url = endpoint.startsWith("http")
    ? endpoint
    : `${API_BASE_URL}${endpoint.startsWith("/") ? "" : "/"}${endpoint}`;

  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;

  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers as Record<string, string>),
  };

  if (inMemoryAccessToken) {
    headers["Authorization"] = `Bearer ${inMemoryAccessToken}`;
  }

  const fetchOptions: RequestInit = {
    ...options,
    headers,
    credentials: "include", // Required for HttpOnly refresh_token and access_token cookies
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

  // Handle 401 Unauthorized with token refresh (max 1 retry, exclude auth endpoints)
  const isAuthEndpoint =
    endpoint.includes("/api/auth/login") ||
    endpoint.includes("/api/auth/refresh") ||
    endpoint.includes("/api/auth/logout");

  if (response.status === 401 && !options._retry && !isAuthEndpoint) {
    if (!refreshPromise) {
      refreshPromise = (async () => {
        try {
          const refreshRes = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
          });

          if (!refreshRes.ok) {
            inMemoryAccessToken = null;
            return false;
          }

          const refreshData = (await refreshRes.json()) as ApiSuccessResponse<{
            user: AuthUser;
            accessToken?: string;
          }>;

          if (refreshData?.data?.accessToken) {
            inMemoryAccessToken = refreshData.data.accessToken;
          }
          return true;
        } catch {
          inMemoryAccessToken = null;
          return false;
        } finally {
          refreshPromise = null;
        }
      })();
    }

    const refreshed = await refreshPromise;

    if (refreshed) {
      // Retry original request exactly once
      return apiRequest<T>(endpoint, { ...options, _retry: true });
    }
  }

  // Parse response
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

    throw new ApiClientError(response.status, code, message, details);
  }

  const successPayload = json as ApiSuccessResponse<T>;
  return successPayload.data;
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
   */
  async refresh(): Promise<{ user: AuthUser }> {
    const data = await apiRequest<{ user: AuthUser; accessToken?: string }>(
      "/api/auth/refresh",
      {
        method: "POST",
      }
    );

    if (data.accessToken) {
      setInMemoryAccessToken(data.accessToken);
    }

    return { user: data.user };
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
    }
  },

  /**
   * GET /api/auth/me
   */
  async getMe(): Promise<AuthUser> {
    const data = await apiRequest<{ user: AuthUser }>("/api/auth/me", {
      method: "GET",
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
   * Safe document file download helper
   */
  async downloadDocument(id: number, fallbackFileName?: string): Promise<void> {
    const url = `${API_BASE_URL}/api/documents/${id}/download`;
    const token = getInMemoryAccessToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    const response = await fetch(url, {
      method: "GET",
      headers,
      credentials: "include",
    });

    if (!response.ok) {
      throw new ApiClientError(
        response.status,
        "DOWNLOAD_FAILED",
        "Gagal mengunduh berkas fisik dokumen."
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
    params: { limit?: number } = {}
  ): Promise<DashboardRecentDocumentsResponse> {
    const query = new URLSearchParams();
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
    const url = `${API_BASE_URL}/api/weekly-meetings/photos/${photoId}`;
    const token = getInMemoryAccessToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers,
        credentials: "include",
      });
    } catch {
      throw new ApiClientError(
        0,
        "NETWORK_ERROR",
        "Gagal terhubung ke server saat memuat foto."
      );
    }

    // Handle token refresh if 401
    if (response.status === 401) {
      const refreshed = await authApi.refresh().catch(() => null);
      if (refreshed) {
        const freshToken = getInMemoryAccessToken();
        if (freshToken) {
          headers["Authorization"] = `Bearer ${freshToken}`;
        }
        try {
          response = await fetch(url, {
            method: "GET",
            headers,
            credentials: "include",
          });
        } catch {
          throw new ApiClientError(
            0,
            "NETWORK_ERROR",
            "Gagal terhubung ke server saat memuat foto."
          );
        }
      }
    }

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
    const url = `${API_BASE_URL}/api/weekly-meetings/${meetingId}/document/download`;
    const token = getInMemoryAccessToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers,
        credentials: "include",
      });
    } catch {
      throw new ApiClientError(
        0,
        "NETWORK_ERROR",
        "Gagal terhubung ke server saat mengunduh dokumen."
      );
    }

    if (response.status === 401) {
      const refreshed = await authApi.refresh().catch(() => null);
      if (refreshed) {
        const freshToken = getInMemoryAccessToken();
        if (freshToken) {
          headers["Authorization"] = `Bearer ${freshToken}`;
        }
        try {
          response = await fetch(url, {
            method: "GET",
            headers,
            credentials: "include",
          });
        } catch {
          throw new ApiClientError(
            0,
            "NETWORK_ERROR",
            "Gagal terhubung ke server saat mengunduh dokumen."
          );
        }
      }
    }

    if (!response.ok) {
      let errorMsg = "Gagal mengunduh berkas dokumen notulensi.";
      try {
        const errJson = await response.json();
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
