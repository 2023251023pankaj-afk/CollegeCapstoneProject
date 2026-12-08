'use strict';

const mongoose = require('mongoose');

const { Schema } = mongoose;

const bookmarkSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    programId: { type: String, required: true },
    collegeId: { type: String, required: true },
    note: { type: String, maxlength: 500 },

    // Snapshot of the score at the time it was saved, so the shortlist can show
    // "you saved this at 78%" even after the student moves their sliders.
    savedMatchScore: { type: Number, min: 0, max: 100 },
  },
  { timestamps: true }
);

// One bookmark per programme per student.
bookmarkSchema.index({ user: 1, programId: 1 }, { unique: true });

module.exports = mongoose.model('Bookmark', bookmarkSchema);
