'use strict';

/**
 * Regression test for a navigator crash.
 *
 * `onboardingComplete` was once set purely from profile capability (a home
 * location plus a category). Those exist by the end of step 2, so the flag
 * flipped there; the client swaps from the onboarding stack to the main app
 * the moment it flips; and step 2's own "next" call then tried to navigate to
 * a screen that had just been unmounted:
 *
 *   The action 'NAVIGATE' with payload {"name":"Preferences"} was not
 *   handled by any navigator.
 *
 * The flag now needs capability AND an explicit signal from the client that
 * the flow is finished. These tests exercise the controller's gating rule
 * directly, without a database.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { isOnboardingComplete } = require('../src/controllers/profileController');

const home = { city: 'Greater Noida', lat: 28.4744, lon: 77.482 };

/** The rule as applied in updateProfile. */
function gate(user, body) {
  const finishedFlow = user.onboardingComplete || body?.completeOnboarding === true;
  return isOnboardingComplete(user) && finishedFlow;
}

test('step 2 does not complete onboarding, even once the profile is usable', () => {
  const user = { onboardingComplete: false, profile: { category: 'GENERAL', home } };
  assert.equal(isOnboardingComplete(user), true, 'the recommender could run...');
  assert.equal(gate(user, { profile: {} }), false, '...but the flow is not finished');
});

test('the final step completes onboarding', () => {
  const user = { onboardingComplete: false, profile: { category: 'GENERAL', home } };
  assert.equal(gate(user, { weights: {}, completeOnboarding: true }), true);
});

test('a rankless student can still finish - the earlier fix is preserved', () => {
  const user = { onboardingComplete: false, profile: { category: 'OBC', home, exams: {} } };
  assert.equal(gate(user, { weights: {}, completeOnboarding: true }), true);
});

test('finishing the flow without a usable profile does not complete onboarding', () => {
  const noHome = { onboardingComplete: false, profile: { category: 'GENERAL' } };
  assert.equal(gate(noHome, { completeOnboarding: true }), false);
});

test('a completed user stays completed when editing later', () => {
  // Editing a single field must never demote someone back into onboarding.
  const user = { onboardingComplete: true, profile: { category: 'SC', home } };
  assert.equal(gate(user, { profile: { category: 'ST' } }), true);
});

test('completeOnboarding must be exactly true, not merely truthy', () => {
  const user = { onboardingComplete: false, profile: { category: 'GENERAL', home } };
  assert.equal(gate(user, { completeOnboarding: 'yes' }), false);
  assert.equal(gate(user, { completeOnboarding: 1 }), false);
});
