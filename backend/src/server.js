'use strict';

/**
 * server.js
 * Application entry point.
 * Initializes environment validation and starts the HTTP server.
 */

const env = require('./config/env');
const app = require('./app');

const server = app.listen(env.port, env.host, () => {
  console.log(`[server] Madani Infosphere Backend berjalan pada http://${env.host}:${env.port} (${env.nodeEnv})`);
  console.log(`[server] Health check: http://${env.host}:${env.port}/api/health`);
});

// Handle graceful shutdown
const handleShutdown = (signal) => {
  console.log(`[server] Menerima sinyal ${signal}, menutup server...`);
  server.close(() => {
    console.log('[server] Server berhasil ditutup.');
    process.exit(0);
  });
};

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

module.exports = server;
