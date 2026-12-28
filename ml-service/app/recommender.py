"""
The FindYourCollege recommendation engine.

Two-stage funnel
----------------
Stage 1 - eligibility filter (hard rules). Exam rank vs the category- and
quota-wise closing rank, class-12 marks rules, branch/degree/stream, college
type, hostel need, distance limit, women-only institutions. This is a
*constraint* stage: nothing that a student cannot actually take should ever be
ranked.

Stage 2 - weighted KNN ranking (soft preferences). Each surviving programme
becomes a 6-feature vector where 1.0 is best (see features.py). The student's
priority sliders become a weight vector w (normalised to sum 1). Both the
candidate matrix and the "ideal college" point are scaled by sqrt(w), so the
Euclidean distance sklearn computes in that space is exactly the weighted
distance to the ideal:

    d(c) = sqrt( sum_i w_i * (1 - x_i)^2 )     in [0, 1]
    match_score = 100 * (1 - d)

Because sum(w) = 1 and every (1 - x_i) is in [0, 1], d can never exceed 1, so
the match score is a genuine percentage rather than an arbitrary scale.

Stage 3 - post-ranking adjustments. A small, explicit re-ranking layer for
business rules that are not similarity: an over-budget penalty, a
preferred-state bonus, and a female-supernumerary-seat bonus. Keeping these
out of the distance metric means the KNN step stays interpretable.

The service also exposes a second, classical use of KNN: `similar()` finds a
programme's nearest neighbours in a *student-independent* feature space
(competitiveness, fees, placements, environment, reputation) to answer "what
else is like this college?".
"""

from __future__ import annotations

import math
from collections import Counter
from typing import Dict, List, Optional, Tuple

import numpy as np
from sklearn.neighbors import NearestNeighbors

from . import features as F
from .config import (
    FEMALE_SUPERNUMERARY_BONUS,
    OVER_BUDGET_PENALTY,
    PREFERRED_STATE_BONUS,
    REACH_MARGIN,
)
from .data_loader import Dataset
from .schemas import (
    FactorBreakdown,
    FEATURE_ORDER,
    Preferences,
    RecommendMeta,
    RecommendRequest,
    RecommendResponse,
    Recommendation,
    StudentProfile,
    Weights,
)

STATIC_FEATURES = ["competitiveness", "fees", "placement", "environment", "reputation"]

# Which label wins when a programme admits by two routes, best first.
STATUS_PREFERENCE = {"Safe": 4, "Open": 3, "Match": 2, "Reach": 1, "Unknown": 0}

# A factor has to score at least this well before a card offers it as a reason.
# Below it, the factor can be the card's trade-off. One line for both, so a card
# never praises something and then complains about it.
STRENGTH_THRESHOLD = 0.55
# "Only N km from home", "well-rated campus" and "low fees" are opinions, so
# they are held to a plain reading of the number rather than to the 0-1 score
# behind it. 900 km can score well against a 2000 km scale and is still not near.
NEARBY_KM = 300
WELL_RATED = 3.5
LOW_FEE_INR = 100_000

# The words the app uses for the codes in the data. A card that says "other-state
# quota" in one line should not say "OS" in the next.
CATEGORY_NAMES = {"GENERAL": "General", "PWD": "PwD"}
QUOTA_NAMES = {
    "HS": "home-state", "OS": "other-state", "AI": "all-India",
    "GO": "Goa", "JK": "J&K", "LA": "Ladakh",
}


def _norm_text(value: Optional[str]) -> str:
    return (value or "").strip().lower()


def _display_km(distance_km: float) -> int:
    """
    Whole kilometres, rounded exactly the way the client rounds them.

    The API reports `distance_km` to one decimal place and the app rounds that
    for display, so an explanation string that rounds the raw float instead can
    disagree with the number printed directly above it - "Only 225 km from
    home" under a stat block reading "226 km". Rounding through the same
    one-decimal value keeps the two in step.

    `floor(x + 0.5)` rather than `round()` because the client uses JavaScript's
    Math.round, which breaks ties upward, while Python's round() breaks them to
    the nearest even number - so 226.5 would print as 227 on the card and 226
    in the sentence beneath it.
    """
    return math.floor(round(float(distance_km), 1) + 0.5)


def _inr(amount: float) -> str:
    """Indian digit grouping for fees, ranks and distances, e.g. 1,75,000."""
    n = int(round(amount))
    s = str(abs(n))
    if len(s) > 3:
        head, tail = s[:-3], s[-3:]
        parts = []
        while len(head) > 2:
            parts.insert(0, head[-2:])
            head = head[:-2]
        if head:
            parts.insert(0, head)
        s = ",".join(parts + [tail])
    return ("-" if n < 0 else "") + s


