'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const config = require('../src/config');
const { normaliseRecommendation, normaliseMeta, similar } = require('../src/services/mlClient');

const mlResult = {
  program_id: 'nit-trichy--cse',
  college_id: 'nit-trichy',
  name: 'National Institute of Technology Tiruchirappalli',
  short_name: 'NIT Trichy',
  city: 'Tiruchirappalli',
  state: 'Tamil Nadu',
  type: 'Government',
  stream: 'Engineering',
  exam: 'JEE_MAIN',
  branch: 'Computer Science and Engineering',
  branch_code: 'CSE',
  degree: 'B.Tech',
  duration_years: 4,
  match_score: 73.3,
  rank_status: 'Safe',
  knn_distance: 0.267,
  your_rank: 12000,
  rank_source: 'JEE_MAIN',
  closing_rank: 33349,
  quota: 'HS',
  category_used: 'OBC',
  distance_km: 546.2,
  annual_fee_inr: 126500,
  hostel_fee_inr: 60000,
  first_year_cost_inr: 186500,
  placement_percent: 92,
  median_package_lpa: 13.1,
  highest_package_lpa: 120,
  environment_rating: 4.3,
  nirf_rank: 9,
  naac_grade: 'A++',
  factors: {
    cutoff_safety: 0.71, distance: 0.72, fees: 0.84,
    placement: 0.61, environment: 0.86, reputation: 0.91,
  },
  why: ['Fees sit inside your budget'],
  tradeoff: 'It is 546 km from home',
  flags: ['female_supernumerary_seats'],
};

test('every snake_case field is renamed for the mobile app', () => {
  const result = normaliseRecommendation(mlResult);
  assert.equal(result.programId, 'nit-trichy--cse');
  assert.equal(result.collegeId, 'nit-trichy');
  assert.equal(result.shortName, 'NIT Trichy');
  assert.equal(result.branchCode, 'CSE');
  assert.equal(result.durationYears, 4);
  assert.equal(result.matchScore, 73.3);
  assert.equal(result.rankStatus, 'Safe');
  assert.equal(result.knnDistance, 0.267);
  assert.equal(result.yourRank, 12000);
  assert.equal(result.rankSource, 'JEE_MAIN');
  assert.equal(result.closingRank, 33349);
  assert.equal(result.categoryUsed, 'OBC');
  assert.equal(result.distanceKm, 546.2);
  assert.equal(result.annualFeeInr, 126500);
  assert.equal(result.firstYearCostInr, 186500);
  assert.equal(result.placementPercent, 92);
  assert.equal(result.medianPackageLpa, 13.1);
  assert.equal(result.environmentRating, 4.3);
  assert.equal(result.nirfRank, 9);
  assert.equal(result.naacGrade, 'A++');
});

test('no snake_case key survives into the API response', () => {
  const result = normaliseRecommendation(mlResult);
  const leaked = Object.keys(result).filter((key) => key.includes('_'));
  assert.deepEqual(leaked, [], `snake_case leaked: ${leaked.join(', ')}`);
});

test('the six factors are renamed and none are lost', () => {
  const { factors } = normaliseRecommendation(mlResult);
  assert.deepEqual(Object.keys(factors).sort(), [
    'cutoffSafety', 'distance', 'environment', 'fees', 'placement', 'reputation',
  ]);
  assert.equal(factors.cutoffSafety, 0.71);
  assert.equal(factors.reputation, 0.91);
});

test('explanations and flags pass through, with safe defaults', () => {
  const result = normaliseRecommendation(mlResult);
  assert.deepEqual(result.why, ['Fees sit inside your budget']);
  assert.equal(result.tradeoff, 'It is 546 km from home');
  assert.deepEqual(result.flags, ['female_supernumerary_seats']);

  const sparse = normaliseRecommendation({ program_id: 'x' });
  assert.deepEqual(sparse.why, []);
  assert.equal(sparse.tradeoff, null);
  assert.deepEqual(sparse.flags, []);
  assert.equal(sparse.factors.fees, undefined);
});

