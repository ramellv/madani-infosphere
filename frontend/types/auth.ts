export { ROLE_ID, ROLE_NAME, type RoleId, type RoleName } from "@/lib/auth/roles";

export interface AuthUserRole {
  role_id: number;
  role_name: string;
}

export interface AuthUserDivision {
  division_id: number;
  division_name: string;
  section_id?: number | null;
}

export interface AuthUser {
  user_id: number;
  full_name: string;
  email: string;
  role: AuthUserRole;
  division: AuthUserDivision;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface ApiSuccessResponse<T> {
  data: T;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[] | string;
  };
}

export interface AuthState {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
}
