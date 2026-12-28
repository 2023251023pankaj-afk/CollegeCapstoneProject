'use strict';

/**
 * Translates between the API's stored shape (camelCase Mongoose documents) and
 * the recommendation service's wire format (snake_case JSON).
 *
 * Keeping the translation in one pure, tested function means a rename on
 * either side fails loudly in tests rather than silently producing a request
 * where, say, `maxDistanceKm` is dropped and every student is shown colleges
 * on the other side of the country.
 */

const FEATURE_KEYS = [
  ['cutoffSafety', 'cutoff_safety'],
  ['distance', 'distance'],
  ['fees', 'fees'],
  ['placement', 'placement'],
  ['environment', 'environment'],
  ['reputation', 'reputation'],
];

const EXAMS = ['JEE_MAIN', 'JEE_ADVANCED', 'NEET_UG', 'STATE_CET', 'CUET_UG'];

function plain(value) {
  if (!value) return {};
  // Mongoose subdocuments need toObject() before Object.keys behaves.
  return typeof value.toObject === 'function' ? value.toObject() : value;
}

function definedOnly(object) {
  return Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined && value !== null)
  );
}

function mapExams(exams) {
  const source = plain(exams);
  const out = {};
  for (const exam of EXAMS) {
    const entry = plain(source[exam]);
    const mapped = definedOnly({
      rank: entry.rank,
      percentile: entry.percentile,
      score: entry.score,
    });
    if (Object.keys(mapped).length) out[exam] = mapped;
  }
  return out;
}

function mapProfile(profile) {
  const source = plain(profile);
  const home = plain(source.home);
  return definedOnly({
    marks_10: source.marks10,
    marks_12: source.marks12,
    exams: mapExams(source.exams),
    category: source.category || 'GENERAL',
    pwd: Boolean(source.pwd),
    gender: source.gender,
    domicile_state: source.domicileState,
    home_lat: home.lat,
    home_lon: home.lon,
    home_city: home.city,
    family_income_lpa: source.familyIncomeLpa,
  });
}

function mapPreferences(preferences) {
  const source = plain(preferences);
  return definedOnly({
    branches: source.branches || [],
    degrees: source.degrees || [],
    streams: source.streams || [],
    college_types: source.collegeTypes || [],
    preferred_states: source.preferredStates || [],
    max_annual_fee_inr: source.maxAnnualFeeInr,
    max_distance_km: source.maxDistanceKm,
    hostel_required: Boolean(source.hostelRequired),
    strict_branch: source.strictBranch === undefined ? true : Boolean(source.strictBranch),
    strict_states: Boolean(source.strictStates),
  });
}

function mapWeights(weights) {
  const source = plain(weights);
  const out = {};
  for (const [apiKey, mlKey] of FEATURE_KEYS) {
    out[mlKey] = source[apiKey] === undefined ? 3 : Number(source[apiKey]);
  }
  return out;
}

/**
 * camelCase keys to the ML service's snake_case; keys already in it stay as they
 * are. An override under a name the service does not know would be dropped
 * without a word, and the results would look like the change had been applied.
 */
function toWireKeys(object) {
  return Object.fromEntries(
    Object.entries(object || {}).map(([key, value]) => [
      key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
      value,
    ])
  );
}

/**
 * Build the full /recommend payload for a user document.
 * `overrides` lets a single request tweak weights or preferences (the app's
 * filter sheet) without persisting the change to the student's saved profile.
 */
function buildRecommendPayload(user, overrides = {}) {
  const preferences = { ...mapPreferences(user.preferences), ...toWireKeys(overrides.preferences) };
  const weights = { ...mapWeights(user.weights), ...toWireKeys(overrides.weights) };

  return definedOnly({
    profile: mapProfile(user.profile),
    preferences,
    weights,
    k: overrides.k || 10,
    include_reach: overrides.includeReach === undefined ? true : Boolean(overrides.includeReach),
    max_per_college: overrides.maxPerCollege === undefined ? 2 : Number(overrides.maxPerCollege),
    explain: true,
  });
}

module.exports = {
  buildRecommendPayload,
  mapProfile,
  mapPreferences,
  mapWeights,
  FEATURE_KEYS,
  EXAMS,
};
