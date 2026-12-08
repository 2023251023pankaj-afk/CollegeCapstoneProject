'use strict';

const { asyncHandler } = require('../middleware/errorHandler');
const { parseProfileInput } = require('../services/profileInput');

/**
 * Can the recommender rank anything for this student yet?
 *
 * It needs somewhere to measure distance from and a category to pick the
 * right cutoff list with. A rank is deliberately NOT required: the
 * recommender handles a rankless student by design - it skips the cutoff
 * check, scores `cutoff_safety` as a neutral 0.5, and reports which colleges
 * it could not judge - and step 1 of onboarding explicitly invites a student
 * who has not sat their exam yet to leave every rank blank.
 *
 * This is a question about *capability*, and it is deliberately separate from
 * the question of whether the student has finished the onboarding flow. The
 * two were once the same flag, which meant the profile became "complete" at
 * step 2 - the moment a home city and category existed - and the client, which
 * swaps navigators the instant this flips, tore the onboarding stack down
 * underneath steps 3 and 4. See `updateProfile` for how the flow is gated now.
 */
function isOnboardingComplete(user) {
  const hasHome = Boolean(user.profile?.home?.lat && user.profile?.home?.lon);
  const hasCategory = Boolean(user.profile?.category);
  return Boolean(hasHome && hasCategory);
}

const getProfile = asyncHandler(async (req, res) => {
  const { profile, preferences, weights, onboardingComplete } = req.user;
  res.json({ profile, preferences, weights, onboardingComplete });
});

const updateProfile = asyncHandler(async (req, res) => {
  const parsed = parseProfileInput(req.body);
  const user = req.user;

  // Merge rather than replace so each onboarding step can save independently.
  //
  // Every write goes through user.set() with an explicit path, and that detail
  // matters more than it looks. Assigning into a nested subdocument - whether
  // by Object.assign(user.preferences, patch) or user.profile.home = {...} -
  // updates the in-memory object but does NOT mark the path modified, so
  // user.save() writes nothing. The failure is silent and actively
  // misleading: the response below is built from the same in-memory document,
  // so it echoes the new values back and the client displays the edit as
  // saved, while the database still holds the old ones. Recommendations, which
  // are computed from a freshly loaded document, then quietly keep using the
  // stale profile. A new user is unaffected because Mongoose writes the whole
  // document on first save, so onboarding appears to work and only later
  // edits are lost.
  const setAll = (prefix, patch) => {
    for (const [key, value] of Object.entries(patch)) user.set(`${prefix}.${key}`, value);
  };
  const mergedSubdoc = (current, patch) => ({
    ...(current?.toObject?.() ?? current ?? {}),
    ...patch,
  });

  if (Object.keys(parsed.profile).length) {
    const { exams, home, ...rest } = parsed.profile;
    setAll('profile', rest);
    if (exams) {
      // A null entry is a deletion, not a value to store.
      const merged = mergedSubdoc(user.profile.exams, exams);
      for (const [key, value] of Object.entries(merged)) {
        if (value === null || value === undefined) delete merged[key];
      }
      user.set('profile.exams', merged);
    }
    if (home) user.set('profile.home', mergedSubdoc(user.profile.home, home));
  }
  setAll('preferences', parsed.preferences);
  setAll('weights', parsed.weights);

  // Capability is necessary but not sufficient. The flag also requires the
  // client to say it has finished the flow (the last onboarding step sends
  // `completeOnboarding: true`), so that reaching the minimum viable profile
  // part-way through does not eject the student from the remaining steps.
  // Once true it stays true - later edits must never demote a finished user
  // back into onboarding.
  const finishedFlow = user.onboardingComplete || req.body?.completeOnboarding === true;
  user.onboardingComplete = isOnboardingComplete(user) && finishedFlow;
  await user.save();

  res.json({
    profile: user.profile,
    preferences: user.preferences,
    weights: user.weights,
    onboardingComplete: user.onboardingComplete,
  });
});

module.exports = { getProfile, updateProfile, isOnboardingComplete };
