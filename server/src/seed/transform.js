'use strict';

/**
 * Converts a dataset record (snake_case, as produced by data/generate_dataset.py
 * or data/ingest_csv.py) into a College document (camelCase).
 *
 * Pure and unit tested, because a silent typo here would mean a field that is
 * simply always empty in the app - the kind of bug that survives a demo and
 * shows up in the viva.
 */

/**
 * Admission rules for one programme, camelCased.
 *
 * The channel is inferred the same way the ML service infers it at load time,
 * so a dataset record that predates the admission block still seeds correctly:
 * published closing ranks mean exam admission, a percentage cutoff means a
 * merit list, and neither means open admission.
 */
function toAdmissionDoc(raw) {
  const declared = raw.admission || {};
  const channel =
    declared.channel ||
    (raw.closing_ranks && Object.keys(raw.closing_ranks).length
      ? 'EXAM_RANK'
      : declared.cutoff_score
        ? 'EXAM_SCORE'
        : declared.cutoff_percent_12
          ? 'MERIT_12'
          : 'DIRECT');
  const minMarks = declared.min_12_percent || {};
  return {
    channel,
    exam: declared.exam ?? null,
    quotaScheme: declared.quota_scheme || 'AI',
    cutoffPercent12: declared.cutoff_percent_12 || {},
    cutoffScore: declared.cutoff_score || {},
    scoreMax: declared.score_max,
    min12Percent: {
      general: minMarks.general,
      reserved: minMarks.reserved,
      subjectNote: minMarks.subject_note,
    },
    eligibilitySubjects: declared.eligibility_subjects || [],
  };
}

function toProgramDoc(raw) {
  return {
    programId: raw.program_id,
    branch: raw.branch,
    branchCode: String(raw.branch_code || '').toUpperCase(),
    // Chip-sized label. Absent for engineering and medical branches, whose
    // codes (CSE, ECE, MBBS) are already how students refer to them.
    branchShort: raw.branch_short || undefined,
    degree: raw.degree || 'B.Tech',
    durationYears: raw.duration_years ?? 4,
    seats: raw.seats,
    annualFeeInr: raw.annual_fee_inr,
    hostelFeeInr: raw.hostel_fee_inr ?? 0,
    closingRanks: raw.closing_ranks || {},
    admission: toAdmissionDoc(raw),
    dataSource: raw.data_source,
    // Where annualFeeInr came from when it is not generated:
    // "kaggle-student-reviews", "official-published" or "third-party-published".
    feeSource: raw.fee_source || undefined,
    feeSourceUrl: raw.fee_source_url || undefined,
    feeBasis: raw.fee_basis || undefined,
    feeYear: raw.fee_year || undefined,
  };
}

function toCollegeDoc(raw) {
  const location = raw.location || {};
  const accreditation = raw.accreditation || {};
  const placement = raw.placement || {};
  const environment = raw.environment || {};
  const minMarks = raw.min_12_percent || {};

  return {
    collegeId: raw.college_id,
    name: raw.name,
    shortName: raw.short_name || raw.name,
    type: raw.type,
    city: raw.city,
    state: raw.state,
    location: {
      lat: location.lat,
      lon: location.lon,
      geoPrecision: location.geo_precision,
    },
    exam: raw.exam,
    quotaScheme: raw.quota_scheme || 'AI',
    stream: raw.stream || 'Engineering',
    established: raw.established,
    accreditation: {
      nirfRank: accreditation.nirf_rank ?? undefined,
      naacGrade: accreditation.naac_grade ?? undefined,
      approvals: accreditation.approvals || [],
    },
    placement: {
      placementPercent: placement.placement_percent,
      medianPackageLpa: placement.median_package_lpa,
      avgPackageLpa: placement.avg_package_lpa,
      highestPackageLpa: placement.highest_package_lpa,
      topRecruiters: placement.top_recruiters || [],
      metricsContext: placement.metrics_context,
    },
    environment: {
      infrastructure: environment.infrastructure,
      hostelMess: environment.hostel_mess,
      facultyStudentRatio: environment.faculty_student_ratio,
      safety: environment.safety,
      extracurricular: environment.extracurricular,
      studentRating: environment.student_rating,
    },
    hostelAvailable: raw.hostel_available !== false,
    womenOnly: Boolean(raw.women_only),
    femaleSupernumerarySeats: Boolean(raw.female_supernumerary_seats),
    min12Percent: {
      general: minMarks.general,
      reserved: minMarks.reserved,
      subjectNote: minMarks.subject_note,
    },
    programs: (raw.programs || []).map(toProgramDoc),
    dataSource: raw.data_source,
    // Which fields are real (from the Kaggle student-review dataset) rather than
    // synthetic, and the review ratings themselves. Absent for unmatched colleges.
    realFields: raw.real_fields || [],
    reviews: raw.reviews
      ? {
          source: raw.reviews.source,
          matchedName: raw.reviews.matched_name,
          ratingsOutOf10: {
            overall: raw.reviews.ratings_out_of_10?.overall ?? undefined,
            academic: raw.reviews.ratings_out_of_10?.academic ?? undefined,
            accommodation: raw.reviews.ratings_out_of_10?.accommodation ?? undefined,
            faculty: raw.reviews.ratings_out_of_10?.faculty ?? undefined,
            infrastructure: raw.reviews.ratings_out_of_10?.infrastructure ?? undefined,
            placement: raw.reviews.ratings_out_of_10?.placement ?? undefined,
            socialLife: raw.reviews.ratings_out_of_10?.social_life ?? undefined,
          },
        }
      : undefined,
  };
}

module.exports = { toCollegeDoc, toProgramDoc, toAdmissionDoc };
