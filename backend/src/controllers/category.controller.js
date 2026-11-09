'use strict';

/**
 * controllers/category.controller.js
 * HTTP controllers for document categories endpoints (Module 5A).
 */

const { z } = require('zod');
const categoryService = require('../services/category.service');
const { AppError } = require('../middleware/errorHandler');

const categorySchema = z.object({
  category_name: z
    .string({ required_error: 'Nama kategori wajib diisi.', invalid_type_error: 'Nama kategori wajib diisi.' })
    .trim()
    .min(2, 'Nama kategori minimal 2 karakter.')
    .max(100, 'Nama kategori maksimal 100 karakter.'),
  description: z
    .string()
    .trim()
    .max(500, 'Deskripsi kategori maksimal 500 karakter.')
    .nullable()
    .optional(),
});

/**
 * GET /api/categories
 * Accessible to all authenticated users.
 */
async function getCategories(_req, res, next) {
  try {
    const categories = await categoryService.getAllCategories();
    res.status(200).json({
      data: categories,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/categories/:id
 * Accessible to all authenticated users.
 */
async function getCategoryById(req, res, next) {
  try {
    const category = await categoryService.getCategoryById(req.params.id);
    res.status(200).json({
      data: category,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/categories
 * Admin only.
 */
async function createCategory(req, res, next) {
  try {
    const parseResult = categorySchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      throw new AppError('VALIDATION_ERROR', 400, 'Validasi kategori gagal.', details);
    }

    const actorUser = req.authSafeUser || req.user;
    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const created = await categoryService.createCategory(
      parseResult.data,
      actorUser,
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
 * PUT /api/categories/:id
 * Admin only.
 */
async function updateCategory(req, res, next) {
  try {
    const parseResult = categorySchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      throw new AppError('VALIDATION_ERROR', 400, 'Validasi kategori gagal.', details);
    }

    const actorUser = req.authSafeUser || req.user;
    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const updated = await categoryService.updateCategory(
      req.params.id,
      parseResult.data,
      actorUser,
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
 * DELETE /api/categories/:id
 * Admin only.
 */
async function deleteCategory(req, res, next) {
  try {
    const actorUser = req.authSafeUser || req.user;
    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const result = await categoryService.deleteCategory(
      req.params.id,
      actorUser,
      requestContext
    );
    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
};
