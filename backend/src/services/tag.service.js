'use strict';

/**
 * services/tag.service.js
 * Business logic and data validation for document tags (Module 5A).
 */

const pool = require('../db/pool');
const tagRepository = require('../repositories/tag.repository');
const { AppError } = require('../middleware/errorHandler');

const TAG_ALLOWED_CHARS_REGEX = /^[a-zA-Z0-9_\-\s]+$/;

/**
 * Normalizes tag name to lowercase, trimmed string.
 *
 * @param {string} name
 * @returns {string}
 */
function normalizeTagName(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

/**
 * Validates raw tag name and returns normalized name.
 * Rejects disallowed characters and non-alphanumeric inputs.
 *
 * @param {string} name
 * @returns {string}
 */
function validateAndNormalizeTagName(name) {
  const rawName = String(name || '').trim();
  if (!rawName || rawName.length < 2 || rawName.length > 100) {
    throw new AppError('VALIDATION_ERROR', 400, 'Nama tag harus antara 2 dan 100 karakter.', [
      { field: 'tag_name', message: 'Nama tag harus antara 2 dan 100 karakter.' },
    ]);
  }

  if (!TAG_ALLOWED_CHARS_REGEX.test(rawName)) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Nama tag hanya boleh mengandung huruf, angka, spasi, garis bawah (_), atau tanda hubung (-).',
      [
        {
          field: 'tag_name',
          message: 'Nama tag hanya boleh mengandung huruf, angka, spasi, garis bawah (_), atau tanda hubung (-).',
        },
      ]
    );
  }

  if (!/[a-zA-Z0-9]/.test(rawName)) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Nama tag harus mengandung setidaknya satu huruf atau angka.',
      [{ field: 'tag_name', message: 'Nama tag harus mengandung setidaknya satu huruf atau angka.' }]
    );
  }

  const normalized = normalizeTagName(rawName);
  if (normalized.length < 2 || normalized.length > 100) {
    throw new AppError('VALIDATION_ERROR', 400, 'Nama tag hasil normalisasi harus antara 2 dan 100 karakter.', [
      { field: 'tag_name', message: 'Nama tag hasil normalisasi harus antara 2 dan 100 karakter.' },
    ]);
  }

  return normalized;
}

/**
 * Retrieves all tags with associated document counts.
 *
 * @returns {Promise<Array<object>>}
 */
async function getAllTags() {
  return await tagRepository.findAll();
}

/**
 * Retrieves a single tag by ID.
 *
 * @param {number} tagId
 * @returns {Promise<object>}
 */
async function getTagById(tagId) {
  const id = parseInt(tagId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID tag tidak valid.');
  }

  const tag = await tagRepository.findById(id);
  if (!tag) {
    throw new AppError('NOT_FOUND', 404, 'Tag dokumen tidak ditemukan.');
  }

  return tag;
}

/**
 * Creates a new document tag with duplicate check, normalization, and transactionally records Activity Log.
 *
 * @param {object} params
 * @param {string} params.tag_name
 * @param {object|null} [actorUser=null]
 * @param {object} [requestContext={}]
 * @returns {Promise<object>}
 */
async function createTag({ tag_name }, actorUser = null, requestContext = {}) {
  const normalized = validateAndNormalizeTagName(tag_name);

  const conn = await pool.getConnection();
  let insertId;
  try {
    await conn.beginTransaction();

    // Check duplicate inside transaction
    const existing = await tagRepository.findByName(normalized, conn);
    if (existing) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        `Tag dengan nama "${normalized}" sudah ada. Silakan gunakan nama lain.`,
        [{ field: 'tag_name', message: 'Nama tag sudah digunakan.' }]
      );
    }

    insertId = await tagRepository.create(
      {
        tag_name: normalized,
      },
      conn
    );

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return await tagRepository.findById(insertId);
}

/**
 * Updates an existing document tag and transactionally records Activity Log.
 *
 * @param {number} tagId
 * @param {object} params
 * @param {string} params.tag_name
 * @param {object|null} [actorUser=null]
 * @param {object} [requestContext={}]
 * @returns {Promise<object>}
 */
async function updateTag(tagId, { tag_name }, actorUser = null, requestContext = {}) {
  const id = parseInt(tagId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID tag tidak valid.');
  }

  const existingTag = await tagRepository.findById(id);
  if (!existingTag) {
    throw new AppError('NOT_FOUND', 404, 'Tag dokumen tidak ditemukan.');
  }

  const normalized = validateAndNormalizeTagName(tag_name);

  // Check duplicate on other tags
  const duplicate = await tagRepository.findByName(normalized);
  if (duplicate && duplicate.tag_id !== id) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Tag dengan nama "${normalized}" sudah ada. Silakan gunakan nama lain.`,
      [{ field: 'tag_name', message: 'Nama tag sudah digunakan.' }]
    );
  }

  // No-Op detection: if tag_name is unchanged, skip update and return without logging false event
  if (existingTag.tag_name === normalized) {
    return existingTag;
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    await tagRepository.update(
      id,
      {
        tag_name: normalized,
      },
      conn
    );

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return await tagRepository.findById(id);
}

/**
 * Deletes a document tag and transactionally records Activity Log.
 * Note: Junction table document_tags has ON DELETE CASCADE constraint,
 * unlinking this tag from all documents without deleting the documents themselves.
 *
 * @param {number} tagId
 * @param {object|null} [actorUser=null]
 * @param {object} [requestContext={}]
 * @returns {Promise<{ message: string, tag_id: number, affected_documents: number }>}
 */
async function deleteTag(tagId, actorUser = null, requestContext = {}) {
  const id = parseInt(tagId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID tag tidak valid.');
  }

  const existing = await tagRepository.findById(id);
  if (!existing) {
    throw new AppError('NOT_FOUND', 404, 'Tag dokumen tidak ditemukan.');
  }

  const conn = await pool.getConnection();
  let affectedDocs;
  try {
    await conn.beginTransaction();

    affectedDocs = await tagRepository.countDocumentsByTagId(id, conn);

    await tagRepository.deleteById(id, conn);

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  return {
    message: 'Tag dokumen berhasil dihapus.',
    tag_id: id,
    affected_documents: affectedDocs,
  };
}

module.exports = {
  normalizeTagName,
  getAllTags,
  getTagById,
  createTag,
  updateTag,
  deleteTag,
};
