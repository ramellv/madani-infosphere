'use strict';

/**
 * controllers/tag.controller.js
 * HTTP controllers for document tags endpoints (Module 5A).
 */

const { z } = require('zod');
const tagService = require('../services/tag.service');
const { AppError } = require('../middleware/errorHandler');

const TAG_REGEX = /^[a-zA-Z0-9_\-\s]+$/;

const tagSchema = z.object({
  tag_name: z
    .string({ required_error: 'Nama tag wajib diisi.', invalid_type_error: 'Nama tag wajib diisi.' })
    .trim()
    .min(2, 'Nama tag minimal 2 karakter.')
    .max(100, 'Nama tag maksimal 100 karakter.')
    .regex(
      TAG_REGEX,
      'Nama tag hanya boleh mengandung huruf, angka, spasi, garis bawah (_), atau tanda hubung (-).'
    )
    .refine(
      (val) => /[a-zA-Z0-9]/.test(val),
      'Nama tag harus mengandung setidaknya satu huruf atau angka.'
    ),
});

/**
 * GET /api/tags
 * Accessible to all authenticated users.
 */
async function getTags(_req, res, next) {
  try {
    const tags = await tagService.getAllTags();
    res.status(200).json({
      data: tags,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/tags/:id
 * Accessible to all authenticated users.
 */
async function getTagById(req, res, next) {
  try {
    const tag = await tagService.getTagById(req.params.id);
    res.status(200).json({
      data: tag,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/tags
 * Admin only.
 */
async function createTag(req, res, next) {
  try {
    const parseResult = tagSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      throw new AppError('VALIDATION_ERROR', 400, 'Validasi tag gagal.', details);
    }

    const actorUser = req.authSafeUser || req.user;
    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const created = await tagService.createTag(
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
 * PUT /api/tags/:id
 * Admin only.
 */
async function updateTag(req, res, next) {
  try {
    const parseResult = tagSchema.safeParse(req.body);
    if (!parseResult.success) {
      const details = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      }));
      throw new AppError('VALIDATION_ERROR', 400, 'Validasi tag gagal.', details);
    }

    const actorUser = req.authSafeUser || req.user;
    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const updated = await tagService.updateTag(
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
 * DELETE /api/tags/:id
 * Admin only.
 */
async function deleteTag(req, res, next) {
  try {
    const actorUser = req.authSafeUser || req.user;
    const requestContext = {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    };

    const result = await tagService.deleteTag(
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
  getTags,
  getTagById,
  createTag,
  updateTag,
  deleteTag,
};
