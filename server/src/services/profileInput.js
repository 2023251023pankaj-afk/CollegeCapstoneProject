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
 * the fields the request did not mention.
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
    const score = toNumber(entry.score, { field: `${exam}.score` });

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

  const marks10 = toNumber(body.marks10, { min: 0, max: 100, field: 'marks10' });
  const marks12 = toNumber(body.marks12, { min: 0, max: 100, field: 'marks12' });
  if (marks10 !== undefined) profile.marks10 = marks10;
  if (marks12 !== undefined) profile.marks12 = marks12;

  const exams = parseExams(body.exams);
  if (exams !== undefined) profile.exams = exams;

  const category = oneOf(body.category, CATEGORIES, { field: 'category' });
  if (category !== undefined) profile.category = category;

  const pwd = toBoolean(body.pwd);
  if (pwd !== undefined) profile.pwd = pwd;

  const gender = oneOf(body.gender, GENDERS, { field: 'gender' });
  if (gender !== undefined) profile.gender = gender;

  const domicileState = cleanString(body.domicileState, { maxLength: 60 });
  if (domicileState !== undefined) profile.domicileState = domicileState;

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

  const income = toNumber(body.familyIncomeLpa, { min: 0, max: 10000, field: 'familyIncomeLpa' });
  if (income !== undefined) profile.familyIncomeLpa = income;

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

  const maxFee = toNumber(body.maxAnnualFeeInr, { min: 0, max: 100000000, field: 'maxAnnualFeeInr' });
  if (maxFee !== undefined) preferences.maxAnnualFeeInr = maxFee;

  const maxDistance = toNumber(body.maxDistanceKm, { min: 1, max: 20000, field: 'maxDistanceKm' });
  if (maxDistance !== undefined) preferences.maxDistanceKm = maxDistance;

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
