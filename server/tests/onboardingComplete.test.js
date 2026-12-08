'use strict';

/**
 * The client waits for `onboardingComplete` to flip before it leaves the
 * onboarding flow, so a wrong answer here is not a small bug: it is a button
 * that silently does nothing, forever.
 */

const test = require('node:test');
const assert = require('node:assert/strict');

const { isOnboardingComplete } = require('../src/controllers/profileController');

/** Plain objects are enough - the checker only reads properties. */
function user(profile) {
  return { profile };
}

const home = { city: 'Greater Noida', lat: 28.4744, lon: 77.482 };

test('a home location and a category are enough', () => {
  assert.equal(isOnboardingComplete(user({ category: 'GENERAL', home })), true);
});

test('a student with no rank at all can still finish onboarding', () => {
  // Step 1 tells them in as many words to leave every rank blank if they have
  // not sat the exam yet, and the recommender skips the cutoff check for them.
  const withoutRank = user({ category: 'OBC', home, exams: {}, marks10: 90, marks12: 95 });
  assert.equal(isOnboardingComplete(withoutRank), true);
});

test('a rank alone is not enough - distance needs a home', () => {
  const noHome = user({ category: 'GENERAL', exams: { JEE_MAIN: { rank: 600 } } });
  assert.equal(isOnboardingComplete(noHome), false);
});

test('half a home location does not count', () => {
  assert.equal(
    isOnboardingComplete(user({ category: 'GENERAL', home: { city: 'Noida', lat: 28.5 } })),
    false
  );
});

test('no category means no cutoff list to judge against', () => {
  assert.equal(isOnboardingComplete(user({ home })), false);
});

test('an empty profile is not complete', () => {
  assert.equal(isOnboardingComplete(user({})), false);
  assert.equal(isOnboardingComplete({}), false);
});

test('a mongoose-style exams subdocument is tolerated', () => {
  // The real document exposes toObject(); the checker must not blow up on it.
  const doc = user({
    category: 'SC',
    home,
    exams: { toObject: () => ({ JEE_MAIN: { rank: 4200 } }) },
  });
  assert.equal(isOnboardingComplete(doc), true);
});