class Recommender:
    def __init__(self, dataset: Dataset):
        self.dataset = dataset
        self._static_matrix: Optional[np.ndarray] = None
        self._static_nn: Optional[NearestNeighbors] = None
        self._static_index: Dict[str, int] = {}
        self._build_static_index()

    # ------------------------------------------------------------------
    # Static (student-independent) index, used by /similar
    # ------------------------------------------------------------------

    def _build_static_index(self) -> None:
        programs = self.dataset.programs
        if not programs:
            return

        log_ranks, fees, placements, environments, reputations = [], [], [], [], []
        for program in programs:
            college = program["college"]
            log_ranks.append(self._selectivity_proxy(program))
            fees.append(float(program["annual_fee_inr"]))
            placements.append(F.placement_score(college.get("placement", {})))
            environments.append(F.environment_score(college.get("environment", {})))
            reputations.append(
                F.reputation_score(college.get("accreditation", {}), college.get("established"))
            )

        # Lower closing rank = more competitive = higher score, hence 1 - x.
        competitiveness = [1.0 - v for v in F.minmax(log_ranks)]
        affordability = [1.0 - v for v in F.minmax(fees)]

        self._static_matrix = np.asarray(
            list(zip(competitiveness, affordability, placements, environments, reputations)),
            dtype=float,
        )
        self._static_index = {p["program_id"]: i for i, p in enumerate(programs)}
        # All of them: `similar` skips the student's own college and other
        # streams, so the nearest few alone could leave it with nothing.
        self._static_nn = NearestNeighbors(n_neighbors=len(programs), metric="euclidean")
        self._static_nn.fit(self._static_matrix)

    # log10 of the rank scale's endpoints, used to place a merit cutoff on the
    # same axis as a closing rank for the student-independent index below.
    _LOG_RANK_BEST = 0.0            # log10(1), the most selective rank
    _LOG_RANK_WORST = math.log10(200_000)

    @classmethod
    def _selectivity_proxy(cls, program: Dict) -> float:
        """
        How selective a programme is, on one axis, independent of any student.

        This index backs /similar, so it has to place rank-based and
        merit-based programmes on a comparable scale. Closing ranks go on a
        log axis (the gap between rank 100 and 1,000 matters far more than
        between 100,000 and 101,000); a class-12 merit cutoff is linearly
        interpolated onto that same axis between "as selective as rank 1" at
        100% and "as selective as the reference rank" at the merit floor. A
        CUET allocation score is first read as a percentage of its own paper
        total and then treated the same way.
        Without this, every merit programme would sit at the unselective end
        of the index and a B.Com at a top college would look like the least
        competitive thing in the dataset.
        """
        closing = cls._representative_closing_rank(program)
        if closing:
            return math.log10(max(closing, 1))

        admission = program.get("admission") or {}
        cutoff = F.merit_cutoff_required(admission.get("cutoff_percent_12") or {}, "GENERAL")
        if cutoff is None and admission.get("score_max"):
            score = F.score_cutoff_required(admission.get("cutoff_score") or {}, "GENERAL")
            if score is not None:
                cutoff = F.MERIT_OPTIMUM_PERCENT * score / float(admission["score_max"])
        if cutoff is None:
            # Open admission: as unselective as the scale goes.
            return cls._LOG_RANK_WORST

        attainment = F.clamp(
            (cutoff - F.MERIT_FLOOR_PERCENT) / (F.MERIT_OPTIMUM_PERCENT - F.MERIT_FLOOR_PERCENT)
        )
        return cls._LOG_RANK_WORST - attainment * (cls._LOG_RANK_WORST - cls._LOG_RANK_BEST)

    @staticmethod
    def _representative_closing_rank(program: Dict) -> Optional[int]:
        ranks = program.get("closing_ranks") or {}
        if not ranks:
            return None
        year = max(ranks.keys())
        by_quota = ranks[year]
        for quota in ("AI", "OS", "HS"):
            if quota in by_quota:
                return by_quota[quota].get("GENERAL")
        first = next(iter(by_quota.values()), {})
        return first.get("GENERAL")

    # ------------------------------------------------------------------
    # Stage 1: eligibility
    # ------------------------------------------------------------------

    def _candidates(
        self, profile: StudentProfile, prefs: Preferences, include_reach: bool
    ) -> Tuple[List[Dict], Counter, List[str], Optional[str]]:
        rejected: Counter = Counter()
        notes: List[str] = []
        candidates: List[Dict] = []

        exams = {name: score.model_dump() for name, score in profile.exams.items()}
        has_any_rank = any(v.get("rank") for v in exams.values())
        category = F.effective_category(profile.category, profile.pwd)

        wants_medical = any(_norm_text(s) == "medical" for s in prefs.streams)
        if wants_medical and not (exams.get("NEET_UG") or {}).get("rank"):
            notes.append(
                "MBBS and BDS seats are allotted only on a NEET-UG rank (MCC and state "
                "counselling), so medical colleges cannot be shown without one. Add your "
                "NEET-UG rank to see them."
            )
        if profile.marks_12 is None:
            notes.append("Class 12 marks were not provided, so board-marks eligibility was not checked.")
        if profile.home_lat is None or profile.home_lon is None:
            notes.append("No home location was provided, so the distance factor is treated as neutral.")

        want_branches = {b.strip().upper() for b in prefs.branches if b.strip()}
        want_degrees = {_norm_text(d) for d in prefs.degrees if d.strip()}
        want_streams = {_norm_text(s) for s in prefs.streams if s.strip()}
        want_types = {_norm_text(t) for t in prefs.college_types if t.strip()}
        want_states = {_norm_text(s) for s in prefs.preferred_states if s.strip()}

        exam_used: Counter = Counter()

        for program in self.dataset.programs:
            college = program["college"]

            if want_streams and _norm_text(college.get("stream")) not in want_streams:
                rejected["stream"] += 1
                continue
            if want_types and _norm_text(college.get("type")) not in want_types:
                rejected["college_type"] += 1
                continue
            if want_branches and prefs.strict_branch and program["branch_code"].upper() not in want_branches:
                rejected["branch"] += 1
                continue
            if want_degrees and _norm_text(program.get("degree")) not in want_degrees:
                rejected["degree"] += 1
                continue
            if college.get("women_only") and not (profile.gender or "").upper().startswith("F"):
                rejected["women_only_institution"] += 1
                continue
            if prefs.hostel_required and not college.get("hostel_available", True):
                rejected["no_hostel"] += 1
                continue
            if want_states and prefs.strict_states and _norm_text(college.get("state")) not in want_states:
                rejected["state"] += 1
                continue

            # Distance
            distance_km = None
            if profile.home_lat is not None and profile.home_lon is not None:
                loc = college.get("location") or {}
                if loc.get("lat") is not None and loc.get("lon") is not None:
                    distance_km = F.haversine_km(
                        profile.home_lat, profile.home_lon, loc["lat"], loc["lon"]
                    )
            if prefs.max_distance_km and distance_km is not None and distance_km > prefs.max_distance_km:
                rejected["distance_limit"] += 1
                continue

            admission = program["admission"]
            channel = admission["channel"]

            # Minimum class 12 eligibility, which every channel enforces.
            required_marks = F.min_marks_required(
                admission.get("min_12_percent") or {}, category, admission.get("exam")
            )
            if required_marks and profile.marks_12 is not None and profile.marks_12 < required_marks:
                rejected["class_12_marks"] += 1
                continue

            # ---- Admission eligibility, dispatched on the channel ----------
            # Each branch decides whether the student can actually enter this
            # programme and, if so, how comfortably. A student with no exam
            # rank is excluded from rank-based programmes outright: reporting
            # an IIT or AIIMS seat to someone who never sat the exam is worse
            # than reporting nothing.
            score_max = admission.get("score_max")

            # Score-based admission (CUET-UG and the central universities) is
            # its own branch: a merit score is bounded and improves upward,
            # where a rank is unbounded and improves downward.
            if channel == F.CHANNEL_EXAM_SCORE:
                exam_score, score_source = F.pick_exam_score(exams, admission.get("exam"))
                required_score = F.score_cutoff_required(
                    admission.get("cutoff_score") or {}, category,
                    own_category=profile.category,
                )
                if exam_score is None:
                    rejected["needs_exam_score"] += 1
                    continue
                if (required_score is not None and score_max
                        and exam_score < required_score - F.BOUNDED_REACH_FRACTION * score_max):
                    rejected["below_score_cutoff"] += 1
                    continue
                status = F.score_status(exam_score, required_score, score_max)
                if status == "Reach" and not include_reach:
                    rejected["reach_excluded"] += 1
                    continue
                if admission.get("exam"):
                    exam_used[admission["exam"]] += 1
                candidates.append(self._candidate(
                    program, college, channel, prefs,
                    F.listed_category(admission.get("cutoff_score"), category,
                                      own_category=profile.category),
                    status, distance_km,
                    want_states, exam_score=exam_score, score_source=score_source,
                    required_score=required_score, score_max=score_max,
                    marks_12=profile.marks_12,
                ))
                continue

            wants_rank = channel in (F.CHANNEL_EXAM_RANK, F.CHANNEL_EXAM_OR_MERIT)
            wants_merit = channel in (F.CHANNEL_MERIT_12, F.CHANNEL_DIRECT, F.CHANNEL_EXAM_OR_MERIT)
            # Every route that admits the student, each holding only its own
            # numbers. The card shows one route, so a closing rank must never
            # appear under a label that was earned on class 12 marks.
            routes: List[Dict] = []
            # Why the rank route failed, recorded explicitly rather than
            # inferred afterwards from which fields ended up empty.
            rank_reason = None

            if wants_rank:
                if not has_any_rank:
                    rank_reason = "needs_exam_rank"
                else:
                    student_rank, rank_source = F.pick_exam_rank(
                        exams, admission.get("exam"),
                        another_state=bool(profile.domicile_state) and F.resolve_quota(
                            "STATE", college.get("state"), profile.domicile_state) == "OS",
                    )
                    if not student_rank:
                        rank_reason = "no_rank_for_exam"
                    else:
                        quota = F.resolve_quota(
                            admission.get("quota_scheme", "AI"),
                            college.get("state"),
                            profile.domicile_state,
                        )
                        closing_rank = F.lookup_closing_rank(
                            program.get("closing_ranks", {}), quota, category,
                            own_category=profile.category,
                        )
                        if not closing_rank or student_rank <= closing_rank * (1 + REACH_MARGIN):
                            routes.append({
                                "status": F.rank_status(student_rank, closing_rank),
                                "student_rank": student_rank,
                                "rank_source": rank_source,
                                "closing_rank": closing_rank,
                                "quota": quota,
                                "category": F.listed_category(
                                    program.get("closing_ranks"), category, quota,
                                    own_category=profile.category,
                                ),
                            })
                        else:
                            rank_reason = "rank_above_cutoff"

            if wants_merit:
                required_percent = F.merit_cutoff_required(
                    admission.get("cutoff_percent_12") or {}, category,
                    own_category=profile.category,
                )
                merit_category = F.listed_category(
                    admission.get("cutoff_percent_12"), category,
                    own_category=profile.category,
                )
                if required_percent is None:
                    # DIRECT admission: the minimum eligibility mark is the bar.
                    required_percent = required_marks
                if profile.marks_12 is None:
                    # Cannot judge a merit route without marks; admit it as
                    # unknown rather than silently discard the whole channel.
                    if channel != F.CHANNEL_EXAM_OR_MERIT:
                        routes.append({"status": "Unknown", "required_percent": required_percent,
                                       "category": merit_category})
                elif required_percent is None:
                    routes.append({"status": "Open"})
                elif profile.marks_12 >= required_percent - F.MERIT_REACH_POINTS:
                    routes.append({
                        "status": ("Open" if channel == F.CHANNEL_DIRECT
                                   else F.merit_status(profile.marks_12, required_percent)),
                        "required_percent": required_percent,
                        "category": merit_category,
                    })

            if not routes:
                if rank_reason:
                    rejected[rank_reason] += 1
                elif wants_merit:
                    rejected["below_merit_cutoff"] += 1
                else:
                    rejected["not_eligible"] += 1
                continue

            route = self._better_route(routes, channel, profile.marks_12)
            status = route.pop("status")
            if status == "Reach" and not include_reach:
                rejected["reach_excluded"] += 1
                continue
            # "JEE_MAIN (accepted for STATE_CET)" was judged on the JEE Main rank.
            judged_on = next((r["rank_source"] for r in routes if r.get("rank_source")), None)
            if judged_on:
                exam_used[judged_on.split()[0]] += 1

            candidates.append(self._candidate(
                program, college, channel, prefs, route.pop("category", category), status,
                distance_km, want_states, marks_12=profile.marks_12, **route,
            ))

        # Said only when it cost the student something. A commerce applicant has
        # no use for a JEE rank, and telling them to add one is a false lead.
        # A medical-only search has had its own NEET note above.
        if rejected["needs_exam_rank"] and want_streams != {"medical"}:
            notes.append(
                "No entrance-exam rank was provided, so programmes that admit only on "
                "an exam rank have been left out. Add a JEE, NEET or state CET rank to "
                "see them as well."
            )
        if rejected["needs_exam_score"]:
            notes.append(
                "Central universities admit on a CUET score, so theirs have been left "
                "out. Add your CUET score to see them as well."
            )

        primary_exam = exam_used.most_common(1)[0][0] if exam_used else None
        return candidates, rejected, notes, primary_exam

    @staticmethod
    def _better_route(routes: List[Dict], channel: str, marks_12: Optional[float]) -> Dict:
        """
        The admission route that serves the student best: the better label, then
        the wider margin. A copy, so the caller can take it apart.
        """
        def quality(route: Dict) -> Tuple[int, float]:
            safety = F.admission_safety(
                channel=channel,
                student_rank=route.get("student_rank"),
                closing_rank=route.get("closing_rank"),
                marks_12=marks_12,
                required_percent=route.get("required_percent"),
                reach_margin=REACH_MARGIN,
            )
            return STATUS_PREFERENCE[route["status"]], safety

        return dict(max(routes, key=quality))

    @staticmethod
    def _candidate(program, college, channel, prefs, category, status, distance_km,
                   want_states, **admission_fields) -> Dict:
        """
        One surviving programme, with the cost arithmetic every channel shares.

        Each admission channel establishes eligibility differently and then
        contributes whichever of the rank / percentage / score fields it
        actually resolved; everything past that point - fees, distance, value
        ratio - is identical, so it lives here rather than being repeated per
        branch.
        """
        hostel_fee = int(program.get("hostel_fee_inr") or 0)
        annual_fee = int(program.get("annual_fee_inr") or 0)
        first_year = annual_fee + (hostel_fee if prefs.hostel_required else 0)
        duration = float(program.get("duration_years") or 4)
        course_fee = annual_fee * duration + (hostel_fee * duration if prefs.hostel_required else 0)

        candidate = {
            "program": program,
            "college": college,
            "channel": channel,
            "student_rank": None,
            "rank_source": None,
            "closing_rank": None,
            "required_percent": None,
            "marks_12": None,
            "exam_score": None,
            "score_source": None,
            "required_score": None,
            "score_max": None,
            "quota": None,
            "category": category,
            "status": status,
            "distance_km": distance_km,
            "annual_fee_inr": annual_fee,
            "hostel_fee_inr": hostel_fee,
            "first_year_cost_inr": int(first_year),
            "value_ratio": F.value_ratio(
                (college.get("placement") or {}).get("median_package_lpa"), course_fee
            ),
            "in_preferred_state": bool(want_states) and _norm_text(college.get("state")) in want_states,
        }
        candidate.update(admission_fields)
        return candidate

    # ------------------------------------------------------------------
    # Stage 2 + 3: weighted KNN ranking and post-ranking adjustments
    # ------------------------------------------------------------------

    @staticmethod
    def _normalised_weights(weights: Weights) -> np.ndarray:
        raw = np.asarray(weights.as_list(), dtype=float)
        raw = np.clip(raw, 0.0, None)
        total = raw.sum()
        if total <= 0:
            raw = np.ones_like(raw)
            total = raw.sum()
        return raw / total

    def _feature_matrix(self, candidates: List[Dict], profile: StudentProfile,
                        prefs: Preferences) -> np.ndarray:
        value_norms = F.minmax([c["value_ratio"] for c in candidates])
        rows = []
        for candidate, value_norm in zip(candidates, value_norms):
            college = candidate["college"]
            rows.append(F.build_feature_row(
                channel=candidate["channel"],
                student_rank=candidate["student_rank"],
                closing_rank=candidate["closing_rank"],
                marks_12=candidate["marks_12"],
                required_percent=candidate["required_percent"],
                exam_score=candidate["exam_score"],
                required_score=candidate["required_score"],
                score_max=candidate["score_max"],
                reach_margin=REACH_MARGIN,
                distance_km=candidate["distance_km"],
                max_distance_km=prefs.max_distance_km,
                total_first_year_fee=candidate["first_year_cost_inr"],
                budget=prefs.max_annual_fee_inr,
                value_norm=value_norm,
                placement=college.get("placement", {}),
                environment=college.get("environment", {}),
                accreditation=college.get("accreditation", {}),
                established=college.get("established"),
                gender=profile.gender,
                hostel_required=prefs.hostel_required,
            ))
        return np.asarray(rows, dtype=float)

    def recommend(self, request: RecommendRequest) -> RecommendResponse:
        profile, prefs, weights = request.profile, request.preferences, request.weights
        candidates, rejected, notes, primary_exam = self._candidates(
            profile, prefs, request.include_reach
        )

        w = self._normalised_weights(weights)
        weights_out = {name: round(float(value), 6) for name, value in zip(FEATURE_ORDER, w)}

        if not candidates:
            # Only the filters that removed something, and never the budget:
            # that one ranks courses lower but does not remove any.
            fixes = [words for key, words in (
                ("branch", "adding more courses"),
                ("college_type", "allowing more types of institute"),
                ("state", "allowing more states"),
                ("distance_limit", "allowing a longer distance"),
                ("no_hostel", "dropping the hostel requirement"),
            ) if rejected[key]]
            if fixes:
                notes.append("Your own filters removed some courses. Try " + " or ".join(fixes) + ".")
            elif not (rejected["needs_exam_rank"] or rejected["needs_exam_score"]):
                notes.append("Every course you asked for was out of reach of your marks and rank "
                             "last year.")
            return RecommendResponse(
                results=[],
                meta=RecommendMeta(
                    k=request.k,
                    total_programs=self.dataset.program_count,
                    eligible_programs=0,
                    returned=0,
                    weights_normalised=weights_out,
                    filtered_out=dict(rejected),
                    exam_used=primary_exam,
                    notes=notes,
                ),
            )

        X = self._feature_matrix(candidates, profile, prefs)
        sqrt_w = np.sqrt(w)
        Xw = X * sqrt_w
        ideal = (np.ones(len(FEATURE_ORDER)) * sqrt_w).reshape(1, -1)

        # Rank every eligible programme, not just the nearest few. The budget
        # penalty and the diversity cap below reorder the list, so cutting the
        # KNN query short would drop affordable courses before the penalty on
        # the unaffordable ones had been applied. The pool is a few hundred rows.
        knn = NearestNeighbors(n_neighbors=len(candidates), metric="euclidean")
        knn.fit(Xw)
        distances, indices = knn.kneighbors(ideal)

        scored = []
        for distance, index in zip(distances[0], indices[0]):
            candidate = candidates[int(index)]
            row = X[int(index)]
            base_score = 100.0 * (1.0 - float(distance))
            score, flags = self._adjust(base_score, candidate, profile, prefs)
            scored.append((score, float(distance), candidate, row, flags))

        scored.sort(key=lambda item: item[0], reverse=True)
        selected = self._apply_diversity(scored, request.k, request.max_per_college)
        results = [
            self._to_recommendation(score, distance, candidate, row, flags, w, prefs, request.explain)
            for score, distance, candidate, row, flags in selected
        ]

        # The budget is a soft preference (a penalty, not a filter), so a tight
        # budget can leave every result above it. Say so rather than letting the
        # list look like a set of affordable options - and say which of the two
        # reasons it is, because one of them the student can do something about.
        if results and all("above_budget" in r.flags for r in results):
            budget = f"Rs {_inr(prefs.max_annual_fee_inr)} a year"
            if prefs.hostel_required:
                budget += ", hostel included"
            affordable = sum(1 for c in candidates if not self._over_budget(c, prefs))
            if affordable:
                notes.append(
                    f"{affordable} of the courses you can join fit your budget of {budget}, but "
                    f"they score lower on your other priorities. Move the fees slider up to "
                    f"see them first."
                )
            else:
                notes.append(
                    f"None of the courses you can join fit your budget of {budget}. These are "
                    f"the closest options, each marked 'Above your budget'."
                )

        return RecommendResponse(
            results=results,
            meta=RecommendMeta(
                k=request.k,
                total_programs=self.dataset.program_count,
                eligible_programs=len(candidates),
                returned=len(results),
                weights_normalised=weights_out,
                filtered_out=dict(rejected),
                exam_used=primary_exam,
                max_per_college=request.max_per_college,
                notes=notes,
            ),
        )

    @staticmethod
    def _apply_diversity(scored: List[Tuple], k: int, max_per_college: int) -> List[Tuple]:
        """
        Diversity re-ranking: cap how many programmes one college may occupy.

        Without this a strong college fills the whole list with its own branches
        and the student never sees an alternative campus. Anything skipped by the
        cap is used as backfill if the capped pass cannot reach k.
        """
        if not max_per_college:
            return scored[:k]

        seen: Counter = Counter()
        picked, skipped = [], []
        for item in scored:
            college_id = item[2]["college"]["college_id"]
            if seen[college_id] >= max_per_college:
                skipped.append(item)
                continue
            seen[college_id] += 1
            picked.append(item)
            if len(picked) >= k:
                return picked
        return (picked + skipped)[:k]

    @staticmethod
    def _over_budget(candidate: Dict, prefs: Preferences) -> bool:
        """
        Whether a year costs more than the student said they can spend.

        Measured on the same figure the fees factor uses, so a student who needs
        a hostel has its fee counted here too. Otherwise a card can call itself
        affordable on tuition alone while being scored as unaffordable.
        """
        budget = prefs.max_annual_fee_inr
        return budget is not None and candidate["first_year_cost_inr"] > budget

    def _adjust(self, base_score: float, candidate: Dict, profile: StudentProfile,
                prefs: Preferences) -> Tuple[float, List[str]]:
        score = base_score
        flags: List[str] = []

        if self._over_budget(candidate, prefs):
            score *= OVER_BUDGET_PENALTY
            flags.append("above_budget")
        if candidate["in_preferred_state"]:
            score *= PREFERRED_STATE_BONUS
            flags.append("preferred_state")
        if candidate["college"].get("female_supernumerary_seats") and \
                (profile.gender or "").upper().startswith("F"):
            score *= FEMALE_SUPERNUMERARY_BONUS
            flags.append("female_supernumerary_seats")
        if candidate["status"] == "Reach":
            flags.append("reach")
        if candidate["college"].get("data_source") == "synthetic-placeholder":
            flags.append("placeholder_data")

        return float(np.clip(score, 0.0, 100.0)), flags

    # ------------------------------------------------------------------
    # Explanations
    # ------------------------------------------------------------------

    @staticmethod
    def _cost_phrase(candidate: Dict, prefs: Preferences) -> str:
        """The yearly cost the budget is compared with, saying when it includes the hostel."""
        what = "Fees and hostel" if prefs.hostel_required and candidate["hostel_fee_inr"] else "Fees"
        return f"{what} of Rs {_inr(candidate['first_year_cost_inr'])}/year"

    def _phrase(self, feature: str, candidate: Dict, prefs: Preferences, score: float) -> str:
        """
        One factor as a sentence. Praise ("only", "strong", "well-rated") is used
        only where the number earns it; otherwise the number is simply stated,
        because a card may have to describe its best factor even when that
        factor is ordinary.
        """
        college = candidate["college"]
        strong = score >= STRENGTH_THRESHOLD
        if feature == "cutoff_safety":
            reach = candidate["status"] == "Reach"
            category = CATEGORY_NAMES.get(candidate["category"], candidate["category"])
            if candidate["closing_rank"] and candidate["student_rank"]:
                quota = QUOTA_NAMES.get(candidate["quota"], candidate["quota"])
                return (f"Your rank {_inr(candidate['student_rank'])} "
                        f"{'is just past' if reach else 'clears'} the "
                        f"{category} {quota} closing rank of "
                        f"{_inr(candidate['closing_rank'])}")
            clears = "is just under" if reach else "clears"
            if candidate["exam_score"] is not None and candidate["required_score"]:
                scale = f"/{int(candidate['score_max'])}" if candidate["score_max"] else ""
                return (f"Your {candidate['score_source'] or 'entrance'} score of "
                        f"{candidate['exam_score']:.0f}{scale} {clears} the "
                        f"{category} allocation score of "
                        f"{candidate['required_score']:.0f}")
            if candidate["required_percent"] and candidate["marks_12"] is not None:
                if candidate["channel"] == F.CHANNEL_DIRECT:
                    return (f"Direct admission: your {candidate['marks_12']:.0f}% {clears} the "
                            f"{candidate['required_percent']:.0f}% eligibility requirement")
                if candidate["channel"] == F.CHANNEL_EXAM_OR_MERIT:
                    return (f"Admits on class 12 marks, no JEE rank needed: your "
                            f"{candidate['marks_12']:.0f}% {clears} the "
                            f"{candidate['required_percent']:.0f}% requirement")
                return (f"Your {candidate['marks_12']:.0f}% in class 12 {clears} the "
                        f"{category} merit cutoff of "
                        f"{candidate['required_percent']:.0f}%")
            if candidate["channel"] == F.CHANNEL_DIRECT:
                return "Admits directly on class 12 marks, with no entrance exam"
            return "No cutoff to compare you with for this course"
        if feature == "distance":
            if candidate["distance_km"] is not None:
                km = _display_km(candidate["distance_km"])
                if round(candidate["distance_km"], 1) < 1:  # the card prints "< 1 km"
                    return f"Less than 1 km from home ({college['city']})"
                return f"{'Only ' if km <= NEARBY_KM else ''}{_inr(km)} km from home ({college['city']})"
            return f"Located in {college['city']}, {college['state']}"
        if feature == "fees":
            cost = self._cost_phrase(candidate, prefs)
            if prefs.max_annual_fee_inr and not self._over_budget(candidate, prefs):
                return f"{cost} sit inside your budget"
            if prefs.max_annual_fee_inr is None and candidate["first_year_cost_inr"] <= LOW_FEE_INR:
                return f"Low cost: {cost[0].lower()}{cost[1:]}"
            return cost
        if feature == "placement":
            placement = college.get("placement", {})
            return (f"{'Strong placements' if strong else 'Placements'}: "
                    f"{placement.get('placement_percent')}% placed, "
                    f"median Rs {placement.get('median_package_lpa')} LPA")
        if feature == "environment":
            rating = F.average_environment_rating(college.get("environment", {}))
            if rating >= WELL_RATED:
                return f"Well-rated campus environment ({rating}/5)"
            return f"Campus environment rated {rating}/5"
        if feature == "reputation":
            accreditation = college.get("accreditation", {})
            bits = []
            if accreditation.get("nirf_rank"):
                bits.append(f"NIRF #{accreditation['nirf_rank']}")
            if accreditation.get("naac_grade"):
                bits.append(f"NAAC {accreditation['naac_grade']}")
            if not bits:
                return f"Established in {college['established']}" if college.get("established") else ""
            return f"{'Well established' if strong else 'Accreditation'}: {', '.join(bits)}"
        return ""

    @staticmethod
    def _safety_tradeoff(candidate: Dict) -> str:
        """
        The admission-safety warning, worded to agree with the card's label.

        A low safety score does not always mean a reach: a rank at 60% of the
        closing rank is labelled Safe yet still scores lower than the student's
        other options. Saying "this is a reach" on a Safe card contradicts the
        label, so the wording follows the status.

        The measure follows the figures on the card rather than the channel: a
        university that admits on a JEE rank or on marks is showing only one of
        them, and open admission has a minimum mark rather than a cutoff list.
        """
        status = candidate.get("status")
        channel = candidate["channel"]
        if status == "Unknown":
            return "There is no cutoff to compare you with, so check your chances with the college"
        if channel == F.CHANNEL_EXAM_SCORE:
            measure, cutoff = "entrance score", "last year's allocation score"
        elif candidate["closing_rank"]:
            measure, cutoff = "rank", "last year's closing rank"
        elif channel == F.CHANNEL_MERIT_12:
            measure, cutoff = "class 12 percentage", "last year's merit cutoff"
        else:
            measure, cutoff = "class 12 percentage", "the minimum they ask for"
        if status == "Reach":
            where = "just past" if measure == "rank" else "just under"
            return f"Your {measure} is {where} {cutoff}, so this is a reach"
        if status == "Match":
            return f"Your {measure} clears {cutoff}, but only just"
        return f"Less admission margin than your other options (your {measure} vs {cutoff})"

    def _tradeoff_phrase(self, feature: str, candidate: Dict, prefs: Preferences) -> str:
        college = candidate["college"]
        if feature == "cutoff_safety":
            return self._safety_tradeoff(candidate)
        if feature == "distance":
            if candidate["distance_km"] is not None:
                return f"It is {_inr(_display_km(candidate['distance_km']))} km from home"
            return "Location may be far from home"
        if feature == "fees":
            cost = self._cost_phrase(candidate, prefs)
            if self._over_budget(candidate, prefs):
                return f"{cost} are above your stated budget"
            return f"{cost} are on the higher side"
        if feature == "placement":
            placement = college.get("placement", {})
            return (f"Placement record is modest ({placement.get('placement_percent')}% placed, "
                    f"median Rs {placement.get('median_package_lpa')} LPA)")
        if feature == "environment":
            rating = F.average_environment_rating(college.get("environment", {}))
            return f"Campus environment ratings are middling ({rating}/5)"
        if feature == "reputation":
            return "Ranking and accreditation are weaker than other options here"
        return ""

    def _explain(self, row: np.ndarray, w: np.ndarray, candidate: Dict,
                 prefs: Preferences) -> Tuple[List[str], Optional[str]]:
        """
        Strengths are the factors the student cares about *and* scores well on
        (high w_i * x_i). A slider set to zero means "leave this out", so that
        factor is never offered as a reason. The trade-off is the largest
        contributor to the distance from the ideal point, w_i * (1 - x_i)^2,
        among the factors that are neither strengths nor already described:
        a card says each thing once, and never both ways.
        """
        contributions = w * (1.0 - row) ** 2
        total = float(contributions.sum())

        cared_about = [int(i) for i in np.argsort(-(w * row)) if w[i] > 0]
        over_budget = self._over_budget(candidate, prefs)

        def is_strength(index: int) -> bool:
            if FEATURE_ORDER[index] == "fees" and over_budget:
                # Good value for money can lift the score past the threshold,
                # but a cost the student cannot meet is not a reason to go.
                return False
            return bool(row[index] >= STRENGTH_THRESHOLD)

        why: List[str] = []
        described = set()
        for index in cared_about:
            if len(why) >= 2 or not is_strength(index):
                continue
            phrase = self._phrase(FEATURE_ORDER[index], candidate, prefs, float(row[index]))
            if phrase:
                why.append(phrase)
                described.add(index)
        if not why:
            # Nothing stands out, so describe the best of what they asked for.
            for index in cared_about:
                phrase = self._phrase(FEATURE_ORDER[index], candidate, prefs, float(row[index]))
                if phrase:
                    why.append(phrase)
                    described.add(index)
                    break

        tradeoff = None
        weak = [i for i in cared_about if i not in described and not is_strength(i)]
        if weak and total > 1e-9:
            worst = max(weak, key=lambda i: contributions[i])
            if contributions[worst] / total >= 0.25:
                tradeoff = self._tradeoff_phrase(FEATURE_ORDER[worst], candidate, prefs)
        return why, tradeoff

    def _to_recommendation(self, score: float, distance: float, candidate: Dict,
                           row: np.ndarray, flags: List[str], w: np.ndarray,
                           prefs: Preferences, explain: bool) -> Recommendation:
        program, college = candidate["program"], candidate["college"]
        placement = college.get("placement", {})
        accreditation = college.get("accreditation", {})

        why, tradeoff = self._explain(row, w, candidate, prefs) if explain else ([], None)

        return Recommendation(
            program_id=program["program_id"],
            college_id=college["college_id"],
            name=college["name"],
            short_name=college.get("short_name", college["name"]),
            city=college["city"],
            state=college["state"],
            type=college["type"],
            stream=college.get("stream", "Engineering"),
            exam=candidate["program"]["admission"].get("exam") or "NONE",
            admission_channel=candidate["channel"],
            cutoff_percent_12=candidate["required_percent"],
            your_marks_12=candidate["marks_12"],
            your_score=candidate["exam_score"],
            score_source=candidate["score_source"],
            cutoff_score=candidate["required_score"],
            score_max=candidate["score_max"],
            branch=program["branch"],
            branch_code=program["branch_code"],
            branch_short=program.get("branch_short"),
            degree=program.get("degree", "B.Tech"),
            duration_years=float(program.get("duration_years") or 4),
            match_score=round(score, 1),
            rank_status=candidate["status"],
            knn_distance=round(distance, 5),
            your_rank=candidate["student_rank"],
            rank_source=candidate["rank_source"],
            closing_rank=candidate["closing_rank"],
            quota=candidate["quota"],
            category_used=candidate["category"],
            distance_km=round(candidate["distance_km"], 1) if candidate["distance_km"] is not None else None,
            annual_fee_inr=candidate["annual_fee_inr"],
            hostel_fee_inr=candidate["hostel_fee_inr"],
            first_year_cost_inr=candidate["first_year_cost_inr"],
            placement_percent=placement.get("placement_percent"),
            median_package_lpa=placement.get("median_package_lpa"),
            highest_package_lpa=placement.get("highest_package_lpa"),
            environment_rating=F.average_environment_rating(college.get("environment", {})),
            nirf_rank=accreditation.get("nirf_rank"),
            naac_grade=accreditation.get("naac_grade"),
            factors=FactorBreakdown(**{
                name: round(float(value), 4) for name, value in zip(FEATURE_ORDER, row)
            }),
            why=why,
            tradeoff=tradeoff,
            flags=flags,
        )

    # ------------------------------------------------------------------
    # Similar programmes (classical KNN in a student-independent space)
    # ------------------------------------------------------------------

    def similar(self, program_id: str, k: int = 6) -> List[Dict]:
        """
        The nearest programmes at *other* colleges in the same stream: one per
        college, the same course wherever the college teaches it.

        Three of the five features describe the college, not the course, so a
        plain nearest-neighbour query mostly returns the other branches of the
        college the student is already looking at. The app shows this list under
        "Similar colleges", and that is the question it has to answer.
        """
        if self._static_nn is None or program_id not in self._static_index:
            return []

        index = self._static_index[program_id]
        this = self.dataset.programs[index]
        distances, indices = self._static_nn.kneighbors(self._static_matrix[index].reshape(1, -1))

        same_course, other_course = [], []
        for distance, neighbour_index in zip(distances[0], indices[0]):
            program = self.dataset.programs[int(neighbour_index)]
            if program["college_id"] == this["college_id"]:
                continue
            if program["college"].get("stream") != this["college"].get("stream"):
                continue
            matches = program["branch_code"] == this["branch_code"]
            (same_course if matches else other_course).append((float(distance), program))

        picked: Dict[str, Tuple[float, Dict]] = {}
        for distance, program in same_course + other_course:
            if len(picked) >= k:
                break
            picked.setdefault(program["college_id"], (distance, program))

        max_distance = math.sqrt(len(STATIC_FEATURES))
        return [
            self._neighbour(program, round(100.0 * (1.0 - distance / max_distance), 1))
            for distance, program in sorted(picked.values(), key=lambda item: item[0])
        ]

    @staticmethod
    def _neighbour(program: Dict, similarity: float) -> Dict:
        college = program["college"]
        return {
            "program_id": program["program_id"],
            "college_id": college["college_id"],
            "name": college["name"],
            "short_name": college.get("short_name"),
            "branch": program["branch"],
            "branch_code": program["branch_code"],
            "branch_short": program.get("branch_short"),
            "city": college["city"],
            "state": college["state"],
            "type": college["type"],
            "annual_fee_inr": program["annual_fee_inr"],
            "nirf_rank": (college.get("accreditation") or {}).get("nirf_rank"),
            "median_package_lpa": (college.get("placement") or {}).get("median_package_lpa"),
            "similarity": similarity,
        }
