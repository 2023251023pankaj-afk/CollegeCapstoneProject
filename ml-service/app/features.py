"""
Feature engineering for the FindYourCollege recommender.

Every function here is pure and unit-tested (see tests/test_features.py). The
output of `build_feature_row` is a 6-dimensional vector in FEATURE_ORDER where
**1.0 is always the best possible value for the student and 0.0 the worst**.
That orientation is what lets the ranking step treat "the ideal college" as the
all-ones point and measure weighted distance to it.

Design note: most features are scaled against *absolute* reference points
(a 2000 km reference distance, a 25 LPA reference package, a 200-rank NIRF
scale) rather than min-max scaled across whatever candidates happen to be in
one query. Absolute scaling means a 78% match means the same thing for every
student, and adding one new college cannot silently change everyone else's
scores.
"""

from __future__ import annotations

import math
from typing import Dict, List, Optional, Sequence

from .config import DISTANCE_REFERENCE_KM, FEE_REFERENCE_INR

EARTH_RADIUS_KM = 6371.0088

RESERVED_CATEGORIES = {"SC", "ST", "PWD"}

NAAC_SCORES = {
    "A++": 1.00,
    "A+": 0.90,
    "A": 0.80,
    "B++": 0.65,
    "B+": 0.55,
    "B": 0.45,
    "C": 0.30,
}

# Campus environment sub-rating weights (must sum to 1.0).
BASE_ENVIRONMENT_WEIGHTS = {
    "infrastructure": 0.20,
    "hostel_mess": 0.18,
    "faculty_student_ratio": 0.17,
    "safety": 0.15,
    "extracurricular": 0.12,
    "student_rating": 0.18,
}

# Placement blend weights (must sum to 1.0).
PLACEMENT_WEIGHTS = {
    "placement_percent": 0.35,
    "median_package_lpa": 0.35,
    "avg_package_lpa": 0.20,
    "highest_package_lpa": 0.10,
}

# Reference ceilings for placement metrics, in LPA.
MEDIAN_REFERENCE_LPA = 25.0
AVG_REFERENCE_LPA = 28.0
HIGHEST_REFERENCE_LPA = 200.0
NIRF_REFERENCE_RANK = 200.0

# Some state-level admissions accept a national exam rank. If a student has no
# rank for the exam a programme uses, these fallbacks are tried in order.
EXAM_FALLBACKS = {
    "STATE_CET": ["JEE_MAIN"],
    "JEE_MAIN": [],
    "JEE_ADVANCED": [],
    "NEET_UG": [],
}

# ---------------------------------------------------------------------------
# Admission channels
# ---------------------------------------------------------------------------
# Not every Indian undergraduate programme admits on an entrance-exam rank. A
# large share of B.Com, B.Sc, BBA, BCA, BA and integrated teacher-education
# seats are allocated on a class-12 merit list, and many private institutions
# admit anyone clearing a minimum percentage. The recommender must therefore
# reason over programmes whose admission criteria live on *different scales*:
# a closing rank (lower is better, unbounded above) and a cutoff percentage
# (higher is better, bounded at 100).
CHANNEL_EXAM_RANK = "EXAM_RANK"        # entrance-exam rank vs closing rank
CHANNEL_EXAM_SCORE = "EXAM_SCORE"      # entrance-exam score vs a cutoff score
CHANNEL_MERIT_12 = "MERIT_12"          # class-12 percentage vs a merit cutoff
CHANNEL_DIRECT = "DIRECT"              # open above a minimum eligibility mark
CHANNEL_EXAM_OR_MERIT = "EXAM_OR_MERIT"  # either route admits

ADMISSION_CHANNELS = {
    CHANNEL_EXAM_RANK,
    CHANNEL_EXAM_SCORE,
    CHANNEL_MERIT_12,
    CHANNEL_DIRECT,
    CHANNEL_EXAM_OR_MERIT,
}

