'use strict';

const { distanceFromHome } = require('../utils/geo');

/**
 * Builds the side-by-side comparison table for the app's Compare screen.
 *
 * The interesting part is `bestIndex`: each row knows whether a bigger or a
 * smaller number is better (fees and NIRF rank are better when lower, packages
 * and ratings when higher), so the UI can highlight the winning cell without
 * re-implementing that knowledge per row.
 */

const CATEGORY_ORDER = ['GENERAL', 'EWS', 'OBC', 'SC', 'ST', 'PWD'];
// Row labels are read by students, so the two shouted codes are written out.
const CATEGORY_NAMES = { GENERAL: 'General', PWD: 'PwD' };

/**
 * The newest year's closing ranks, from the list this student is judged on.
 *
 * NITs and state colleges keep separate lists for home-state and other-state
 * students, and the two can be thousands of ranks apart. This is the rule the
 * recommender uses (`resolve_quota` in features.py), so the table agrees with
 * the cards.
 */
function latestClosingRanks(program, { collegeState, domicileState } = {}) {
  const ranks = program.closingRanks || program.closing_ranks || {};
  const years = Object.keys(ranks).sort().reverse();
  if (!years.length) return { year: null, byCategory: {} };

  const year = years[0];
  const byQuota = ranks[year] || {};
  const tidy = (state) => String(state || '').trim().toLowerCase();
  const own = tidy(domicileState) && tidy(domicileState) === tidy(collegeState) ? 'HS' : 'OS';
  const quota = ['AI', own, ...Object.keys(byQuota)].find((name) => byQuota[name]);
  return { year, quota, byCategory: byQuota[quota] || {} };
}

