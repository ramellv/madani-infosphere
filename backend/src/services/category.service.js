'use strict';

/**
 * services/category.service.js
 * Business logic and data validation for document categories (Module 5A).
 */

const categoryRepository = require('../repositories/category.repository');
const { AppError } = require('../middleware/errorHandler');

/**
 * Retrieves all categories with associated document counts.
 *
 * @returns {Promise<Array<object>>}
 */
async function getAllCategories() {
  return await categoryRepository.findAll();
}

/**
 * Retrieves a single category by ID.
 *
 * @param {number} categoryId
 * @returns {Promise<object>}
 */
async function getCategoryById(categoryId) {
  const id = parseInt(categoryId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID kategori tidak valid.');
  }

  const category = await categoryRepository.findById(id);
  if (!category) {
    throw new AppError('NOT_FOUND', 404, 'Kategori dokumen tidak ditemukan.');
  }

  return category;
}

/**
 * Creates a new document category with duplicate name check.
 *
 * @param {object} params
 * @param {string} params.category_name
 * @param {string|null} [params.description]
 * @returns {Promise<object>}
 */
async function createCategory({ category_name, description = null }) {
  const trimmedName = String(category_name || '').trim();
  if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 100) {
    throw new AppError('VALIDATION_ERROR', 400, 'Nama kategori harus antara 2 dan 100 karakter.', [
      { field: 'category_name', message: 'Nama kategori harus antara 2 dan 100 karakter.' },
    ]);
  }

  const trimmedDesc = description ? String(description).trim() : null;
  if (trimmedDesc && trimmedDesc.length > 500) {
    throw new AppError('VALIDATION_ERROR', 400, 'Deskripsi kategori maksimal 500 karakter.', [
      { field: 'description', message: 'Deskripsi kategori maksimal 500 karakter.' },
    ]);
  }

  // Check duplicate
  const existing = await categoryRepository.findByName(trimmedName);
  if (existing) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Kategori dengan nama "${trimmedName}" sudah ada. Silakan gunakan nama lain.`,
      [{ field: 'category_name', message: 'Nama kategori sudah digunakan.' }]
    );
  }

  const insertId = await categoryRepository.create({
    category_name: trimmedName,
    description: trimmedDesc,
  });

  return await categoryRepository.findById(insertId);
}

/**
 * Updates an existing document category.
 *
 * @param {number} categoryId
 * @param {object} params
 * @param {string} params.category_name
 * @param {string|null} [params.description]
 * @returns {Promise<object>}
 */
async function updateCategory(categoryId, { category_name, description }) {
  const id = parseInt(categoryId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID kategori tidak valid.');
  }

  const existingCategory = await categoryRepository.findById(id);
  if (!existingCategory) {
    throw new AppError('NOT_FOUND', 404, 'Kategori dokumen tidak ditemukan.');
  }

  const trimmedName = String(category_name || '').trim();
  if (!trimmedName || trimmedName.length < 2 || trimmedName.length > 100) {
    throw new AppError('VALIDATION_ERROR', 400, 'Nama kategori harus antara 2 dan 100 karakter.', [
      { field: 'category_name', message: 'Nama kategori harus antara 2 dan 100 karakter.' },
    ]);
  }

  const trimmedDesc = description !== undefined ? (description ? String(description).trim() : null) : existingCategory.description;
  if (trimmedDesc && trimmedDesc.length > 500) {
    throw new AppError('VALIDATION_ERROR', 400, 'Deskripsi kategori maksimal 500 karakter.', [
      { field: 'description', message: 'Deskripsi kategori maksimal 500 karakter.' },
    ]);
  }

  // Check duplicate name on other categories
  const duplicate = await categoryRepository.findByName(trimmedName);
  if (duplicate && duplicate.category_id !== id) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Kategori dengan nama "${trimmedName}" sudah ada. Silakan gunakan nama lain.`,
      [{ field: 'category_name', message: 'Nama kategori sudah digunakan.' }]
    );
  }

  await categoryRepository.update(id, {
    category_name: trimmedName,
    description: trimmedDesc,
  });

  return await categoryRepository.findById(id);
}

/**
 * Deletes a document category.
 * Rejects with a controlled error if documents still reference it (ON DELETE RESTRICT).
 *
 * @param {number} categoryId
 * @returns {Promise<{ message: string, category_id: number }>}
 */
async function deleteCategory(categoryId) {
  const id = parseInt(categoryId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID kategori tidak valid.');
  }

  const existing = await categoryRepository.findById(id);
  if (!existing) {
    throw new AppError('NOT_FOUND', 404, 'Kategori dokumen tidak ditemukan.');
  }

  const documentCount = await categoryRepository.countDocumentsByCategoryId(id);
  if (documentCount > 0) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      `Kategori "${existing.category_name}" tidak dapat dihapus karena masih digunakan oleh ${documentCount} dokumen.`,
      [
        {
          field: 'category_id',
          message: `Kategori masih digunakan oleh ${documentCount} dokumen. Pindahkan atau hapus dokumen terlebih dahulu.`,
        },
      ]
    );
  }

  try {
    await categoryRepository.deleteById(id);
  } catch (err) {
    if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.errno === 1451) {
      throw new AppError(
        'VALIDATION_ERROR',
        400,
        `Kategori "${existing.category_name}" tidak dapat dihapus karena masih terhubung dengan dokumen aktif.`
      );
    }
    throw err;
  }

  return {
    message: 'Kategori dokumen berhasil dihapus.',
    category_id: id,
  };
}

module.exports = {
  getAllCategories,
  getCategoryById,
  createCategory,
  updateCategory,
  deleteCategory,
};
