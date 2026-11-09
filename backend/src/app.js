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
const authRoutes = require('./routes/auth.routes');
const accountRoutes = require('./routes/account.routes');
const sectionRoutes = require('./routes/section.routes');
const categoryRoutes = require('./routes/category.routes');
const tagRoutes = require('./routes/tag.routes');
const documentRoutes = require('./routes/document.routes');
const contactRoutes = require('./routes/contact.routes');
const dashboardRoutes = require('./routes/dashboard.routes');
const divisionRoutes = require('./routes/division.routes');
const roleRoutes = require('./routes/role.routes');
const userRoutes = require('./routes/user.routes');
const weeklyMeetingRoutes = require('./routes/weekly-meeting.routes');
const activityLogRoutes = require('./routes/activity-log.routes');
const cookieParser = require('./middleware/cookieParser');
const notFound = require('./middleware/notFound');
const { errorHandler } = require('./middleware/errorHandler');

const app = express();
app.set('trust proxy', 1);

// Global middleware
const rawOrigins = env.corsOrigin
  ? env.corsOrigin.split(',').map((o) => o.trim()).filter(Boolean)
  : ['http://localhost:3000'];
const allowedOrigins = [...rawOrigins];
if (process.env.NODE_ENV !== 'production' && !allowedOrigins.includes('http://127.0.0.1:3000')) {
  allowedOrigins.push('http://127.0.0.1:3000');
}

app.use(
  cors({
    origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser);

// Mount routes
app.use('/api', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/sections', sectionRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/tags', tagRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/contact-persons', contactRoutes);
app.use('/api/divisions', divisionRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/users', userRoutes);
app.use('/api/weekly-meetings', weeklyMeetingRoutes);
app.use('/api/activity-logs', activityLogRoutes);


// 404 handler for unknown routes (AC-0.4)
app.use(notFound);

// Global error handler (AC-0.5)
app.use(errorHandler);

module.exports = app;