# Why EXAM_SCORE is a separate channel from EXAM_RANK
# ---------------------------------------------------
# A rank and a score are not the same kind of quantity. A rank improves
# downward and has no upper bound; a score improves upward and is bounded by
# the maximum the paper carries. CUET-UG is the case that forces the
# distinction: since 2022-23 the central universities admit through CUET, and
# what they publish is a merit score per college, programme and category - not
# a rank and no longer a class-12 percentage. Delhi University's percentage
# cutoffs, the ones every news report used to quote, stopped existing after the
# 2021-22 cycle.
#
# A bounded score is the same shape as a class-12 percentage, just with a
# different ceiling, so both go through the bounded branch below with the
# scale's maximum supplied as the optimum. The maximum is carried per
# programme rather than hard-coded, because each admitting body computes its
# merit score over a different subject combination.

# The best attainable value on the class-12 percentage scale. Used as the
# analogue of "rank 0" when measuring headroom above a merit cutoff.
MERIT_OPTIMUM_PERCENT = 100.0

# Ceiling on the safety feature for open-admission programmes. See
# `admission_safety` for why open admission must not saturate the feature.
DIRECT_ADMISSION_SAFETY_CAP = 0.85

# The bottom of the meaningful class-12 percentage scale. Below roughly 40% a
# candidate is not eligible for a degree programme at all, so treating 0% as
# the floor would compress every real cutoff into the top half of the range.
MERIT_FLOOR_PERCENT = 40.0


def clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in kilometres between two lat/lon points."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    d_phi = p2 - p1
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def minmax(values: Sequence[float]) -> List[float]:
    """Scale to [0, 1]. A constant column maps to 0.5 (it carries no signal)."""
    if not values:
        return []
    lo, hi = min(values), max(values)
    if math.isclose(hi, lo):
        return [0.5] * len(values)
    span = hi - lo
    return [(v - lo) / span for v in values]


def effective_category(category: str, pwd: bool) -> str:
    return "PWD" if pwd else (category or "GENERAL").upper()


def resolve_quota(quota_scheme: str, college_state: str, domicile_state: Optional[str]) -> str:
    """AI schemes have one list; NIT/STATE schemes split home-state vs other-state."""
    if quota_scheme == "AI":
        return "AI"
    if domicile_state and college_state and domicile_state.strip().lower() == college_state.strip().lower():
        return "HS"
    return "OS"


def _latest_bucket(table: Dict, year: Optional[str] = None, quota: Optional[str] = None) -> Dict:
    """category -> figure for the newest year, and for this quota where a table has them."""
    if not table:
        return {}
    bucket = table.get(year or max(table.keys())) or {}
    if quota is not None:
        bucket = bucket.get(quota) or next(iter(bucket.values()), None) or {}
    return bucket


def _applicable_category(bucket: Dict, category: str,
                         own_category: Optional[str] = None) -> Optional[str]:
    """
    Whose figure applies: this category's, else GENERAL's.

    `own_category` covers a PwD student on a course with no PwD list: an SC
    student is then judged on the SC list, not on the much tighter GENERAL one.
    """
    for name in (category, own_category, "GENERAL"):
        if name and bucket.get(name) is not None:
            return name
    return None


def listed_category(table: Dict, category: str, quota: Optional[str] = None,
                    own_category: Optional[str] = None) -> str:
    """
    The category whose list the lookups below read for this student.

    Shown next to the cutoff on the card. Printing the student's own category
    beside a number that came from the GENERAL list would misstate both.
    """
    return _applicable_category(_latest_bucket(table, quota=quota), category, own_category) or category


def lookup_closing_rank(closing_ranks: Dict, quota: str, category: str,
                        year: Optional[str] = None,
                        own_category: Optional[str] = None) -> Optional[int]:
    """Closing rank for a quota/category, falling back sensibly if absent."""
    bucket = _latest_bucket(closing_ranks, year, quota)
    name = _applicable_category(bucket, category, own_category)
    return int(bucket[name]) if name else None


def pick_exam_rank(exams: Dict[str, Dict], program_exam: str,
                   another_state: bool = False) -> tuple:
    """
    Return (rank, source_exam) for the exam a programme admits through,
    falling back to an accepted national exam where that is realistic.

    Every state runs a CET of its own, so a state CET rank says nothing about a
    college in another state: an MHT-CET rank does not open a seat in Karnataka.
    `another_state` skips it there and goes on to the national exam.
    """
    entry = exams.get(program_exam)
    if entry and entry.get("rank") and not (program_exam == "STATE_CET" and another_state):
        return int(entry["rank"]), program_exam
    for fallback in EXAM_FALLBACKS.get(program_exam, []):
        entry = exams.get(fallback)
        if entry and entry.get("rank"):
            return int(entry["rank"]), f"{fallback} (accepted for {program_exam})"
    return None, None


