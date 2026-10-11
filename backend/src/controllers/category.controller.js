'use strict';

/**
 * controllers/category.controller.js
 * HTTP controllers for categories endpoint.
 */

const categoryRepository = require('../repositories/category.repository');

/**
 * GET /api/categories
 */
async function getCategories(_req, res, next) {
  try {
    const categories = await categoryRepository.findAll();

    res.status(200).json({
      data: categories,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getCategories,
};
