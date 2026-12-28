'use strict';

/**
 * Regression tests for silently discarded profile edits.
 *
 * The controller once merged updates with `Object.assign(user.preferences, …)`
 * and `user.profile.home = {…}`. Both update the in-memory subdocument without
 * marking the path modified, so `user.save()` issued no write. Nothing failed
 * visibly: the JSON response is built from the same in-memory document, so the
 * app displayed the edit as saved while MongoDB kept the old values, and
 * recommendations - computed from a freshly loaded document - silently kept
 * ranking against the profile the student thought they had replaced.
 *
 * Asserting the values changed is therefore NOT enough; these tests assert the
 * document is dirty, because that is what decides whether anything is written.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const User = require('../src/models/User');
const { applyProfileUpdate } = require('../src/controllers/profileController');

/** A user as loaded from the database: populated, and not new or modified. */
function savedUser() {
  const user = new User({ name: 'Simran', email: 's@example.com', passwordHash: 'x' });
  user.set('profile.category', 'GENERAL');
  user.set('profile.home', { city: 'Greater Noida', lat: 28.4744, lon: 77.482 });
  user.set('preferences.branches', ['CSE', 'IT']);
  user.set('weights.distance', 3);
  user.$isNew = false;
  mongoose.Document.prototype.$__reset.call(user);
  user.unmarkModified('name');
  user.unmarkModified('email');
  user.unmarkModified('passwordHash');
  return user;
}

test('changing the home city marks the document dirty so it is written', () => {
  const user = savedUser();
  applyProfileUpdate(user, { profile: { home: { city: 'Kolkata', lat: 22.5726, lon: 88.3639 } } });

  assert.equal(user.profile.home.city, 'Kolkata', 'value updated in memory');
  assert.ok(user.isModified('profile'), 'profile must be marked modified, or save() writes nothing');
  assert.ok(user.modifiedPaths().includes('profile.home'));
});

test('coordinates sent on their own keep the city already saved', () => {
  const user = savedUser();
  applyProfileUpdate(user, { profile: { home: { lat: 28.5, lon: 77.5 } } });
  assert.equal(user.profile.home.city, 'Greater Noida');
  assert.equal(user.profile.home.lat, 28.5);
});

test('a new city sent on its own drops the old coordinates', () => {
  // Keeping them would measure every distance from the city the student left,
  // under the name of the one they moved to.
  const user = savedUser();
  applyProfileUpdate(user, { profile: { home: { city: 'Kolkata' } } });
  assert.equal(user.profile.home.city, 'Kolkata');
  assert.equal(user.profile.home.lat, undefined);
  assert.equal(user.profile.home.lon, undefined);
});

test('repeating the same city changes nothing', () => {
  const user = savedUser();
  applyProfileUpdate(user, { profile: { home: { city: 'Greater Noida' } } });
  assert.equal(user.profile.home.lat, 28.4744);
});

test('clearing an optional answer removes it and writes the change', () => {
  const user = savedUser();
  user.set('profile.marks12', 74);
  user.set('profile.gender', 'F');
  mongoose.Document.prototype.$__reset.call(user);

  applyProfileUpdate(user, { profile: { marks12: null, gender: null } });

  assert.equal(user.profile.marks12, undefined);
  assert.equal(user.profile.gender, undefined);
  assert.ok(user.modifiedPaths().includes('profile.marks12'));
  assert.equal(user.validateSync(), undefined, 'the cleared document can still be saved');
});

test('"no limit" replaces a saved fee or distance limit', () => {
  const user = savedUser();
  user.set('preferences.maxAnnualFeeInr', 200000);
  user.set('preferences.maxDistanceKm', 500);
  mongoose.Document.prototype.$__reset.call(user);

  applyProfileUpdate(user, { preferences: { maxAnnualFeeInr: null, maxDistanceKm: null } });

  // null and not undefined: the app shows "No limit" for one, and its default
  // answer to a question not asked yet for the other.
  assert.equal(user.preferences.maxAnnualFeeInr, null);
  assert.equal(user.preferences.maxDistanceKm, null);
  assert.ok(user.modifiedPaths().includes('preferences.maxAnnualFeeInr'));
  assert.equal(user.validateSync(), undefined);
});

test('changing preferences marks the document dirty', () => {
  const user = savedUser();
  applyProfileUpdate(user, {
    preferences: { branches: ['CSE', 'IT', 'ME'], collegeTypes: ['Government', 'Private'] },
  });

  assert.deepEqual(user.preferences.branches.slice(), ['CSE', 'IT', 'ME']);
  assert.deepEqual(user.preferences.collegeTypes.slice(), ['Government', 'Private']);
  assert.ok(user.isModified('preferences'), 'preferences must be marked modified');
  assert.ok(user.modifiedPaths().includes('preferences.branches'));
});

test('changing a priority weight marks the document dirty', () => {
  const user = savedUser();
  applyProfileUpdate(user, { weights: { distance: 5 } });
  assert.equal(user.weights.distance, 5);
  assert.ok(user.isModified('weights'));
});

test('changing scalar profile fields marks the document dirty', () => {
  const user = savedUser();
  applyProfileUpdate(user, { profile: { category: 'OBC', marks12: 74, domicileState: 'West Bengal' } });

  assert.equal(user.profile.category, 'OBC');
  assert.equal(user.profile.domicileState, 'West Bengal');
  assert.ok(user.isModified('profile'));
  assert.ok(user.modifiedPaths().includes('profile.category'));
});

test('adding one exam rank keeps the ranks already recorded', () => {
  const user = savedUser();
  user.set('profile.exams', { JEE_MAIN: { rank: 600 } });
  mongoose.Document.prototype.$__reset.call(user);

  applyProfileUpdate(user, { profile: { exams: { NEET_UG: { rank: 9000 } } } });

  assert.equal(user.profile.exams.JEE_MAIN.rank, 600, 'existing rank survives');
  assert.equal(user.profile.exams.NEET_UG.rank, 9000, 'new rank added');
  assert.ok(user.isModified('profile'));
});

test('Object.assign into a subdocument does not mark it modified', () => {
  // Pinning the original defect, so nobody reintroduces the old merge.
  const user = savedUser();
  Object.assign(user.preferences, { branches: ['CSE', 'IT', 'ME'] });

  assert.deepEqual(user.preferences.branches.slice(), ['CSE', 'IT', 'ME'], 'memory changes...');
  assert.equal(user.isModified('preferences'), false, '...but Mongoose would write nothing');
});

test('an explicit null clears a rank instead of leaving the old one behind', () => {
  // Switching stream, or emptying the field, must actually remove the rank -
  // a stale rank keeps filtering results against an exam the student no
  // longer claims to have sat.
  const user = savedUser();
  user.set('profile.exams', { JEE_MAIN: { rank: 600 }, NEET_UG: { rank: 9000 } });
  mongoose.Document.prototype.$__reset.call(user);

  applyProfileUpdate(user, { profile: { exams: { JEE_MAIN: null } } });

  assert.equal(user.profile.exams.JEE_MAIN, undefined, 'cleared rank is gone');
  assert.equal(user.profile.exams.NEET_UG.rank, 9000, 'the other rank survives');
  assert.ok(user.isModified('profile'));
});
