'use strict';

/**
 * controllers/role.controller.js
 * HTTP controllers for roles endpoint (Module 5B).
 */

const roleService = require('../services/role.service');

/**
 * GET /api/roles
 * Accessible to Admin only.
 */
async function getRoles(_req, res, next) {
  try {
    const roles = await roleService.getAllRoles();
    res.status(200).json({
      data: roles,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/roles/:id
 * Accessible to Admin only.
 */
async function getRoleById(req, res, next) {
  try {
    const role = await roleService.getRoleById(req.params.id);
    res.status(200).json({
      data: role,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getRoles,
  getRoleById,
};
