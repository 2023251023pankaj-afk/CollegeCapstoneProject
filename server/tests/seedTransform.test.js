'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { toCollegeDoc, toProgramDoc } = require('../src/seed/transform');

const DATASET = path.resolve(__dirname, '..', '..', 'data', 'colleges.sample.json');

const raw = {
  college_id: 'nit-trichy',
  name: 'National Institute of Technology Tiruchirappalli',
  short_name: 'NIT Trichy',
  type: 'Government',
  city: 'Tiruchirappalli',
  state: 'Tamil Nadu',
  location: { lat: 10.759, lon: 78.8149, geo_precision: 'campus_approx' },
  exam: 'JEE_MAIN',
  quota_scheme: 'NIT',
  stream: 'Engineering',
  established: 1964,
  accreditation: { nirf_rank: 9, naac_grade: 'A++', approvals: ['AICTE', 'UGC'] },
  placement: {
    placement_percent: 96,
    median_package_lpa: 16.4,
    avg_package_lpa: 19.1,
    highest_package_lpa: 140,
    top_recruiters: ['Google', 'Microsoft'],
    metrics_context: 'Engineering programmes: campus placement figures.',
  },
  environment: {
    infrastructure: 4.2, hostel_mess: 4.6, faculty_student_ratio: 4.4,
    safety: 4.5, extracurricular: 4.1, student_rating: 4.3,
  },
  hostel_available: true,
  women_only: false,
  female_supernumerary_seats: true,
  min_12_percent: { general: 75, reserved: 65, subject_note: 'Class 12 aggregate' },
  programs: [
    {
      program_id: 'nit-trichy--cse',
      branch: 'Computer Science and Engineering',
      branch_code: 'cse',
      degree: 'B.Tech',
      duration_years: 4,
      seats: 120,
      annual_fee_inr: 133000,
      hostel_fee_inr: 60000,
      closing_ranks: { 2025: { HS: { GENERAL: 2137 }, OS: { GENERAL: 1125 } } },
      data_source: 'synthetic-placeholder',
    },
  ],
  data_source: 'synthetic-placeholder',
};

test('top-level fields are renamed to camelCase', () => {
  const doc = toCollegeDoc(raw);
  assert.equal(doc.collegeId, 'nit-trichy');
  assert.equal(doc.shortName, 'NIT Trichy');
  assert.equal(doc.quotaScheme, 'NIT');
  assert.equal(doc.hostelAvailable, true);
  assert.equal(doc.femaleSupernumerarySeats, true);
  assert.equal(doc.dataSource, 'synthetic-placeholder');
});

test('nested blocks are renamed', () => {
  const doc = toCollegeDoc(raw);
  assert.equal(doc.location.geoPrecision, 'campus_approx');
  assert.equal(doc.accreditation.nirfRank, 9);
  assert.equal(doc.accreditation.naacGrade, 'A++');
  assert.equal(doc.placement.placementPercent, 96);
  assert.equal(doc.placement.medianPackageLpa, 16.4);
  assert.deepEqual(doc.placement.topRecruiters, ['Google', 'Microsoft']);
  assert.equal(doc.environment.hostelMess, 4.6);
  assert.equal(doc.environment.facultyStudentRatio, 4.4);
  assert.equal(doc.min12Percent.general, 75);
  assert.equal(doc.min12Percent.subjectNote, 'Class 12 aggregate');
});

test('programmes are transformed and branch codes upper-cased', () => {
  const doc = toCollegeDoc(raw);
  assert.equal(doc.programs.length, 1);
  const program = doc.programs[0];
  assert.equal(program.programId, 'nit-trichy--cse');
  assert.equal(program.branchCode, 'CSE');
  assert.equal(program.annualFeeInr, 133000);
  assert.equal(program.hostelFeeInr, 60000);
  assert.equal(program.closingRanks['2025'].OS.GENERAL, 1125);
});

test('defaults fill in for sparse records', () => {
  const doc = toCollegeDoc({ college_id: 'x', name: 'X College' });
  assert.equal(doc.shortName, 'X College');
  assert.equal(doc.quotaScheme, 'AI');
  assert.equal(doc.stream, 'Engineering');
  assert.equal(doc.hostelAvailable, true, 'hostel is assumed available unless stated otherwise');
  assert.equal(doc.womenOnly, false);
  assert.deepEqual(doc.programs, []);
  assert.deepEqual(doc.accreditation.approvals, []);
});

test('hostel_available false is respected', () => {
  assert.equal(toCollegeDoc({ hostel_available: false }).hostelAvailable, false);
});

test('programme defaults', () => {
  const program = toProgramDoc({ program_id: 'a--b', branch: 'B', branch_code: 'b' });
  assert.equal(program.degree, 'B.Tech');
  assert.equal(program.durationYears, 4);
  assert.equal(program.hostelFeeInr, 0);
  assert.deepEqual(program.closingRanks, {});
});

