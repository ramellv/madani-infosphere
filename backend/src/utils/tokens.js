'use strict';

/**
 * utils/tokens.js
 * JWT access token generation/verification and refresh token hashing.
 *
 * Requirements:
 * - JWT HS256 with JWT_ACCESS_SECRET
 * - Claims: sub (user_id), rid (role_id), iss, iat, exp
 * - Refresh token: crypto.randomBytes(48).toString('base64url')
 * - Stored hash: SHA-256 hex (64 chars)
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

/**
 * Signs a new access token (JWT HS256).
 *
 * @param {object} params
 * @param {number} params.userId
 * @param {number} params.roleId
 * @returns {string}
 */
function signAccessToken({ userId, roleId }) {
  return jwt.sign(
    {
      sub: userId,
      rid: roleId,
    },
    env.jwt.accessSecret,
    {
      algorithm: 'HS256',
      expiresIn: env.jwt.accessExpiresIn,
      issuer: env.jwt.issuer,
    }
  );
}

/**
 * Verifies an access token.
 * Enforces HS256 algorithm, signature, expiration, and configured issuer.
 *
 * @param {string} token
 * @returns {object} Decoded payload
 */
function verifyAccessToken(token) {
  return jwt.verify(token, env.jwt.accessSecret, {
    algorithms: ['HS256'],
    issuer: env.jwt.issuer,
  });
}

/**
 * Generates a raw refresh token using exactly crypto.randomBytes(48).toString('base64url').
 *
 * @returns {string}
 */
function generateRefreshToken() {
  return crypto.randomBytes(48).toString('base64url');
}

/**
 * Hashes a token using SHA-256 hex encoding.
 *
 * @param {string} rawToken
 * @returns {string} 64-char hex string
 */
function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

module.exports = {
  signAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashToken,
};
