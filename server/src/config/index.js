'use strict';

// dotenv is only needed for local .env files. Hosted platforms (Render,
// Railway, Docker) inject real environment variables, so a missing dotenv must
// not stop the server - or the unit tests - from booting.
try {
  // eslint-disable-next-line global-require
  require('dotenv').config();
} catch {
  /* running without dotenv installed */
}

const path = require('path');

const repoRoot = path.resolve(__dirname, '..', '..', '..');

/**
 * Rewrite `localhost` to `127.0.0.1`.
 *
 * Node 18+ resolves `localhost` to the IPv6 address `::1` first, but Flask's
 * development server (and most simple Python servers) bind IPv4 only. The
 * result is a `fetch failed` / ECONNREFUSED against a service that is running
 * perfectly well - a genuinely confusing failure, so it is worth removing the
 * trap rather than documenting it. Real hostnames are left untouched.
 */
function normalizeLocalhost(url) {
  return url.replace('//localhost:', '//127.0.0.1:');
}

function resolveFromRepo(value, fallback) {
  const target = value || fallback;
  return path.isAbsolute(target) ? target : path.resolve(repoRoot, target.replace(/^\.\.\//, ''));
}

const config = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),

  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/findyourcollege',

  jwtSecret: process.env.JWT_SECRET || 'development-only-insecure-secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  mlServiceUrl: normalizeLocalhost(
    (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
  ),
  mlTimeoutMs: Number(process.env.ML_TIMEOUT_MS || 8000),

  datasetPath: resolveFromRepo(process.env.DATASET_PATH, 'data/colleges.sample.json'),
  eventsPath: resolveFromRepo(process.env.EVENTS_PATH, 'data/counseling_events.json'),

  corsOrigin: process.env.CORS_ORIGIN || '*',
};

if (config.env === 'production' && config.jwtSecret === 'development-only-insecure-secret') {
  // Failing loudly beats silently signing tokens anyone can forge.
  throw new Error('JWT_SECRET must be set in production');
}

module.exports = config;
