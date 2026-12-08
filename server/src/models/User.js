'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const examScoreSchema = new Schema(
  {
    rank: { type: Number, min: 1 },
    percentile: { type: Number, min: 0, max: 100 },
    score: { type: Number },
  },
  { _id: false }
);

/**
 * Category is stored because seat allocation genuinely depends on it, and for
 * no other reason. It is never exposed on any public endpoint - only the
 * owner's own token can read it back - and it is used solely to pick which
 * closing-rank list a programme is judged against.
 */
const profileSchema = new Schema(
  {
    marks10: { type: Number, min: 0, max: 100 },
    marks12: { type: Number, min: 0, max: 100 },

    exams: {
      JEE_MAIN: examScoreSchema,
      JEE_ADVANCED: examScoreSchema,
      NEET_UG: examScoreSchema,
      STATE_CET: examScoreSchema,
      // Stored as a score, not a rank - CUET-UG admission is decided by a
      // merit score against a published allocation score.
      CUET_UG: examScoreSchema,
    },

    category: {
      type: String,
      enum: ['GENERAL', 'EWS', 'OBC', 'SC', 'ST'],
      default: 'GENERAL',
    },
    pwd: { type: Boolean, default: false },
    gender: { type: String, enum: ['M', 'F', 'O'] },
    domicileState: { type: String, trim: true },

    home: {
      city: { type: String, trim: true },
      lat: { type: Number, min: -90, max: 90 },
      lon: { type: Number, min: -180, max: 180 },
    },

    familyIncomeLpa: { type: Number, min: 0 },
  },
  { _id: false }
);

const preferencesSchema = new Schema(
  {
    branches: { type: [String], default: [] },
    degrees: { type: [String], default: [] },
    streams: { type: [String], default: [] },
    collegeTypes: { type: [String], default: [] },
    preferredStates: { type: [String], default: [] },

    maxAnnualFeeInr: { type: Number, min: 0 },
    maxDistanceKm: { type: Number, min: 1 },
    hostelRequired: { type: Boolean, default: false },

    strictBranch: { type: Boolean, default: true },
    strictStates: { type: Boolean, default: false },
  },
  { _id: false }
);

// Priority sliders, 1 (don't care) to 5 (matters most).
const weightsSchema = new Schema(
  {
    cutoffSafety: { type: Number, min: 0, max: 5, default: 3 },
    distance: { type: Number, min: 0, max: 5, default: 3 },
    fees: { type: Number, min: 0, max: 5, default: 3 },
    placement: { type: Number, min: 0, max: 5, default: 3 },
    environment: { type: Number, min: 0, max: 5, default: 3 },
    reputation: { type: Number, min: 0, max: 5, default: 3 },
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    passwordHash: { type: String, required: true, select: false },

    profile: { type: profileSchema, default: () => ({}) },
    preferences: { type: preferencesSchema, default: () => ({}) },
    weights: { type: weightsSchema, default: () => ({}) },

    onboardingComplete: { type: Boolean, default: false },
  },
  { timestamps: true }
);

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    name: this.name,
    email: this.email,
    profile: this.profile,
    preferences: this.preferences,
    weights: this.weights,
    onboardingComplete: this.onboardingComplete,
    createdAt: this.createdAt,
  };
};

module.exports = mongoose.model('User', userSchema);
