'use strict';

/**
 * constants/roles.js
 * Role ID definitions as established in schema.sql and seed.sql.
 * Authorization must strictly check role_id, never role_name or division_id.
 */

const ROLE_ID = Object.freeze({
  ADMIN: 1,
  STAFF: 2,
  SUPER_ADMIN: 3,
});

const ROLE_NAME = Object.freeze({
  [ROLE_ID.ADMIN]: 'Admin',
  [ROLE_ID.STAFF]: 'Staff',
  [ROLE_ID.SUPER_ADMIN]: 'Super Admin',
});

const VALID_ROLE_IDS = Object.freeze([
  ROLE_ID.ADMIN,
  ROLE_ID.STAFF,
  ROLE_ID.SUPER_ADMIN,
]);

/**
 * Operational Admin-equivalent roles: Admin and Super Admin.
 * Authorized across Document Management, Contact Person, Weekly Meeting, and admin-check.
 * Explicitly EXCLUDES Kelola Sistem (System Management).
 */
const ADMIN_EQUIVALENT_ROLE_IDS = Object.freeze([
  ROLE_ID.ADMIN,
  ROLE_ID.SUPER_ADMIN,
]);

/**
 * System Management roles (Kelola Sistem): strictly Super Admin only.
 * Covers User, Role, Division, Category mutation, and Tag mutation endpoints.
 */
const SYSTEM_MANAGEMENT_ROLE_IDS = Object.freeze([
  ROLE_ID.SUPER_ADMIN,
]);

/**
 * Checks whether a numeric role_id is one of the recognized system roles (1, 2, 3).
 *
 * @param {number} roleId
 * @returns {boolean}
 */
function isKnownRoleId(roleId) {
  return Number.isInteger(roleId) && VALID_ROLE_IDS.includes(roleId);
}

/**
 * Checks whether a numeric role_id has operational Admin-equivalent privileges
 * (Admin or Super Admin).
 *
 * @param {number} roleId
 * @returns {boolean}
 */
function isAdminEquivalentRole(roleId) {
  return Number.isInteger(roleId) && ADMIN_EQUIVALENT_ROLE_IDS.includes(roleId);
}

/**
 * Checks whether a numeric role_id has Kelola Sistem (Super Admin) privileges.
 *
 * @param {number} roleId
 * @returns {boolean}
 */
function isSystemManagementRole(roleId) {
  return Number.isInteger(roleId) && SYSTEM_MANAGEMENT_ROLE_IDS.includes(roleId);
}

module.exports = {
  ROLE_ID,
  ROLE_NAME,
  VALID_ROLE_IDS,
  ADMIN_EQUIVALENT_ROLE_IDS,
  SYSTEM_MANAGEMENT_ROLE_IDS,
  isKnownRoleId,
  isAdminEquivalentRole,
  isSystemManagementRole,
};
