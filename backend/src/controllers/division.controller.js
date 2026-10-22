'use strict';

/**
 * controllers/division.controller.js
 * HTTP controllers for divisions endpoint (Module 5B).
 */

const divisionService = require('../services/division.service');

/**
 * GET /api/divisions
 * Accessible to Admin only.
 */
async function getDivisions(_req, res, next) {
  try {
    const divisions = await divisionService.getAllDivisions();
    res.status(200).json({
      data: divisions,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/divisions/:id
 * Accessible to Admin only.
 */
async function getDivisionById(req, res, next) {
  try {
    const division = await divisionService.getDivisionById(req.params.id);
    res.status(200).json({
      data: division,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDivisions,
  getDivisionById,
};
