'use strict';

/**
 * services/user.service.js
 * Business logic and data validation for User Management (Module 5B).
 *
 * Enforces:
 * - Admin authorization for all user management actions
 * - Password hashing using bcrypt cost 10
 * - Never exposing hashed_password
 * - Self-protection: Admin cannot deactivate or demote own account
 * - Session invalidation upon user deactivation
 * - Unique email validation
 * - Valid division and role references
 */

const bcrypt = require('bcryptjs');
const userRepository = require('../repositories/user.repository');
const divisionRepository = require('../repositories/division.repository');
const roleRepository = require('../repositories/role.repository');
const sessionRepository = require('../repositories/session.repository');
const { ROLE_ID } = require('../constants/roles');
const { AppError } = require('../middleware/errorHandler');

/**
 * Retrieves all users with role, division, and uploaded document counts.
 *
 * @returns {Promise<Array<object>>}
 */
async function getAllUsers() {
  return await userRepository.findAll();
}

/**
 * Retrieves a single user by ID.
 *
 * @param {number|string} userId
 * @returns {Promise<object>}
 */
async function getUserById(userId) {
  const id = parseInt(userId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID pengguna tidak valid.');
  }

  const user = await userRepository.findByIdWithDetails(id);
  if (!user) {
    throw new AppError('NOT_FOUND', 404, 'Pengguna tidak ditemukan.');
  }

  return user;
}

/**
 * Creates a new user with bcrypt password hashing and reference checks.
 *
 * @param {object} params
 * @param {string} params.full_name
 * @param {string} params.email
 * @param {number} params.division_id
 * @param {number} params.role_id
 * @param {string} params.password
 * @returns {Promise<object>}
 */