def lookup_year_category(table: Dict, category: str,
                         year: Optional[str] = None,
                         own_category: Optional[str] = None) -> Optional[float]:
    """
    Latest-year value for a category, with a GENERAL fallback.

    Every admitting body publishes its cutoffs in the same year -> category
    shape, whatever the units: a closing rank, a class-12 percentage, a CUET
    merit score. Only `lookup_closing_rank` differs, because rank tables carry
    an extra quota level above the category.
    """
    bucket = _latest_bucket(table, year)
    name = _applicable_category(bucket, category, own_category)
    return float(bucket[name]) if name else None


def merit_cutoff_required(cutoff_percent_12: Dict, category: str,
                          year: Optional[str] = None,
                          own_category: Optional[str] = None) -> Optional[float]:
    """The class-12 percentage that closed a merit list for this category."""
    return lookup_year_category(cutoff_percent_12, category, year, own_category)


def score_cutoff_required(cutoff_score: Dict, category: str,
                          year: Optional[str] = None,
                          own_category: Optional[str] = None) -> Optional[float]:
    """The entrance-exam merit score that closed allocation for this category."""
    return lookup_year_category(cutoff_score, category, year, own_category)


def pick_exam_score(exams: Dict[str, Dict], program_exam: Optional[str]) -> tuple:
    """
    Return (score, source_exam) for the exam a programme admits through.

    The mirror of `pick_exam_rank`, reading the score field instead. No
    fallback chain: a CUET score cannot stand in for anything else, and
    nothing else can stand in for it.
    """
    if not program_exam:
        return None, None
    entry = exams.get(program_exam)
    if entry and entry.get("score") is not None:
        return float(entry["score"]), program_exam
    return None, None


def min_marks_required(min_12_percent: Dict, category: str,
                       exam: Optional[str] = None) -> Optional[float]:
    """
    The class 12 minimum for this student's category.

    JoSAA relaxes its 75% rule for SC, ST and PwD only, so an OBC student is
    held to the general mark there. NEET is wider: its 40% in PCB covers
    OBC-NCL as well, so judging an OBC student against 50% would hide MBBS
    seats they can apply for.
    """
    if not min_12_percent:
        return None
    relaxed = category in RESERVED_CATEGORIES or (exam == "NEET_UG" and category == "OBC")
    key = "reserved" if relaxed else "general"
    value = min_12_percent.get(key)
    return float(value) if value else None


# ---------------------------------------------------------------------------
# The six features
# ---------------------------------------------------------------------------

def admission_margin(attained: float, required: float, optimum: float) -> float:
    """
    Headroom above an admission requirement, expressed as a fraction of the
    distance from that requirement to the best attainable value on the scale.

    This is the common form that lets one safety feature span admission
    channels whose raw units are incomparable. On the rank scale the optimum is
    rank 0, so `optimum=0` and the margin is (closing - rank) / closing. On the
    class-12 percentage scale the optimum is 100%, so `optimum=100` and the
    margin is (marks - cutoff) / (100 - cutoff). In both cases the result is
    1.0 at the optimum, 0.0 exactly at the requirement and negative below it,
    which is what makes the two channels commensurable.
    """
    span = required - optimum
    if span == 0:
        return 0.0
    return (required - attained) / span


def _shift_margin(margin: float, reach_margin: float) -> float:
    """
    Shift a signed margin into [0, 1] so a "reach" option scores near zero
    rather than dragging the feature vector negative.
    """
    margin = max(-reach_margin, min(1.0, margin))
    return clamp((margin + reach_margin) / (1.0 + reach_margin))


def cutoff_safety_score(student_rank: int, closing_rank: int, reach_margin: float) -> float:
    """
    How comfortably the student clears the closing rank (EXAM_RANK channel).

    margin = (closing - rank) / closing, so:
      rank far better than cutoff -> approaches 1.0
      rank exactly at the cutoff  -> 0.0 margin
      rank worse than the cutoff  -> negative, down to -reach_margin
    """
    if not closing_rank or closing_rank <= 0 or not student_rank:
        return 0.5
    # Ranks improve downward, so the optimum of the scale is 0.
    margin = admission_margin(float(student_rank), float(closing_rank), optimum=0.0)
    return _shift_margin(margin, reach_margin)


