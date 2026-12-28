'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

const Bookmark = require('../src/models/Bookmark');
const College = require('../src/models/College');
const User = require('../src/models/User');
const { login } = require('../src/controllers/authController');
const { addBookmark, listBookmarks } = require('../src/controllers/bookmarkController');

function call(handler, req) {
  return new Promise((resolve, reject) => {
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(body) { resolve({ status: this.statusCode, body }); return this; },
    };
    handler(req, res, reject);
  });
}

test('an unknown email costs the same password check as a wrong password', async (t) => {
  // Answering at once for an unknown email tells anyone with a stopwatch which
  // addresses have an account, whatever the message says.
  const compare = t.mock.method(bcrypt, 'compare', async () => false);
  const accounts = { 'known@example.com': { passwordHash: await bcrypt.hash('right-1', 4) } };
  t.mock.method(User, 'findOne', ({ email }) => ({ select: async () => accounts[email] || null }));

  const answers = [];
  for (const email of ['known@example.com', 'unknown@example.com']) {
    answers.push(await call(login, { body: { email, password: 'wrong-1' } }));
  }

  assert.deepEqual(answers[0], answers[1]);
  assert.equal(answers[0].status, 401);
  assert.equal(compare.mock.callCount(), 2);
  assert.match(compare.mock.calls[1].arguments[1], /^\$2[aby]\$/, 'compared against a real hash');
});

test('an unknown email can never sign in, whatever the password matches', async (t) => {
  t.mock.method(bcrypt, 'compare', async () => true);
  t.mock.method(User, 'findOne', () => ({ select: async () => null }));
  assert.equal((await call(login, { body: { email: 'a@b.co', password: 'x' } })).status, 401);
});

test('two quick taps on save both succeed', async (t) => {
  // Both requests see no bookmark yet; the unique index lets only one create it.
  const saved = { programId: 'a--cse' };
  let lookups = 0;
  t.mock.method(College, 'findOne', () => ({ lean: async () => ({ collegeId: 'a' }) }));
  t.mock.method(Bookmark, 'findOne', async () => { lookups += 1; return lookups === 1 ? null : saved; });
  t.mock.method(Bookmark, 'create', async () => { throw Object.assign(new Error('E11000'), { code: 11000 }); });

  const { status, body } = await call(addBookmark, { user: { _id: 'u' }, body: { programId: 'a--cse' } });
  assert.equal(status, 200);
  assert.deepEqual(body, { bookmark: saved, created: false });
});

test('any other failure to save is still an error', async (t) => {
  t.mock.method(College, 'findOne', () => ({ lean: async () => ({ collegeId: 'a' }) }));
  t.mock.method(Bookmark, 'findOne', async () => null);
  t.mock.method(Bookmark, 'create', async () => { throw new Error('database went away'); });
  await assert.rejects(call(addBookmark, { user: { _id: 'u' }, body: { programId: 'a--cse' } }), /went away/);
});

test('the shortlist carries the grade and course name its cards print', async (t) => {
  t.mock.method(Bookmark, 'find', () => ({ sort: () => ({ lean: async () => [
    { _id: 'b1', programId: 'a--ba_eco', collegeId: 'a' },
  ] }) }));
  t.mock.method(College, 'find', () => ({ lean: async () => [{
    collegeId: 'a',
    accreditation: { naacGrade: 'A+' },
    programs: [{ programId: 'a--ba_eco', branchCode: 'BA_ECO', branchShort: 'Economics' }],
  }] }));
  const { body } = await call(listBookmarks, { user: { _id: 'u' } });
  assert.equal(body.items[0].naacGrade, 'A+');
  assert.equal(body.items[0].branchShort, 'Economics');
});
