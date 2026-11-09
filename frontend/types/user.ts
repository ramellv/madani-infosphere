/**
 * types/user.ts
 * TypeScript type definitions for User Management, Divisions, and Roles (Module 5B).
 */

export interface SystemUserDivision {
  division_id: number;
  division_name: string;
}

export interface SystemUserRole {
  role_id: number;
  role_name: string;
}

export interface SystemUser {
  user_id: number;
  full_name: string;
  email: string;
  is_active: boolean;
  division_id: number;
  division_name: string;
  role_id: number;
  role_name: string;
  division: SystemUserDivision;
  role: SystemUserRole;
  document_count: number;
  created_at?: string;
  updated_at?: string;
}

export interface Division {
  division_id: number;
  division_name: string;
  section_id?: number | null;
  section_name?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Role {
  role_id: number;
  role_name: string;
  description?: string;
  created_at?: string;
  updated_at?: string;
}

export interface UserCreatePayload {
  full_name: string;
  email: string;
  division_id: number;
  role_id: number;
  password: string;
}

export interface UserUpdatePayload {
  full_name: string;
  division_id: number;
  role_id: number;
}

export interface UserStatusUpdatePayload {
  is_active: boolean;
}

export interface UserResetPasswordPayload {
  new_password: string;
}

export interface UserResetPasswordResponse {
  message: string;
  user: SystemUser;
}

export interface ChangePasswordPayload {
  current_password: string;
  new_password: string;
  confirm_password: string;
}

export interface ChangePasswordResponse {
  message: string;
}
