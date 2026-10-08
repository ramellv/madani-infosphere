'use strict';

/**
 * services/auth.service.js
 * Core authentication business logic.
 *
 * Enforces:
 * - BR-1.1: Email login
 * - BR-1.2: Normalized email, untrimmed password
 * - BR-1.3: Unified error message for invalid credentials
 * - BR-1.4: Check is_active after password verification
 * - BR-1.5: Dummy bcrypt compare to mitigate timing attacks
 * - BR-1.6: JWT access token with minimal claims (sub, rid, iss, iat, exp)
 * - BR-1.7: Refresh token stored as SHA-256 hex in sessions table
 * - BR-1.8: Multi-device sessions
 * - BR-1.9: Idempotent logout
 * - BR-1.10: Clean up expired sessions on login
 * - BR-1.11: Immediate rejection of inactive user on refresh
 * - BR-1.12: Role-based authorization using role_id
 */

const bcrypt = require('bcryptjs');
const env = require('../config/env');
const userRepository = require('../repositories/user.repository');
const sessionRepository = require('../repositories/session.repository');
const {
  signAccessToken,
  generateRefreshToken,
  hashToken,
} = require('../utils/tokens');
const { AppError } = require('../middleware/errorHandler');

// Valid bcrypt cost 10 hash for timing attack mitigation on non-existent emails
const DUMMY_HASH = '$2b$10$RxcuU0ChAlImV0JvgDSq0ujvueQDxkl557m01ltt/KHcvR5uMIYWO';

/**
 * Authenticates user credentials and issues tokens.
 *
 * @param {object} params
 * @param {string} params.email
 * @param {string} params.password
 * @param {string} [params.userAgent]
 * @returns {Promise<{ user: object, accessToken: string, refreshToken: string }>}
 */
async function login({ email, password, userAgent }) {
  const normalizedEmail = email.trim().toLowerCase();

  const user = await userRepository.findByEmail(normalizedEmail);

  if (!user) {
    // Timing mitigation: perform dummy compare
    await bcrypt.compare(password, DUMMY_HASH);
    throw new AppError('INVALID_CREDENTIALS', 401, 'Email atau kata sandi salah.');
  }

  const isPasswordValid = await bcrypt.compare(password, user.hashed_password);
  if (!isPasswordValid) {
    throw new AppError('INVALID_CREDENTIALS', 401, 'Email atau kata sandi salah.');
  }

  // Check account active status only after password verification succeeds
  if (!user.is_active) {
    throw new AppError('ACCOUNT_INACTIVE', 403, 'Akun Anda tidak aktif. Hubungi Admin IT.');
  }

  // Clean up expired sessions for this user
  await sessionRepository.deleteExpiredSessionsByUserId(user.user_id);

  // Generate refresh token and save SHA-256 hash
  const rawRefreshToken = generateRefreshToken();
  const tokenHash = hashToken(rawRefreshToken);
  const expiresAt = new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
  const sanitizedUserAgent = userAgent ? String(userAgent).slice(0, 255) : null;

  await sessionRepository.createSession({
    userId: user.user_id,
    tokenHash,
    expiresAt,
    userAgent: sanitizedUserAgent,
  });

  // Generate JWT access token
  const accessToken = signAccessToken({
    userId: user.user_id,
    roleId: user.role_id,
  });

  return {
    user: userRepository.toSafeUser(user),
    accessToken,
    refreshToken: rawRefreshToken,
  };
}

/**
 * Validates active session by refresh token and issues a new access token.
 * Does not rotate refresh token or extend session lifetime.
 *
 * @param {string} rawRefreshToken
 * @returns {Promise<{ user: object, accessToken: string }>}
 */
async function refreshSession(rawRefreshToken) {
  if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
    throw new AppError('SESSION_INVALID', 401, 'Sesi tidak valid atau telah kedaluwarsa.');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const session = await sessionRepository.findActiveSessionByHash(tokenHash);

  if (!session) {
    throw new AppError('SESSION_INVALID', 401, 'Sesi tidak valid atau telah kedaluwarsa.');
  }

  const user = await userRepository.findById(session.user_id);
  if (!user) {
    await sessionRepository.deleteSessionById(session.session_id);
    throw new AppError('SESSION_INVALID', 401, 'Sesi tidak valid atau telah kedaluwarsa.');
  }

  if (!user.is_active) {
    // Delete session immediately if user is deactivated
    await sessionRepository.deleteSessionById(session.session_id);
    throw new AppError('ACCOUNT_INACTIVE', 403, 'Akun Anda tidak aktif. Hubungi Admin IT.');
  }

  // Always use the latest role_id from database
  const accessToken = signAccessToken({
    userId: user.user_id,
    roleId: user.role_id,
  });

  return {
    user: userRepository.toSafeUser(user),
    accessToken,
  };
}

/**
 * Idempotently logs out user by invalidating matching session.
 *
 * @param {string} [rawRefreshToken]
 * @returns {Promise<void>}
 */
async function logout(rawRefreshToken) {
  if (rawRefreshToken && typeof rawRefreshToken === 'string') {
    const tokenHash = hashToken(rawRefreshToken);
    await sessionRepository.deleteSessionByHash(tokenHash);
  }
}

/**
 * Loads current authenticated user details from database.
 *
 * @param {number} userId
 * @returns {Promise<object>} Safe user object
 */
async function getMe(userId) {
  const user = await userRepository.findById(userId);

  if (!user) {
    throw new AppError('UNAUTHENTICATED', 401, 'Pengguna tidak ditemukan.');
  }

  if (!user.is_active) {
    throw new AppError('ACCOUNT_INACTIVE', 403, 'Akun Anda tidak aktif. Hubungi Admin IT.');
  }

  return userRepository.toSafeUser(user);
}

module.exports = {
  login,
  refreshSession,
  logout,
  getMe,
};
