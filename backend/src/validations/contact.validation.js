'use strict';

/**
 * validations/contact.validation.js
 * Zod validation schemas and helper validators for Contact Person endpoints (Module 8).
 *
 * Rules:
 * - name: required, 2–150 characters.
 * - category: required, must be an official category.
 * - email: required, valid email format, max 254 characters.
 * - organization: required, max 150 characters.
 * - position: required, max 100 characters.
 * - classification: required, max 30 characters.
 * - country: required, valid ISO 3166-1 alpha-2 registered code.
 * - phone: optional. If provided, must follow ITU-T E.164 format.
 *
 * Normalizes input:
 * - Trims leading/trailing whitespace on all string inputs.
 * - Lowercases email addresses.
 * - Uppercases ISO 3166-1 alpha-2 country codes.
 * - Strips unauthorized fields (e.g. user_id) from user payloads.
 */

const { z } = require('zod');
const {
  CONTACT_CATEGORY_SET,
  ISO_3166_1_ALPHA_2_SET,
  E164_PHONE_REGEX,
} = require('../constants/contacts');
const { AppError } = require('../middleware/errorHandler');

/**
 * Preprocessor that normalizes required string inputs:
 * - undefined or null is converted to '' to trigger required validation with custom message
 * - string is trimmed
 */
function cleanRequiredString(minLen, maxLen, fieldLabel, customRequiredMsg) {
  const reqMsg = customRequiredMsg || `${fieldLabel} wajib diisi.`;
  return z.preprocess(
    (val) => {
      if (val === undefined || val === null) return '';
      if (typeof val === 'string') return val.trim();
      return val;
    },
    z
      .string({
        required_error: reqMsg,
        invalid_type_error: `${fieldLabel} harus berupa teks.`,
      })
      .min(1, reqMsg)
      .min(minLen, minLen > 1 ? `${fieldLabel} minimal ${minLen} karakter.` : reqMsg)
      .max(maxLen, `${fieldLabel} maksimal ${maxLen} karakter.`)
  );
}

/**
 * Preprocessor that normalizes string inputs in update payloads:
 * - undefined remains undefined (preserves omit in partial updates)
 * - null or empty string fails because the field is mandatory
 * - string is trimmed
 */
function cleanUpdateString(minLen, maxLen, fieldLabel, customRequiredMsg) {
  const reqMsg = customRequiredMsg || `${fieldLabel} wajib diisi.`;
  return z.preprocess(
    (val) => {
      if (val === undefined) return undefined;
      if (val === null) return '';
      if (typeof val === 'string') return val.trim();
      return val;
    },
    z
      .string({
        required_error: reqMsg,
        invalid_type_error: `${fieldLabel} harus berupa teks.`,
      })
      .min(1, reqMsg)
      .min(minLen, minLen > 1 ? `${fieldLabel} minimal ${minLen} karakter.` : reqMsg)
      .max(maxLen, `${fieldLabel} maksimal ${maxLen} karakter.`)
      .optional()
  );
}

/**
 * Preprocessor for required category:
 * - Trims input.
 * - Enforces membership in official CONTACT_CATEGORY_SET.
 */
const cleanRequiredCategory = z.preprocess(
  (val) => {
    if (val === undefined || val === null) return '';
    if (typeof val === 'string') return val.trim();
    return val;
  },
  z
    .string({
      required_error: 'Kategori kontak wajib dipilih.',
      invalid_type_error: 'Kategori kontak harus berupa teks.',
    })
    .min(1, 'Kategori kontak wajib dipilih.')
    .refine((val) => CONTACT_CATEGORY_SET.has(val), {
      message: 'Kategori kontak harus dipilih dari daftar kategori resmi.',
    })
);

/**
 * Preprocessor for category in update payload:
 * - optional if omitted
 * - if provided, must not be null/empty and must be in official set
 */
const cleanUpdateCategory = z.preprocess(
  (val) => {
    if (val === undefined) return undefined;
    if (val === null) return '';
    if (typeof val === 'string') return val.trim();
    return val;
  },
  z
    .string({
      required_error: 'Kategori kontak wajib dipilih.',
      invalid_type_error: 'Kategori kontak harus berupa teks.',
    })
    .min(1, 'Kategori kontak wajib dipilih.')
    .refine((val) => CONTACT_CATEGORY_SET.has(val), {
      message: 'Kategori kontak harus dipilih dari daftar kategori resmi.',
    })
    .optional()
);

/**
 * Preprocessor for required email:
 * - Trims and lowercases input.
 * - Validates standard email format and max length of 254 characters (RFC 5321).
 */
const cleanRequiredEmail = z.preprocess(
  (val) => {
    if (val === undefined || val === null) return '';
    if (typeof val === 'string') return val.trim().toLowerCase();
    return val;
  },
  z
    .string({
      required_error: 'Email kontak wajib diisi.',
      invalid_type_error: 'Email harus berupa teks.',
    })
    .min(1, 'Email kontak wajib diisi.')
    .email('Format email tidak valid.')
    .max(254, 'Email maksimal 254 karakter.')
);

/**
 * Preprocessor for email in update payload:
 * - optional if omitted
 * - if provided, must be valid email
 */
const cleanUpdateEmail = z.preprocess(
  (val) => {
    if (val === undefined) return undefined;
    if (val === null) return '';
    if (typeof val === 'string') return val.trim().toLowerCase();
    return val;
  },
  z
    .string({
      required_error: 'Email kontak wajib diisi.',
      invalid_type_error: 'Email harus berupa teks.',
    })
    .min(1, 'Email kontak wajib diisi.')
    .email('Format email tidak valid.')
    .max(254, 'Email maksimal 254 karakter.')
    .optional()
);

