'use strict';

const cors = require('cors');
const express = require('express');

const config = require('./config');
const routes = require('./routes');
const { notFound, errorHandler } = require('./middleware/errorHandler');
const { requestLogger } = require('./middleware/requestLogger');
const { securityHeaders, rateLimit } = require('./middleware/security');

function createApp() {
  const app = express();

  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');

  app.use(
    cors({
      origin: config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((o) => o.trim()),
    })
  );
  app.use(securityHeaders());
  app.use(express.json({ limit: '256kb' }));
  app.use(express.urlencoded({ extended: false }));

  app.use(requestLogger({ enabled: config.env !== 'test' }));

  app.get('/', (req, res) => {
    res.json({
      service: 'FindYourCollege API',
      version: '1.0.0',
      docs: 'See postman/FindYourCollege.postman_collection.json',
      health: '/api/health',
    });
  });

  // Login and sign-up are the endpoints worth guessing against: 20 attempts per
  // 15 minutes per IP. Skipped under test so the suites can register freely.
  if (config.env !== 'test') {
    app.use('/api/auth/login', rateLimit({ windowMs: 15 * 60 * 1000, max: 20 }));
    app.use('/api/auth/register', rateLimit({ windowMs: 60 * 60 * 1000, max: 10 }));
  }

  app.use('/api', routes);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
