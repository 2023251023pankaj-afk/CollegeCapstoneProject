'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { buildCalendar, loadEvents, todayInIndia } = require('../src/controllers/reminderController');

const EVENTS = [
  { eventId: 'a', exam: 'JEE_MAIN', date: '2026-06-03', title: 'JoSAA opens' },
  { eventId: 'b', exam: 'JEE_MAIN', date: '2026-07-17', title: 'JoSAA round 5' },
  { eventId: 'c', exam: 'NEET_UG', date: '2026-09-07', title: 'MCC mop-up' },
];

test('every event is marked past or upcoming against today', () => {
  const cal = buildCalendar(EVENTS, { today: '2026-07-01' });
  const byId = Object.fromEntries(cal.items.map((e) => [e.eventId, e.isPast]));
  assert.deepEqual(byId, { a: true, b: false, c: false });
  assert.equal(cal.upcomingCount, 2);
});

test('upcoming dates come first, soonest first; past dates follow', () => {
  const cal = buildCalendar(EVENTS, { today: '2026-07-01' });
  assert.deepEqual(cal.items.map((e) => e.eventId), ['b', 'c', 'a']);
});

test('after the season every date is past and the app is told why', () => {
  const cal = buildCalendar(EVENTS, { today: '2026-12-08' });
  assert.equal(cal.allPast, true);
  assert.equal(cal.upcomingCount, 0);
  assert.match(cal.seasonNote, /2026 counselling season is over/);
  assert.deepEqual(cal.items.map((e) => e.eventId), ['c', 'b', 'a']);
});

test('during the season there is no season note', () => {
  const cal = buildCalendar(EVENTS, { today: '2026-05-01' });
  assert.equal(cal.allPast, false);
  assert.equal(cal.seasonNote, null);
});

test('exam and upcoming filters still work', () => {
  assert.deepEqual(buildCalendar(EVENTS, { exam: 'NEET_UG', today: '2026-07-01' }).items.map((e) => e.eventId), ['c']);
  assert.deepEqual(buildCalendar(EVENTS, { upcomingOnly: true, today: '2026-08-01' }).items.map((e) => e.eventId), ['c']);
});

test('every event in the real file reaches the app with an id of its own', () => {
  // The file says event_id and the app reads eventId. Unmapped, every event had
  // the id undefined, so setting one reminder marked all of them as set.
  const events = loadEvents();
  assert.ok(events.length > 0);
  assert.equal(new Set(events.map((e) => e.eventId)).size, events.length);
  assert.ok(events.every((e) => typeof e.eventId === 'string' && e.eventId));
});

test('JoSAA dates are listed for JEE Advanced as well as JEE Main', () => {
  const ids = (exam) => buildCalendar(loadEvents(), { exam }).items;
  const josaa = loadEvents().filter((e) => e.authority === 'JoSAA').length;
  assert.equal(ids('JEE_ADVANCED').length, josaa);
  assert.ok(ids('JEE_ADVANCED').every((e) => e.authority === 'JoSAA'), 'CSAB has no IIT seats');
  assert.ok(ids('JEE_MAIN').length > josaa, 'JEE Main has the CSAB round too');
});

test('today is the date in India, not in UTC', () => {
  // 1 am on 4 June in India is still 3 June in UTC.
  assert.equal(todayInIndia(new Date('2026-06-03T19:30:00Z')), '2026-06-04');
  assert.equal(todayInIndia(new Date('2026-06-03T18:29:59Z')), '2026-06-03');
});
