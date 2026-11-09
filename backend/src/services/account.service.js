'use strict';

/**
 * services/account.service.js
 * Self-service account security business logic (Sub-Tahap 1E).
 *
 * Enforces:
 * - Strict 3-role authenticated allowlist (`Staff`, `Admin`, `Super Admin`)
 * - Untrimmed password handling (BR-1.2), min 8 chars, max 128 chars, exact confirmation match
 * - Current password verification via bcrypt.compare -> 400 INVALID_CURRENT_PASSWORD on mismatch
 * - New password must differ from current password (checked AFTER current password is verified)
 * - Password hashing via bcrypt cost `env.bcryptCost` (default 10) outside DB transaction locks
 * - Atomic DB transaction (`FOR UPDATE` row lock + `UPDATE users SET hashed_password` +
 *   `DELETE FROM sessions WHERE user_id = ?`) revoking all sessions of the user while leaving
 *   other users' sessions untouched
 * - Strict error sanitization so plain passwords, bcrypt hashes, and SQL internals never leak
 */

const bcrypt = require('bcryptjs');
const pool = require('../db/pool');
const env = require('../config/env');
const userRepository = require('../repositories/user.repository');
const sessionRepository = require('../repositories/session.repository');
const { isKnownRoleId } = require('../constants/roles');
const { AppError } = require('../middleware/errorHandler');

const MIN_NEW_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

/**
 * Maps unexpected database/internal errors into safe operational AppErrors
 * without exposing raw SQL parameters, plain passwords, or bcrypt hashes.
 *
 * @param {Error} err
 * @returns {AppError}
 */
function sanitizeAccountDbError(err) {
  if (err instanceof AppError) {
    return err;
  }

  const mapped = sessionRepository.mapSessionQueryError(err);
  if (mapped instanceof AppError) {
    return mapped;
  }

  const errCode = err && typeof err.code === 'string' ? err.code : 'UNKNOWN_DB_ERROR';
  console.error(`[account.service] Operasi database gagal (code=${errCode}).`);

  return new AppError(
    'INTERNAL_ERROR',
    500,
    'Gagal memperbarui kata sandi karena kesalahan pada server.'
  );
}

/**
 * Validates that the caller is an authenticated user carrying one of the three valid roles.
 * Fails closed on missing user context or unknown role_id.
 *
 * @param {object} actorUser
 * @returns {{ user_id: number, role_id: number }}
 */
function assertValidAccountActor(actorUser) {
  const roleId = Number.isInteger(actorUser?.role_id)
    ? actorUser.role_id
    : (Number.isInteger(actorUser?.role?.role_id) ? actorUser.role.role_id : null);

  if (
    !actorUser ||
    typeof actorUser !== 'object' ||
    !Number.isInteger(actorUser.user_id) ||
    actorUser.user_id <= 0 ||
    roleId === null
  ) {
    throw new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.');
  }

  if (!isKnownRoleId(roleId)) {
    throw new AppError('FORBIDDEN', 403, 'Anda tidak memiliki akses ke fitur ini.');
  }

  return {
    user_id: actorUser.user_id,
    role_id: roleId,
  };
}

/**
 * Defense-in-depth validation of self-service password change inputs.
 * Passwords are NEVER trimmed (BR-1.2).
 *
 * @param {object} params
 * @param {string} params.currentPassword
 * @param {string} params.newPassword
 * @param {string} params.confirmPassword
 */
function validatePasswordInputs({ currentPassword, newPassword, confirmPassword }) {
  if (typeof currentPassword !== 'string' || currentPassword.length < 1) {
    throw new AppError('VALIDATION_ERROR', 400, 'Validasi penggantian kata sandi gagal.', [
      { field: 'current_password', message: 'Kata sandi saat ini wajib diisi.' },
    ]);
  }

  if (currentPassword.length > MAX_PASSWORD_LENGTH) {
    throw new AppError('VALIDATION_ERROR', 400, 'Validasi penggantian kata sandi gagal.', [
      {
        field: 'current_password',
        message: `Kata sandi saat ini maksimal ${MAX_PASSWORD_LENGTH} karakter.`,
      },
    ]);
  }

  if (typeof newPassword !== 'string' || newPassword.length < MIN_NEW_PASSWORD_LENGTH) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Kata sandi baru minimal ${MIN_NEW_PASSWORD_LENGTH} karakter.`,
      [
        {
          field: 'new_password',
          message: `Kata sandi baru minimal ${MIN_NEW_PASSWORD_LENGTH} karakter.`,
        },
      ]
    );
  }

  if (newPassword.length > MAX_PASSWORD_LENGTH) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Kata sandi baru maksimal ${MAX_PASSWORD_LENGTH} karakter.`,
      [
        {
          field: 'new_password',
          message: `Kata sandi baru maksimal ${MAX_PASSWORD_LENGTH} karakter.`,
        },
      ]
    );
  }

  if (typeof confirmPassword !== 'string' || confirmPassword.length < 1) {
    throw new AppError('VALIDATION_ERROR', 400, 'Validasi penggantian kata sandi gagal.', [
      { field: 'confirm_password', message: 'Konfirmasi kata sandi wajib diisi.' },
    ]);
  }

  if (confirmPassword.length > MAX_PASSWORD_LENGTH) {
    throw new AppError('VALIDATION_ERROR', 400, 'Validasi penggantian kata sandi gagal.', [
      {
        field: 'confirm_password',
        message: `Konfirmasi kata sandi maksimal ${MAX_PASSWORD_LENGTH} karakter.`,
      },
    ]);
  }

  if (newPassword !== confirmPassword) {
    throw new AppError('VALIDATION_ERROR', 400, 'Konfirmasi kata sandi baru tidak cocok.', [
      { field: 'confirm_password', message: 'Konfirmasi kata sandi baru tidak cocok.' },
    ]);
  }
}

