'use strict';

/**
 * controllers/user.controller.js
 * HTTP controllers for User Management endpoints (Module 5B).
 */

const { z } = require('zod');
const userService = require('../services/user.service');
const { AppError } = require('../middleware/errorHandler');

const createUserSchema = z.object({
  full_name: z
    .string({ required_error: 'Nama lengkap wajib diisi.', invalid_type_error: 'Nama lengkap wajib diisi.' })
    .trim()
    .min(2, 'Nama lengkap minimal 2 karakter.')
    .max(150, 'Nama lengkap maksimal 150 karakter.'),
  email: z
    .string({ required_error: 'Email wajib diisi.', invalid_type_error: 'Email wajib diisi.' })
    .trim()
    .email('Format email tidak valid.')
    .max(255, 'Email maksimal 255 karakter.'),
  division_id: z.coerce
    .number({ required_error: 'Divisi wajib dipilih.', invalid_type_error: 'Divisi wajib berupa angka.' })
    .int('Divisi tidak valid.')
    .positive('Divisi tidak valid.'),
  role_id: z.coerce
    .number({ required_error: 'Peran wajib dipilih.', invalid_type_error: 'Peran wajib berupa angka.' })
    .int('Peran tidak valid.')
    .positive('Peran tidak valid.'),
  password: z
    .string({ required_error: 'Kata sandi wajib diisi.', invalid_type_error: 'Kata sandi wajib diisi.' })
    .min(8, 'Kata sandi minimal 8 karakter.')
    .max(128, 'Kata sandi maksimal 128 karakter.'),
});

const updateUserSchema = z.object({
  full_name: z
    .string({ required_error: 'Nama lengkap wajib diisi.', invalid_type_error: 'Nama lengkap wajib diisi.' })
    .trim()
    .min(2, 'Nama lengkap minimal 2 karakter.')
    .max(150, 'Nama lengkap maksimal 150 karakter.'),
  division_id: z.coerce
    .number({ required_error: 'Divisi wajib dipilih.', invalid_type_error: 'Divisi wajib berupa angka.' })
    .int('Divisi tidak valid.')
    .positive('Divisi tidak valid.'),
  role_id: z.coerce
    .number({ required_error: 'Peran wajib dipilih.', invalid_type_error: 'Peran wajib berupa angka.' })
    .int('Peran tidak valid.')
    .positive('Peran tidak valid.'),
});

const updateStatusSchema = z.object({
  is_active: z.boolean({
    required_error: 'Status aktif (is_active) wajib diisi.',
    invalid_type_error: 'Status aktif harus bernilai boolean (true/false).',
  }),
});

const resetPasswordSchema = z.object({
  new_password: z
    .string({ required_error: 'Kata sandi baru wajib diisi.', invalid_type_error: 'Kata sandi baru wajib diisi.' })
    .min(8, 'Kata sandi baru minimal 8 karakter.')
    .max(128, 'Kata sandi baru maksimal 128 karakter.'),
});

/**
 * GET /api/users
 * Super Admin only. Retrieves all users.
 */
async function getUsers(req, res, next) {
  try {
    const users = await userService.getAllUsers(req.user);
    res.status(200).json({
      data: users,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/users/:id
 * Super Admin only. Retrieves single user details.
 */
async function getUserById(req, res, next) {
  try {
    const user = await userService.getUserById(req.params.id, req.user);
    res.status(200).json({
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/users
 * Super Admin only. Creates a new user.
 */
async function createUser(req, res, next) {
  try {
    const parseResult = createUserSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      throw new AppError('VALIDATION_ERROR', 400, 'Validasi pembuatan pengguna gagal.', details);
    }

    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const created = await userService.createUser(
      parseResult.data,
      req.user,
      requestContext
    );
    res.status(201).json({
      data: created,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/users/:id
 * Super Admin only. Updates an existing user.
 */
async function updateUser(req, res, next) {
  try {
    const parseResult = updateUserSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      throw new AppError('VALIDATION_ERROR', 400, 'Validasi pembaruan pengguna gagal.', details);
    }

    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const updated = await userService.updateUser(
      req.params.id,
      parseResult.data,
      req.user,
      requestContext
    );

    res.status(200).json({
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/users/:id/status
 * Super Admin only. Activates or deactivates user account.
 */
async function updateUserStatus(req, res, next) {
  try {
    const parseResult = updateStatusSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      throw new AppError('VALIDATION_ERROR', 400, 'Validasi status pengguna gagal.', details);
    }

    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const updated = await userService.updateUserStatus(
      req.params.id,
      parseResult.data.is_active,
      req.user,
      requestContext
    );

    res.status(200).json({
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/users/:id/reset-password
 * Super Admin only. Resets a user's password.
 */
async function resetPassword(req, res, next) {
  try {
    // Resilient input handling: accepts new_password or password
    const payload = {
      new_password: req.body?.new_password || req.body?.password,
    };

    const parseResult = resetPasswordSchema.safeParse(payload);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      throw new AppError('VALIDATION_ERROR', 400, 'Validasi reset kata sandi gagal.', details);
    }

    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const updated = await userService.resetUserPassword(
      req.params.id,
      parseResult.data.new_password,
      req.user,
      requestContext
    );

    res.status(200).json({
      data: {
        message: 'Kata sandi pengguna berhasil diperbarui.',
        user: updated,
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getUsers,
  getUserById,
  createUser,
  updateUser,
  updateUserStatus,
  resetPassword,
};