test('every college in the real dataset transforms without losing key fields', (t) => {
  if (!fs.existsSync(DATASET)) {
    t.skip('dataset not generated; run python3 data/generate_dataset.py');
    return;
  }
  const payload = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
  const docs = payload.colleges.map(toCollegeDoc);

  assert.ok(docs.length > 0);
  for (const doc of docs) {
    assert.ok(doc.collegeId, 'collegeId must be present');
    assert.ok(doc.name, 'name must be present');
    assert.ok(['Government', 'Private', 'Deemed'].includes(doc.type), `bad type: ${doc.type}`);
    // exam is null for colleges that admit on a class 12 merit list, and
    // CUET_UG for the central universities, which admit on a merit score.
    assert.ok(
      doc.exam === null
        || ['JEE_MAIN', 'JEE_ADVANCED', 'NEET_UG', 'STATE_CET', 'CUET_UG'].includes(doc.exam),
      `bad exam: ${doc.exam} (${doc.collegeId})`
    );
    assert.ok(doc.programs.length > 0, `${doc.collegeId} has no programmes`);
    assert.equal(typeof doc.location.lat, 'number');
    for (const program of doc.programs) {
      assert.ok(program.programId);
      assert.equal(typeof program.annualFeeInr, 'number');
      // Every programme must say how it admits, and carry the data that
      // channel needs. A rank-based programme with no closing ranks, or a
      // merit one with no cutoffs, is unusable to the recommender.
      const { channel } = program.admission;
      assert.ok(
        ['EXAM_RANK', 'EXAM_SCORE', 'MERIT_12', 'DIRECT', 'EXAM_OR_MERIT'].includes(channel),
        `bad channel: ${channel} (${program.programId})`
      );
      if (channel === 'EXAM_RANK') {
        assert.ok(
          Object.keys(program.closingRanks).length > 0,
          `${program.programId} admits on rank but publishes no closing ranks`
        );
      }
      if (channel === 'EXAM_SCORE') {
        // A score cutoff is meaningless without the scale it sits on: 780 is
        // excellent out of 1000 and impossible out of 650.
        assert.ok(
          Object.keys(program.admission.cutoffScore).length > 0,
          `${program.programId} admits on a score but publishes no cutoff`
        );
        assert.equal(typeof program.admission.scoreMax, 'number',
          `${program.programId} has a score cutoff but no scale`);
        assert.ok(program.admission.exam,
          `${program.programId} admits on a score but names no exam`);
      }
      if (channel === 'MERIT_12') {
        assert.ok(
          Object.keys(program.admission.cutoffPercent12).length > 0,
          `${program.programId} admits on merit but publishes no class 12 cutoff`
        );
      }
      if (channel === 'DIRECT') {
        assert.equal(typeof program.admission.min12Percent.general, 'number');
      }
    }
  }
});

test('the dataset actually contains courses for a student with no entrance exam', () => {
  // The regression this guards: if every programme in the seed is rank-based,
  // a student who never sat JEE or NEET gets an empty results screen, and the
  // app silently excludes the majority of class 12 leavers.
  const payload = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
  const channels = payload.colleges
    .flatMap((college) => college.programs)
    .map((program) => toProgramDoc(program).admission.channel);

  const merit = channels.filter((c) => c === 'MERIT_12' || c === 'DIRECT').length;
  assert.ok(merit > 0, 'the seed has no merit- or direct-admission programmes');
  assert.ok(
    channels.filter((c) => c === 'EXAM_RANK').length > 0,
    'the seed has no rank-based programmes'
  );
});

test('a merit-admission programme keeps its class 12 cutoffs', () => {
  const program = toProgramDoc({
    program_id: 'srcc-delhi--bcom_h',
    branch: 'B.Com (Honours)',
    branch_code: 'bcom_h',
    degree: 'B.Com (Hons)',
    duration_years: 3,
    annual_fee_inr: 15500,
    closing_ranks: {},
    admission: {
      channel: 'MERIT_12',
      exam: null,
      quota_scheme: 'STATE',
      cutoff_percent_12: { 2025: { GENERAL: 98.75, OBC: 95.25 } },
      min_12_percent: { general: 60, reserved: 55, subject_note: 'Class 12 aggregate' },
    },
  });

  assert.equal(program.admission.channel, 'MERIT_12');
  assert.equal(program.admission.exam, null);
  assert.equal(program.admission.cutoffPercent12['2025'].GENERAL, 98.75);
  assert.equal(program.admission.min12Percent.reserved, 55);
});

