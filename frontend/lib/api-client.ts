import type {
  AuthUser,
  LoginCredentials,
  ApiSuccessResponse,
  ApiErrorPayload,
  ApiErrorDetail,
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

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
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