async function createUser({ full_name, email, division_id, role_id, password }) {
  const trimmedName = String(full_name || '').trim();
  if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 150) {
    throw new AppError('VALIDATION_ERROR', 400, 'Nama lengkap harus antara 2 dan 150 karakter.', [
      { field: 'full_name', message: 'Nama lengkap harus antara 2 dan 150 karakter.' },
    ]);
  }

  const normalizedEmail = String(email || '').trim().toLowerCase();
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!normalizedEmail || !emailRegex.test(normalizedEmail) || normalizedEmail.length > 255) {
    throw new AppError('VALIDATION_ERROR', 400, 'Format email tidak valid.', [
      { field: 'email', message: 'Format email tidak valid.' },
    ]);
  }

  const divisionId = parseInt(division_id, 10);
  if (!Number.isInteger(divisionId) || divisionId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID divisi tidak valid.', [
      { field: 'division_id', message: 'Divisi wajib dipilih.' },
    ]);
  }

  const division = await divisionRepository.findById(divisionId);
  if (!division) {
    throw new AppError('VALIDATION_ERROR', 400, 'Divisi tidak ditemukan.', [
      { field: 'division_id', message: 'Divisi yang dipilih tidak terdaftar.' },
    ]);
  }

  const roleId = parseInt(role_id, 10);
  if (!Number.isInteger(roleId) || ![ROLE_ID.ADMIN, ROLE_ID.STAFF].includes(roleId)) {
    throw new AppError('VALIDATION_ERROR', 400, 'Peran (role) tidak valid.', [
      { field: 'role_id', message: 'Peran harus berupa Admin atau Staff.' },
    ]);
  }

  const role = await roleRepository.findById(roleId);
  if (!role) {
    throw new AppError('VALIDATION_ERROR', 400, 'Peran (role) tidak ditemukan.', [
      { field: 'role_id', message: 'Peran yang dipilih tidak terdaftar.' },
    ]);
  }

  if (typeof password !== 'string' || password.length < 8) {
    throw new AppError('VALIDATION_ERROR', 400, 'Kata sandi minimal 8 karakter.', [
      { field: 'password', message: 'Kata sandi minimal 8 karakter.' },
    ]);
  }

  // Check unique email
  const existingUser = await userRepository.findByEmail(normalizedEmail);
  if (existingUser) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Email "${normalizedEmail}" sudah terdaftar. Silakan gunakan email lain.`,
      [{ field: 'email', message: 'Email sudah terdaftar.' }]
    );
  }

  // Hash password using bcrypt cost 10
  const hashedPassword = await bcrypt.hash(password, 10);

  const newUserId = await userRepository.create({
    full_name: trimmedName,
    email: normalizedEmail,
    division_id: divisionId,
    role_id: roleId,
    hashed_password: hashedPassword,
    is_active: 1,
  });

  return await userRepository.findByIdWithDetails(newUserId);
}

/**
 * Updates full_name, division_id, and role_id of an existing user.
 * Prevents Admin from demoting own account.
 *
 * @param {number|string} userId
 * @param {object} params
 * @param {string} params.full_name
 * @param {number} params.division_id
 * @param {number} params.role_id
 * @param {number} currentUserId
 * @returns {Promise<object>}
 */
async function updateUser(userId, { full_name, division_id, role_id }, currentUserId) {
  const id = parseInt(userId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID pengguna tidak valid.');
  }

  const targetUser = await userRepository.findByIdWithDetails(id);
  if (!targetUser) {
    throw new AppError('NOT_FOUND', 404, 'Pengguna tidak ditemukan.');
  }

  const trimmedName = String(full_name || '').trim();
  if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 150) {
    throw new AppError('VALIDATION_ERROR', 400, 'Nama lengkap harus antara 2 dan 150 karakter.', [
      { field: 'full_name', message: 'Nama lengkap harus antara 2 dan 150 karakter.' },
    ]);
  }

  const divisionId = parseInt(division_id, 10);
  if (!Number.isInteger(divisionId) || divisionId <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID divisi tidak valid.', [
      { field: 'division_id', message: 'Divisi wajib dipilih.' },
    ]);
  }

  const division = await divisionRepository.findById(divisionId);
  if (!division) {
    throw new AppError('VALIDATION_ERROR', 400, 'Divisi tidak ditemukan.', [
      { field: 'division_id', message: 'Divisi yang dipilih tidak terdaftar.' },
    ]);
  }

  const roleId = parseInt(role_id, 10);
  if (!Number.isInteger(roleId) || ![ROLE_ID.ADMIN, ROLE_ID.STAFF].includes(roleId)) {
    throw new AppError('VALIDATION_ERROR', 400, 'Peran (role) tidak valid.', [
      { field: 'role_id', message: 'Peran harus berupa Admin atau Staff.' },
    ]);
  }

  const role = await roleRepository.findById(roleId);
  if (!role) {
    throw new AppError('VALIDATION_ERROR', 400, 'Peran (role) tidak ditemukan.', [
      { field: 'role_id', message: 'Peran yang dipilih tidak terdaftar.' },
    ]);
  }

  // Self-protection: Admin cannot demote own role
  if (currentUserId === id && roleId !== ROLE_ID.ADMIN) {
    throw new AppError('FORBIDDEN', 403, 'Admin tidak dapat menurunkan peran (role) akun sendiri.');
  }

  await userRepository.update(id, {
    full_name: trimmedName,
    division_id: divisionId,
    role_id: roleId,
  });

  return await userRepository.findByIdWithDetails(id);
}

/**
 * Updates active status of a user (activation/deactivation).
 * Deactivation deletes all active sessions for the target user.
 * Prevents Admin from deactivating own account.
 *
 * @param {number|string} userId
 * @param {boolean} isActive
 * @param {number} currentUserId
 * @returns {Promise<object>}
 */
async function updateUserStatus(userId, isActive, currentUserId) {
  const id = parseInt(userId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID pengguna tidak valid.');
  }

  const targetUser = await userRepository.findByIdWithDetails(id);
  if (!targetUser) {
    throw new AppError('NOT_FOUND', 404, 'Pengguna tidak ditemukan.');
  }

  const statusBool = Boolean(isActive);

  // Self-protection: Admin cannot deactivate own account
  if (currentUserId === id && !statusBool) {
    throw new AppError('FORBIDDEN', 403, 'Admin tidak dapat menonaktifkan akun sendiri.');
  }

  await userRepository.updateStatus(id, statusBool);

  // Invalidate all active sessions for the target user if deactivated
  if (!statusBool) {
    await sessionRepository.deleteAllSessionsByUserId(id);
  }

  return await userRepository.findByIdWithDetails(id);
}

/**
 * Resets user password by Admin.
 *
 * @param {number|string} userId
 * @param {string} newPassword
 * @returns {Promise<object>}
 */
async function resetUserPassword(userId, newPassword) {
  const id = parseInt(userId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID pengguna tidak valid.');
  }

  const targetUser = await userRepository.findByIdWithDetails(id);
  if (!targetUser) {
    throw new AppError('NOT_FOUND', 404, 'Pengguna tidak ditemukan.');
  }

  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    throw new AppError('VALIDATION_ERROR', 400, 'Kata sandi baru minimal 8 karakter.', [
      { field: 'new_password', message: 'Kata sandi baru minimal 8 karakter.' },
    ]);
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);
  await userRepository.updatePassword(id, hashedPassword);

  // Invalidate active sessions so user must log in with new password
  await sessionRepository.deleteAllSessionsByUserId(id);

  return await userRepository.findByIdWithDetails(id);
}

module.exports = {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  updateUserStatus,
  resetUserPassword,
};
