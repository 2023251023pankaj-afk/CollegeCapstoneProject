'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildComparison,
  latestClosingRanks,
  averageEnvironment,
  pickBest,
} = require('../src/services/comparison');

function college(overrides = {}) {
  return {
    collegeId: 'test-college',
    name: 'Test Institute of Technology',
    shortName: 'Test IT',
    type: 'Government',
    city: 'Kanpur',
    state: 'Uttar Pradesh',
    exam: 'JEE_MAIN',
    location: { lat: 26.5123, lon: 80.2329 },
    accreditation: { nirfRank: 40, naacGrade: 'A' },
    placement: {
      placementPercent: 85,
      medianPackageLpa: 10,
      avgPackageLpa: 12,
      highestPackageLpa: 45,
    },
    environment: {
      infrastructure: 4, hostelMess: 4, facultyStudentRatio: 4,
      safety: 4, extracurricular: 4, studentRating: 4,
    },
    ...overrides,
  };
}

function program(overrides = {}) {
  return {
    programId: 'test-college--cse',
    branch: 'Computer Science and Engineering',
    branchCode: 'CSE',
    degree: 'B.Tech',
    annualFeeInr: 150000,
    hostelFeeInr: 50000,
    seats: 120,
    closingRanks: { 2025: { AI: { GENERAL: 9000, OBC: 18000 } } },
    ...overrides,
  };
}

const entries = [
  { college: college(), program: program() },
  {
    college: college({
      collegeId: 'pricey',
      name: 'Pricey Institute',
      shortName: 'Pricey',
      city: 'Pune',
      state: 'Maharashtra',
      accreditation: { nirfRank: 12, naacGrade: 'A++' },
      placement: {
        placementPercent: 95, medianPackageLpa: 18,
        avgPackageLpa: 20, highestPackageLpa: 90,
      },
      location: { lat: 18.5204, lon: 73.8567 },
    }),
    program: program({ programId: 'pricey--cse', annualFeeInr: 400000, seats: 60 }),
  },
];

test('columns describe each programme being compared', () => {
  const { columns } = buildComparison(entries);
  assert.equal(columns.length, 2);
  assert.equal(columns[0].programId, 'test-college--cse');
  assert.equal(columns[1].name, 'Pricey Institute');
  assert.equal(columns[0].branchCode, 'CSE');
});

test('lower is better for fees', () => {
  const { rows } = buildComparison(entries);
  const fee = rows.find((r) => r.key === 'annualFee');
  assert.deepEqual(fee.values, [150000, 400000]);
  assert.equal(fee.betterWhen, 'lower');
  assert.equal(fee.bestIndex, 0);
});

test('higher is better for packages', () => {
  const { rows } = buildComparison(entries);
  const median = rows.find((r) => r.key === 'medianPackage');
  assert.equal(median.bestIndex, 1);
});

test('lower is better for NIRF rank', () => {
  const { rows } = buildComparison(entries);
  assert.equal(rows.find((r) => r.key === 'nirf').bestIndex, 1);
});

test('text rows have no winner', () => {
  const { rows } = buildComparison(entries);
  const naac = rows.find((r) => r.key === 'naac');
  assert.equal(naac.bestIndex, null);
  assert.deepEqual(naac.values, ['A', 'A++']);
});

test('first-year cost adds the hostel fee', () => {
  const { rows } = buildComparison(entries);
  assert.deepEqual(rows.find((r) => r.key === 'firstYearCost').values, [200000, 450000]);
});

test('a distance row appears only when home coordinates are known', () => {
  assert.ok(!buildComparison(entries).rows.some((r) => r.key === 'distance'));

  const { rows } = buildComparison(entries, { lat: 28.4744, lon: 77.482 });
  const distance = rows.find((r) => r.key === 'distance');
  assert.ok(distance, 'expected a distance row');
  assert.equal(distance.betterWhen, 'lower');
  assert.equal(distance.bestIndex, 0, 'Kanpur is nearer Greater Noida than Pune');
});

test('a cutoff row is emitted per category present in the data', () => {
  const { rows, cutoffYear } = buildComparison(entries);
  assert.equal(cutoffYear, '2025');
  assert.deepEqual(rows.find((r) => r.key === 'cutoff_GENERAL').values, [9000, 9000]);
  assert.ok(rows.find((r) => r.key === 'cutoff_OBC'));
  assert.ok(!rows.find((r) => r.key === 'cutoff_ST'), 'no ST data, so no ST row');
});

test('missing values never win a row', () => {
  const withGaps = [
    entries[0],
    {
      college: college({ collegeId: 'gap', placement: {} }),
      program: program({ programId: 'gap--cse', annualFeeInr: undefined }),
    },
  ];
  const { rows } = buildComparison(withGaps);
  assert.equal(rows.find((r) => r.key === 'medianPackage').bestIndex, 0);
  assert.equal(rows.find((r) => r.key === 'annualFee').bestIndex, 0);
});

