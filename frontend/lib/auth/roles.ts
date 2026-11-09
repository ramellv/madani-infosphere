/**
 * lib/auth/roles.ts
 * Centralized role constants and authorization helper utilities.
 * Uses numeric role_id as the primary source of truth.
 */

import type { AuthUser, AuthUserRole } from "@/types";

export const ROLE_ID = {
  ADMIN: 1,
  STAFF: 2,
  SUPER_ADMIN: 3,
} as const;

export type RoleId = (typeof ROLE_ID)[keyof typeof ROLE_ID];

export const ROLE_NAME = {
  ADMIN: "Admin",
  STAFF: "Staff",
  SUPER_ADMIN: "Super Admin",
} as const;

export type RoleName = (typeof ROLE_NAME)[keyof typeof ROLE_NAME];

/**
 * Extracts numeric role_id from user or role object, with fallback to role_name inspection if role_id is unavailable.
 */
export function getRoleId(userOrRole: AuthUser | AuthUserRole | null | undefined): number | null {
  if (!userOrRole) return null;

  // Direct AuthUserRole or object with role_id
  if ("role_id" in userOrRole && typeof userOrRole.role_id === "number") {
    return userOrRole.role_id;
  }

  // AuthUser with nested role object
  if ("role" in userOrRole && userOrRole.role) {
    if (typeof userOrRole.role.role_id === "number") {
      return userOrRole.role.role_id;
    }
    // Fallback: examine role_name string if role_id is not present
    const name = userOrRole.role.role_name?.trim().toUpperCase();
    if (name === "SUPER ADMIN" || name === "SUPER_ADMIN") return ROLE_ID.SUPER_ADMIN;
    if (name === "ADMIN") return ROLE_ID.ADMIN;
    if (name === "STAFF") return ROLE_ID.STAFF;
  }

  return null;
}

/**
 * Checks if user is Staff (role_id === 2)
 */
export function isStaff(user: AuthUser | null | undefined): boolean {
  return getRoleId(user) === ROLE_ID.STAFF;
}

/**
 * Checks if user is Super Admin (role_id === 3)
 */
export function isSuperAdmin(user: AuthUser | null | undefined): boolean {
  return getRoleId(user) === ROLE_ID.SUPER_ADMIN;
}

/**
 * Checks if user is Admin only (role_id === 1)
 */
export function isAdminOnly(user: AuthUser | null | undefined): boolean {
  return getRoleId(user) === ROLE_ID.ADMIN;
}

/**
 * Checks if user has Admin-equivalent operational privileges (Admin or Super Admin, role_id 1 or 3)
 */
export function isAdminEquivalent(user: AuthUser | null | undefined): boolean {
  const roleId = getRoleId(user);
  return roleId === ROLE_ID.ADMIN || roleId === ROLE_ID.SUPER_ADMIN;
}

/**
 * Checks if user is authorized to manage Weekly Meetings (Whats Up Madani).
 * Staff (2), Admin (1), and Super Admin (3) all have Full CRUD.
 */
export function canManageWeeklyMeetings(user: AuthUser | null | undefined): boolean {
  const roleId = getRoleId(user);
  return (
    roleId === ROLE_ID.ADMIN ||
    roleId === ROLE_ID.STAFF ||
    roleId === ROLE_ID.SUPER_ADMIN
  );
}

/**
 * Checks if user is authorized to manage Contact Person Directory.
 * Staff (2), Admin (1), and Super Admin (3) all have Full CRUD.
 */
export function canManageContacts(user: AuthUser | null | undefined): boolean {
  const roleId = getRoleId(user);
  return (
    roleId === ROLE_ID.ADMIN ||
    roleId === ROLE_ID.STAFF ||
    roleId === ROLE_ID.SUPER_ADMIN
  );
}