def bounded_safety_score(attained: Optional[float], required: Optional[float],
                         optimum: float, reach_margin: float) -> float:
    """
    How comfortably the student clears a cutoff on a bounded, upward scale.

    The same construction as `cutoff_safety_score`, measured toward the other
    end of its scale: the quantity improves upward and cannot exceed `optimum`,
    so headroom is read as a fraction of (optimum - cutoff). A student on 88%
    against a 75% class-12 cutoff scores comparably to a rank student sitting
    at half the closing rank, which is the property that keeps the KNN metric
    meaningful when the candidate list mixes admission regimes.

    `optimum` is what makes this reusable: 100 for a class-12 percentage, the
    paper total for an entrance-exam score.
    """
    if attained is None or required is None:
        return 0.5
    ceiling = min(float(required), float(optimum) - 1e-9)
    margin = admission_margin(float(attained), ceiling, optimum=float(optimum))
    return _shift_margin(margin, reach_margin)


def merit_safety_score(marks_12: Optional[float], required_percent: Optional[float],
                       reach_margin: float) -> float:
    """Bounded safety on the class-12 percentage scale (MERIT_12, DIRECT)."""
    return bounded_safety_score(marks_12, required_percent, MERIT_OPTIMUM_PERCENT, reach_margin)


def score_safety_score(score: Optional[float], required_score: Optional[float],
                       score_max: Optional[float], reach_margin: float) -> float:
    """Bounded safety on an entrance-exam score scale (EXAM_SCORE)."""
    if not score_max:
        return 0.5
    return bounded_safety_score(score, required_score, float(score_max), reach_margin)


def rank_status(student_rank: int, closing_rank: int) -> str:
    """Safe / Match / Reach, the vocabulary students already use."""
    if not closing_rank or not student_rank:
        return "Unknown"
    if student_rank <= closing_rank * 0.75:
        return "Safe"
    if student_rank <= closing_rank:
        return "Match"
    return "Reach"


# Headroom above a cutoff that counts as a comfortable clear, and headroom
# below it that is still worth showing as a reach - both as a fraction of the
# scale's maximum, so they carry the same meaning whether the scale runs to 100
# (class-12 percentage) or to 1000 (a CUET merit score). Stated as fractions
# rather than absolute points because five marks is a wide margin on a
# percentage and a rounding error on a thousand-mark total.
BOUNDED_SAFE_MARGIN_FRACTION = 0.05
BOUNDED_REACH_FRACTION = 0.02

# Percentage points of class-12 headroom above a merit cutoff that count as a
# comfortable clear. Merit lists move by a few points between years, so five
# points is roughly the rank-scale "25% better than the cutoff" equivalent.
MERIT_SAFE_MARGIN_POINTS = BOUNDED_SAFE_MARGIN_FRACTION * MERIT_OPTIMUM_PERCENT

# How far *below* a published merit cutoff a student may sit and still be shown
# the programme as a reach.
#
# The rank-side reach margin is proportional (10% of the closing rank), which
# is right for ranks because they span five orders of magnitude. Applying the
# same 10% to a percentage cutoff would admit a student 9.5 points below a 95%
# list, and real merit lists move by one or two points between counselling
# rounds, not nine. The bounded reach is therefore a fraction of the scale.
MERIT_REACH_POINTS = BOUNDED_REACH_FRACTION * MERIT_OPTIMUM_PERCENT


def bounded_status(attained: Optional[float], required: Optional[float],
                   optimum: float) -> str:
    """Safe / Match / Reach against a cutoff on a bounded, upward scale."""
    if attained is None or required is None:
        return "Unknown"
    if attained >= required + BOUNDED_SAFE_MARGIN_FRACTION * optimum:
        return "Safe"
    if attained >= required:
        return "Match"
    return "Reach"


def merit_status(marks_12: Optional[float], required_percent: Optional[float]) -> str:
    """The Safe / Match / Reach vocabulary, applied to a class-12 merit cutoff."""
    return bounded_status(marks_12, required_percent, MERIT_OPTIMUM_PERCENT)


