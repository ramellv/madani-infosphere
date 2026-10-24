'use strict';

/**
 * repositories/contact.repository.js
 * Parameterized database queries for contact_persons table (Module 8).
 */

const pool = require('../db/pool');

/**
 * Maps raw joined database row to clean contact person DTO.
 * Preserves all existing fields for backward compatibility with Knowledge Center,
 * and adds V2 fields (category, classification, country, user_id, creator).
 *
 * @param {object|null} row
 * @returns {object|null}
 */
function toContactPersonObject(row) {
  if (!row) return null;

  return {
    contact_id: row.contact_id,
    user_id: row.user_id,
    name: row.name,
    organization: row.organization || null,
    position: row.position || null,
    category: row.category || null,
    classification: row.classification || null,
    email: row.email || null,
    country: row.country || null,
    phone: row.phone || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    creator: row.user_id
      ? {
          user_id: row.user_id,
          full_name: row.creator_name || null,
        }
      : null,
  };
}

/**
 * Finds contact persons with search, category filtering, and pagination.
 *
 * @param {object} [params]
 * @param {string} [params.search]
 * @param {string} [params.category]
 * @param {number} [params.page=1]
 * @param {number} [params.limit=12]
 * @returns {Promise<{ items: Array<object>, totalItems: number }>}
 */
async function findAll({ search, category, page = 1, limit = 12 } = {}) {
  const conditions = [];
  const params = [];

  if (search && String(search).trim() !== '') {
    const term = `%${String(search).trim()}%`;
    conditions.push('(cp.name LIKE ? OR cp.organization LIKE ? OR cp.position LIKE ? OR cp.email LIKE ?)');
    params.push(term, term, term, term);
  }

  if (category && String(category).trim() !== '') {
    conditions.push('cp.category = ?');
    params.push(String(category).trim());
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // 1. Count query
  const countQuery = `
    SELECT COUNT(*) AS total
    FROM contact_persons cp
    ${whereClause}
  `;
  const [countResult] = await pool.query(countQuery, params);
  const totalItems = Number(countResult[0]?.total || 0);

  if (totalItems === 0) {
    return { items: [], totalItems: 0 };
  }

  // 2. Data query with LEFT JOIN on users for creator details
  const offset = (page - 1) * limit;
  const dataQuery = `
    SELECT
      cp.contact_id,
      cp.user_id,
      cp.name,
      cp.organization,
      cp.position,
      cp.category,
      cp.classification,
      cp.email,
      cp.country,
      cp.phone,
      cp.created_at,
      cp.updated_at,
      u.full_name AS creator_name
    FROM contact_persons cp
    LEFT JOIN users u ON cp.user_id = u.user_id
    ${whereClause}
    ORDER BY cp.name ASC, cp.contact_id ASC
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
 * Finds a single contact person by ID with creator details.
 *
 * @param {number} contactId
 * @returns {Promise<object|null>}
 */
async function findById(contactId) {
  const query = `
    SELECT
      cp.contact_id,
      cp.user_id,
      cp.name,
      cp.organization,
      cp.position,
      cp.category,
      cp.classification,
      cp.email,
      cp.country,
      cp.phone,
      cp.created_at,
      cp.updated_at,
      u.full_name AS creator_name
    FROM contact_persons cp
    LEFT JOIN users u ON cp.user_id = u.user_id
    WHERE cp.contact_id = ?
    LIMIT 1
  `;
  const [rows] = await pool.query(query, [contactId]);
  return toContactPersonObject(rows[0]) || null;
}

/**
 * Inserts a new contact person into database and returns the created record.
 *
 * @param {object} contactData
 * @param {number} contactData.user_id
 * @param {string} contactData.name
 * @param {string|null} [contactData.organization]
 * @param {string|null} [contactData.position]
 * @param {string|null} [contactData.category]
 * @param {string|null} [contactData.classification]
 * @param {string|null} [contactData.email]
 * @param {string|null} [contactData.country]
 * @param {string|null} [contactData.phone]
 * @returns {Promise<object>} Created contact person DTO
 */
async function create({
  user_id,
  name,
  organization = null,
  position = null,
  category = null,
  classification = null,
  email = null,
  country = null,
  phone = null,
}) {
  const insertQuery = `
    INSERT INTO contact_persons (
      user_id,
      name,
      organization,
      position,
      category,
      classification,
      email,
      country,
      phone
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `;

  const params = [
    user_id,
    name,
    organization,
    position,
    category,
    classification,
    email,
    country,
    phone,
  ];

  const [result] = await pool.query(insertQuery, params);
  const createdId = result.insertId;

  return await findById(createdId);
}

/**
 * Updates an existing contact person with only the specified fields.
 * Preserves user_id (original creator is immutable).
 *
 * @param {number} contactId
 * @param {object} [updateData]
 * @returns {Promise<object|null>} Updated contact person DTO
 */
async function update(contactId, updateData = {}) {
  const allowedFields = [
    'name',
    'organization',
    'position',
    'category',
    'classification',
    'email',
    'country',
    'phone',
  ];

  const setClauses = [];
  const params = [];

  for (const field of allowedFields) {
    if (updateData[field] !== undefined) {
      setClauses.push(`${field} = ?`);
      params.push(updateData[field]);
    }
  }

  // If no fields to update, just return the current record
  if (setClauses.length === 0) {
    return await findById(contactId);
  }

  params.push(contactId);

  const updateQuery = `
    UPDATE contact_persons
    SET ${setClauses.join(', ')}
    WHERE contact_id = ?
  `;

  await pool.query(updateQuery, params);

  return await findById(contactId);
}

/**
 * Deletes a contact person by ID.
 *
 * @param {number} contactId
 * @returns {Promise<boolean>} True if a row was deleted, false otherwise
 */
async function deleteById(contactId) {
  const query = 'DELETE FROM contact_persons WHERE contact_id = ?';
  const [result] = await pool.query(query, [contactId]);
  return result.affectedRows > 0;
}

module.exports = {
  toContactPersonObject,
  findAll,
  findById,
  create,
  update,
  deleteById,
};
