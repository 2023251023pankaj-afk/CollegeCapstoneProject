'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const { requestLogger, level } = require('../src/middleware/requestLogger');

function fakeExchange({ method = 'GET', url = '/api/health', status = 200 } = {}) {
  const res = new EventEmitter();
  res.statusCode = status;
  return { req: { method, originalUrl: url }, res };
}

test('logs once the response finishes, not when it starts', () => {
  const lines = [];
  const middleware = requestLogger({ log: (line) => lines.push(line) });
  const { req, res } = fakeExchange();

  let nextCalled = false;
  middleware(req, res, () => {
    nextCalled = true;
  });

  assert.ok(nextCalled, 'must call next immediately');
  assert.equal(lines.length, 0, 'nothing logged before the response finishes');

  res.emit('finish');
  assert.equal(lines.length, 1);
  assert.match(lines[0], /GET \/api\/health 200/);
  assert.match(lines[0], /ms$/);
});

test('marks client and server errors differently', () => {
  const lines = [];
  for (const status of [200, 404, 500]) {
    const middleware = requestLogger({ log: (line) => lines.push(line) });
    const { req, res } = fakeExchange({ status });
    middleware(req, res, () => {});
    res.emit('finish');
  }
  assert.match(lines[0], /INFO/);
  assert.match(lines[1], /WARN/);
  assert.match(lines[2], /ERROR/);
});

test('level thresholds', () => {
  assert.equal(level(200).trim(), 'INFO');
  assert.equal(level(302).trim(), 'INFO');
  assert.equal(level(400).trim(), 'WARN');
  assert.equal(level(499).trim(), 'WARN');
  assert.equal(level(500).trim(), 'ERROR');
});

test('disabled logger is a pass-through and logs nothing', () => {
  const lines = [];
  const middleware = requestLogger({ enabled: false, log: (line) => lines.push(line) });
  const { req, res } = fakeExchange();
  let called = false;
  middleware(req, res, () => {
    called = true;
  });
  res.emit('finish');
  assert.ok(called);
  assert.equal(lines.length, 0);
});
