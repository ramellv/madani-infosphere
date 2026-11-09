'use strict';

/**
 * services/auth.service.js
 * Core authentication and server-side session validation business logic.
 *
 * Enforces:
 * - BR-1.1: Email login
 * - BR-1.2: Normalized email, untrimmed password
 * - BR-1.3: Unified error message for invalid credentials
 * - BR-1.4: Check is_active after password verification
 * - BR-1.5: Dummy bcrypt compare to mitigate timing attacks
 * - BR-1.6: JWT access token with claims (sub, rid, sid, iss, iat, exp)
 * - BR-1.7: Refresh token stored as SHA-256 hex in sessions table
 * - BR-1.8: Multi-device sessions
 * - BR-1.9: Idempotent logout (revokes session by refresh token hash or verified JWT sid)
 * - BR-1.10: Clean up expired and idle-timed-out sessions on login
 * - BR-1.11: Immediate rejection of inactive user or revoked/idle session on refresh & authenticated requests
 * - BR-1.12: Role-based authorization strictly resolved from live database role_id (never trusting stale JWT rid alone)
 * - Tahap 1C: 30-minute idle timeout via sessions.last_activity_at in UTC
 */

const bcrypt = require('bcryptjs');
const env = require('../config/env');
const userRepository = require('../repositories/user.repository');
const sessionRepository = require('../repositories/session.repository');
const { isKnownRoleId } = require('../constants/roles');
const {
  signAccessToken,
  verifyAccessTokenForLogout,
  generateRefreshToken,
  hashToken,
} = require('../utils/tokens');
const { AppError } = require('../middleware/errorHandler');

// Valid bcrypt cost 10 hash for timing attack mitigation on non-existent emails
const DUMMY_HASH = '$2b$10$RxcuU0ChAlImV0JvgDSq0ujvueQDxkl557m01ltt/KHcvR5uMIYWO';

/**
 * Authenticates user credentials, creates a server-side session, and issues tokens.
 *
 * @param {object} params
 * @param {string} params.email
 * @param {string} params.password
 * @param {string} [params.userAgent]
 * @returns {Promise<{ user: object, accessToken: string, refreshToken: string }>}
 */
