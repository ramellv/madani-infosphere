'use strict';

/**
 * routes/health.routes.js
 * Health check endpoints (Module 0).
 *
 *   GET /api/health    — lightweight liveness probe; does not touch the DB
 *   GET /api/health-db — readiness probe; verifies a live DB connection
 */

const { Router } = require('express');
const pool = require('../db/pool');

const router = Router();

// GET /api/health
router.get('/health', (_req, res) => {
  res.json({ data: { status: 'ok' } });
});

// GET /api/health-db
router.get('/health-db', async (_req, res, next) => {
  try {
    const [rows] = await pool.query('SELECT 1 AS connected');
    res.json({
      data: {
        status: 'ok',
        database: 'connected',
        result: rows[0],
      },
    });
  } catch (err) {
    // Pass to errorHandler so the response uses the standard error envelope
    next(err);
  }
});

module.exports = router;
