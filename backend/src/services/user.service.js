'use strict';

/**
 * services/user.service.js
 * Business logic, transactional Super Admin protections, and data validation
 * for User Management in Kelola Sistem (Module 5B / Sub-Tahap 1D).
 *
 * Enforces:
 * - Strictly Super Admin authorization (`isSystemManagementRole`) on all operations
 * - Opsi 1 role management: Super Admin may assign Staff, Admin, or Super Admin (`isKnownRoleId`)
 * - Password hashing using bcrypt cost 10 (never exposing or clobbering hashed_password)
 * - Self-protection: Super Admin cannot demote or deactivate own account
 * - Last Active Super Admin protection with deterministic transactional row-level locking:
 *     1. `SELECT ... FROM roles WHERE role_id = SUPER_ADMIN FOR UPDATE` (FIFO serialization anchor)
 *     2. `SELECT ... FROM users WHERE user_id = actorId FOR UPDATE` (live actor re-verification)
 *     3. `SELECT ... FROM users WHERE user_id = targetId FOR UPDATE` (target state lock)
 *     4. `SELECT user_id FROM users WHERE role_id = SUPER_ADMIN AND is_active = 1 ORDER BY user_id ASC FOR UPDATE`
 * - Atomic session revocation (`DELETE FROM sessions WHERE user_id = ?`) inside the same DB
 *   transaction whenever a user's role, active status, or password changes
 */

const bcrypt = require('bcryptjs');
const pool = require('../db/pool');
const userRepository = require('../repositories/user.repository');
const divisionRepository = require('../repositories/division.repository');
const roleRepository = require('../repositories/role.repository');
const sessionRepository = require('../repositories/session.repository');
const {
  ROLE_ID,
  isKnownRoleId,
  isSystemManagementRole,
} = require('../constants/roles');
const { AppError } = require('../middleware/errorHandler');

/**
 * Validates that the caller is an authenticated Super Admin.
 * Fails closed when actor context is missing, malformed, or non-Super Admin.
 *
 * @param {object} actorUser
 * @returns {{ user_id: number, role_id: number }}
 */
function assertSuperAdminActor(actorUser) {
  const resolvedRoleId = Number.isInteger(actorUser?.role_id)
    ? actorUser.role_id
    : actorUser?.role?.role_id;

  if (
    !actorUser ||
    typeof actorUser !== 'object' ||
    !Number.isInteger(actorUser.user_id) ||
    actorUser.user_id <= 0 ||
    !Number.isInteger(resolvedRoleId)
  ) {
    throw new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.');
  }

  if (!isSystemManagementRole(resolvedRoleId)) {
    throw new AppError(
      'FORBIDDEN',
      403,
      'Hanya Super Admin yang memiliki akses ke Kelola Sistem.'
    );
  }

  return {
    user_id: actorUser.user_id,
    role_id: resolvedRoleId,
    full_name: actorUser.full_name,
    email: actorUser.email,
    role_name: actorUser.role_name || (actorUser.role && actorUser.role.role_name) || 'Super Admin',
  };
}

/**
 * Re-verifies inside an active transaction (`FOR UPDATE`) that the acting user
 * is still active and still holds the Super Admin role (prevents TOCTOU race
 * if another Super Admin concurrently demoted/deactivated this actor).
 *
 * @param {number} actorUserId
 * @param {import('mysql2/promise').PoolConnection} conn
 * @returns {Promise<object>} Locked actor row
 */
async function lockAndVerifyLiveSuperAdminActor(actorUserId, conn) {
  const lockedActor = await userRepository.findByIdForUpdate(actorUserId, conn);

  if (!lockedActor) {
    throw new AppError('UNAUTHENTICATED', 401, 'Pengguna tidak ditemukan.');
  }

  if (Number(lockedActor.is_active) !== 1) {
    throw new AppError('ACCOUNT_INACTIVE', 403, 'Akun Anda tidak aktif. Hubungi Admin IT.');
  }

  if (!isSystemManagementRole(Number(lockedActor.role_id))) {
    throw new AppError(
      'FORBIDDEN',
      403,
      'Peran akun Anda telah berubah dan tidak lagi memiliki akses Super Admin.'
    );
  }

  return {
    ...lockedActor,
    role_name: 'Super Admin',
  };
}

/**
 * Retrieves all users with role, division, and uploaded document counts.
 * Restricted to Super Admin.
 *
 * @param {object} actorUser
 * @returns {Promise<Array<object>>}
 */
