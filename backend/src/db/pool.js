'use strict';

/**
 * db/pool.js
 * mysql2/promise connection pool.
 * - charset: utf8mb4
 * - timezone: 'Z' (UTC) for mysql2 date parsing
 * - On each new connection, runs SET time_zone = '+00:00' so that
 *   MySQL NOW() / UTC_TIMESTAMP() is always UTC (AC-0.6)
 */

const mysql = require('mysql2/promise');
const env = require('../config/env');

const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.name,
  charset: 'utf8mb4',
  timezone: 'Z',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// Ensure every connection uses UTC so that DATETIME comparisons are correct
pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+00:00'", (err) => {
    if (err) {
      console.error('[db] Gagal mengatur time_zone sesi:', err.message);
    }
  });
});

module.exports = pool;