function averageEnvironment(environment) {
  if (!environment) return null;
  const values = Object.values(environment).filter((v) => typeof v === 'number');
  if (!values.length) return null;
  return Number((values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(2));
}

function pickBest(values, betterWhen) {
  if (!betterWhen) return null;
  let bestIndex = null;
  let bestValue = null;
  values.forEach((value, index) => {
    if (typeof value !== 'number' || Number.isNaN(value)) return;
    if (bestValue === null ||
        (betterWhen === 'higher' && value > bestValue) ||
        (betterWhen === 'lower' && value < bestValue)) {
      bestValue = value;
      bestIndex = index;
    }
  });
  return bestIndex;
}

/**
 * Every column that holds the best value. Ties are shared rather than handed
 * to whichever column happens to come first, and a row where every value is
 * the same has no winner at all.
 */
function pickBestAll(values, betterWhen) {
  if (!betterWhen) return [];
  const numeric = values.filter((v) => typeof v === 'number' && !Number.isNaN(v));
  if (numeric.length < 2) return [];
  const best = betterWhen === 'higher' ? Math.max(...numeric) : Math.min(...numeric);
  const winners = values
    .map((v, i) => (v === best ? i : null))
    .filter((i) => i !== null);
  return winners.length === numeric.length ? [] : winners;
}

// Which section of the Compare screen a row belongs to.
const GROUPS = {
  type: 'Admission', exam: 'Admission', nirf: 'Admission', naac: 'Admission', seats: 'Admission',
  annualFee: 'Cost', hostelFee: 'Cost', firstYearCost: 'Cost',
  placementPercent: 'Placements', medianPackage: 'Placements',
  avgPackage: 'Placements', highestPackage: 'Placements',
  distance: 'Campus', location: 'Campus', environment: 'Campus', safety: 'Campus', hostelMess: 'Campus',
};

function row(key, label, format, betterWhen, values) {
  return {
    key, label, format, betterWhen, values,
    group: GROUPS[key] || (key.startsWith('cutoff_') ? 'Cutoffs' : 'Other'),
    bestIndex: pickBest(values, betterWhen),
    bestIndexes: pickBestAll(values, betterWhen),
  };
}

const EXAM_NAMES = {
  JEE_MAIN: 'JEE Main', JEE_ADVANCED: 'JEE Advanced', NEET_UG: 'NEET UG',
  STATE_CET: 'State CET', CUET_UG: 'CUET UG',
};

/** How a student actually gets into this programme, in words. */
function admissionRoute(college, program) {
  const admission = program.admission || {};
  const exam = EXAM_NAMES[admission.exam || college.exam] || admission.exam || college.exam;
  switch (admission.channel) {
    case 'EXAM_OR_MERIT': return `${exam || 'Entrance rank'} or class 12 marks`;
    case 'MERIT_12': return 'Class 12 merit list';
    case 'DIRECT': return 'Class 12 minimum marks';
    case 'EXAM_SCORE': return exam || 'Entrance score';
    default: return exam || 'Entrance rank';
  }
}

/** How to read the closing ranks in the table, or null when it has none. */
function quotaNote(rankExams, domicileState) {
  if (!rankExams.size) return null;
  const list = domicileState
    ? `Closing ranks are from the list you fall under as a student from ${domicileState}.`
    : 'Where a college keeps separate lists, the closing ranks are for students from other states.';
  return rankExams.size > 1
    ? `${list} They come from different entrance exams, so do not read one against another.`
    : list;
}

/**
 * @param {Array<{college: object, program: object}>} entries
 * @param {{lat:number, lon:number}} [home] student's home coordinates
 * @param {string} [domicileState] decides which quota's closing ranks apply
 */
function buildComparison(entries, home = null, domicileState = null) {
  const columns = entries.map(({ college, program }) => ({
    programId: program.programId || program.program_id,
    collegeId: college.collegeId,
    name: college.name,
    shortName: college.shortName || college.name,
    branch: program.branch,
    branchCode: program.branchCode,
    branchShort: program.branchShort,
    degree: program.degree,
    city: college.city,
    state: college.state,
    type: college.type,
  }));

  const placement = entries.map(({ college }) => college.placement || {});
  const accreditation = entries.map(({ college }) => college.accreditation || {});
  const environments = entries.map(({ college }) => college.environment || {});
  const cutoffs = entries.map(({ college, program }) =>
    latestClosingRanks(program, { collegeState: college.state, domicileState }));
  const rankExams = new Set(
    entries
      .filter((_, index) => cutoffs[index].year)
      .map(({ college, program }) => program.admission?.exam || college.exam)
  );

  const rows = [
    row('type', 'Institute type', 'text', null, entries.map(({ college }) => college.type)),
    row('location', 'Location', 'text', null,
      entries.map(({ college }) => `${college.city}, ${college.state}`)),
    row('exam', 'How you get in', 'text', null,
      entries.map(({ college, program }) => admissionRoute(college, program))),
    row('annualFee', 'Annual fee', 'inr', 'lower',
      entries.map(({ program }) => program.annualFeeInr)),
    row('hostelFee', 'Hostel fee (year)', 'inr', 'lower',
      entries.map(({ program }) => program.hostelFeeInr)),
    row('firstYearCost', 'First-year cost with hostel', 'inr', 'lower',
      entries.map(({ program }) => (program.annualFeeInr || 0) + (program.hostelFeeInr || 0))),
    row('placementPercent', 'Students placed', 'percent', 'higher',
      placement.map((p) => p.placementPercent)),
    row('medianPackage', 'Median package', 'lpa', 'higher',
      placement.map((p) => p.medianPackageLpa)),
    row('avgPackage', 'Average package', 'lpa', 'higher',
      placement.map((p) => p.avgPackageLpa)),
    row('highestPackage', 'Highest package', 'lpa', 'higher',
      placement.map((p) => p.highestPackageLpa)),
    row('nirf', 'NIRF rank', 'rank', 'lower', accreditation.map((a) => a.nirfRank)),
    row('naac', 'NAAC grade', 'text', null, accreditation.map((a) => a.naacGrade)),
    row('environment', 'Campus environment', 'rating', 'higher',
      environments.map(averageEnvironment)),
    row('safety', 'Safety rating', 'rating', 'higher', environments.map((e) => e.safety)),
    row('hostelMess', 'Hostel and mess', 'rating', 'higher', environments.map((e) => e.hostelMess)),
    row('seats', 'Seats', 'number', 'higher', entries.map(({ program }) => program.seats)),
  ];

  if (home && typeof home.lat === 'number' && typeof home.lon === 'number') {
    const distances = entries.map(({ college }) => {
      const km = distanceFromHome(home, college.location);
      return km === null ? null : Number(km.toFixed(1));
    });
    rows.splice(2, 0, row('distance', 'Distance from home', 'km', 'lower', distances));
  }

  // One cutoff row per category actually present in the data. These have no
  // winner: a lower closing rank means a college is harder to get into, which is
  // not better for the student, and ranks from two exams are different scales.
  const presentCategories = CATEGORY_ORDER.filter((category) =>
    cutoffs.some((cutoff) => cutoff.byCategory && cutoff.byCategory[category] !== undefined)
  );
  for (const category of presentCategories) {
    rows.push(
      row(
        `cutoff_${category}`,
        `Closing rank (${CATEGORY_NAMES[category] || category})`,
        'rank',
        null,
        cutoffs.map((cutoff) => cutoff.byCategory[category] ?? null)
      )
    );
  }

  return {
    columns,
    rows,
    cutoffYear: cutoffs.find((c) => c.year)?.year || null,
    quotaNote: quotaNote(rankExams, domicileState),
  };
}

module.exports = {
  buildComparison, latestClosingRanks, averageEnvironment, pickBest, pickBestAll, admissionRoute,
};
