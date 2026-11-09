'use strict';

/**
 * middleware/authenticate.js
 * Verifies JWT access token from cookie or Authorization Bearer header,
 * validates the bound server-side session (`sid`) including 30-minute idle timeout,
 * enforces active account status, and attaches live database role_id to `req.user`
 * (never trusting stale JWT `rid` claim alone).
 */

const { verifyAccessToken } = require('../utils/tokens');
const { clearAuthCookies } = require('../utils/cookies');
const authService = require('../services/auth.service');
const { AppError } = require('./errorHandler');

/**
 * Extracts raw JWT access token from `access_token` cookie or `Authorization: Bearer` header.
 *
 * @param {import('express').Request} req
 * @returns {string|undefined}
 */
function extractAccessToken(req) {
  if (req && req.cookies && req.cookies.access_token) {
    return req.cookies.access_token;
  }

  if (
    req &&
    req.headers &&
    req.headers.authorization &&
    typeof req.headers.authorization === 'string'
  ) {
    const match = req.headers.authorization.match(/^Bearer\s+(.+)$/i);
    if (match) {
      return match[1].trim();
    }
  }

  return undefined;
}

/**
 * Safely clears stale browser auth cookies when cookie authentication fails.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 */
function clearCookiesIfPresent(req, res) {
  const hasAuthCookie = Boolean(
    req && req.cookies && (req.cookies.access_token || req.cookies.refresh_token)
  );
  if (hasAuthCookie && res && typeof res.cookie === 'function') {
    clearAuthCookies(res);
  }
}

async function authenticate(req, res, next) {
  const token = extractAccessToken(req);

  if (!token) {
    return next(new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.'));
  }

  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (err) {
    if (err && err.name === 'TokenExpiredError') {
      return next(new AppError('TOKEN_EXPIRED', 401, 'Sesi akses telah kedaluwarsa.'));
    }
    clearCookiesIfPresent(req, res);
    return next(new AppError('UNAUTHENTICATED', 401, 'Token autentikasi tidak valid.'));
  }

  const userId = Number(decoded.sub);
  const tokenRoleId = Number(decoded.rid);

  if (!Number.isInteger(userId) || userId <= 0 || !Number.isInteger(tokenRoleId)) {
    clearCookiesIfPresent(req, res);
    return next(new AppError('UNAUTHENTICATED', 401, 'Token autentikasi tidak valid.'));
  }

  if (decoded.sid === undefined || decoded.sid === null) {
    clearCookiesIfPresent(req, res);
    return next(
      new AppError(
        'SESSION_INVALID',
        401,
        'Sesi autentikasi lama memerlukan login ulang. Silakan masuk kembali.'
      )
    );
  }

  const sessionId = Number(decoded.sid);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    clearCookiesIfPresent(req, res);
    return next(new AppError('UNAUTHENTICATED', 401, 'Token autentikasi tidak valid.'));
  }

  try {
    const { authUser, safeUser } = await authService.validateAuthenticatedRequest({
      userId,
      sessionId,
    });

    req.user = authUser;
    req.authSafeUser = safeUser;
    return next();
  } catch (err) {
    if (
      err instanceof AppError &&
      (err.status === 401 || err.code === 'ACCOUNT_INACTIVE')
    ) {
      clearCookiesIfPresent(req, res);
    }
    return next(err);
  }
}

authenticate.extractAccessToken = extractAccessToken;

module.exports = authenticate;
