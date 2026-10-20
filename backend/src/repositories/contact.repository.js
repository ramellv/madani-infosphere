'use strict';

/**
 * repositories/contact.repository.js
 * Parameterized database queries for contact_persons table (Module 4).
 */

const pool = require('../db/pool');

/**
 * Maps raw joined database row to clean contact person object.
 *
 * @param {object} row
 * @returns {object|null}
 */
function toContactPersonObject(row) {
  if (!row) return null;

  return {
    contact_id: row.contact_id,
    name: row.name,
    organization: row.organization || null,
    position: row.position || null,
    email: row.email || null,
    phone: row.phone || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Finds contact persons with search and pagination.
 *
 * @param {object} params
 * @param {string} [params.search]
 * @param {number} [params.page=1]
 * @param {number} [params.limit=12]
 * @returns {Promise<{ items: Array<object>, totalItems: number }>}
 */
async function findAll({ search, page = 1, limit = 12 }) {
  const conditions = [];
  const params = [];

  if (search && String(search).trim() !== '') {
    const term = `%${String(search).trim()}%`;
    conditions.push('(name LIKE ? OR organization LIKE ? OR position LIKE ? OR email LIKE ?)');
    params.push(term, term, term, term);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // 1. Count query
  const countQuery = `
    SELECT COUNT(*) AS total
    FROM contact_persons
    ${whereClause}
  `;
  const [countResult] = await pool.query(countQuery, params);
  const totalItems = Number(countResult[0]?.total || 0);

  if (totalItems === 0) {
    return { items: [], totalItems: 0 };
  }

  // 2. Data query
  const offset = (page - 1) * limit;
  const dataQuery = `
    SELECT
      contact_id,
      name,
      organization,
      position,
      email,
      phone,
      created_at,
      updated_at
    FROM contact_persons
    ${whereClause}
    ORDER BY name ASC, contact_id ASC
    LIMIT ? OFFSET ?
  `;

  const queryParams = [...params, Number(limit), Number(offset)];
  const [rows] = await pool.query(dataQuery, queryParams);

  return {
    items: rows.map(toContactPersonObject),
    totalItems,
  };
}

/**
 * Finds a single contact person by ID.
 *
 * @param {number} contactId
 * @returns {Promise<object|null>}
 */
async function findById(contactId) {
  const query = `
    SELECT
      contact_id,
      name,
      organization,
      position,
      email,
      phone,
      created_at,
      updated_at
    FROM contact_persons
    WHERE contact_id = ?
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [contactId]);
  return toContactPersonObject(rows[0]) || null;
}

module.exports = {
  findAll,
  findById,
};
