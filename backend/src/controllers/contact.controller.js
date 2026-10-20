'use strict';

/**
 * controllers/contact.controller.js
 * HTTP controllers for contact persons directory (Module 4 / Read-Only).
 */

const contactRepository = require('../repositories/contact.repository');

const MAX_PAGINATION_LIMIT = 50;

/**
 * GET /api/contact-persons
 * Retrieves paginated list of contact persons with optional search.
 */
async function getContactPersons(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const rawLimit = parseInt(req.query.limit, 10) || 12;
    const limit = Math.min(Math.max(1, rawLimit), MAX_PAGINATION_LIMIT);
    const search = req.query.search || req.query.q ? String(req.query.search || req.query.q).trim() : undefined;

    const { items, totalItems } = await contactRepository.findAll({
      search,
      page,
      limit,
    });

    const totalPages = Math.ceil(totalItems / limit) || 1;

    res.status(200).json({
      data: {
        items,
        pagination: {
          page,
          limit,
          total_items: totalItems,
          total_pages: totalPages,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/contact-persons/:id
 * Retrieves a single contact person by ID.
 */
async function getContactPersonById(req, res, next) {
  try {
    const contactId = parseInt(req.params.id, 10);
    if (!Number.isInteger(contactId) || contactId <= 0) {
      return res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Kontak tidak ditemukan.',
        },
      });
    }

    const contact = await contactRepository.findById(contactId);
    if (!contact) {
      return res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Kontak tidak ditemukan.',
        },
      });
    }

    res.status(200).json({
      data: contact,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getContactPersons,
  getContactPersonById,
};
