'use strict';

const fs = require('fs');

const config = require('../config');
const { asyncHandler } = require('../middleware/errorHandler');

let cache = null;

/** One record of the events file (snake_case) in the shape the app reads. */
function toEvent(raw) {
  return {
    eventId: raw.event_id,
    title: raw.title,
    authority: raw.authority,
    exam: raw.exam,
    // JoSAA allots the IIT seats as well, so its dates matter just as much to a
    // student with a JEE Advanced rank.
    exams: raw.authority === 'JoSAA' ? ['JEE_MAIN', 'JEE_ADVANCED'] : [raw.exam],
    date: raw.date,
    isPlaceholder: Boolean(raw.is_placeholder),
    note: raw.note,
  };
}

function loadEvents() {
  if (cache) return cache;
  try {
    cache = JSON.parse(fs.readFileSync(config.eventsPath, 'utf8')).map(toEvent);
    return cache;
  } catch (error) {
    // Not cached, so the calendar comes back once the file can be read again.
    console.warn(`[reminders] could not read ${config.eventsPath}: ${error.message}`);
    return [];
  }
}

/**
 * Today in India, as YYYY-MM-DD. The counselling dates are Indian ones, and in
 * UTC it stays yesterday until 5:30 in the morning. India has no summer time, so
 * the offset is fixed.
 */
function todayInIndia(now = new Date()) {
  return new Date(now.getTime() + 330 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * Shape the calendar for the app: each event carries `isPast`, upcoming dates
 * come first (soonest first) and past ones follow (most recent first), so a
 * student opening the screen after a season ends is not greeted by a wall of
 * dates that have already gone.
 *
 * `allPast` lets the app say plainly that the season is over and the next
 * year's schedule is not out yet, instead of offering reminders it cannot set.
 */
function buildCalendar(events, { exam = null, upcomingOnly = false, today } = {}) {
  const day = today || todayInIndia();
  let list = events.map((event) => ({ ...event, isPast: event.date < day }));
  if (exam) list = list.filter((event) => (event.exams || [event.exam]).includes(exam));
  if (upcomingOnly) list = list.filter((event) => !event.isPast);

  const upcoming = list.filter((e) => !e.isPast).sort((a, b) => a.date.localeCompare(b.date));
  const past = list.filter((e) => e.isPast).sort((a, b) => b.date.localeCompare(a.date));
  const allPast = list.length > 0 && upcoming.length === 0;
  const seasons = [...new Set(list.map((e) => e.date.slice(0, 4)))].sort();

  return {
    items: [...upcoming, ...past],
    upcomingCount: upcoming.length,
    allPast,
    seasonNote: allPast
      ? `The ${seasons.join('/')} counselling season is over. Next year's official dates are not ` +
        'announced yet, so these past dates are shown for reference only.'
      : null,
    disclaimer:
      'These dates are illustrative placeholders. Always confirm against the official ' +
      'JoSAA / CSAB / MCC or state counselling schedule.',
  };
}

/**
 * Counselling calendar for the app's reminder screen. The app schedules local
 * notifications from this list, so it stays a plain read-only feed.
 *
 * `?exam=JEE_MAIN` narrows it to the rounds that matter for one student;
 * `?upcoming=true` drops dates that have already passed.
 */
const listReminders = asyncHandler(async (req, res) => {
  const exam = req.query.exam ? String(req.query.exam).trim().toUpperCase() : null;
  const upcomingOnly = ['1', 'true', 'yes'].includes(String(req.query.upcoming).toLowerCase());
  res.json(buildCalendar(loadEvents(), { exam, upcomingOnly }));
});

module.exports = { listReminders, loadEvents, buildCalendar, todayInIndia };
