'use strict';

const { asyncHandler } = require('../middleware/errorHandler');
const { parseProfileInput } = require('../services/profileInput');

/**
 * Can the recommender rank anything for this student yet?
 *
 * It needs somewhere to measure distance from and a category to pick the
 * right cutoff list with. A rank is deliberately NOT required: a student who has
 * not sat an entrance exam is still shown the courses that admit on class 12
 * marks, the ones that need a rank are left out with a note saying so, and step 1
 * of onboarding explicitly invites them to leave every rank blank.
 *
 * This is a question about *capability*, and it is deliberately separate from
 * the question of whether the student has finished the onboarding flow. The
 * two were once the same flag, which meant the profile became "complete" at
 * step 2 - the moment a home city and category existed - and the client, which
 * swaps navigators the instant this flips, tore the onboarding stack down
 * underneath steps 3 and 4. See `onboardingState` for how the flow is gated now.
 */
function isOnboardingComplete(user) {
  const home = user.profile?.home;
  const hasHome = Number.isFinite(home?.lat) && Number.isFinite(home?.lon);
  return Boolean(hasHome && user.profile?.category);
}

/**
 * Capability is necessary but not sufficient. The flag also requires the
 * client to say it has finished the flow (the last onboarding step sends
 * `completeOnboarding: true`), so that reaching the minimum viable profile
 * part-way through does not eject the student from the remaining steps.
 * Once true it stays true - later edits must never demote a finished user
 * back into onboarding.
 */
function onboardingState(user, body) {
  if (user.onboardingComplete) return true;
  return body?.completeOnboarding === true && isOnboardingComplete(user);
}

/**
 * Merge a parsed patch into the user document, so each onboarding step can save
 * independently.
 *
 * Every write goes through user.set() with an explicit path, and that detail
 * matters more than it looks. Assigning into a nested subdocument - whether
 * by Object.assign(user.preferences, patch) or user.profile.home = {...} -
 * updates the in-memory object but does NOT mark the path modified, so
 * user.save() writes nothing. The failure is silent and actively
 * misleading: the response is built from the same in-memory document,
 * so it echoes the new values back and the client displays the edit as
 * saved, while the database still holds the old ones. Recommendations, which
 * are computed from a freshly loaded document, then quietly keep using the
 * stale profile. A new user is unaffected because Mongoose writes the whole
 * document on first save, so onboarding appears to work and only later
 * edits are lost.
 */
function applyProfileUpdate(user, parsed) {
  const plain = (value) => value?.toObject?.() ?? value ?? {};
  const { exams, home, ...rest } = parsed.profile || {};

  for (const [key, value] of Object.entries(rest)) {
    // undefined removes the field, which is what clearing it means here.
    user.set(`profile.${key}`, value === null ? undefined : value);
  }

  if (exams) {
    // A null entry is a deletion, not a value to store.
    const merged = { ...plain(user.profile.exams), ...exams };
    for (const [key, value] of Object.entries(merged)) {
      if (value === null || value === undefined) delete merged[key];
    }
    user.set('profile.exams', merged);
  }

  if (home) {
    const current = plain(user.profile.home);
    // A new city sent on its own must not keep the old city's coordinates, or
    // every distance would still be measured from the place the student left.
    const movedCity = home.lat === undefined && home.city !== undefined && home.city !== current.city;
    user.set('profile.home', movedCity ? home : { ...current, ...home });
  }

  // null is stored as it is: for the fee and distance limits it is the answer
  // "no limit", which the app has to tell apart from a question not answered yet.
  for (const [key, value] of Object.entries(parsed.preferences || {})) {
    user.set(`preferences.${key}`, value);
  }
  for (const [key, value] of Object.entries(parsed.weights || {})) user.set(`weights.${key}`, value);
}

const getProfile = asyncHandler(async (req, res) => {
  const { profile, preferences, weights, onboardingComplete } = req.user;
  res.json({ profile, preferences, weights, onboardingComplete });
});

const updateProfile = asyncHandler(async (req, res) => {
  const parsed = parseProfileInput(req.body);
  const user = req.user;

  applyProfileUpdate(user, parsed);
  user.onboardingComplete = onboardingState(user, req.body);
  await user.save();

  res.json({
    profile: user.profile,
    preferences: user.preferences,
    weights: user.weights,
    onboardingComplete: user.onboardingComplete,
  });
});

module.exports = {
  getProfile, updateProfile, applyProfileUpdate, onboardingState, isOnboardingComplete,
};
