'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildRecommendPayload,
  mapProfile,
  mapPreferences,
  mapWeights,
} = require('../src/services/profileMapper');

const user = {
  profile: {
    marks10: 88,
    marks12: 91,
    exams: {
      JEE_MAIN: { rank: 12000, percentile: 97.8 },
      NEET_UG: { rank: null },
    },
    category: 'OBC',
    pwd: false,
    gender: 'F',
    domicileState: 'Uttar Pradesh',
    home: { city: 'Greater Noida', lat: 28.4744, lon: 77.482 },
    familyIncomeLpa: 6,
  },
  preferences: {
    branches: ['CSE', 'IT'],
    streams: ['Engineering'],
    collegeTypes: ['Government'],
    preferredStates: ['Delhi'],
    maxAnnualFeeInr: 250000,
    maxDistanceKm: 1500,
    hostelRequired: true,
    strictBranch: true,
    strictStates: false,
  },
  weights: {
    cutoffSafety: 4, distance: 4, fees: 5,
    placement: 5, environment: 3, reputation: 2,
  },
};

test('profile is mapped to the ML wire format', () => {
  const mapped = mapProfile(user.profile);
  assert.equal(mapped.marks_10, 88);
  assert.equal(mapped.marks_12, 91);
  assert.equal(mapped.category, 'OBC');
  assert.equal(mapped.domicile_state, 'Uttar Pradesh');
  assert.equal(mapped.home_lat, 28.4744);
  assert.equal(mapped.home_lon, 77.482);
  assert.equal(mapped.home_city, 'Greater Noida');
  assert.equal(mapped.family_income_lpa, 6);
});

test('exams without a rank are dropped rather than sent as null', () => {
  const mapped = mapProfile(user.profile);
  assert.deepEqual(mapped.exams, { JEE_MAIN: { rank: 12000, percentile: 97.8 } });
});

test('an empty profile maps to an empty-but-valid payload', () => {
  const mapped = mapProfile({});
  assert.equal(mapped.category, 'GENERAL');
  assert.deepEqual(mapped.exams, {});
  assert.ok(!('home_lat' in mapped));
});

test('preferences are mapped, including the snake_case renames', () => {
  const mapped = mapPreferences(user.preferences);
  assert.deepEqual(mapped.branches, ['CSE', 'IT']);
  assert.deepEqual(mapped.college_types, ['Government']);
  assert.deepEqual(mapped.preferred_states, ['Delhi']);
  assert.equal(mapped.max_annual_fee_inr, 250000);
  assert.equal(mapped.max_distance_km, 1500);
  assert.equal(mapped.hostel_required, true);
  assert.equal(mapped.strict_branch, true);
});

test('missing preferences default to safe values', () => {
  const mapped = mapPreferences({});
  assert.deepEqual(mapped.branches, []);
  assert.equal(mapped.hostel_required, false);
  assert.equal(mapped.strict_branch, true, 'strictBranch defaults to true');
});

test('weights are renamed and default to 3', () => {
  assert.deepEqual(mapWeights(user.weights), {
    cutoff_safety: 4, distance: 4, fees: 5,
    placement: 5, environment: 3, reputation: 2,
  });
  assert.deepEqual(mapWeights({}), {
    cutoff_safety: 3, distance: 3, fees: 3,
    placement: 3, environment: 3, reputation: 3,
  });
});

test('a zero weight survives the mapping', () => {
  // `|| 3` instead of an undefined check would silently turn "I do not care
  // about fees" into "fees matter a normal amount".
  assert.equal(mapWeights({ fees: 0 }).fees, 0);
});

test('buildRecommendPayload assembles the full request', () => {
  const payload = buildRecommendPayload(user);
  assert.equal(payload.k, 10);
  assert.equal(payload.include_reach, true);
  assert.equal(payload.max_per_college, 2);
  assert.equal(payload.explain, true);
  assert.equal(payload.profile.category, 'OBC');
  assert.equal(payload.weights.placement, 5);
});

test('overrides apply without mutating the saved profile', () => {
  const payload = buildRecommendPayload(user, {
    k: 25,
    includeReach: false,
    maxPerCollege: 0,
    weights: { fees: 1 },
    preferences: { max_annual_fee_inr: 90000 },
  });
  assert.equal(payload.k, 25);
  assert.equal(payload.include_reach, false);
  assert.equal(payload.max_per_college, 0);
  assert.equal(payload.weights.fees, 1);
  assert.equal(payload.weights.placement, 5, 'untouched weights are preserved');
  assert.equal(payload.preferences.max_annual_fee_inr, 90000);
  assert.equal(user.preferences.maxAnnualFeeInr, 250000, 'the stored profile is unchanged');
  assert.equal(user.weights.fees, 5, 'the stored weights are unchanged');
});

test('mongoose subdocuments are unwrapped via toObject', () => {
  const doc = {
    profile: {
      toObject: () => ({ marks10: 70, category: 'SC', exams: {}, home: {} }),
    },
    preferences: {},
    weights: {},
  };
  const payload = buildRecommendPayload(doc);
  assert.equal(payload.profile.marks_10, 70);
  assert.equal(payload.profile.category, 'SC');
});

test('one-off overrides work in the camelCase the rest of the API uses', () => {
  const payload = buildRecommendPayload(user, {
    weights: { cutoffSafety: 0, distance: 5 },
    preferences: { maxAnnualFeeInr: 90000, collegeTypes: ['Private'] },
  });
  assert.equal(payload.weights.cutoff_safety, 0);
  assert.equal(payload.weights.distance, 5);
  assert.equal(payload.preferences.max_annual_fee_inr, 90000);
  assert.deepEqual(payload.preferences.college_types, ['Private']);
  assert.ok(!('cutoffSafety' in payload.weights));
  assert.ok(!('maxAnnualFeeInr' in payload.preferences));
});
