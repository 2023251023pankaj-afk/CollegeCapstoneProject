'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { securityHeaders, rateLimit } = require('../src/middleware/security');

function fakeRes() {
  return {
    headers: {}, statusCode: 200, body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('security headers are set on every response', () => {
  const res = fakeRes();
  let called = false;
  securityHeaders()({}, res, () => { called = true; });
  assert.ok(called);
  assert.equal(res.headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(res.headers['X-Frame-Options'], 'DENY');
});

test('the limiter lets max requests through, then answers 429 with Retry-After', () => {
  let clock = 0;
  const limiter = rateLimit({ windowMs: 60000, max: 3, now: () => clock });
  const req = { ip: '1.2.3.4' };
  let passed = 0;
  for (let i = 0; i < 3; i += 1) limiter(req, fakeRes(), () => { passed += 1; });
  assert.equal(passed, 3);
  const res = fakeRes();
  limiter(req, res, () => { passed += 1; });
  assert.equal(passed, 3);
  assert.equal(res.statusCode, 429);
  assert.equal(res.headers['Retry-After'], '60');
  assert.match(res.body.error, /Too many attempts/);
});

test('a new window starts after windowMs', () => {
  let clock = 0;
  const limiter = rateLimit({ windowMs: 1000, max: 1, now: () => clock });
  const req = { ip: '5.6.7.8' };
  let passed = 0;
  limiter(req, fakeRes(), () => { passed += 1; });
  limiter(req, fakeRes(), () => { passed += 1; });
  clock = 1001;
  limiter(req, fakeRes(), () => { passed += 1; });
  assert.equal(passed, 2);
});

test('different clients are counted separately', () => {
  const limiter = rateLimit({ windowMs: 1000, max: 1, now: () => 0 });
  let passed = 0;
  limiter({ ip: 'a' }, fakeRes(), () => { passed += 1; });
  limiter({ ip: 'b' }, fakeRes(), () => { passed += 1; });
  assert.equal(passed, 2);
});
