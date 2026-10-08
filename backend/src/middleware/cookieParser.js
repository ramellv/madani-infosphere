'use strict';

/**
 * middleware/cookieParser.js
 * Lightweight middleware to populate req.cookies from HTTP Cookie header.
 */

const { parseCookieHeader } = require('../utils/cookies');

function cookieParser(req, _res, next) {
  if (!req.cookies) {
    req.cookies = parseCookieHeader(req.headers.cookie);
  }
  next();
}

module.exports = cookieParser;
