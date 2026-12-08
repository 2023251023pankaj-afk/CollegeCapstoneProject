'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { haversineKm, distanceFromHome } = require('../src/utils/geo');

test('distance between identical points is zero', () => {
  assert.equal(haversineKm(28.6, 77.2, 28.6, 77.2), 0);
});

test('Delhi to Mumbai is roughly 1150 km', () => {
  const km = haversineKm(28.6139, 77.209, 19.076, 72.8777);
  assert.ok(km > 1100 && km < 1200, `expected ~1150 km, got ${km}`);
});

test('distance is symmetric', () => {
  const a = haversineKm(12.97, 77.59, 22.57, 88.36);
  const b = haversineKm(22.57, 88.36, 12.97, 77.59);
  assert.ok(Math.abs(a - b) < 1e-9);
});

test('matches the Python implementation for Greater Noida to Kurukshetra', () => {
  // The ml-service computes 176.0 km for this pair; both sides must agree or
  // the app would show one distance and rank on another.
  const km = haversineKm(28.4744, 77.482, 29.947, 76.818);
  assert.ok(Math.abs(km - 176.0) < 1.0, `expected ~176 km, got ${km}`);
});

test('non-numeric input returns null rather than NaN', () => {
  assert.equal(haversineKm(undefined, 77.2, 28.6, 77.2), null);
  assert.equal(haversineKm('28.6', 77.2, 28.6, 77.2), null);
});

test('distanceFromHome tolerates missing data', () => {
  assert.equal(distanceFromHome(null, { lat: 1, lon: 1 }), null);
  assert.equal(distanceFromHome({ lat: 1, lon: 1 }, null), null);
  assert.equal(distanceFromHome({ lat: 1, lon: 1 }, { lat: 1, lon: 1 }), 0);
});