async function login({ email, password, userAgent }) {
  const normalizedEmail = email.trim().toLowerCase();

  let user;
  try {
    user = await userRepository.findByEmail(normalizedEmail);
  } catch (err) {
    throw sessionRepository.mapSessionQueryError(err);
  }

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

  const liveRoleId = Number(user.role_id);
  if (!isKnownRoleId(liveRoleId)) {
    throw new AppError('FORBIDDEN', 403, 'Konfigurasi peran akun tidak valid.');
  }

  // Clean up absolute-expired and idle-expired sessions for this user
  await sessionRepository.deleteExpiredSessionsByUserId(user.user_id);

  // Generate refresh token and save SHA-256 hash
  const rawRefreshToken = generateRefreshToken();
  const tokenHash = hashToken(rawRefreshToken);
  const expiresAt = new Date(Date.now() + env.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
  const sanitizedUserAgent = userAgent ? String(userAgent).slice(0, 255) : null;

  const sessionId = await sessionRepository.createSession({
    userId: user.user_id,
    tokenHash,
    expiresAt,
    userAgent: sanitizedUserAgent,
  });

  // Generate JWT access token bound to server session_id (`sid`)
  const accessToken = signAccessToken({
    userId: user.user_id,
    roleId: liveRoleId,
    sessionId,
  });

  return {
    user: userRepository.toSafeUser(user),
    accessToken,
    refreshToken: rawRefreshToken,
    sessionId,
  };
}

/**
 * Validates active, unrevoked, non-idle session by refresh token and issues a new access token.
 * Does not rotate refresh token or extend absolute `expires_at` lifetime, but touches `last_activity_at`.
 *
 * @param {string} rawRefreshToken
 * @returns {Promise<{ user: object, accessToken: string }>}
 */
async function refreshSession(rawRefreshToken) {
  if (!rawRefreshToken || typeof rawRefreshToken !== 'string') {
    throw new AppError('SESSION_INVALID', 401, 'Sesi tidak valid atau telah kedaluwarsa.');
  }

  const tokenHash = hashToken(rawRefreshToken);
  const session = await sessionRepository.findSessionByHashWithState(tokenHash);

  if (!session) {
    throw new AppError('SESSION_INVALID', 401, 'Sesi tidak valid atau telah kedaluwarsa.');
  }

  if (Number(session.is_expired) === 1) {
    await sessionRepository.deleteSessionById(session.session_id);
    throw new AppError('SESSION_INVALID', 401, 'Sesi tidak valid atau telah kedaluwarsa.');
  }

  if (Number(session.is_idle) === 1) {
    await sessionRepository.deleteSessionById(session.session_id);
    throw new AppError(
      'SESSION_INVALID',
      401,
      `Sesi telah berakhir karena tidak ada aktivitas selama ${sessionRepository.SESSION_IDLE_TIMEOUT_MINUTES} menit. Silakan masuk kembali.`
    );
  }

  let user;
  try {
    user = await userRepository.findById(session.user_id);
  } catch (err) {
    throw sessionRepository.mapSessionQueryError(err);
  }

  if (!user) {
    await sessionRepository.deleteSessionById(session.session_id);
    throw new AppError('SESSION_INVALID', 401, 'Sesi tidak valid atau telah kedaluwarsa.');
  }

  if (!user.is_active) {
    // Delete all sessions immediately if user is deactivated
    await sessionRepository.deleteAllSessionsByUserId(user.user_id);
    throw new AppError('ACCOUNT_INACTIVE', 403, 'Akun Anda tidak aktif. Hubungi Admin IT.');
  }

  const liveRoleId = Number(user.role_id);
  if (!isKnownRoleId(liveRoleId)) {
    throw new AppError('FORBIDDEN', 403, 'Konfigurasi peran akun tidak valid.');
  }

  // Atomically touch last_activity_at and ensure session did not concurrently expire or get revoked
  const touched = await sessionRepository.touchSessionActivity(
    session.session_id,
    user.user_id
  );
  if (!touched) {
    throw new AppError('SESSION_INVALID', 401, 'Sesi tidak valid atau telah kedaluwarsa.');
  }

  // Always use the latest role_id from database and bind `sid`
  const accessToken = signAccessToken({
    userId: user.user_id,
    roleId: liveRoleId,
    sessionId: session.session_id,
  });

  return {
    user: userRepository.toSafeUser(user),
    accessToken,
  };
}

/**
 * Validates an authenticated API request against live server session and user state:
 * 1. Verifies server session row still exists (not logged out / not revoked).
 * 2. Verifies absolute `expires_at` and 30-minute `last_activity_at` idle timeout in UTC.
 * 3. Verifies live `users.is_active === 1` and resolves live `users.role_id` from DB.
 * 4. Atomically updates `last_activity_at` without resurrecting expired/revoked sessions.
 *
 * @param {object} params
 * @param {number} params.userId
 * @param {number} params.sessionId
 * @returns {Promise<{ authUser: { user_id: number, role_id: number, division_id: number, session_id: number }, safeUser: object }>}
 */
async function validateAuthenticatedRequest({ userId, sessionId }) {
  const ctx = await sessionRepository.findSessionAuthContextById(sessionId, userId);

  if (!ctx) {
    throw new AppError(
      'SESSION_INVALID',
      401,
      'Sesi tidak valid atau telah dicabut. Silakan masuk kembali.'
    );
  }

  if (Number(ctx.is_expired) === 1) {
    await sessionRepository.deleteSessionById(ctx.session_id);
    throw new AppError('SESSION_INVALID', 401, 'Sesi tidak valid atau telah kedaluwarsa.');
  }

  if (Number(ctx.is_idle) === 1) {
    await sessionRepository.deleteSessionById(ctx.session_id);
    throw new AppError(
      'SESSION_INVALID',
      401,
      `Sesi telah berakhir karena tidak ada aktivitas selama ${sessionRepository.SESSION_IDLE_TIMEOUT_MINUTES} menit. Silakan masuk kembali.`
    );
  }

  if (!ctx.db_user_id) {
    await sessionRepository.deleteSessionById(ctx.session_id);
    throw new AppError('UNAUTHENTICATED', 401, 'Pengguna tidak ditemukan.');
  }

  if (Number(ctx.is_active) !== 1) {
    await sessionRepository.deleteAllSessionsByUserId(userId);
    throw new AppError('ACCOUNT_INACTIVE', 403, 'Akun Anda tidak aktif. Hubungi Admin IT.');
  }

  const liveRoleId = Number(ctx.role_id);
  const liveDivisionId = Number(ctx.division_id);
  if (
    !isKnownRoleId(liveRoleId) ||
    !ctx.role_name ||
    !Number.isInteger(liveDivisionId) ||
    liveDivisionId <= 0 ||
    !ctx.division_name
  ) {
    throw new AppError('FORBIDDEN', 403, 'Konfigurasi peran atau divisi akun tidak valid.');
  }

  // Only execute UPDATE when UTC second has advanced; touchSessionActivity prevents race/resurrection
  if (Number(ctx.needs_activity_touch) === 1) {
    const touched = await sessionRepository.touchSessionActivity(ctx.session_id, userId);
    if (!touched) {
      throw new AppError('SESSION_INVALID', 401, 'Sesi tidak valid atau telah kedaluwarsa.');
    }
  }

  const authUser = {
    user_id: userId,
    role_id: liveRoleId,
    division_id: liveDivisionId,
    session_id: Number(ctx.session_id),
    full_name: ctx.full_name,
    email: ctx.email,
    role_name: ctx.role_name,
    division_name: ctx.division_name,
  };

  const safeUser = userRepository.toSafeUser({
    user_id: userId,
    full_name: ctx.full_name,
    email: ctx.email,
    role_id: liveRoleId,
    role_name: ctx.role_name,
    division_id: liveDivisionId,
    division_name: ctx.division_name,
  });

  return { authUser, safeUser };
}

/**
 * Idempotently logs out user by invalidating matching server session.
 * Revokes by refresh token SHA-256 hash when present, and falls back to
 * cryptographically verified JWT `sid` + `sub` if refresh_token cookie was absent.
 * Captures user identity snapshot before session deletion for Activity Log.
 *
 * @param {string} [rawRefreshToken]
 * @param {string} [rawAccessToken]
 * @returns {Promise<{ deleted: boolean, sessionId: number|null, actor: object|null }>}
 */
async function logout(rawRefreshToken, rawAccessToken) {
  let deletedRows = 0;
  let sessionUser = null;
  let loggedSessionId = null;

  if (rawRefreshToken && typeof rawRefreshToken === 'string') {
    const tokenHash = hashToken(rawRefreshToken);
    const existingSession = await sessionRepository.findSessionByHashWithState(tokenHash);
    if (existingSession && existingSession.user_id) {
      loggedSessionId = existingSession.session_id;
      try {
        sessionUser = await userRepository.findByIdWithDetails(existingSession.user_id);
      } catch {
        // Safe fallback if user lookup fails
      }
    }
    deletedRows += await sessionRepository.deleteSessionByHash(tokenHash);
  }

  if (deletedRows === 0 && rawAccessToken && typeof rawAccessToken === 'string') {
    const decoded = verifyAccessTokenForLogout(rawAccessToken);
    const sid = decoded ? Number(decoded.sid) : NaN;
    const sub = decoded ? Number(decoded.sub) : NaN;
    if (Number.isInteger(sid) && sid > 0 && Number.isInteger(sub) && sub > 0) {
      loggedSessionId = sid;
      try {
        sessionUser = await userRepository.findByIdWithDetails(sub);
      } catch {
        // Safe fallback
      }
      deletedRows += await sessionRepository.deleteSessionByIdAndUserId(sid, sub);
    }
  }

  return {
    deleted: deletedRows > 0,
    sessionId: loggedSessionId,
    actor: sessionUser,
  };
}

/**
 * Loads current authenticated user details from database.
 *
 * @param {number} userId
 * @returns {Promise<object>} Safe user object
 */
async function getMe(userId) {
  let user;
  try {
    user = await userRepository.findById(userId);
  } catch (err) {
    throw sessionRepository.mapSessionQueryError(err);
  }

  if (!user) {
    throw new AppError('UNAUTHENTICATED', 401, 'Pengguna tidak ditemukan.');
  }

  if (!user.is_active) {
    throw new AppError('ACCOUNT_INACTIVE', 403, 'Akun Anda tidak aktif. Hubungi Admin IT.');
  }

  if (!isKnownRoleId(Number(user.role_id))) {
    throw new AppError('FORBIDDEN', 403, 'Konfigurasi peran akun tidak valid.');
  }

  return userRepository.toSafeUser(user);
}

module.exports = {
  login,
  refreshSession,
  validateAuthenticatedRequest,
  logout,
  getMe,
};
