'use strict';

/**
 * controllers/section.controller.js
 * HTTP controllers for sections endpoint.
 */

const sectionRepository = require('../repositories/section.repository');

/**
 * GET /api/sections
 * Query param: module (optional, e.g. 'program')
 */
async function getSections(req, res, next) {
  try {
    const { module: moduleName } = req.query;
    const sections = await sectionRepository.findByModule(moduleName);

    res.status(200).json({
      data: sections,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getSections,
};
