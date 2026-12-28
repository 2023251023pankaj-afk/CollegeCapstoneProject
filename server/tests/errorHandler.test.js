'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { errorHandler } = require('../src/middleware/errorHandler');

function fakeRes(headersSent = false) {
  return {
    headersSent, statusCode: 200, body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('only a duplicate email is reported as already registered', () => {
  const email = fakeRes();
  errorHandler({ code: 11000, keyPattern: { email: 1 } }, {}, email, () => {});
  assert.equal(email.statusCode, 409);
  assert.equal(email.body.error, 'That email is already registered');

  // This used to read "That user is already registered".
  const bookmark = fakeRes();
  errorHandler({ code: 11000, keyPattern: { user: 1, programId: 1 } }, {}, bookmark, () => {});
  assert.equal(bookmark.statusCode, 409);
  assert.doesNotMatch(bookmark.body.error, /registered/);
});

test('an error after the answer has started is handed to Express', () => {
  const res = fakeRes(true);
  const error = new Error('connection lost');
  let passed = null;
  errorHandler(error, {}, res, (err) => { passed = err; });
  assert.equal(passed, error);
  assert.equal(res.body, null, 'a second answer would throw');
});
