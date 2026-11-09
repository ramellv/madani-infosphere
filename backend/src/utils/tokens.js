'use strict';

/**
 * utils/tokens.js
 * JWT access token generation/verification and refresh token hashing.
 *
 * Requirements:
 * - JWT HS256 with JWT_ACCESS_SECRET
 * - Claims: sub (user_id), rid (role_id), sid (session_id, when bound to a server session), iss, iat, exp
 * - Refresh token: crypto.randomBytes(48).toString('base64url')
 * - Stored hash: SHA-256 hex (64 chars)
 */

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

/**
 * Signs a new access token (JWT HS256).
 * Includes `sid` (server session_id) whenever provided so authenticated requests
 * can validate live server session state, revocation, and 30-minute idle timeout.
 *
 * @param {object} params
 * @param {number} params.userId
 * @param {number} params.roleId
 * @param {number} [params.sessionId]
 * @returns {string}
 */
function signAccessToken({ userId, roleId, sessionId }) {
  const payload = {
    sub: userId,
    rid: roleId,
  };

  if (sessionId !== undefined && sessionId !== null) {
    payload.sid = sessionId;
  }

  return jwt.sign(payload, env.jwt.accessSecret, {
    algorithm: 'HS256',
    expiresIn: env.jwt.accessExpiresIn,
    issuer: env.jwt.issuer,
  });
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
 * Verifies access token signature and issuer while ignoring expiration.
 * Strictly used during logout so an expired but authentically signed access token
 * can still clean up its bound server session row if refresh_token cookie is absent.
 *
 * @param {string} token
 * @returns {object|null} Decoded payload or null if signature/issuer is invalid
 */
function verifyAccessTokenForLogout(token) {
  try {
    return jwt.verify(token, env.jwt.accessSecret, {
      algorithms: ['HS256'],
      issuer: env.jwt.issuer,
      ignoreExpiration: true,
    });
  } catch {
    return null;
  }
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
  verifyAccessTokenForLogout,
  generateRefreshToken,
  hashToken,
};
