'use strict';

/**
 * constants/contacts.js
 * Official constants, categories, ISO 3166-1 alpha-2 country codes,
 * and canonical regex patterns for Contact Person module (Module 8).
 */

/**
 * 9 Official Contact Person Categories approved for Madani Infosphere.
 */
const CONTACT_CATEGORIES = Object.freeze([
  'CSO',
  'Media',
  'Pemerintah Daerah',
  'Pemerintah Pusat',
  'Donor',
  'Pemerintah Asing',
  'Akademisi',
  'Private Sector',
  'Sobat Madani',
]);

/**
 * Fast lookup Set for contact categories.
 */
const CONTACT_CATEGORY_SET = Object.freeze(new Set(CONTACT_CATEGORIES));

/**
 * Verified ISO 3166-1 alpha-2 officially assigned two-letter country codes (249 countries).
 * Sourced from the official ISO 3166-1 standard published by ISO.
 */
const ISO_3166_1_ALPHA_2_CODES = Object.freeze([
  'AD', 'AE', 'AF', 'AG', 'AI', 'AL', 'AM', 'AO', 'AQ', 'AR', 'AS', 'AT', 'AU', 'AW', 'AX', 'AZ',
  'BA', 'BB', 'BD', 'BE', 'BF', 'BG', 'BH', 'BI', 'BJ', 'BL', 'BM', 'BN', 'BO', 'BQ', 'BR', 'BS', 'BT', 'BV', 'BW', 'BY', 'BZ',
  'CA', 'CC', 'CD', 'CF', 'CG', 'CH', 'CI', 'CK', 'CL', 'CM', 'CN', 'CO', 'CR', 'CU', 'CV', 'CW', 'CX', 'CY', 'CZ',
  'DE', 'DJ', 'DK', 'DM', 'DO', 'DZ',
  'EC', 'EE', 'EG', 'EH', 'ER', 'ES', 'ET',
  'FI', 'FJ', 'FK', 'FM', 'FO', 'FR',
  'GA', 'GB', 'GD', 'GE', 'GF', 'GG', 'GH', 'GI', 'GL', 'GM', 'GN', 'GP', 'GQ', 'GR', 'GS', 'GT', 'GU', 'GW', 'GY',
  'HK', 'HM', 'HN', 'HR', 'HT', 'HU',
  'ID', 'IE', 'IL', 'IM', 'IN', 'IO', 'IQ', 'IR', 'IS', 'IT',
  'JE', 'JM', 'JO', 'JP',
  'KE', 'KG', 'KH', 'KI', 'KM', 'KN', 'KP', 'KR', 'KW', 'KY', 'KZ',
  'LA', 'LB', 'LC', 'LI', 'LK', 'LR', 'LS', 'LT', 'LU', 'LV', 'LY',
  'MA', 'MC', 'MD', 'ME', 'MF', 'MG', 'MH', 'MK', 'ML', 'MM', 'MN', 'MO', 'MP', 'MQ', 'MR', 'MS', 'MT', 'MU', 'MV', 'MW', 'MX', 'MY', 'MZ',
  'NA', 'NC', 'NE', 'NF', 'NG', 'NI', 'NL', 'NO', 'NP', 'NR', 'NU', 'NZ',
  'OM',
  'PA', 'PE', 'PF', 'PG', 'PH', 'PK', 'PL', 'PM', 'PN', 'PR', 'PS', 'PT', 'PW', 'PY',
  'QA',
  'RE', 'RO', 'RS', 'RU', 'RW',
  'SA', 'SB', 'SC', 'SD', 'SE', 'SG', 'SH', 'SI', 'SJ', 'SK', 'SL', 'SM', 'SN', 'SO', 'SR', 'SS', 'ST', 'SV', 'SX', 'SY', 'SZ',
  'TC', 'TD', 'TF', 'TG', 'TH', 'TJ', 'TK', 'TL', 'TM', 'TN', 'TO', 'TR', 'TT', 'TV', 'TW', 'TZ',
  'UA', 'UG', 'UM', 'US', 'UY', 'UZ',
  'VA', 'VC', 'VE', 'VG', 'VI', 'VN', 'VU',
  'WF', 'WS',
  'YE', 'YT',
  'ZA', 'ZM', 'ZW',
]);

/**
 * Fast lookup Set for ISO 3166-1 alpha-2 country codes.
 */
const ISO_3166_1_ALPHA_2_SET = Object.freeze(new Set(ISO_3166_1_ALPHA_2_CODES));

/**
 * Canonical E.164 phone regex:
 * Starts with '+', followed by 1 to 15 digits, first digit is 1-9 (ITU-T E.164 recommendation).
 * Maximum length is 16 characters (including '+').
 */
const E164_PHONE_REGEX = /^\+[1-9]\d{1,14}$/;

/**
 * Cached list of countries with Indonesian names for dropdown consumption,
 * sorted alphabetically by name. Uses Node.js built-in Intl.DisplayNames.
 */
let cachedCountriesList = null;

function getCountriesList() {
  if (!cachedCountriesList) {
    const regionNames = new Intl.DisplayNames(['id'], { type: 'region' });
    cachedCountriesList = Object.freeze(
      ISO_3166_1_ALPHA_2_CODES.map((code) => ({
        code,
        name: regionNames.of(code) || code,
      })).sort((a, b) => a.name.localeCompare(b.name, 'id'))
    );
  }
  return cachedCountriesList;
}

/**
 * Validates if given category string is in the official categories list.
 *
 * @param {string} category
 * @returns {boolean}
 */
function isValidCategory(category) {
  if (typeof category !== 'string') return false;
  return CONTACT_CATEGORY_SET.has(category.trim());
}

/**
 * Validates if given code is a registered ISO 3166-1 alpha-2 country code.
 *
 * @param {string} code
 * @returns {boolean}
 */
function isValidCountryCode(code) {
  if (typeof code !== 'string') return false;
  return ISO_3166_1_ALPHA_2_SET.has(code.trim().toUpperCase());
}

/**
 * Validates if given phone string adheres to canonical E.164 format.
 *
 * @param {string} phone
 * @returns {boolean}
 */
function isValidE164Phone(phone) {
  if (typeof phone !== 'string') return false;
  return E164_PHONE_REGEX.test(phone.trim());
}

module.exports = {
  CONTACT_CATEGORIES,
  CONTACT_CATEGORY_SET,
  ISO_3166_1_ALPHA_2_CODES,
  ISO_3166_1_ALPHA_2_SET,
  E164_PHONE_REGEX,
  getCountriesList,
  isValidCategory,
  isValidCountryCode,
  isValidE164Phone,
};