def score_status(score: Optional[float], required_score: Optional[float],
                 score_max: Optional[float]) -> str:
    """The same vocabulary, applied to an entrance-exam merit score."""
    if not score_max:
        return "Unknown"
    return bounded_status(score, required_score, float(score_max))


def distance_score(distance_km: Optional[float], max_distance_km: Optional[float]) -> float:
    """1.0 next door, 0.0 at the student's limit (or the 2000 km reference)."""
    if distance_km is None:
        return 0.5
    reference = max_distance_km or DISTANCE_REFERENCE_KM
    return clamp(1.0 - (distance_km / reference))


def affordability_score(total_fee: float, budget: Optional[float]) -> float:
    """
    1.0 when free, 0.5 exactly at budget, 0.0 at twice the budget.
    Without a stated budget, a national reference figure is used instead.
    """
    reference = (2.0 * budget) if budget else FEE_REFERENCE_INR
    if reference <= 0:
        return 0.5
    return clamp(1.0 - (total_fee / reference))


def value_ratio(median_package_lpa: Optional[float], total_course_fee_inr: float) -> float:
    """Return on investment: first-year median package per lakh of course fee."""
    fee_lakhs = max(total_course_fee_inr / 100000.0, 0.05)
    return float(median_package_lpa or 0.0) / fee_lakhs


def placement_score(placement: Dict) -> float:
    if not placement:
        return 0.4
    pct = clamp(float(placement.get("placement_percent") or 0) / 100.0)
    median = clamp(float(placement.get("median_package_lpa") or 0) / MEDIAN_REFERENCE_LPA)
    avg = clamp(float(placement.get("avg_package_lpa") or 0) / AVG_REFERENCE_LPA)
    highest = clamp(float(placement.get("highest_package_lpa") or 0) / HIGHEST_REFERENCE_LPA)
    return clamp(
        PLACEMENT_WEIGHTS["placement_percent"] * pct
        + PLACEMENT_WEIGHTS["median_package_lpa"] * median
        + PLACEMENT_WEIGHTS["avg_package_lpa"] * avg
        + PLACEMENT_WEIGHTS["highest_package_lpa"] * highest
    )


def environment_weights(gender: Optional[str], hostel_required: bool) -> Dict[str, float]:
    """
    Personalised weighting of the campus-environment sub-ratings.

    Safety is weighted more heavily for women students and hostel quality more
    heavily for students who need a hostel; the remaining weights are rescaled
    so the set still sums to 1. Both adjustments are policy choices, kept here
    in one place so they are easy to inspect, defend or change.
    """
    weights = dict(BASE_ENVIRONMENT_WEIGHTS)
    overrides = {}
    if (gender or "").upper().startswith("F"):
        overrides["safety"] = 0.28
    if hostel_required:
        overrides["hostel_mess"] = 0.26
    if not overrides:
        return weights

    remaining = 1.0 - sum(overrides.values())
    others = {k: v for k, v in weights.items() if k not in overrides}
    other_total = sum(others.values()) or 1.0
    rescaled = {k: v / other_total * remaining for k, v in others.items()}
    rescaled.update(overrides)
    return rescaled


def environment_score(environment: Dict, gender: Optional[str] = None,
                      hostel_required: bool = False) -> float:
    if not environment:
        return 0.5
    weights = environment_weights(gender, hostel_required)
    total = sum(weights[k] * float(environment.get(k, 3.0)) for k in weights)
    return clamp(total / 5.0)


def average_environment_rating(environment: Dict) -> float:
    """Plain 1-5 average, for display rather than ranking."""
    if not environment:
        return 0.0
    values = [float(v) for v in environment.values() if isinstance(v, (int, float))]
    return round(sum(values) / len(values), 2) if values else 0.0


