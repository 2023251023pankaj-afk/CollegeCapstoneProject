'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const College = require('../src/models/College');
const { buildQuery, listColleges, compareColleges, getFilters } = require('../src/controllers/collegeController');

/** Call a handler without Express or a database. */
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

test('filter values are matched as text, never as a pattern', () => {
  // `(` alone used to reach MongoDB as a broken pattern and answer 500, and a
  // long nested one could keep it busy.
  assert.doesNotThrow(() => buildQuery({ state: '(', type: '[', stream: '*' }));
  assert.ok(!buildQuery({ state: '.*' }).state.test('Kerala'), 'a wildcard must not match every state');
  assert.ok(buildQuery({ state: ' delhi ' }).state.test('Delhi'), 'letter case and spaces do not matter');
  assert.ok(buildQuery({ stream: 'Arts & Humanities' }).stream.test('Arts & Humanities'));
});

test('branch and fee are matched on the same programme', () => {
  assert.deepEqual(buildQuery({ branch: 'cse', maxFee: '200000' }).programs, {
    $elemMatch: { branchCode: 'CSE', annualFeeInr: { $lte: 200000 } },
  });
});

async function pipelineFor(t, query) {
  let pipeline = null;
  t.mock.method(College, 'aggregate', async (stages) => { pipeline = stages; return []; });
  t.mock.method(College, 'countDocuments', async () => 0);
  await call(listColleges, { query });
  return pipeline.find((stage) => stage.$sort).$sort;
}

test('every sort ends with a tie-breaker, so pages never repeat or skip a college', async (t) => {
  for (const sort of ['rank', 'fee', 'name', 'placement', undefined]) {
    const order = Object.keys(await pipelineFor(t, { sort }));
    assert.equal(order.at(-1), 'collegeId', `sort=${sort}`);
  }
});

test('the ranking puts colleges without a NIRF rank last', async (t) => {
  assert.deepEqual(Object.keys(await pipelineFor(t, { sort: 'rank' })),
    ['unranked', 'accreditation.nirfRank', 'collegeId']);
});

test('the fee sort uses the cheapest course, which is the price on the card', async (t) => {
  assert.equal(Object.keys(await pipelineFor(t, { sort: 'fee' }))[0], 'programs.annualFeeInr');
});

test('a sort name that is not on the list falls back to the ranking', async (t) => {
  // `constructor` is a property of every object, so a plain lookup found it.
  assert.equal(Object.keys(await pipelineFor(t, { sort: 'constructor' }))[0], 'unranked');
});

test('the exam filter offers no empty choice', async (t) => {
  t.mock.method(College, 'distinct', async (field) => (field === 'exam' ? ['NEET_UG', null] : ['x']));
  t.mock.method(College, 'aggregate', async () => []);
  const { body } = await call(getFilters, { query: {} });
  assert.deepEqual(body.exams, ['NEET_UG']);
});

test('comparing a course with itself is refused', async () => {
  await assert.rejects(call(compareColleges, { body: { programIds: ['a--cse', 'a--cse'] } }),
    /between 2 and 4 different/);
});

test('one course left out of two is not a comparison', async (t) => {
  const college = { collegeId: 'a', name: 'A', programs: [{ programId: 'a--cse' }] };
  t.mock.method(College, 'find', () => ({ lean: async () => [college] }));
  const { status, body } = await call(compareColleges, { body: { programIds: ['a--cse', 'gone--cse'] } });
  assert.equal(status, 404);
  assert.deepEqual(body.missing, ['gone--cse']);
});

test('the model asks for no text index', () => {
  // MongoDB allows one per collection. Two were declared, so building the
  // indexes failed on every start, and nothing searches by $text anyway.
  const text = College.schema.indexes().filter(([keys]) => Object.values(keys).includes('text'));
  assert.deepEqual(text, []);
});
