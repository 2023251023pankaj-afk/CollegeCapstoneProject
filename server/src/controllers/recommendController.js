'use strict';

const College = require('../models/College');
const ml = require('../services/mlClient');
const { asyncHandler } = require('../middleware/errorHandler');
const { buildRecommendPayload } = require('../services/profileMapper');
const { toNumber, toBoolean } = require('../utils/validators');

/**
 * Attaches the display fields the recommender does not carry - recruiters,
 * environment breakdown, coordinates, data provenance - from MongoDB, so the
 * results screen and the college card render from a single response.
 */
async function hydrate(results) {
  if (!results.length) return results;

  const collegeIds = [...new Set(results.map((r) => r.collegeId))];
  const colleges = await College.find({ collegeId: { $in: collegeIds } }).lean();
  const byId = new Map(colleges.map((college) => [college.collegeId, college]));

  return results.map((result) => {
    const college = byId.get(result.collegeId);
    if (!college) return result;
    const program = college.programs.find((p) => p.programId === result.programId);
    return {
      ...result,
      established: college.established,
      hostelAvailable: college.hostelAvailable,
      womenOnly: college.womenOnly,
      location: college.location,
      environment: college.environment,
      topRecruiters: college.placement?.topRecruiters || [],
      metricsContext: college.placement?.metricsContext,
      approvals: college.accreditation?.approvals || [],
      seats: program?.seats,
      closingRanks: program?.closingRanks || {},
      dataSource: college.dataSource,
      realFields: college.realFields || [],
      feeSource: program?.feeSource,
    };
  });
}

const getRecommendations = asyncHandler(async (req, res) => {
  const body = req.body || {};

  const overrides = {
    k: toNumber(body.k, { min: 1, max: 50, field: 'k' }),
    includeReach: toBoolean(body.includeReach),
    maxPerCollege: toNumber(body.maxPerCollege, { min: 0, max: 20, field: 'maxPerCollege' }),
    // Transient tweaks from the filter sheet, in ML wire format, never saved.
    preferences: body.preferences,
    weights: body.weights,
  };

  const payload = buildRecommendPayload(req.user, overrides);
  const { results, meta } = await ml.recommend(payload);

  res.json({ results: await hydrate(results), meta });
});

const getSimilar = asyncHandler(async (req, res) => {
  const k = toNumber(req.query.k, { min: 1, max: 25, field: 'k' }) || 6;
  const neighbours = await ml.similar(req.params.programId, k);
  res.json({ programId: req.params.programId, neighbours });
});

module.exports = { getRecommendations, getSimilar, hydrate };
