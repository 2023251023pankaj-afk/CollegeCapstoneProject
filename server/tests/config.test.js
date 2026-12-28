'use strict';

/**
 * Path resolution is easy to get wrong by one directory level and the failure
 * is silent until someone runs `npm run seed` and gets "dataset not found".
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const config = require('../src/config');

const CONFIG = path.join(__dirname, '..', 'src', 'config', 'index.js');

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

/** Load the config in a process of its own, because it reads the environment once. */
function loadConfig(env, expression = '1') {
  return spawnSync(
    process.execPath,
    ['-e', `const c = require(${JSON.stringify(CONFIG)}); console.log(JSON.stringify(${expression}))`],
    { env: { PATH: process.env.PATH, ...env }, cwd: os.tmpdir(), encoding: 'utf8' }
  );
}

test('production refuses to start on a secret that is published in the repository', () => {
  for (const secret of ['development-only-insecure-secret', 'replace-this-with-a-long-random-secret']) {
    const run = loadConfig({ NODE_ENV: 'production', JWT_SECRET: secret });
    assert.notEqual(run.status, 0, `started with ${secret}`);
    assert.match(run.stderr, /JWT_SECRET must be set in production/);
  }
  assert.equal(loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'a-private-value' }).status, 0);
});

test('the placeholder in .env.example is one of the refused secrets', () => {
  const example = fs.readFileSync(path.join(__dirname, '..', '.env.example'), 'utf8');
  const [, secret] = example.match(/^JWT_SECRET=(.+)$/m);
  assert.notEqual(loadConfig({ NODE_ENV: 'production', JWT_SECRET: secret.trim() }).status, 0);
});

test('proxy headers are only believed where a proxy is expected', () => {
  // Trusting them without a proxy lets a client pick the address the sign-in
  // limiter counts it under, which switches the limiter off.
  const hops = (env) => Number(loadConfig({ JWT_SECRET: 'x', ...env }, 'c.trustProxy').stdout);
  assert.equal(hops({ NODE_ENV: 'development', TRUST_PROXY: '0' }), 0);
  assert.equal(hops({ NODE_ENV: 'production', TRUST_PROXY: '2' }), 2);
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