test('a programme with no admission block is inferred from what it publishes', () => {
  // Records generated before the admission block existed must still seed
  // correctly rather than silently becoming open-admission.
  const rankBased = toProgramDoc({
    program_id: 'x--cse',
    branch: 'CSE',
    branch_code: 'cse',
    annual_fee_inr: 100000,
    closing_ranks: { 2025: { AI: { GENERAL: 5000 } } },
  });
  assert.equal(rankBased.admission.channel, 'EXAM_RANK');

  const open = toProgramDoc({
    program_id: 'y--bca',
    branch: 'BCA',
    branch_code: 'bca',
    annual_fee_inr: 90000,
    closing_ranks: {},
  });
  assert.equal(open.admission.channel, 'DIRECT');
});

test('branch short labels survive the transform, and engineering keeps its code', () => {
  // The onboarding chip shows `branchShort` when present and the code
  // otherwise, so dropping this field here turns the commerce picker back
  // into a row of BCOM_H / BA_ECO identifiers.
  const commerce = toProgramDoc({
    program_id: 'srcc-delhi--bcom_h',
    branch: 'B.Com (Honours)',
    branch_code: 'bcom_h',
    branch_short: 'B.Com (Hons)',
    annual_fee_inr: 15500,
    closing_ranks: {},
  });
  assert.equal(commerce.branchCode, 'BCOM_H');
  assert.equal(commerce.branchShort, 'B.Com (Hons)');

  const engineering = toProgramDoc({
    program_id: 'iit-bombay--cse',
    branch: 'Computer Science and Engineering',
    branch_code: 'cse',
    annual_fee_inr: 230000,
    closing_ranks: { 2025: { AI: { GENERAL: 113 } } },
  });
  assert.equal(engineering.branchCode, 'CSE');
  assert.equal(engineering.branchShort, undefined);
});

test('every non-engineering branch in the seed has a chip-sized label', () => {
  // Guards the picker against a branch whose only display name is an
  // identifier a student cannot read.
  const payload = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
  const unreadable = [];
  for (const college of payload.colleges) {
    for (const program of college.programs) {
      const doc = toProgramDoc(program);
      const label = doc.branchShort || doc.branchCode;
      if (label.includes('_') || label.length > 18) {
        unreadable.push(`${college.collegeId || college.college_id}: ${label}`);
      }
    }
  }
  assert.deepEqual(unreadable, []);
});

test('Kaggle review fields survive the transform', () => {
  const reviewed = {
    ...raw,
    real_fields: ['environment', 'annual_fee_inr'],
    reviews: {
      source: 'Kaggle college dataset (student review ratings and fees)',
      matched_name: 'NIT Trichy, Tiruchirappalli',
      rows: 2,
      ratings_out_of_10: { overall: 8.5, academic: 8.6, accommodation: 7.8, faculty: 8.2,
        infrastructure: 8.7, placement: 8.8, social_life: 8.7 },
    },
    programs: [{ ...raw.programs[0], fee_source: 'kaggle-student-reviews' }],
  };
  const doc = toCollegeDoc(reviewed);
  assert.deepEqual(doc.realFields, ['environment', 'annual_fee_inr']);
  assert.equal(doc.reviews.matchedName, 'NIT Trichy, Tiruchirappalli');
  assert.equal(doc.reviews.ratingsOutOf10.socialLife, 8.7);
  assert.equal(doc.programs[0].feeSource, 'kaggle-student-reviews');
  // Admission data is still synthetic, so the placeholder flag stays.
  assert.equal(doc.dataSource, raw.data_source);
});

test('a college with no review match has no review fields', () => {
  const doc = toCollegeDoc(raw);
  assert.deepEqual(doc.realFields, []);
  assert.equal(doc.reviews, undefined);
  assert.equal(doc.programs[0].feeSource, undefined);
});

test('the seed dataset carries real review data for matched colleges', () => {
  const data = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
  const docs = data.colleges.map(toCollegeDoc);
  const reviewed = docs.filter((d) => d.realFields.length);
  assert.ok(reviewed.length >= 50, `only ${reviewed.length} colleges have review data`);
  const iitb = docs.find((d) => d.collegeId === 'iit-bombay');
  assert.ok(iitb.realFields.includes('annual_fee_inr'));
  assert.ok(iitb.programs.every((p) => p.feeSource === 'kaggle-student-reviews'));
});

test('published fees survive the transform with their source', () => {
  const data = JSON.parse(fs.readFileSync(DATASET, 'utf8'));
  const docs = data.colleges.map(toCollegeDoc);
  const mnnit = docs.find((d) => d.collegeId === 'mnnit-allahabad');
  assert.ok(mnnit.realFields.includes('annual_fee_inr'));
  for (const p of mnnit.programs) {
    assert.equal(p.feeSource, 'third-party-published');
    assert.equal(p.annualFeeInr, 161000);
    assert.match(p.feeSourceUrl, /^https:\/\//);
    assert.ok(p.feeBasis && p.feeYear);
  }
  const aiims = docs.find((d) => d.collegeId === 'aiims-delhi');
  const mbbs = aiims.programs.find((p) => p.branchCode === 'MBBS');
  assert.equal(mbbs.annualFeeInr, 1628);
});
