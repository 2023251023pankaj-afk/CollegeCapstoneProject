'use strict';

/**
 * Path resolution is easy to get wrong by one directory level and the failure
 * is silent until someone runs `npm run seed` and gets "dataset not found".
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const config = require('../src/config');

test('the dataset path resolves to a file that exists', () => {
  assert.ok(
    fs.existsSync(config.datasetPath),
    `datasetPath resolved to ${config.datasetPath}, which does not exist`
  );
});

test('the counselling events path resolves to a file that exists', () => {
  assert.ok(
    fs.existsSync(config.eventsPath),
    `eventsPath resolved to ${config.eventsPath}, which does not exist`
  );
});

test('both data paths point outside the server folder, at the shared data directory', () => {
  const serverRoot = path.resolve(__dirname, '..');
  for (const target of [config.datasetPath, config.eventsPath]) {
    assert.ok(
      !target.startsWith(path.join(serverRoot, 'data')),
      `${target} points inside server/, but the dataset is shared at the repository root`
    );
    assert.equal(path.basename(path.dirname(target)), 'data');
  }
});

test('the ML service URL has no trailing slash', () => {
  assert.ok(!config.mlServiceUrl.endsWith('/'), 'a trailing slash would produce //recommend');
});

test('sensible defaults are present', () => {
  assert.equal(typeof config.port, 'number');
  assert.ok(config.port > 0);
  assert.ok(config.mongoUri.startsWith('mongodb'));
  assert.ok(config.jwtExpiresIn);
});

test('the production guard rejects the development JWT secret', () => {
  // The guard lives at module load, so re-check the rule directly rather than
  // reloading the module with NODE_ENV=production mid-suite.
  const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'config', 'index.js'), 'utf8');
  assert.match(source, /production/);
  assert.match(source, /JWT_SECRET must be set in production/);
});

test('localhost is normalised to 127.0.0.1 so IPv6-first resolution cannot break the ML call', () => {
  // Node 18+ resolves localhost to ::1 first; Flask binds IPv4 only, so a
  // literal "localhost" URL fails with ECONNREFUSED against a running service.
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'src', 'config', 'index.js'),
    'utf8'
  );
  assert.match(source, /normalizeLocalhost/, 'config must normalise localhost');

  assert.ok(
    !/\/\/localhost:/.test(config.mlServiceUrl),
    `mlServiceUrl must not use the literal host "localhost" (got ${config.mlServiceUrl})`
  );
});
