'use strict';

const College = require('../models/College');
const { asyncHandler } = require('../middleware/errorHandler');
const { buildComparison } = require('../services/comparison');
const { distanceFromHome } = require('../utils/geo');
const { parsePagination, ValidationError, cleanString } = require('../utils/validators');

const SORTS = {
  rank: { unranked: 1, 'accreditation.nirfRank': 1 },
  // Ascending order on an array field goes by its smallest value, which is the
  // "from Rs ..." figure the app prints on each card.
  fee: { 'programs.annualFeeInr': 1 },
  name: { name: 1 },
  placement: { 'placement.medianPackageLpa': -1 },
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The whole value, in any letter case, with nothing in it read as a pattern. */
const exactly = (value) => new RegExp(`^${escapeRegex(String(value).trim())}$`, 'i');

function buildQuery(query) {
  const filter = {};

  const search = cleanString(query.search, { maxLength: 80 });
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: pattern }, { shortName: pattern }, { city: pattern }, { state: pattern }];
  }

  if (query.state) filter.state = exactly(query.state);
  if (query.type) filter.type = exactly(query.type);
  if (query.stream) filter.stream = exactly(query.stream);
  if (query.exam) filter.exam = String(query.exam).trim().toUpperCase();

  // Branch and fee live on the programme subdocuments, so they have to be
  // matched together with $elemMatch - otherwise a college could match the
  // branch on one programme and the fee on a different one.
  const programMatch = {};
  if (query.branch) programMatch.branchCode = String(query.branch).trim().toUpperCase();
  const minFee = Number(query.minFee);
  const maxFee = Number(query.maxFee);
  if (!Number.isNaN(minFee) && query.minFee !== undefined) {
    programMatch.annualFeeInr = { ...(programMatch.annualFeeInr || {}), $gte: minFee };
  }
  if (!Number.isNaN(maxFee) && query.maxFee !== undefined) {
    programMatch.annualFeeInr = { ...(programMatch.annualFeeInr || {}), $lte: maxFee };
  }
  if (Object.keys(programMatch).length) filter.programs = { $elemMatch: programMatch };

  return filter;
}

const listColleges = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 50 });
  const filter = buildQuery(req.query);
  const sort = Object.hasOwn(SORTS, req.query.sort) ? SORTS[req.query.sort] : SORTS.rank;

  const [items, total] = await Promise.all([
    College.aggregate([
      { $match: filter },
      // MongoDB puts a missing value before 1, so on its own the ranking would
      // open with every college that has no NIRF rank at all.
      { $addFields: { unranked: { $cond: [{ $gt: ['$accreditation.nirfRank', 0] }, 0, 1] } } },
      // collegeId settles ties. Without it, colleges with equal values can swap
      // places between requests, and one of them is shown twice or not at all.
      { $sort: { ...sort, collegeId: 1 } },
      { $skip: skip },
      { $limit: limit },
      { $project: { unranked: 0 } },
    ]),
    College.countDocuments(filter),
  ]);

  const home = req.user?.profile?.home;
  const withDistance = items.map((college) => ({
    ...college,
    distanceKm: home
      ? (() => {
          const km = distanceFromHome(home, college.location);
          return km === null ? null : Number(km.toFixed(1));
        })()
      : null,
  }));

  res.json({
    items: withDistance,
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
});

const getFilters = asyncHandler(async (req, res) => {
  const [states, types, streams, exams, branches, feeRange] = await Promise.all([
    College.distinct('state'),
    College.distinct('type'),
    College.distinct('stream'),
    College.distinct('exam'),
    // Branches carry the streams they belong to, so the onboarding picker can
    // show a student only the courses their chosen stream actually offers
    // rather than every branch in the dataset. A branch may sit under more
    // than one stream, hence $addToSet.
    College.aggregate([
      { $unwind: '$programs' },
      {
        $group: {
          _id: '$programs.branchCode',
          name: { $first: '$programs.branch' },
          short: { $first: '$programs.branchShort' },
          streams: { $addToSet: '$stream' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    College.aggregate([
      { $unwind: '$programs' },
      {
        $group: {
          _id: null,
          min: { $min: '$programs.annualFeeInr' },
          max: { $max: '$programs.annualFeeInr' },
        },
      },
    ]),
  ]);

  res.json({
    states: states.sort(),
    types: types.sort(),
    streams: streams.sort(),
    // Colleges that admit on class 12 marks have no exam.
    exams: exams.filter(Boolean).sort(),
    branches: branches.map((b) => ({
      code: b._id,
      name: b.name,
      short: b.short || null,
      streams: (b.streams || []).filter(Boolean).sort(),
    })),
    feeRange: feeRange[0] ? { min: feeRange[0].min, max: feeRange[0].max } : { min: 0, max: 0 },
    categories: ['GENERAL', 'EWS', 'OBC', 'SC', 'ST'],
  });
});

const getCollege = asyncHandler(async (req, res) => {
  const college = await College.findOne({ collegeId: req.params.collegeId }).lean();
  if (!college) return res.status(404).json({ error: 'College not found' });

  const home = req.user?.profile?.home;
  const km = home ? distanceFromHome(home, college.location) : null;

  return res.json({
    ...college,
    distanceKm: km === null ? null : Number(km.toFixed(1)),
  });
});

const compareColleges = asyncHandler(async (req, res) => {
  const programIds = [...new Set(Array.isArray(req.body?.programIds) ? req.body.programIds : [])];
  if (programIds.length < 2 || programIds.length > 4) {
    throw new ValidationError('Send between 2 and 4 different programIds to compare', {
      field: 'programIds',
    });
  }

  const colleges = await College.find({ 'programs.programId': { $in: programIds } }).lean();

  const entries = [];
  const missing = [];
  for (const programId of programIds) {
    const college = colleges.find((c) => c.programs.some((p) => p.programId === programId));
    if (!college) {
      missing.push(programId);
      continue;
    }
    entries.push({ college, program: college.programs.find((p) => p.programId === programId) });
  }

  if (entries.length < 2) {
    return res.status(404).json({
      error: 'Fewer than two of those courses are still listed, so there is nothing to compare',
      missing,
    });
  }

  return res.json({
    ...buildComparison(entries, req.user?.profile?.home, req.user?.profile?.domicileState),
    missing,
  });
});

module.exports = { listColleges, getFilters, getCollege, compareColleges, buildQuery };
