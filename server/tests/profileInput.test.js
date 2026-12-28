'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseProfileInput, parseExams } = require('../src/services/profileInput');
const { ValidationError } = require('../src/utils/validators');

test('only supplied keys are returned, so partial saves do not wipe fields', () => {
  const parsed = parseProfileInput({ profile: { marks12: 91 } });
  assert.deepEqual(parsed.profile, { marks12: 91 });
  assert.deepEqual(parsed.preferences, {});
  assert.deepEqual(parsed.weights, {});
});

test('a full onboarding payload parses', () => {
  const parsed = parseProfileInput({
    profile: {
      marks10: 88,
      marks12: 91.5,
      exams: { JEE_MAIN: { rank: 12000, percentile: 97.8 } },
      category: 'obc',
      gender: 'f',
      domicileState: '  Uttar Pradesh ',
      home: { city: 'Greater Noida', lat: 28.4744, lon: 77.482 },
      familyIncomeLpa: 6,
    },
    preferences: {
      branches: ['cse', 'it'],
      streams: ['engineering'],
      collegeTypes: ['government'],
      maxAnnualFeeInr: 250000,
      maxDistanceKm: 1500,
      hostelRequired: 'true',
    },
    weights: { placement: 5, fees: 4 },
  });

  assert.equal(parsed.profile.category, 'OBC');
  assert.equal(parsed.profile.gender, 'F');
  assert.equal(parsed.profile.domicileState, 'Uttar Pradesh');
  assert.deepEqual(parsed.profile.exams.JEE_MAIN, { rank: 12000, percentile: 97.8 });
  assert.deepEqual(parsed.preferences.branches, ['CSE', 'IT']);
  assert.deepEqual(parsed.preferences.streams, ['Engineering']);
  assert.deepEqual(parsed.preferences.collegeTypes, ['Government']);
  assert.equal(parsed.preferences.hostelRequired, true);
  assert.deepEqual(parsed.weights, { placement: 5, fees: 4 });
});

test('marks outside 0-100 are rejected', () => {
  assert.throws(() => parseProfileInput({ profile: { marks12: 105 } }), ValidationError);
  assert.throws(() => parseProfileInput({ profile: { marks10: -1 } }), ValidationError);
});

test('unknown category or gender is rejected', () => {
  assert.throws(() => parseProfileInput({ profile: { category: 'XYZ' } }), ValidationError);
  assert.throws(() => parseProfileInput({ profile: { gender: 'Q' } }), ValidationError);
});

test('unknown exam name is rejected with a helpful message', () => {
  assert.throws(
    () => parseProfileInput({ profile: { exams: { GATE: { rank: 100 } } } }),
    /Unknown exam/
  );
});

test('a bare number is accepted as a rank', () => {
  assert.deepEqual(parseExams({ JEE_MAIN: 4500 }), { JEE_MAIN: { rank: 4500 } });
});

test('ranks are rounded and must be at least 1', () => {
  assert.equal(parseExams({ NEET_UG: { rank: 12.7 } }).NEET_UG.rank, 13);
  assert.throws(() => parseExams({ NEET_UG: { rank: 0 } }), ValidationError);
});

test('an exam set to null survives parsing as an explicit clear', () => {
  // This test previously asserted the opposite - that a null was dropped and
  // the result was {}. That encoded a bug: the controller merges the parsed
  // exams over what is already stored, so a dropped key left the old rank in
  // place and a student who switched stream, or emptied the field, kept being
  // filtered against an exam they no longer claimed. The null must reach the
  // controller for it to know something was deleted.
  assert.deepEqual(parseExams({ JEE_ADVANCED: null }), { JEE_ADVANCED: null });
});

test('an exam whose every field is blank is also a clear', () => {
  assert.deepEqual(parseExams({ JEE_MAIN: {} }), { JEE_MAIN: null });
});

test('home coordinates must be provided as a pair', () => {
  assert.throws(
    () => parseProfileInput({ profile: { home: { lat: 28.5 } } }),
    /must be provided together/
  );
  assert.doesNotThrow(() => parseProfileInput({ profile: { home: { city: 'Noida' } } }));
});

test('out-of-range coordinates are rejected', () => {
  assert.throws(
    () => parseProfileInput({ profile: { home: { lat: 200, lon: 77 } } }),
    ValidationError
  );
});

test('unknown stream or college type is rejected', () => {
  assert.throws(() => parseProfileInput({ preferences: { streams: ['Arts'] } }), ValidationError);
  assert.throws(
    () => parseProfileInput({ preferences: { collegeTypes: ['Semi-Private'] } }),
    ValidationError
  );
});

test('weights are bounded to 0-5', () => {
  assert.throws(() => parseProfileInput({ weights: { placement: 9 } }), ValidationError);
  assert.equal(parseProfileInput({ weights: { placement: 0 } }).weights.placement, 0);
});

test('a non-object body is rejected', () => {
  assert.throws(() => parseProfileInput(null), ValidationError);
  assert.throws(() => parseProfileInput('nope'), ValidationError);
});

test('an optional field sent as null is kept as a clear, not dropped', () => {
  const parsed = parseProfileInput({
    profile: { marks10: null, marks12: null, gender: null, domicileState: null, familyIncomeLpa: null },
    preferences: { maxAnnualFeeInr: null, maxDistanceKm: null },
  });
  assert.deepEqual(parsed.profile, {
    marks10: null, marks12: null, gender: null, domicileState: null, familyIncomeLpa: null,
  });
  assert.deepEqual(parsed.preferences, { maxAnnualFeeInr: null, maxDistanceKm: null });
});

test('the category cannot be cleared, because every cutoff list is picked by it', () => {
  assert.deepEqual(parseProfileInput({ profile: { category: null } }).profile, {});
});

test('a CUET score beyond the largest possible total is rejected', () => {
  assert.equal(parseExams({ CUET_UG: { score: 720.5 } }).CUET_UG.score, 720.5);
  assert.throws(() => parseExams({ CUET_UG: { score: 7205 } }), ValidationError);
  assert.throws(() => parseExams({ CUET_UG: { score: -1 } }), ValidationError);
  // JEE and NEET subtract marks for wrong answers, so theirs can go below zero.
  assert.equal(parseExams({ JEE_MAIN: { score: -5 } }).JEE_MAIN.score, -5);
});

test('a budget typed with paise is stored in whole rupees', () => {
  assert.equal(parseProfileInput({ preferences: { maxAnnualFeeInr: 150000.75 } }).preferences.maxAnnualFeeInr, 150001);
});