def reputation_score(accreditation: Dict, established: Optional[int],
                     current_year: int = 2026) -> float:
    """
    Institutional standing from accreditation, over the *available* signals.

    NIRF ranks roughly two hundred institutions; NAAC grades around ten
    thousand. Most colleges that admit on a class-12 merit list have a NAAC
    grade and no NIRF rank at all, so a fixed-weight blend would charge them
    for a missing signal and rank an unranked NAAC A++ college below a
    NIRF-ranked B+ one. The weights are therefore renormalised over whichever
    signals a college actually has: absence is treated as unknown, not as bad.
    """
    accreditation = accreditation or {}
    nirf = accreditation.get("nirf_rank")
    naac = NAAC_SCORES.get((accreditation.get("naac_grade") or "").upper())
    age = max(0, current_year - int(established or current_year))
    legacy_component = clamp(age / 75.0)

    components = []
    if nirf:
        components.append((0.55, clamp(1.0 - (float(nirf) / NIRF_REFERENCE_RANK))))
    if naac is not None:
        components.append((0.35, naac))

    if not components:
        # Neither accredited nor ranked: age alone is far too weak a signal to
        # rank on, so sit slightly below the midpoint and let the other five
        # features decide.
        return clamp(0.30 + 0.10 * legacy_component)

    components.append((0.10, legacy_component))
    total_weight = sum(weight for weight, _ in components)
    return clamp(sum(weight * value for weight, value in components) / total_weight)


def admission_safety(
    *,
    channel: str,
    student_rank: Optional[int],
    closing_rank: Optional[int],
    marks_12: Optional[float],
    required_percent: Optional[float],
    reach_margin: float,
    exam_score: Optional[float] = None,
    required_score: Optional[float] = None,
    score_max: Optional[float] = None,
) -> float:
    """
    The `cutoff_safety` feature, dispatched on the programme's admission
    channel. Whichever branch runs, the output carries the same meaning: 0.0 is
    "only just within reach", 1.0 is "clears the requirement comfortably".
    """
    if channel == CHANNEL_EXAM_RANK:
        return cutoff_safety_score(student_rank, closing_rank, reach_margin)
    if channel == CHANNEL_EXAM_SCORE:
        return score_safety_score(exam_score, required_score, score_max, reach_margin)
    if channel == CHANNEL_MERIT_12:
        return merit_safety_score(marks_12, required_percent, reach_margin)
    if channel == CHANNEL_DIRECT:
        # Open admission has no competitive cutoff, so "how comfortably do you
        # clear it" has no real answer: everyone who is eligible is admitted.
        # Left uncapped, every direct-admission programme would saturate this
        # feature and outrank genuinely safe competitive options for every
        # student, which is a property of the admission regime rather than of
        # the match. It is therefore reported as clearly safe but not perfect.
        return min(
            DIRECT_ADMISSION_SAFETY_CAP,
            merit_safety_score(marks_12, required_percent, reach_margin),
        )
    if channel == CHANNEL_EXAM_OR_MERIT:
        # Admitted by whichever route serves the student better.
        scores = []
        if student_rank and closing_rank:
            scores.append(cutoff_safety_score(student_rank, closing_rank, reach_margin))
        if marks_12 is not None and required_percent is not None:
            scores.append(merit_safety_score(marks_12, required_percent, reach_margin))
        return max(scores) if scores else 0.5
    return 0.5


def build_feature_row(
    *,
    channel: str = CHANNEL_EXAM_RANK,
    student_rank: Optional[int],
    closing_rank: Optional[int],
    marks_12: Optional[float] = None,
    required_percent: Optional[float] = None,
    exam_score: Optional[float] = None,
    required_score: Optional[float] = None,
    score_max: Optional[float] = None,
    reach_margin: float,
    distance_km: Optional[float],
    max_distance_km: Optional[float],
    total_first_year_fee: float,
    budget: Optional[float],
    value_norm: float,
    placement: Dict,
    environment: Dict,
    accreditation: Dict,
    established: Optional[int],
    gender: Optional[str],
    hostel_required: bool,
) -> List[float]:
    """
    Assemble one candidate's 6-feature row, in FEATURE_ORDER.

    `value_norm` is the only min-max scaled input (fee-to-placement value is
    only meaningful relative to the other candidates), and it contributes 30%
    of the affordability feature.
    """
    fees = 0.7 * affordability_score(total_first_year_fee, budget) + 0.3 * clamp(value_norm)
    return [
        admission_safety(
            channel=channel,
            student_rank=student_rank,
            closing_rank=closing_rank,
            marks_12=marks_12,
            required_percent=required_percent,
            exam_score=exam_score,
            required_score=required_score,
            score_max=score_max,
            reach_margin=reach_margin,
        ),
        distance_score(distance_km, max_distance_km),
        clamp(fees),
        placement_score(placement),
        environment_score(environment, gender, hostel_required),
        reputation_score(accreditation, established),
    ]
