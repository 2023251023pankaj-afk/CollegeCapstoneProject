'use strict';

const {
  ValidationError,
  cleanString,
  toNumber,
  toStringArray,
  oneOf,
  toBoolean,
} = require('../utils/validators');

/**
 * Parses and validates the student profile / preferences / priority payload
 * sent by the app's onboarding flow.
 *
 * Only keys actually present in the body are returned, so the same endpoint
 * serves "save step 2 of onboarding" and "change one slider" without wiping
 * the fields the request did not mention. An optional field sent as null is
 * present: it means the student cleared it.
 */

const CATEGORIES = ['GENERAL', 'EWS', 'OBC', 'SC', 'ST'];
const GENDERS = ['M', 'F', 'O'];
// CUET_UG is carried as a score rather than a rank: the central universities
// publish a merit score, not a closing rank.
const EXAMS = ['JEE_MAIN', 'JEE_ADVANCED', 'NEET_UG', 'STATE_CET', 'CUET_UG'];
const STREAMS = [
  'Engineering',
  'Medical',
  'Commerce',
  'Science',
  'Computer Applications',
  'Arts & Humanities',
  'Teacher Education',
];
const COLLEGE_TYPES = ['Government', 'Private', 'Deemed'];
const WEIGHT_KEYS = ['cutoffSafety', 'distance', 'fees', 'placement', 'environment', 'reputation'];

function titleCaseMatch(values, allowed, field) {
  if (values === undefined) return undefined;
  return values.map((value) => {
    const match = allowed.find((option) => option.toLowerCase() === String(value).toLowerCase());
    if (!match) {
      throw new ValidationError(`${field} must be one of: ${allowed.join(', ')}`, { field });
    }
    return match;
  });
}

/** Copy one optional field across, keeping "cleared" (null) apart from "not mentioned". */
function take(out, body, key, parsed) {
  if (body[key] === null) out[key] = null;
  else if (parsed !== undefined) out[key] = parsed;
}

function parseExams(input) {
  if (input === undefined || input === null) return undefined;
  if (typeof input !== 'object' || Array.isArray(input)) {
    throw new ValidationError('exams must be an object keyed by exam name', { field: 'exams' });
  }

  const out = {};
  for (const [rawName, rawValue] of Object.entries(input)) {
    const exam = String(rawName).trim().toUpperCase();
    if (!EXAMS.includes(exam)) {
      throw new ValidationError(`Unknown exam "${rawName}". Expected one of: ${EXAMS.join(', ')}`, {
        field: 'exams',
      });
    }
    // An explicit null clears the rank. `continue` here would merely skip the
    // key, and the controller merges over what it already has - so the old
    // rank would survive a deletion and keep filtering the student's results.
    if (rawValue === null) {
      out[exam] = null;
      continue;
    }

    const entry = typeof rawValue === 'object' ? rawValue : { rank: rawValue };
    const parsed = {};
    const rank = toNumber(entry.rank, { min: 1, max: 5000000, field: `${exam}.rank` });
    const percentile = toNumber(entry.percentile, { min: 0, max: 100, field: `${exam}.percentile` });
    // Only CUET is judged on its score, and five papers of 250 is the most it can
    // be. A slip of the finger beyond that would make every CUET course look safe.
    const scoreRange = exam === 'CUET_UG' ? { min: 0, max: 1250 } : {};
    const score = toNumber(entry.score, { ...scoreRange, field: `${exam}.score` });

    if (rank !== undefined) parsed.rank = Math.round(rank);
    if (percentile !== undefined) parsed.percentile = percentile;
    if (score !== undefined) parsed.score = score;
    // Every field blank means the student emptied the form: also a clear.
    out[exam] = Object.keys(parsed).length ? parsed : null;
  }
  return out;
}

