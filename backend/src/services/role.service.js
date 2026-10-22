'use strict';

/**
 * services/role.service.js
 * Business logic and data retrieval for system roles (Module 5B).
 */

const roleRepository = require('../repositories/role.repository');
const { AppError } = require('../middleware/errorHandler');

/**
 * Retrieves all roles.
 *
 * @returns {Promise<Array<object>>}
 */
async function getAllRoles() {
  return await roleRepository.findAll();
}

/**
 * Retrieves a single role by ID.
 *
 * @param {number|string} roleId
 * @returns {Promise<object>}
 */
async function getRoleById(roleId) {
  const id = parseInt(roleId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('VALIDATION_ERROR', 400, 'ID peran tidak valid.');
  }

  const role = await roleRepository.findById(id);
  if (!role) {
    throw new AppError('NOT_FOUND', 404, 'Peran tidak ditemukan.');
  }

  return role;
}

module.exports = {
  getAllRoles,
  getRoleById,
};