/**
 * Changes the authenticated user's own password and atomically revokes all active sessions
 * belonging to that user.
 *
 * @param {object} params
 * @param {object} params.actorUser
 * @param {string} params.currentPassword
 * @param {string} params.newPassword
 * @param {string} params.confirmPassword
 * @param {object} [params.requestContext]
 * @returns {Promise<{ message: string }>}
 */
async function changePassword({
  actorUser,
  currentPassword,
  newPassword,
  confirmPassword,
  requestContext = {},
}) {
  const actor = assertValidAccountActor(actorUser);
  validatePasswordInputs({ currentPassword, newPassword, confirmPassword });

  let userCreds;
  try {
    userCreds = await userRepository.findAuthCredentialsById(actor.user_id);
  } catch (err) {
    throw sanitizeAccountDbError(err);
  }

  if (!userCreds) {
    throw new AppError('UNAUTHENTICATED', 401, 'Pengguna tidak ditemukan.');
  }

  if (Number(userCreds.is_active) !== 1) {
    throw new AppError('ACCOUNT_INACTIVE', 403, 'Akun Anda tidak aktif. Hubungi Admin IT.');
  }

  if (!isKnownRoleId(Number(userCreds.role_id))) {
    throw new AppError('FORBIDDEN', 403, 'Konfigurasi peran akun tidak valid.');
  }

  if (typeof userCreds.hashed_password !== 'string' || userCreds.hashed_password.length === 0) {
    throw new AppError(
      'INTERNAL_ERROR',
      500,
      'Gagal memperbarui kata sandi karena kesalahan pada server.'
    );
  }

  // 1. Verify current_password via bcrypt.compare
  const isCurrentPasswordValid = await bcrypt.compare(
    currentPassword,
    userCreds.hashed_password
  );
  if (!isCurrentPasswordValid) {
    throw new AppError('INVALID_CURRENT_PASSWORD', 400, 'Kata sandi saat ini salah.', [
      { field: 'current_password', message: 'Kata sandi saat ini salah.' },
    ]);
  }

  // 2. Enforce that new_password differs from current_password AFTER current_password is verified
  if (newPassword === currentPassword) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Kata sandi baru harus berbeda dari kata sandi saat ini.',
      [
        {
          field: 'new_password',
          message: 'Kata sandi baru harus berbeda dari kata sandi saat ini.',
        },
      ]
    );
  }

  // 3. Compute bcrypt hash outside DB transaction locks
  const bcryptCost =
    Number.isInteger(env.bcryptCost) && env.bcryptCost > 0 ? env.bcryptCost : 10;
  const newHashedPassword = await bcrypt.hash(newPassword, bcryptCost);

  // 4. Atomically update hashed_password and revoke all sessions of this user
  let conn;
  try {
    conn = await pool.getConnection();
  } catch (err) {
    throw sanitizeAccountDbError(err);
  }

  try {
    await conn.beginTransaction();

    // Lock user's own row (`users(user_id)` -> `sessions(user_id)`, same lock order as user.service.js)
    const lockedUser = await userRepository.findAuthCredentialsById(actor.user_id, conn, {
      forUpdate: true,
    });

    if (!lockedUser) {
      throw new AppError('UNAUTHENTICATED', 401, 'Pengguna tidak ditemukan.');
    }

    if (Number(lockedUser.is_active) !== 1) {
      throw new AppError('ACCOUNT_INACTIVE', 403, 'Akun Anda tidak aktif. Hubungi Admin IT.');
    }

    if (!isKnownRoleId(Number(lockedUser.role_id))) {
      throw new AppError('FORBIDDEN', 403, 'Konfigurasi peran akun tidak valid.');
    }

    // Prevent TOCTOU overwrite if another session or Super Admin concurrently changed the password
    if (lockedUser.hashed_password !== userCreds.hashed_password) {
      throw new AppError('INVALID_CURRENT_PASSWORD', 400, 'Kata sandi saat ini salah.', [
        { field: 'current_password', message: 'Kata sandi saat ini salah.' },
      ]);
    }

    const updated = await userRepository.updatePassword(
      actor.user_id,
      newHashedPassword,
      conn
    );
    if (!updated) {
      throw new AppError(
        'INTERNAL_ERROR',
        500,
        'Gagal memperbarui kata sandi karena kesalahan pada server.'
      );
    }

    await sessionRepository.deleteAllSessionsByUserId(actor.user_id, conn);

    await conn.commit();
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // Ignore rollback errors if connection already closed
    }
    throw sanitizeAccountDbError(err);
  } finally {
    conn.release();
  }

  return {
    message:
      'Kata sandi berhasil diperbarui. Silakan masuk kembali menggunakan kata sandi baru.',
  };
}

module.exports = {
  assertValidAccountActor,
  validatePasswordInputs,
  changePassword,
};

