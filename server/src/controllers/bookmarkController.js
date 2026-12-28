'use strict';

const Bookmark = require('../models/Bookmark');
const College = require('../models/College');
const { asyncHandler } = require('../middleware/errorHandler');
const { distanceFromHome } = require('../utils/geo');
const { ValidationError, cleanString, toNumber } = require('../utils/validators');

const listBookmarks = asyncHandler(async (req, res) => {
  const bookmarks = await Bookmark.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  if (!bookmarks.length) return res.json({ items: [] });

  const colleges = await College.find({
    collegeId: { $in: [...new Set(bookmarks.map((b) => b.collegeId))] },
  }).lean();
  const byId = new Map(colleges.map((college) => [college.collegeId, college]));
  const home = req.user.profile?.home;

  const items = bookmarks.map((bookmark) => {
    const college = byId.get(bookmark.collegeId);
    const program = college?.programs.find((p) => p.programId === bookmark.programId);
    const km = college && home ? distanceFromHome(home, college.location) : null;

    return {
      id: bookmark._id.toString(),
      programId: bookmark.programId,
      collegeId: bookmark.collegeId,
      note: bookmark.note,
      savedMatchScore: bookmark.savedMatchScore,
      createdAt: bookmark.createdAt,
      name: college?.name,
      shortName: college?.shortName,
      city: college?.city,
      state: college?.state,
      type: college?.type,
      branch: program?.branch,
      branchCode: program?.branchCode,
      branchShort: program?.branchShort,
      annualFeeInr: program?.annualFeeInr,
      medianPackageLpa: college?.placement?.medianPackageLpa,
      nirfRank: college?.accreditation?.nirfRank,
      naacGrade: college?.accreditation?.naacGrade,
      distanceKm: km === null ? null : Number(km.toFixed(1)),
      // A bookmark whose programme has since left the dataset is still listed,
      // flagged, rather than silently vanishing from the student's shortlist.
      stale: !program,
    };
  });

  return res.json({ items });
});

const addBookmark = asyncHandler(async (req, res) => {
  const programId = cleanString(req.body?.programId, { maxLength: 120 });
  if (!programId) throw new ValidationError('programId is required', { field: 'programId' });

  const college = await College.findOne({ 'programs.programId': programId }).lean();
  if (!college) return res.status(404).json({ error: 'That programme does not exist' });

  const mine = { user: req.user._id, programId };
  const existing = await Bookmark.findOne(mine);
  if (existing) {
    return res.status(200).json({ bookmark: existing, created: false });
  }

  try {
    const bookmark = await Bookmark.create({
      ...mine,
      collegeId: college.collegeId,
      note: cleanString(req.body?.note, { maxLength: 500 }),
      savedMatchScore: toNumber(req.body?.matchScore, { min: 0, max: 100, field: 'matchScore' }),
    });
    return res.status(201).json({ bookmark, created: true });
  } catch (error) {
    // Two quick taps can both get past the check above. The unique index lets
    // only one of them in, and for the other the course is saved all the same.
    if (error.code !== 11000) throw error;
    return res.status(200).json({ bookmark: await Bookmark.findOne(mine), created: false });
  }
});

const removeBookmark = asyncHandler(async (req, res) => {
  const result = await Bookmark.findOneAndDelete({
    user: req.user._id,
    programId: req.params.programId,
  });
  if (!result) return res.status(404).json({ error: 'Bookmark not found' });
  return res.json({ removed: true, programId: req.params.programId });
});

module.exports = { listBookmarks, addBookmark, removeBookmark };