/**
 * Preprocessor for required ISO 3166-1 alpha-2 country codes:
 * - Trims and uppercases input.
 * - Enforces membership in official 249 ISO country codes.
 */
const cleanRequiredCountry = z.preprocess(
  (val) => {
    if (val === undefined || val === null) return '';
    if (typeof val === 'string') return val.trim().toUpperCase();
    return val;
  },
  z
    .string({
      required_error: 'Negara wajib dipilih.',
      invalid_type_error: 'Kode negara harus berupa teks.',
    })
    .min(1, 'Negara wajib dipilih.')
    .refine((val) => ISO_3166_1_ALPHA_2_SET.has(val), {
      message: 'Kode negara tidak valid (harus kode ISO 3166-1 alpha-2 terdaftar).',
    })
);

/**
 * Preprocessor for country in update payload:
 * - optional if omitted
 * - if provided, must be in official set
 */
const cleanUpdateCountry = z.preprocess(
  (val) => {
    if (val === undefined) return undefined;
    if (val === null) return '';
    if (typeof val === 'string') return val.trim().toUpperCase();
    return val;
  },
  z
    .string({
      required_error: 'Negara wajib dipilih.',
      invalid_type_error: 'Kode negara harus berupa teks.',
    })
    .min(1, 'Negara wajib dipilih.')
    .refine((val) => ISO_3166_1_ALPHA_2_SET.has(val), {
      message: 'Kode negara tidak valid (harus kode ISO 3166-1 alpha-2 terdaftar).',
    })
    .optional()
);

/**
 * Preprocessor for phone numbers:
 * - Trims input.
 * - Converts empty strings to null.
 * - Optional in both create and update.
 * - If provided, enforces ITU-T canonical E.164 format: '+[1-9]' followed by 1 to 14 digits (max 16 chars).
 */
const cleanPhone = z.preprocess(
  (val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return trimmed === '' ? null : trimmed;
    }
    return val;
  },
  z
    .string({ invalid_type_error: 'Nomor telepon harus berupa teks.' })
    .max(16, 'Nomor telepon maksimal 16 karakter.')
    .refine((val) => val === null || E164_PHONE_REGEX.test(val), {
      message: 'Format nomor telepon tidak valid (harus format E.164, contoh: +6281234567890).',
    })
    .nullable()
    .optional()
);

/**
 * Zod Schema for creating a new Contact Person.
 * All fields are required except phone:
 * - name: required, 2-150 chars.
 * - organization: required, max 150 chars.
 * - position: required, max 100 chars.
 * - category: required, official category.
 * - classification: required, max 30 chars.
 * - email: required, valid email, max 254 chars.
 * - country: required, ISO 3166-1 alpha-2.
 * - phone: optional, E.164 if provided.
 */
const createContactSchema = z.object({
  name: cleanRequiredString(2, 150, 'Nama kontak'),
  organization: cleanRequiredString(1, 150, 'Nama institusi/organisasi'),
  position: cleanRequiredString(1, 100, 'Jabatan'),
  category: cleanRequiredCategory,
  classification: cleanRequiredString(1, 30, 'Klasifikasi'),
  email: cleanRequiredEmail,
  country: cleanRequiredCountry,
  phone: cleanPhone,
});

/**
 * Zod Schema for updating an existing Contact Person.
 * - Each field is optional in the update payload.
 * - However, if specified, required fields cannot be null or empty string.
 */
const updateContactSchema = z.object({
  name: cleanUpdateString(2, 150, 'Nama kontak'),
  organization: cleanUpdateString(1, 150, 'Nama institusi/organisasi'),
  position: cleanUpdateString(1, 100, 'Jabatan'),
  category: cleanUpdateCategory,
  classification: cleanUpdateString(1, 30, 'Klasifikasi'),
  email: cleanUpdateEmail,
  country: cleanUpdateCountry,
  phone: cleanPhone,
});

/**
 * Maps Zod safeParse error issues to AppError validation details format.
 *
 * @param {Array<object>} issues
 * @returns {Array<{ field: string, message: string }>}
 */
function formatZodIssues(issues) {
  return issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
  }));
}

/**
 * Validates payload for creating a contact person.
 * Throws AppError(VALIDATION_ERROR, 400) if validation fails.
 *
 * @param {object} payload
 * @returns {object} Sanitized and validated data
 * @throws {AppError}
 */
function validateCreateContact(payload) {
  const parseResult = createContactSchema.safeParse(payload);
  if (!parseResult.success) {
    const details = formatZodIssues(parseResult.error.issues);
    throw new AppError('VALIDATION_ERROR', 400, 'Validasi pembuatan kontak gagal.', details);
  }
  return parseResult.data;
}

/**
 * Validates payload for updating a contact person.
 * Throws AppError(VALIDATION_ERROR, 400) if validation fails.
 *
 * @param {object} payload
 * @returns {object} Sanitized and validated data
 * @throws {AppError}
 */
function validateUpdateContact(payload) {
  const parseResult = updateContactSchema.safeParse(payload);
  if (!parseResult.success) {
    const details = formatZodIssues(parseResult.error.issues);
    throw new AppError('VALIDATION_ERROR', 400, 'Validasi pembaruan kontak gagal.', details);
  }
  return parseResult.data;
}

module.exports = {
  createContactSchema,
  updateContactSchema,
  validateCreateContact,
  validateUpdateContact,
  formatZodIssues,
  cleanRequiredString,
  cleanUpdateString,
  cleanRequiredCategory,
  cleanUpdateCategory,
  cleanRequiredEmail,
  cleanUpdateEmail,
  cleanRequiredCountry,
  cleanUpdateCountry,
  cleanPhone,
};
