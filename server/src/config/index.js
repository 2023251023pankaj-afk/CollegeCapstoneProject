'use strict';

const path = require('path');

// dotenv is only needed for local .env files. Hosted platforms (Render,
// Railway, Docker) inject real environment variables, so a missing dotenv must
// not stop the server - or the unit tests - from booting.
//
// The file is named by its full path. dotenv otherwise looks in the folder the
// command was run from, so `node server/src/index.js` from the repository root
// found no .env and quietly started on the defaults, against another database.
try {
  // eslint-disable-next-line global-require
  require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '.env') });
} catch {
  /* running without dotenv installed */
}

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

// Both of these are published in the repository, so anyone can sign a token
// with them: the fallback below, and the line people copy from .env.example.
const PUBLISHED_SECRETS = [
  'development-only-insecure-secret',
  'replace-this-with-a-long-random-secret',
];

const env = process.env.NODE_ENV || 'development';

const config = {
  env,
  port: Number(process.env.PORT || 4000),

  // How many reverse proxies stand in front of the API. The sign-in limiter
  // counts attempts per client address, and Express takes that address from the
  // X-Forwarded-For header for as many hops as this says. With no proxy there,
  // the header comes from the client, and a script could send a new address with
  // every guess. Hosted platforms put one proxy in front, hence the default.
  trustProxy: Number(process.env.TRUST_PROXY ?? (env === 'production' ? 1 : 0)),

  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/findyourcollege',

  jwtSecret: process.env.JWT_SECRET || PUBLISHED_SECRETS[0],
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',

  mlServiceUrl: normalizeLocalhost(
    (process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')
  ),
  mlTimeoutMs: Number(process.env.ML_TIMEOUT_MS || 8000),

  datasetPath: resolveFromRepo(process.env.DATASET_PATH, 'data/colleges.sample.json'),
  eventsPath: resolveFromRepo(process.env.EVENTS_PATH, 'data/counseling_events.json'),

  corsOrigin: process.env.CORS_ORIGIN || '*',
};

if (config.env === 'production' && PUBLISHED_SECRETS.includes(config.jwtSecret)) {
  // Failing loudly beats silently signing tokens anyone can forge.
  throw new Error('JWT_SECRET must be set in production');
}

module.exports = config;
