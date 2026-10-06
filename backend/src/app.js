'use strict';

/**
 * app.js
 * Express application configuration and middleware pipeline.
 * Separated from server startup (server.js) for testability.
 */

const express = require('express');
const cors = require('cors');
const env = require('./config/env');
const healthRoutes = require('./routes/health.routes');
const notFound = require('./middleware/notFound');
const { errorHandler } = require('./middleware/errorHandler');

const app = express();

// Global middleware
app.use(
  cors({
    origin: env.corsOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));

// Mount routes
app.use('/api', healthRoutes);

// 404 handler for unknown routes (AC-0.4)
app.use(notFound);

// Global error handler (AC-0.5)
app.use(errorHandler);

module.exports = app;