async function getAllUsers(actorUser) {
  assertSuperAdminActor(actorUser);
  return await userRepository.findAll();
}

/**
 * Retrieves a single user by ID.
 * Restricted to Super Admin.
 *
 * @param {number|string} userId
 * @param {object} actorUser
 * @returns {Promise<object>}
 */
async function getUserById(userId, actorUser) {
  assertSuperAdminActor(actorUser);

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
 * Super Admin may create users with Staff, Admin, or Super Admin roles.
 *
 * @param {object} params
 * @param {string} params.full_name
 * @param {string} params.email
 * @param {number} params.division_id
 * @param {number} params.role_id
 * @param {string} params.password
 * @param {object} actorUser
 * @param {object} [requestContext]
 * @returns {Promise<object>}
 */
async function createUser(
  { full_name, email, division_id, role_id, password },
  actorUser,
  requestContext = {}
) {
  const actor = assertSuperAdminActor(actorUser);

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
  if (!isKnownRoleId(roleId)) {
    throw new AppError('VALIDATION_ERROR', 400, 'Peran (role) tidak valid.', [
      { field: 'role_id', message: 'Peran harus berupa Staff, Admin, atau Super Admin.' },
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

  // Pre-check unique email before expensive bcrypt hashing
  const existingUser = await userRepository.findByEmail(normalizedEmail);
  if (existingUser) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Email "${normalizedEmail}" sudah terdaftar. Silakan gunakan email lain.`,
      [{ field: 'email', message: 'Email sudah terdaftar.' }]
    );
  }

  // Hash password using bcrypt cost 10 outside transaction locks
  const hashedPassword = await bcrypt.hash(password, 10);

  const conn = await pool.getConnection();
  let newUserId;
  try {
    await conn.beginTransaction();

    // 1. Serialize with any concurrent role/status mutations on Super Admin
    const lockedSuperAdminRole = await userRepository.lockRoleById(ROLE_ID.SUPER_ADMIN, conn);
    if (!lockedSuperAdminRole) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        503,
        'Konfigurasi peran Super Admin belum tersedia di database.'
      );
    }

    // 2. Re-verify live Super Admin actor status after CPU bcrypt hashing
    await lockAndVerifyLiveSuperAdminActor(actor.user_id, conn);

    try {
      newUserId = await userRepository.create(
        {
          full_name: trimmedName,
          email: normalizedEmail,
          division_id: divisionId,
          role_id: roleId,
          hashed_password: hashedPassword,
          is_active: 1,
        },
        conn
      );
    } catch (insertErr) {
      if (insertErr && (insertErr.code === 'ER_DUP_ENTRY' || insertErr.errno === 1062)) {
        throw new AppError(
          'VALIDATION_ERROR',
          400,
          `Email "${normalizedEmail}" sudah terdaftar. Silakan gunakan email lain.`,
          [{ field: 'email', message: 'Email sudah terdaftar.' }]
        );
      }
      throw insertErr;
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return await userRepository.findByIdWithDetails(newUserId);
}

/**
 * Updates full_name, division_id, and role_id of an existing user.
 * - Never touches hashed_password.
 * - Prevents Super Admin from demoting own account.
 * - Serializes concurrent role/status mutations and prevents demoting the last active Super Admin.
 * - Atomically revokes all sessions of the target user whenever `role_id` changes.
 *
 * @param {number|string} userId
 * @param {object} params
 * @param {string} params.full_name
 * @param {number} params.division_id
 * @param {number} params.role_id
 * @param {object} actorUser
 * @param {object} [requestContext={}]
 * @returns {Promise<object>}
 */
async function updateUser(userId, { full_name, division_id, role_id }, actorUser, requestContext = {}) {
  const actor = assertSuperAdminActor(actorUser);

  const id = parseInt(userId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID pengguna tidak valid.');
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
  if (!isKnownRoleId(roleId)) {
    throw new AppError('VALIDATION_ERROR', 400, 'Peran (role) tidak valid.', [
      { field: 'role_id', message: 'Peran harus berupa Staff, Admin, atau Super Admin.' },
    ]);
  }

  const role = await roleRepository.findById(roleId);
  if (!role) {
    throw new AppError('VALIDATION_ERROR', 400, 'Peran (role) tidak ditemukan.', [
      { field: 'role_id', message: 'Peran yang dipilih tidak terdaftar.' },
    ]);
  }

  // Fast pre-check before acquiring transaction locks: Super Admin cannot demote own account
  if (actor.user_id === id && roleId !== ROLE_ID.SUPER_ADMIN) {
    throw new AppError(
      'FORBIDDEN',
      403,
      'Super Admin tidak dapat menurunkan peran (role) akun sendiri.'
    );
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Acquire global serialization lock on `roles(ROLE_ID.SUPER_ADMIN)` FIRST.
    //    All role/status mutations share this exact first lock to guarantee strict FIFO
    //    serialization and prevent lock-order deadlocks under concurrency.
    const lockedSuperAdminRole = await userRepository.lockRoleById(ROLE_ID.SUPER_ADMIN, conn);
    if (!lockedSuperAdminRole) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        503,
        'Konfigurasi peran Super Admin belum tersedia di database.'
      );
    }

    // 2. Re-verify live actor state under FOR UPDATE lock
    const lockedActor = await lockAndVerifyLiveSuperAdminActor(actor.user_id, conn);

    // 3. Lock target user row under FOR UPDATE
    const lockedTarget =
      actor.user_id === id
        ? lockedActor
        : await userRepository.findByIdForUpdate(id, conn);

    if (!lockedTarget) {
      throw new AppError('NOT_FOUND', 404, 'Pengguna tidak ditemukan.');
    }

    // 4. Re-check self-demotion against locked state
    if (actor.user_id === id && roleId !== ROLE_ID.SUPER_ADMIN) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'Super Admin tidak dapat menurunkan peran (role) akun sendiri.'
      );
    }

    const previousRoleId = Number(lockedTarget.role_id);
    const isTargetActiveSuperAdmin =
      previousRoleId === ROLE_ID.SUPER_ADMIN && Number(lockedTarget.is_active) === 1;
    const isDemotingSuperAdmin =
      previousRoleId === ROLE_ID.SUPER_ADMIN && roleId !== ROLE_ID.SUPER_ADMIN;

    // 5. Last Active Super Admin protection under FOR UPDATE locking read
    if (isTargetActiveSuperAdmin && isDemotingSuperAdmin) {
      const activeSuperAdminIds = await userRepository.lockActiveUserIdsByRole(
        ROLE_ID.SUPER_ADMIN,
        conn
      );
      const remainingActiveSuperAdmins = activeSuperAdminIds.filter(
        (saUserId) => saUserId !== id
      );

      if (remainingActiveSuperAdmins.length < 1) {
        throw new AppError(
          'FORBIDDEN',
          403,
          'Tidak dapat menurunkan peran Super Admin aktif terakhir.'
        );
      }
    }

    // 6. Update profile, division, and role ONLY (hashed_password is NEVER modified)
    await userRepository.update(
      id,
      {
        full_name: trimmedName,
        division_id: divisionId,
        role_id: roleId,
      },
      conn
    );

    // 7. Atomically revoke all sessions of the target user whenever role changes
    if (previousRoleId !== roleId) {
      await sessionRepository.deleteAllSessionsByUserId(id, conn);
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return await userRepository.findByIdWithDetails(id);
}

/**
 * Updates active status of a user (activation/deactivation).
 * - Never touches hashed_password.
 * - Prevents Super Admin from deactivating own account.
 * - Serializes concurrent role/status mutations and prevents deactivating the last active Super Admin.
 * - Atomically revokes all sessions of the target user upon status change or deactivation.
 *
 * @param {number|string} userId
 * @param {boolean} isActive
 * @param {object} actorUser
 * @param {object} [requestContext={}]
 * @returns {Promise<object>}
 */
async function updateUserStatus(userId, isActive, actorUser, requestContext = {}) {
  const actor = assertSuperAdminActor(actorUser);

  const id = parseInt(userId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID pengguna tidak valid.');
  }

  const statusBool = Boolean(isActive);

  // Fast pre-check before acquiring transaction locks: Super Admin cannot deactivate own account
  if (actor.user_id === id && !statusBool) {
    throw new AppError(
      'FORBIDDEN',
      403,
      'Super Admin tidak dapat menonaktifkan akun sendiri.'
    );
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Acquire global serialization lock on `roles(ROLE_ID.SUPER_ADMIN)` FIRST
    //    (same lock ordering hierarchy as updateUser to prevent deadlocks).
    const lockedSuperAdminRole = await userRepository.lockRoleById(ROLE_ID.SUPER_ADMIN, conn);
    if (!lockedSuperAdminRole) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        503,
        'Konfigurasi peran Super Admin belum tersedia di database.'
      );
    }

    // 2. Re-verify live actor state under FOR UPDATE lock
    const lockedActor = await lockAndVerifyLiveSuperAdminActor(actor.user_id, conn);

    // 3. Lock target user row under FOR UPDATE
    const lockedTarget =
      actor.user_id === id
        ? lockedActor
        : await userRepository.findByIdForUpdate(id, conn);

    if (!lockedTarget) {
      throw new AppError('NOT_FOUND', 404, 'Pengguna tidak ditemukan.');
    }

    // 4. Re-check self-deactivation against locked state
    if (actor.user_id === id && !statusBool) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'Super Admin tidak dapat menonaktifkan akun sendiri.'
      );
    }

    const wasActive = Number(lockedTarget.is_active) === 1;
    const isTargetActiveSuperAdmin =
      Number(lockedTarget.role_id) === ROLE_ID.SUPER_ADMIN && wasActive;

    // 5. Last Active Super Admin protection under FOR UPDATE locking read
    if (!statusBool && isTargetActiveSuperAdmin) {
      const activeSuperAdminIds = await userRepository.lockActiveUserIdsByRole(
        ROLE_ID.SUPER_ADMIN,
        conn
      );
      const remainingActiveSuperAdmins = activeSuperAdminIds.filter(
        (saUserId) => saUserId !== id
      );

      if (remainingActiveSuperAdmins.length < 1) {
        throw new AppError(
          'FORBIDDEN',
          403,
          'Tidak dapat menonaktifkan Super Admin aktif terakhir.'
        );
      }
    }

    // 6. Update is_active ONLY (hashed_password is NEVER modified)
    await userRepository.updateStatus(id, statusBool, conn);

    // 7. Atomically revoke all sessions whenever status changes or account is deactivated
    if (!statusBool || wasActive !== statusBool) {
      await sessionRepository.deleteAllSessionsByUserId(id, conn);
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return await userRepository.findByIdWithDetails(id);
}

/**
 * Resets a user's password by Super Admin and atomically revokes all sessions of that user.
 *
 * @param {number|string} userId
 * @param {string} newPassword
 * @param {object} actorUser
 * @param {object} [requestContext={}]
 * @returns {Promise<object>}
 */
async function resetUserPassword(userId, newPassword, actorUser, requestContext = {}) {
  const actor = assertSuperAdminActor(actorUser);

  const id = parseInt(userId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID pengguna tidak valid.');
  }

  if (typeof newPassword !== 'string' || newPassword.length < 8) {
    throw new AppError('VALIDATION_ERROR', 400, 'Kata sandi baru minimal 8 karakter.', [
      { field: 'new_password', message: 'Kata sandi baru minimal 8 karakter.' },
    ]);
  }

  // Pre-verify target existence before expensive bcrypt hashing
  const precheckTarget = await userRepository.findByIdWithDetails(id);
  if (!precheckTarget) {
    throw new AppError('NOT_FOUND', 404, 'Pengguna tidak ditemukan.');
  }

  // Compute bcrypt hash outside DB transaction locks
  const hashedPassword = await bcrypt.hash(newPassword, 10);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // 1. Acquire global serialization lock on `roles(ROLE_ID.SUPER_ADMIN)` FIRST
    //    to prevent (actor, target) vs (target, actor) lock-order deadlocks.
    const lockedSuperAdminRole = await userRepository.lockRoleById(ROLE_ID.SUPER_ADMIN, conn);
    if (!lockedSuperAdminRole) {
      throw new AppError(
        'SERVICE_UNAVAILABLE',
        503,
        'Konfigurasi peran Super Admin belum tersedia di database.'
      );
    }

    // 2. Re-verify live Super Admin actor status
    const lockedActor = await lockAndVerifyLiveSuperAdminActor(actor.user_id, conn);

    const lockedTarget =
      actor.user_id === id
        ? lockedActor
        : await userRepository.findByIdForUpdate(id, conn);

    if (!lockedTarget) {
      throw new AppError('NOT_FOUND', 404, 'Pengguna tidak ditemukan.');
    }

    await userRepository.updatePassword(id, hashedPassword, conn);
    await sessionRepository.deleteAllSessionsByUserId(id, conn);

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return await userRepository.findByIdWithDetails(id);
}

module.exports = {
  assertSuperAdminActor,
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  updateUserStatus,
  resetUserPassword,
};
