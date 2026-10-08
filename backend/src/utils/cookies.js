'use strict';

/**
 * utils/cookies.js
 * Cookie parsing and Set-Cookie / clear-cookie helpers.
 *
 * Requirements:
 * - access_token: HttpOnly, Path=/, Max-Age=15m
 * - refresh_token: HttpOnly, Path=/api/auth, Max-Age=7d
 * - Consistent secure and sameSite flags for setting and clearing cookies
 */

const env = require('../config/env');

const ACCESS_TOKEN_MAX_AGE_MS = 15 * 60 * 1000; // 15 minutes
const REFRESH_TOKEN_MAX_AGE_MS = env.refreshTokenTtlDays * 24 * 60 * 60 * 1000; // 7 days

/**
 * Lightweight parser for the HTTP Cookie header without external dependencies.
 *
 * @param {string} [header]
 * @returns {Record<string, string>}
 */
function parseCookieHeader(header) {
  if (!header || typeof header !== 'string') return {};
  const cookies = {};
  const pairs = header.split(';');
  for (let i = 0; i < pairs.length; i++) {
    const pair = pairs[i].trim();
    if (!pair) continue;
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const key = pair.slice(0, eqIdx).trim();
    const val = pair.slice(eqIdx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

/**
 * Sets access_token and refresh_token cookies.
 *
 * @param {import('express').Response} res
 * @param {object} tokens
 * @param {string} [tokens.accessToken]
 * @param {string} [tokens.refreshToken]
 */
function setAuthCookies(res, { accessToken, refreshToken }) {
  const baseOptions = {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    ...(env.cookie.domain ? { domain: env.cookie.domain } : {}),
  };

  if (accessToken) {
    res.cookie('access_token', accessToken, {
      ...baseOptions,
      path: '/',
      maxAge: ACCESS_TOKEN_MAX_AGE_MS,
    });
  }

  if (refreshToken) {
    res.cookie('refresh_token', refreshToken, {
      ...baseOptions,
      path: '/api/auth',
      maxAge: REFRESH_TOKEN_MAX_AGE_MS,
    });
  }
}

/**
 * Sets access_token cookie only (used when refreshing session).
 *
 * @param {import('express').Response} res
 * @param {string} accessToken
 */
function setAccessTokenCookie(res, accessToken) {
  res.cookie('access_token', accessToken, {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    path: '/',
    maxAge: ACCESS_TOKEN_MAX_AGE_MS,
    ...(env.cookie.domain ? { domain: env.cookie.domain } : {}),
  });
}

/**
 * Clears authentication cookies using compatible path, secure, and sameSite options.
 * Explicitly sets Max-Age=0 and epoch expiration for maximum browser compatibility.
 *
 * @param {import('express').Response} res
 */
function clearAuthCookies(res) {
  const baseOptions = {
    httpOnly: true,
    secure: env.cookie.secure,
    sameSite: env.cookie.sameSite,
    ...(env.cookie.domain ? { domain: env.cookie.domain } : {}),
  };

  res.cookie('access_token', '', {
    ...baseOptions,
    path: '/',
    maxAge: 0,
    expires: new Date(0),
  });

  res.cookie('refresh_token', '', {
    ...baseOptions,
    path: '/api/auth',
    maxAge: 0,
    expires: new Date(0),
  });
}

module.exports = {
  parseCookieHeader,
  setAuthCookies,
  setAccessTokenCookie,
  clearAuthCookies,
};
