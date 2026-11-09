'use strict';

/**
 * controllers/account.controller.js
 * HTTP controllers for self-service account management endpoints (Sub-Tahap 1E).
 */

const { z } = require('zod');
const accountService = require('../services/account.service');
const { clearAuthCookies } = require('../utils/cookies');
const { AppError } = require('../middleware/errorHandler');

// Note: Passwords MUST NEVER be trimmed (BR-1.2).
const changePasswordSchema = z
  .object({
    current_password: z
      .string({
        required_error: 'Kata sandi saat ini wajib diisi.',
        invalid_type_error: 'Kata sandi saat ini wajib diisi.',
      })
      .min(1, 'Kata sandi saat ini wajib diisi.')
      .max(128, 'Kata sandi saat ini maksimal 128 karakter.'),
    new_password: z
      .string({
        required_error: 'Kata sandi baru wajib diisi.',
        invalid_type_error: 'Kata sandi baru wajib diisi.',
      })
      .min(8, 'Kata sandi baru minimal 8 karakter.')
      .max(128, 'Kata sandi baru maksimal 128 karakter.'),
    confirm_password: z
      .string({
        required_error: 'Konfirmasi kata sandi wajib diisi.',
        invalid_type_error: 'Konfirmasi kata sandi wajib diisi.',
      })
      .min(1, 'Konfirmasi kata sandi wajib diisi.')
      .max(128, 'Konfirmasi kata sandi maksimal 128 karakter.'),
  })
  .superRefine((data, ctx) => {
    if (data.new_password !== data.confirm_password) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['confirm_password'],
        message: 'Konfirmasi kata sandi baru tidak cocok.',
      });
    }
  });

/**
 * PUT /api/account/password
 * Self-service password change for authenticated Staff, Admin, and Super Admin users.
 * Atomically revokes all sessions of the user and clears authentication cookies.
 */
async function changePassword(req, res, next) {
  try {
    const parseResult = changePasswordSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      const primaryMessage =
        details.length === 1 ? details[0].message : 'Validasi penggantian kata sandi gagal.';
      throw new AppError('VALIDATION_ERROR', 400, primaryMessage, details);
    }

    const { current_password, new_password, confirm_password } = parseResult.data;

    const result = await accountService.changePassword({
      actorUser: req.user,
      currentPassword: current_password,
      newPassword: new_password,
      confirmPassword: confirm_password,
      requestContext: {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      },
    });

    // Clear browser HttpOnly access_token & refresh_token cookies immediately
    // since all server-side sessions for this user have been revoked.
    clearAuthCookies(res);

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  changePassword,
};

