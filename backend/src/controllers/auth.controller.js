'use strict';

/**
 * controllers/auth.controller.js
 * HTTP controllers for authentication endpoints.
 */

const { z } = require('zod');
const authService = require('../services/auth.service');
const authenticate = require('../middleware/authenticate');
const {
  setAuthCookies,
  setAccessTokenCookie,
  clearAuthCookies,
} = require('../utils/cookies');
const { AppError } = require('../middleware/errorHandler');

const loginSchema = z.object({
  email: z
    .string({ required_error: 'Email wajib diisi.', invalid_type_error: 'Email wajib diisi.' })
    .trim()
    .min(1, 'Email wajib diisi.')
    .max(255, 'Email maksimal 255 karakter.')
    .email('Format email tidak valid.'),
  password: z
    .string({ required_error: 'Kata sandi wajib diisi.', invalid_type_error: 'Kata sandi wajib diisi.' })
    .min(1, 'Kata sandi wajib diisi.')
    .max(128, 'Kata sandi maksimal 128 karakter.'),
});

/**
 * POST /api/auth/login
 */
async function login(req, res, next) {
  try {
    const parseResult = loginSchema.safeParse(req.body);

    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      throw new AppError('VALIDATION_ERROR', 400, 'Validasi input gagal.', details);
    }

    const { email, password } = parseResult.data;
    const userAgent = req.headers['user-agent'];

    const { user, accessToken, refreshToken, sessionId } = await authService.login({
      email,
      password,
      userAgent,
    });

    setAuthCookies(res, { accessToken, refreshToken });

    res.status(200).json({
      data: {
        user,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/refresh
 */
async function refresh(req, res, next) {
  try {
    const rawRefreshToken = req.cookies ? req.cookies.refresh_token : undefined;

    try {
      const { user, accessToken } = await authService.refreshSession(rawRefreshToken);
      setAccessTokenCookie(res, accessToken);

      res.status(200).json({
        data: {
          user,
        },
      });
    } catch (err) {
      // Clear cookies when session/account is invalid or unauthorized (do not wipe on transient 503 DB failure)
      if (err instanceof AppError && (err.status === 401 || err.status === 403)) {
        clearAuthCookies(res);
      }
      throw err;
    }
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/logout
 */
async function logout(req, res, next) {
  try {
    const rawRefreshToken = req.cookies ? req.cookies.refresh_token : undefined;
    const rawAccessToken = authenticate.extractAccessToken(req);

    // Idempotent: revoke session
    try {
      await authService.logout(rawRefreshToken, rawAccessToken);
    } catch (err) {
      console.error('[auth] Error saat menghapus sesi pada logout:', err.message);
    }

    clearAuthCookies(res);

    res.status(200).json({
      data: {
        message: 'Berhasil keluar.',
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/auth/me
 */
async function me(req, res, next) {
  try {
    // Reuse fresh live user already loaded by `authenticate` on this request to avoid duplicate SELECT
    const user = req.authSafeUser
      ? req.authSafeUser
      : await authService.getMe(req.user.user_id);

    res.status(200).json({
      data: {
        user,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  login,
  refresh,
  logout,
  me,
};
