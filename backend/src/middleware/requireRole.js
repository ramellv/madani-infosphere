'use strict';

/**
 * middleware/requireRole.js
 * Role-based authorization middleware.
 * Must be mounted after authenticate middleware.
 *
 * Checks req.user.role_id against allowedRoleIds.
 * Does NOT check division_id or editable role_name.
 */

const { AppError } = require('./errorHandler');

function requireRole(...allowedRoleIds) {
  return (req, _res, next) => {
    if (!req.user || !Number.isInteger(req.user.role_id)) {
      return next(new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.'));
    }

    if (!allowedRoleIds.includes(req.user.role_id)) {
      return next(new AppError('FORBIDDEN', 403, 'Anda tidak memiliki akses ke fitur ini.'));
    }

    next();
  };
}

module.exports = requireRole;