function parseProfile(body = {}) {
  const profile = {};

  take(profile, body, 'marks10', toNumber(body.marks10, { min: 0, max: 100, field: 'marks10' }));
  take(profile, body, 'marks12', toNumber(body.marks12, { min: 0, max: 100, field: 'marks12' }));

  const exams = parseExams(body.exams);
  if (exams !== undefined) profile.exams = exams;

  const category = oneOf(body.category, CATEGORIES, { field: 'category' });
  if (category !== undefined) profile.category = category;

  const pwd = toBoolean(body.pwd);
  if (pwd !== undefined) profile.pwd = pwd;

  take(profile, body, 'gender', oneOf(body.gender, GENDERS, { field: 'gender' }));
  take(profile, body, 'domicileState', cleanString(body.domicileState, { maxLength: 60 }));

  if (body.home !== undefined && body.home !== null) {
    const home = {};
    const city = cleanString(body.home.city, { maxLength: 80 });
    const lat = toNumber(body.home.lat, { min: -90, max: 90, field: 'home.lat' });
    const lon = toNumber(body.home.lon, { min: -180, max: 180, field: 'home.lon' });
    if (city !== undefined) home.city = city;
    if (lat !== undefined) home.lat = lat;
    if (lon !== undefined) home.lon = lon;
    if ((lat === undefined) !== (lon === undefined)) {
      throw new ValidationError('home.lat and home.lon must be provided together', { field: 'home' });
    }
    if (Object.keys(home).length) profile.home = home;
  }

  take(profile, body, 'familyIncomeLpa',
    toNumber(body.familyIncomeLpa, { min: 0, max: 10000, field: 'familyIncomeLpa' }));

  return profile;
}

function parsePreferences(body = {}) {
  const preferences = {};

  const branches = toStringArray(body.branches);
  if (branches !== undefined) preferences.branches = branches.map((b) => b.toUpperCase());

  const degrees = toStringArray(body.degrees);
  if (degrees !== undefined) preferences.degrees = degrees;

  const streams = titleCaseMatch(toStringArray(body.streams), STREAMS, 'streams');
  if (streams !== undefined) preferences.streams = streams;

  const collegeTypes = titleCaseMatch(toStringArray(body.collegeTypes), COLLEGE_TYPES, 'collegeTypes');
  if (collegeTypes !== undefined) preferences.collegeTypes = collegeTypes;

  const preferredStates = toStringArray(body.preferredStates);
  if (preferredStates !== undefined) preferences.preferredStates = preferredStates;

  // For these two, null is an answer: "no limit" and "anywhere".
  const maxFee = toNumber(body.maxAnnualFeeInr, { min: 0, max: 100000000, field: 'maxAnnualFeeInr' });
  take(preferences, body, 'maxAnnualFeeInr', maxFee === undefined ? undefined : Math.round(maxFee));
  take(preferences, body, 'maxDistanceKm',
    toNumber(body.maxDistanceKm, { min: 1, max: 20000, field: 'maxDistanceKm' }));

  const hostelRequired = toBoolean(body.hostelRequired);
  if (hostelRequired !== undefined) preferences.hostelRequired = hostelRequired;

  const strictBranch = toBoolean(body.strictBranch);
  if (strictBranch !== undefined) preferences.strictBranch = strictBranch;

  const strictStates = toBoolean(body.strictStates);
  if (strictStates !== undefined) preferences.strictStates = strictStates;

  return preferences;
}

function parseWeights(body = {}) {
  const weights = {};
  for (const key of WEIGHT_KEYS) {
    const value = toNumber(body[key], { min: 0, max: 5, field: key });
    if (value !== undefined) weights[key] = value;
  }
  return weights;
}

/**
 * @returns {{profile: object, preferences: object, weights: object}} partials
 *          containing only the keys the request actually supplied.
 */
function parseProfileInput(body = {}) {
  if (!body || typeof body !== 'object') {
    throw new ValidationError('A JSON body is required');
  }
  return {
    profile: parseProfile(body.profile || {}),
    preferences: parsePreferences(body.preferences || {}),
    weights: parseWeights(body.weights || {}),
  };
}

module.exports = {
  parseProfileInput,
  parseProfile,
  parsePreferences,
  parseWeights,
  parseExams,
  CATEGORIES,
  GENDERS,
  EXAMS,
  STREAMS,
  COLLEGE_TYPES,
  WEIGHT_KEYS,
};
