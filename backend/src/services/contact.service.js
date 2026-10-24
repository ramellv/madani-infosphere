'use strict';

/**
 * services/contact.service.js
 * Business logic and domain validation for Contact Person module (Module 8).
 *
 * Enforces:
 * - 4-layer architecture: Route -> Controller -> Service -> Repository
 * - Input validation using Zod schemas from validations/contact.validation
 * - Secure creator identity assignment: user_id strictly derived from authenticated token
 * - Co-dependency validation: preserves effective contact info (email or phone) on partial updates
 * - Immutable creator: original creator cannot be overwritten on update
 * - Standard AppError (VALIDATION_ERROR 400, NOT_FOUND 404, UNAUTHENTICATED 401)
 * - Reference data retrieval from constants/contacts
 */

const contactRepository = require('../repositories/contact.repository');
const {
  createContactSchema,
  validateCreateContact,
  validateUpdateContact,
  formatZodIssues,
} = require('../validations/contact.validation');
const {
  CONTACT_CATEGORIES,
  getCountriesList,
} = require('../constants/contacts');
const { AppError } = require('../middleware/errorHandler');

const MAX_PAGINATION_LIMIT = 50;

/**
 * Retrieves paginated contact persons directory with optional search and category filter.
 * Output envelope format matches existing Knowledge Center expectations.
 *
 * @param {object} [params]
 * @param {string} [params.search]
 * @param {string} [params.category]
 * @param {number|string} [params.page=1]
 * @param {number|string} [params.limit=12]
 * @returns {Promise<{ items: Array<object>, pagination: { page: number, limit: number, total_items: number, total_pages: number } }>}
 */
async function getAllContactPersons({ search, category, page = 1, limit = 12 } = {}) {
  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const rawLimit = parseInt(limit, 10) || 12;
  const parsedLimit = Math.min(Math.max(1, rawLimit), MAX_PAGINATION_LIMIT);

  const cleanSearch = search ? String(search).trim() : undefined;
  const cleanCategory = category ? String(category).trim() : undefined;

  const { items, totalItems } = await contactRepository.findAll({
    search: cleanSearch || undefined,
    category: cleanCategory || undefined,
    page: parsedPage,
    limit: parsedLimit,
  });

  const totalPages = Math.ceil(totalItems / parsedLimit) || 1;

  return {
    items,
    pagination: {
      page: parsedPage,
      limit: parsedLimit,
      total_items: totalItems,
      total_pages: totalPages,
    },
  };
}

/**
 * Retrieves a single contact person by ID.
 *
 * @param {number|string} contactId
 * @returns {Promise<object>} Contact person DTO
 * @throws {AppError} 400 VALIDATION_ERROR if ID is invalid, 404 NOT_FOUND if not found
 */
async function getContactPersonById(contactId) {
  const id = parseInt(contactId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID kontak tidak valid.');
  }

  const contact = await contactRepository.findById(id);
  if (!contact) {
    throw new AppError('NOT_FOUND', 404, 'Kontak tidak ditemukan.');
  }

  return contact;
}

/**
 * Creates a new contact person.
 *
 * @param {number|string} authenticatedUserId ID of the authenticated user (from token)
 * @param {object} payload Request body
 * @returns {Promise<object>} Created contact person DTO
 * @throws {AppError} 401 UNAUTHENTICATED if user ID missing/invalid, 400 VALIDATION_ERROR on validation failure
 */
async function createContactPerson(authenticatedUserId, payload) {
  const userId = parseInt(authenticatedUserId, 10);
  if (!Number.isInteger(userId) || userId <= 0) {
    throw new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.');
  }

  // Validates, trims, normalizes empty strings to null, and strips user_id if present
  const validatedData = validateCreateContact(payload);

  const newContact = await contactRepository.create({
    ...validatedData,
    user_id: userId,
  });

  return newContact;
}

/**
 * Updates an existing contact person.
 *
 * @param {number|string} contactId
 * @param {object} payload Request body
 * @returns {Promise<object>} Updated contact person DTO
 * @throws {AppError} 400 VALIDATION_ERROR if ID/payload invalid, 404 NOT_FOUND if contact not found
 */
async function updateContactPerson(contactId, payload) {
  const id = parseInt(contactId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID kontak tidak valid.');
  }

  const existing = await contactRepository.findById(id);
  if (!existing) {
    throw new AppError('NOT_FOUND', 404, 'Kontak tidak ditemukan.');
  }

  // 1. Validates payload using Zod update schema
  const validatedData = validateUpdateContact(payload);

  // 2. Compute effective merged state
  const effectiveData = {
    name: validatedData.name !== undefined ? validatedData.name : existing.name,
    category: validatedData.category !== undefined ? validatedData.category : existing.category,
    organization: validatedData.organization !== undefined ? validatedData.organization : existing.organization,
    position: validatedData.position !== undefined ? validatedData.position : existing.position,
    classification: validatedData.classification !== undefined ? validatedData.classification : existing.classification,
    email: validatedData.email !== undefined ? validatedData.email : existing.email,
    country: validatedData.country !== undefined ? validatedData.country : existing.country,
    phone: validatedData.phone !== undefined ? validatedData.phone : existing.phone,
  };

  // 3. Ensure effective contact state meets all mandatory field constraints
  // (Prevents legacy contacts from being saved without completing newly mandatory fields)
  const effectiveResult = createContactSchema.safeParse(effectiveData);
  if (!effectiveResult.success) {
    const details = formatZodIssues(effectiveResult.error.issues);
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Validasi pembaruan kontak gagal. Mohon lengkapi seluruh field wajib.',
      details
    );
  }

  const updated = await contactRepository.update(id, validatedData);
  return updated;
}

/**
 * Deletes a contact person by ID.
 *
 * @param {number|string} contactId
 * @returns {Promise<{ message: string, contact_id: number }>}
 * @throws {AppError} 400 VALIDATION_ERROR if ID is invalid, 404 NOT_FOUND if contact not found
 */
async function deleteContactPerson(contactId) {
  const id = parseInt(contactId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID kontak tidak valid.');
  }

  const existing = await contactRepository.findById(id);
  if (!existing) {
    throw new AppError('NOT_FOUND', 404, 'Kontak tidak ditemukan.');
  }

  await contactRepository.deleteById(id);

  return {
    message: 'Kontak berhasil dihapus.',
    contact_id: id,
  };
}

/**
 * Returns reference data for dropdowns (categories and ISO countries with localized names).
 *
 * @returns {{ categories: Array<string>, countries: Array<{ code: string, name: string }> }}
 */
function getReferenceData() {
  return {
    categories: [...CONTACT_CATEGORIES],
    countries: getCountriesList(),
  };
}

module.exports = {
  getAllContactPersons,
  getContactPersonById,
  createContactPerson,
  updateContactPerson,
  deleteContactPerson,
  getReferenceData,
};
