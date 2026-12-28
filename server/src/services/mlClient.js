'use strict';

const config = require('../config');

/**
 * Thin client for the Python recommendation microservice.
 *
 * Uses Node's built-in fetch (Node >= 18) so the server needs no HTTP client
 * dependency, and wraps every call in an AbortController timeout - a hung ML
 * service must surface as a clean 503 rather than a request that never returns.
 *
 * The service speaks snake_case; everything the API hands to the mobile app is
 * camelCase, so responses are normalised here at the boundary.
 */

class MlServiceError extends Error {
  constructor(message, status = 503, details = null) {
    super(message);
    this.name = 'MlServiceError';
    this.status = status;
    this.details = details;
  }
}

async function request(path, { method = 'GET', body, timeoutMs = config.mlTimeoutMs } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  let text;
  try {
    response = await fetch(`${config.mlServiceUrl}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    // Read inside the timeout as well. A service that sends its headers and then
    // stalls would otherwise hold this request open for good.
    text = await response.text();
  } catch (error) {
    const aborted = error.name === 'AbortError';
    throw new MlServiceError(
      aborted
        ? `Recommendation service did not respond within ${timeoutMs}ms`
        : `Cannot reach the recommendation service at ${config.mlServiceUrl}`,
      503,
      { cause: error.message }
    );
  } finally {
    clearTimeout(timer);
  }

  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    throw new MlServiceError('Recommendation service returned a malformed response', 502);
  }

  if (!response.ok) {
    throw new MlServiceError(
      payload?.error || `Recommendation service responded ${response.status}`,
      // An unknown course or an invalid request is the caller's to fix. Anything
      // else means the service itself is in trouble.
      [404, 422].includes(response.status) ? response.status : 502,
      payload?.details || null
    );
  }
  return payload;
}

// -- response normalisation (pure, unit tested) ------------------------------

function normaliseRecommendation(result) {
  return {
    programId: result.program_id,
    collegeId: result.college_id,
    name: result.name,
    shortName: result.short_name,
    city: result.city,
    state: result.state,
    type: result.type,
    stream: result.stream,
    exam: result.exam,

    branch: result.branch,
    branchCode: result.branch_code,
    branchShort: result.branch_short,
    degree: result.degree,
    durationYears: result.duration_years,

    matchScore: result.match_score,
    rankStatus: result.rank_status,
    knnDistance: result.knn_distance,

    admissionChannel: result.admission_channel,
    yourRank: result.your_rank,
    rankSource: result.rank_source,
    closingRank: result.closing_rank,
    quota: result.quota,
    categoryUsed: result.category_used,

    // Merit admission: the class 12 percentage that closed the list, and the
    // student's own, so a result can explain itself without a rank.
    yourMarks12: result.your_marks_12,
    cutoffPercent12: result.cutoff_percent_12,

    // Score admission (CUET-UG). score_max travels with the result because it
    // differs by admitting body - there is no single CUET total.
    yourScore: result.your_score,
    scoreSource: result.score_source,
    cutoffScore: result.cutoff_score,
    scoreMax: result.score_max,

    distanceKm: result.distance_km,
    annualFeeInr: result.annual_fee_inr,
    hostelFeeInr: result.hostel_fee_inr,
    firstYearCostInr: result.first_year_cost_inr,

    placementPercent: result.placement_percent,
    medianPackageLpa: result.median_package_lpa,
    highestPackageLpa: result.highest_package_lpa,
    environmentRating: result.environment_rating,
    nirfRank: result.nirf_rank,
    naacGrade: result.naac_grade,

    factors: {
      cutoffSafety: result.factors?.cutoff_safety,
      distance: result.factors?.distance,
      fees: result.factors?.fees,
      placement: result.factors?.placement,
      environment: result.factors?.environment,
      reputation: result.factors?.reputation,
    },
    why: result.why || [],
    tradeoff: result.tradeoff || null,
    flags: result.flags || [],
  };
}

function normaliseMeta(meta = {}) {
  return {
    k: meta.k,
    totalPrograms: meta.total_programs,
    eligiblePrograms: meta.eligible_programs,
    returned: meta.returned,
    weightsNormalised: meta.weights_normalised,
    filteredOut: meta.filtered_out,
    examUsed: meta.exam_used,
    maxPerCollege: meta.max_per_college,
    notes: meta.notes || [],
  };
}

// -- public API --------------------------------------------------------------

async function health() {
  return request('/health', { timeoutMs: 3000 });
}

async function meta() {
  return request('/meta');
}

async function recommend(payload) {
  const data = await request('/recommend', { method: 'POST', body: payload });
  return {
    results: (data.results || []).map(normaliseRecommendation),
    meta: normaliseMeta(data.meta),
  };
}

async function similar(programId, k = 6) {
  const data = await request(`/similar/${encodeURIComponent(programId)}?k=${k}`);
  return (data.neighbours || []).map((n) => ({
    programId: n.program_id,
    collegeId: n.college_id,
    name: n.name,
    shortName: n.short_name,
    branch: n.branch,
    branchCode: n.branch_code,
    branchShort: n.branch_short,
    city: n.city,
    state: n.state,
    type: n.type,
    annualFeeInr: n.annual_fee_inr,
    nirfRank: n.nirf_rank,
    medianPackageLpa: n.median_package_lpa,
    similarity: n.similarity,
  }));
}

module.exports = {
  health,
  meta,
  recommend,
  similar,
  normaliseRecommendation,
  normaliseMeta,
  MlServiceError,
};
