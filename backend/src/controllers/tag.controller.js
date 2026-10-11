'use strict';

/**
 * controllers/tag.controller.js
 * HTTP controllers for tags endpoint.
 */

const tagRepository = require('../repositories/tag.repository');

/**
 * GET /api/tags
 */
async function getTags(_req, res, next) {
  try {
    const tags = await tagRepository.findAll();

    res.status(200).json({
      data: tags,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getTags,
};