test('latestClosingRanks picks the newest year', () => {
  const result = latestClosingRanks({
    closingRanks: {
      2023: { AI: { GENERAL: 5000 } },
      2025: { AI: { GENERAL: 9000 } },
      2024: { AI: { GENERAL: 7000 } },
    },
  });
  assert.equal(result.year, '2025');
  assert.equal(result.byCategory.GENERAL, 9000);
});

test('latestClosingRanks handles snake_case input and empty data', () => {
  assert.equal(latestClosingRanks({ closing_ranks: { 2025: { HS: { GENERAL: 1 } } } }).quota, 'HS');
  assert.deepEqual(latestClosingRanks({}).byCategory, {});
});

test('averageEnvironment and pickBest edge cases', () => {
  assert.equal(averageEnvironment({ a: 4, b: 5, c: 3 }), 4);
  assert.equal(averageEnvironment(null), null);
  assert.equal(averageEnvironment({}), null);
  assert.equal(pickBest([1, 2, 3], null), null);
  assert.equal(pickBest([null, undefined], 'higher'), null);
});

test('ties share the win, and an all-equal row has no winner', () => {
  const { pickBestAll } = require('../src/services/comparison');
  assert.deepEqual(pickBestAll([5.7, 5.7], 'higher'), []);
  assert.deepEqual(pickBestAll([22, 22, 10], 'higher'), [0, 1]);
  assert.deepEqual(pickBestAll([300, 200, 200], 'lower'), [1, 2]);
  assert.deepEqual(pickBestAll([null, 4], 'higher'), []);
  assert.deepEqual(pickBestAll([1, 2], null), []);
});

test('rows are grouped for the Compare screen', () => {
  const { rows } = buildComparison(entries);
  const group = (key) => rows.find((r) => r.key === key).group;
  assert.equal(group('annualFee'), 'Cost');
  assert.equal(group('medianPackage'), 'Placements');
  assert.equal(group('cutoff_GENERAL'), 'Cutoffs');
});

test('the admission row says how a student gets in, not a raw exam code', () => {
  const { admissionRoute } = require('../src/services/comparison');
  assert.equal(admissionRoute({ exam: 'JEE_MAIN' }, {}), 'JEE Main');
  assert.equal(admissionRoute({ exam: 'JEE_MAIN' }, { admission: { channel: 'EXAM_OR_MERIT', exam: 'JEE_MAIN' } }),
    'JEE Main or class 12 marks');
  assert.equal(admissionRoute({}, { admission: { channel: 'MERIT_12' } }), 'Class 12 merit list');
  assert.equal(admissionRoute({}, { admission: { channel: 'DIRECT' } }), 'Class 12 minimum marks');
});

const splitRanks = { 2025: { HS: { GENERAL: 21000 }, OS: { GENERAL: 9000 } } };

test('closing ranks come from the list the student falls under', () => {
  const split = [entries[0], { ...entries[1], program: program({ programId: 'x', closingRanks: splitRanks }) }];
  const generalFor = (domicile) =>
    buildComparison(split, null, domicile).rows.find((r) => r.key === 'cutoff_GENERAL').values;

  assert.deepEqual(generalFor('Maharashtra'), [9000, 21000], 'home state of the second college');
  assert.deepEqual(generalFor(' maharashtra '), [9000, 21000]);
  assert.deepEqual(generalFor('Kerala'), [9000, 9000]);
  assert.deepEqual(generalFor(null), [9000, 9000], 'an unknown state counts as another state');
});

test('a closing rank row has no winner', () => {
  // A lower closing rank only means the college is harder to get into.
  const harder = [
    entries[0],
    { ...entries[1], program: program({ closingRanks: { 2025: { AI: { GENERAL: 300 } } } }) },
  ];
  const cutoff = buildComparison(harder).rows.find((r) => r.key === 'cutoff_GENERAL');
  assert.equal(cutoff.label, 'Closing rank (General)');
  assert.equal(cutoff.betterWhen, null);
  assert.deepEqual(cutoff.bestIndexes, []);
});

test('the note says how to read the closing ranks, and is absent without any', () => {
  assert.match(buildComparison(entries, null, 'Kerala').quotaNote, /student from Kerala/);
  assert.doesNotMatch(buildComparison(entries).quotaNote, /different entrance exams/);

  const mixed = [entries[0], { ...entries[1], college: college({ exam: 'NEET_UG' }) }];
  assert.match(buildComparison(mixed).quotaNote, /different entrance exams/);

  const merit = entries.map((e) => ({ ...e, program: program({ closingRanks: {} }) }));
  assert.equal(buildComparison(merit).quotaNote, null);
});
