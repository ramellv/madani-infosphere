'use strict';

/**
 * controllers/contact.controller.js
 * HTTP controllers for Contact Person directory and management endpoints (Module 8).
 *
 * Conforms to standard 4-layer architecture:
 * Controller -> Service -> Repository -> Database
 */

const contactService = require('../services/contact.service');

/**
 * GET /api/contact-persons
 * Retrieves paginated list of contact persons with optional search and category filter.
 * Accessible to all authenticated users (Admin & Staff).
 */
async function getContactPersons(req, res, next) {
  try {
    const search = req.query.search || req.query.q;
    const category = req.query.category;
    const page = req.query.page;
    const limit = req.query.limit;

    const result = await contactService.getAllContactPersons({
      search,
      category,
      page,
      limit,
    });

    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/contact-persons/reference-data
 * Retrieves category and country reference data for UI dropdowns.
 * Accessible to all authenticated users (Admin & Staff).
 */
async function getContactReferenceData(_req, res, next) {
  try {
    const referenceData = contactService.getReferenceData();
    res.status(200).json({
      data: referenceData,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/contact-persons/:id
 * Retrieves a single contact person by ID with creator details.
 * Accessible to all authenticated users (Admin & Staff).
 */
async function getContactPersonById(req, res, next) {
  try {
    const contact = await contactService.getContactPersonById(req.params.id);
    res.status(200).json({
      data: contact,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/contact-persons
 * Creates a new contact person.
 * Creator identity (user_id) is strictly derived from authenticated token.
 * Admin only.
 */
async function createContactPerson(req, res, next) {
  try {
    const created = await contactService.createContactPerson(
      req.user.user_id,
      req.body
    );
    res.status(201).json({
      data: created,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/contact-persons/:id
 * Updates an existing contact person.
 * Original creator identity is immutable.
 * Admin only.
 */
async function updateContactPerson(req, res, next) {
  try {
    const updated = await contactService.updateContactPerson(
      req.params.id,
      req.body
    );
    res.status(200).json({
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/contact-persons/:id
 * Deletes a contact person by ID.
 * Admin only.
 */
async function deleteContactPerson(req, res, next) {
  try {
    const result = await contactService.deleteContactPerson(req.params.id);
    res.status(200).json({
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getContactPersons,
  getContactReferenceData,
  getContactPersonById,
  createContactPerson,
  updateContactPerson,
  deleteContactPerson,
};
