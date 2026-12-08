'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

/**
 * Mirrors the JSON dataset schema so `npm run seed` is a straight import and
 * the ML service and the API can never drift apart on field names.
 *
 * closing_ranks is deliberately a loose Mixed map: its shape is
 * year -> quota -> category -> rank, and the set of quotas differs between
 * all-India institutes (AI) and state/home-state ones (HS/OS).
 */
const programSchema = new Schema(
  {
    programId: { type: String, required: true, index: true },
    branch: { type: String, required: true },
    branchCode: { type: String, required: true, uppercase: true, index: true },
    branchShort: { type: String },
    degree: { type: String, default: 'B.Tech' },
    durationYears: { type: Number, default: 4 },
    seats: { type: Number },

    annualFeeInr: { type: Number, required: true, index: true },
    hostelFeeInr: { type: Number, default: 0 },

    closingRanks: { type: Schema.Types.Mixed, default: {} },

    // How this programme admits. Mixed for the same reason closingRanks is:
    // the shape depends on the channel - an EXAM_RANK programme carries a
    // quota scheme, a MERIT_12 one a year -> category -> percentage map, and a
    // DIRECT one only a minimum eligibility mark.
    admission: { type: Schema.Types.Mixed, default: {} },

    dataSource: { type: String },
    // Set when annualFeeInr is real rather than generated: "kaggle-student-reviews",
    // "official-published" or "third-party-published" (see data/official_fees.py).
    feeSource: { type: String },
    feeSourceUrl: { type: String },
    feeBasis: { type: String },
    feeYear: { type: String },
  },
  { _id: false }
);

const collegeSchema = new Schema(
  {
    collegeId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, index: 'text' },
    shortName: { type: String, index: true },

    type: { type: String, enum: ['Government', 'Private', 'Deemed'], index: true },
    city: { type: String, index: true },
    state: { type: String, index: true },
    location: {
      lat: Number,
      lon: Number,
      geoPrecision: String,
    },

    // null for colleges that admit on a class 12 merit list or directly, which
    // is most non-technical undergraduate admission in India.
    exam: {
      type: String,
      enum: ['JEE_MAIN', 'JEE_ADVANCED', 'NEET_UG', 'STATE_CET', 'CUET_UG', null],
      index: true,
    },
    quotaScheme: { type: String, enum: ['AI', 'NIT', 'STATE'], default: 'AI' },
    stream: { type: String, enum: [
  'Engineering',
  'Medical',
  'Commerce',
  'Science',
  'Computer Applications',
  'Arts & Humanities',
  'Teacher Education',
], index: true },
    established: Number,

    accreditation: {
      nirfRank: { type: Number, index: true },
      naacGrade: String,
      approvals: { type: [String], default: [] },
    },

    placement: {
      placementPercent: Number,
      medianPackageLpa: Number,
      avgPackageLpa: Number,
      highestPackageLpa: Number,
      topRecruiters: { type: [String], default: [] },
      metricsContext: String,
    },

    environment: {
      infrastructure: Number,
      hostelMess: Number,
      facultyStudentRatio: Number,
      safety: Number,
      extracurricular: Number,
      studentRating: Number,
    },

    hostelAvailable: { type: Boolean, default: true },
    womenOnly: { type: Boolean, default: false },
    femaleSupernumerarySeats: { type: Boolean, default: false },

    min12Percent: {
      general: Number,
      reserved: Number,
      subjectNote: String,
    },

    programs: { type: [programSchema], default: [] },

    // "synthetic-placeholder" until official data is imported. The app shows a
    // banner while this is anything other than a verified source.
    dataSource: { type: String, index: true },

    // Fields that come from the Kaggle student-review dataset instead of the
    // generator ("environment", "annual_fee_inr"), plus the review ratings.
    realFields: { type: [String], default: [] },
    reviews: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

collegeSchema.index({ name: 'text', shortName: 'text', city: 'text', state: 'text' });

module.exports = mongoose.model('College', collegeSchema);
