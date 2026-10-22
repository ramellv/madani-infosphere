'use strict';

/**
 * services/division.service.js
 * Business logic and data retrieval for divisions (Module 5B).
 */

const divisionRepository = require('../repositories/division.repository');
const { AppError } = require('../middleware/errorHandler');

/**
 * Retrieves all divisions.
 *
 * @returns {Promise<Array<object>>}
 */
async function getAllDivisions() {
  return await divisionRepository.findAll();
}

/**
 * Retrieves a single division by ID.
 *
 * @param {number|string} divisionId
 * @returns {Promise<object>}
 */
async function getDivisionById(divisionId) {
  const id = parseInt(divisionId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID divisi tidak valid.');
  }

  const division = await divisionRepository.findById(id);
  if (!division) {
    throw new AppError('NOT_FOUND', 404, 'Divisi tidak ditemukan.');
  }

  return division;
}

module.exports = {
  getAllDivisions,
  getDivisionById,
};