test('meta is normalised', () => {
  const meta = normaliseMeta({
    k: 10,
    total_programs: 345,
    eligible_programs: 56,
    returned: 10,
    weights_normalised: { placement: 0.2 },
    filtered_out: { branch: 198 },
    exam_used: 'JEE_MAIN',
    max_per_college: 2,
    notes: ['a note'],
  });
  assert.equal(meta.totalPrograms, 345);
  assert.equal(meta.eligiblePrograms, 56);
  assert.equal(meta.examUsed, 'JEE_MAIN');
  assert.equal(meta.maxPerCollege, 2);
  assert.deepEqual(meta.filteredOut, { branch: 198 });
  assert.deepEqual(meta.notes, ['a note']);
});

test('meta tolerates an empty payload', () => {
  assert.deepEqual(normaliseMeta().notes, []);
});

// ---------------------------------------------------------------------------
// Merit admission
// ---------------------------------------------------------------------------

const meritResult = {
  program_id: 'srcc-delhi--bcom_h',
  college_id: 'srcc-delhi',
  name: 'Shri Ram College of Commerce',
  short_name: 'SRCC Delhi',
  city: 'New Delhi',
  state: 'Delhi',
  type: 'Government',
  stream: 'Commerce',
  exam: 'NONE',
  branch: 'B.Com (Honours)',
  branch_code: 'BCOM_H',
  degree: 'B.Com (Hons)',
  duration_years: 3,
  match_score: 71.2,
  rank_status: 'Match',
  knn_distance: 0.288,
  admission_channel: 'MERIT_12',
  your_rank: null,
  closing_rank: null,
  your_marks_12: 97,
  cutoff_percent_12: 95.4,
  category_used: 'GENERAL',
  annual_fee_inr: 15500,
  hostel_fee_inr: 40000,
  first_year_cost_inr: 15500,
  factors: {
    cutoff_safety: 0.42,
    distance: 0.98,
    fees: 0.96,
    placement: 0.52,
    environment: 0.86,
    reputation: 0.91,
  },
};

test('a merit-admission result keeps its class 12 cutoff through normalisation', () => {
  const out = normaliseRecommendation(meritResult);
  assert.equal(out.admissionChannel, 'MERIT_12');
  assert.equal(out.cutoffPercent12, 95.4);
  assert.equal(out.yourMarks12, 97);
  assert.equal(out.closingRank, null);
  assert.equal(out.yourRank, null);
  assert.equal(out.stream, 'Commerce');
});

test('a rank-based result still reports no merit cutoff', () => {
  // The card picks which line to show by which of these is set, so a
  // rank-based result leaking a cutoff percentage would render both.
  const out = normaliseRecommendation(mlResult);
  assert.equal(out.cutoffPercent12, undefined);
  assert.ok(out.closingRank);
});

// ---------------------------------------------------------------------------
// Failures of the service itself
// ---------------------------------------------------------------------------

/** Run `check` against a stand-in for the Python service. */
async function withService(handler, check) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const saved = { url: config.mlServiceUrl, timeout: config.mlTimeoutMs };
  config.mlServiceUrl = `http://127.0.0.1:${server.address().port}`;
  config.mlTimeoutMs = 200;
  try {
    await check();
  } finally {
    config.mlServiceUrl = saved.url;
    config.mlTimeoutMs = saved.timeout;
    server.closeAllConnections();
    server.close();
  }
}

test('a service that answers and then stalls still times out', async () => {
  const stall = (req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.write('{"neighbours": [');
  };
  await withService(stall, async () => {
    const outcome = await Promise.race([
      similar('x', 5).then(() => 'answered', (error) => error),
      new Promise((resolve) => { setTimeout(() => resolve('still waiting'), 2000).unref(); }),
    ]);
    assert.equal(outcome.status, 503, `expected a timeout, got: ${outcome}`);
    assert.match(outcome.message, /did not respond within 200ms/);
  });
});

test('an unknown course is a 404 and a broken service a 502', async () => {
  const answer = (status) => (req, res) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'nope' }));
  };
  for (const [from, to] of [[404, 404], [422, 422], [500, 502]]) {
    await withService(answer(from), () =>
      assert.rejects(similar('x', 5), (error) => error.status === to && error.message === 'nope'));
  }
});

test('the readable course name reaches the app', () => {
  assert.equal(normaliseRecommendation({ program_id: 'x', branch_short: 'Economics' }).branchShort, 'Economics');
});
