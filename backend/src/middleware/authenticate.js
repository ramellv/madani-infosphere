'use strict';

/**
 * middleware/authenticate.js
 * Verifies JWT access token from cookie or Authorization Bearer header.
 * Attaches decoded identity { user_id, role_id } to req.user.
 */

const { verifyAccessToken } = require('../utils/tokens');
const { AppError } = require('./errorHandler');

function authenticate(req, _res, next) {
  let token;

  // 1. Prioritize access_token cookie
  if (req.cookies && req.cookies.access_token) {
    token = req.cookies.access_token;
  } else if (req.headers.authorization && typeof req.headers.authorization === 'string') {
    // 2. Fallback to Authorization: Bearer <token>
    const match = req.headers.authorization.match(/^Bearer\s+(.+)$/i);
    if (match) {
      token = match[1].trim();
    }
  }

  if (!token) {
    return next(new AppError('UNAUTHENTICATED', 401, 'Autentikasi diperlukan.'));
  }

  try {
    const decoded = verifyAccessToken(token);

    const userId = Number(decoded.sub);
    const roleId = Number(decoded.rid);

    if (!Number.isInteger(userId) || !Number.isInteger(roleId)) {
      return next(
        new AppError('UNAUTHENTICATED', 401, 'Token autentikasi tidak valid.')
      );
    }

    req.user = {
      user_id: userId,
      role_id: roleId,
    };

    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError('TOKEN_EXPIRED', 401, 'Sesi akses telah kedaluwarsa.'));
    }
    return next(new AppError('UNAUTHENTICATED', 401, 'Token autentikasi tidak valid.'));
  }
}

module.exports = authenticate;
