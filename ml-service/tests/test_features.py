"""Unit tests for the feature-engineering layer."""

import unittest

from app import features as F


class TestGeo(unittest.TestCase):
    def test_zero_distance(self):
        self.assertAlmostEqual(F.haversine_km(28.6, 77.2, 28.6, 77.2), 0.0, places=6)

    def test_delhi_to_mumbai(self):
        # Great-circle Delhi -> Mumbai is roughly 1150 km.
        distance = F.haversine_km(28.6139, 77.2090, 19.0760, 72.8777)
        self.assertGreater(distance, 1100)
        self.assertLess(distance, 1200)

    def test_symmetric(self):
        a = F.haversine_km(12.97, 77.59, 22.57, 88.36)
        b = F.haversine_km(22.57, 88.36, 12.97, 77.59)
        self.assertAlmostEqual(a, b, places=6)


class TestScaling(unittest.TestCase):
    def test_minmax_basic(self):
        self.assertEqual(F.minmax([0, 5, 10]), [0.0, 0.5, 1.0])

    def test_minmax_constant_column_is_neutral(self):
        self.assertEqual(F.minmax([7, 7, 7]), [0.5, 0.5, 0.5])

    def test_minmax_empty(self):
        self.assertEqual(F.minmax([]), [])

    def test_clamp(self):
        self.assertEqual(F.clamp(-3), 0.0)
        self.assertEqual(F.clamp(1.7), 1.0)
        self.assertEqual(F.clamp(0.4), 0.4)


class TestCutoffSafety(unittest.TestCase):
    def test_comfortably_inside_scores_high(self):
        score = F.cutoff_safety_score(student_rank=1000, closing_rank=50000, reach_margin=0.1)
        self.assertGreater(score, 0.85)

    def test_at_the_cutoff_scores_low(self):
        score = F.cutoff_safety_score(student_rank=50000, closing_rank=50000, reach_margin=0.1)
        self.assertAlmostEqual(score, 0.1 / 1.1, places=4)

    def test_monotonic_in_rank(self):
        scores = [F.cutoff_safety_score(rank, 50000, 0.1) for rank in (1000, 10000, 30000, 49000)]
        self.assertEqual(scores, sorted(scores, reverse=True))

    def test_bounded(self):
        for rank in (1, 10**7):
            score = F.cutoff_safety_score(rank, 50000, 0.1)
            self.assertGreaterEqual(score, 0.0)
            self.assertLessEqual(score, 1.0)

    def test_missing_data_is_neutral(self):
        self.assertEqual(F.cutoff_safety_score(None, 5000, 0.1), 0.5)
        self.assertEqual(F.cutoff_safety_score(5000, None, 0.1), 0.5)


class TestRankStatus(unittest.TestCase):
    def test_safe_match_reach(self):
        self.assertEqual(F.rank_status(1000, 10000), "Safe")
        self.assertEqual(F.rank_status(7500, 10000), "Safe")   # exactly at the 0.75 boundary
        self.assertEqual(F.rank_status(9000, 10000), "Match")
        self.assertEqual(F.rank_status(10500, 10000), "Reach")

    def test_unknown_without_data(self):
        self.assertEqual(F.rank_status(None, 10000), "Unknown")


class TestDistanceScore(unittest.TestCase):
    def test_next_door_is_one(self):
        self.assertEqual(F.distance_score(0, 500), 1.0)

    def test_at_limit_is_zero(self):
        self.assertEqual(F.distance_score(500, 500), 0.0)

    def test_beyond_limit_clamps(self):
        self.assertEqual(F.distance_score(900, 500), 0.0)

    def test_unknown_distance_is_neutral(self):
        self.assertEqual(F.distance_score(None, 500), 0.5)

    def test_uses_reference_without_limit(self):
        self.assertAlmostEqual(F.distance_score(1000, None), 0.5, places=6)


class TestAffordability(unittest.TestCase):
    def test_free_is_one(self):
        self.assertEqual(F.affordability_score(0, 200000), 1.0)

    def test_at_budget_is_half(self):
        self.assertAlmostEqual(F.affordability_score(200000, 200000), 0.5, places=6)

    def test_double_budget_is_zero(self):
        self.assertEqual(F.affordability_score(400000, 200000), 0.0)

    def test_monotonic_decreasing(self):
        scores = [F.affordability_score(fee, 200000) for fee in (50000, 150000, 250000, 350000)]
        self.assertEqual(scores, sorted(scores, reverse=True))

    def test_value_ratio(self):
        # 10 LPA median against a 5 lakh total course fee = 2.0
        self.assertAlmostEqual(F.value_ratio(10.0, 500000), 2.0, places=6)
        self.assertEqual(F.value_ratio(None, 500000), 0.0)


class TestPlacementScore(unittest.TestCase):
    def test_better_placement_scores_higher(self):
        strong = F.placement_score({"placement_percent": 95, "median_package_lpa": 20,
                                    "avg_package_lpa": 22, "highest_package_lpa": 150})
        weak = F.placement_score({"placement_percent": 55, "median_package_lpa": 3.5,
                                  "avg_package_lpa": 4, "highest_package_lpa": 12})
        self.assertGreater(strong, weak)

    def test_bounded(self):
        huge = F.placement_score({"placement_percent": 100, "median_package_lpa": 900,
                                  "avg_package_lpa": 900, "highest_package_lpa": 9000})
        self.assertLessEqual(huge, 1.0)
        self.assertGreaterEqual(F.placement_score({}), 0.0)


class TestEnvironment(unittest.TestCase):
    def test_weights_always_sum_to_one(self):
        for gender in (None, "M", "F"):
            for hostel in (False, True):
                weights = F.environment_weights(gender, hostel)
                self.assertAlmostEqual(sum(weights.values()), 1.0, places=6)

    def test_safety_upweighted_for_women(self):
        base = F.environment_weights("M", False)["safety"]
        women = F.environment_weights("F", False)["safety"]
        self.assertGreater(women, base)

    def test_hostel_upweighted_when_required(self):
        base = F.environment_weights("M", False)["hostel_mess"]
        needed = F.environment_weights("M", True)["hostel_mess"]
        self.assertGreater(needed, base)

    def test_score_scales_with_ratings(self):
        good = {k: 4.8 for k in F.BASE_ENVIRONMENT_WEIGHTS}
        poor = {k: 2.2 for k in F.BASE_ENVIRONMENT_WEIGHTS}
        self.assertGreater(F.environment_score(good), F.environment_score(poor))
        self.assertAlmostEqual(F.environment_score(good), 4.8 / 5.0, places=6)

    def test_safe_college_beats_unsafe_for_women(self):
        safe = {"infrastructure": 3, "hostel_mess": 3, "faculty_student_ratio": 3,
                "safety": 5, "extracurricular": 3, "student_rating": 3}
        unsafe = dict(safe, safety=1)
        gap_women = F.environment_score(safe, "F") - F.environment_score(unsafe, "F")
        gap_men = F.environment_score(safe, "M") - F.environment_score(unsafe, "M")
        self.assertGreater(gap_women, gap_men)

    def test_average_rating_for_display(self):
        self.assertAlmostEqual(
            F.average_environment_rating({"a": 4.0, "b": 5.0, "c": 3.0}), 4.0, places=2
        )


class TestReputation(unittest.TestCase):
    def test_top_ranked_beats_unranked(self):
        top = F.reputation_score({"nirf_rank": 1, "naac_grade": "A++"}, 1960)
        weak = F.reputation_score({"nirf_rank": 190, "naac_grade": "B"}, 2018)
        self.assertGreater(top, weak)

    def test_bounded(self):
        score = F.reputation_score({"nirf_rank": 1, "naac_grade": "A++"}, 1850)
        self.assertLessEqual(score, 1.0)
        self.assertGreaterEqual(F.reputation_score({}, None), 0.0)


class TestEligibilityHelpers(unittest.TestCase):
    def test_effective_category_prefers_pwd(self):
        self.assertEqual(F.effective_category("OBC", True), "PWD")
        self.assertEqual(F.effective_category("obc", False), "OBC")

    def test_resolve_quota(self):
        self.assertEqual(F.resolve_quota("AI", "Kerala", "Bihar"), "AI")
        self.assertEqual(F.resolve_quota("NIT", "Bihar", "Bihar"), "HS")
        self.assertEqual(F.resolve_quota("NIT", "Kerala", "Bihar"), "OS")
        self.assertEqual(F.resolve_quota("STATE", "Delhi", None), "OS")

    def test_lookup_uses_latest_year(self):
        ranks = {"2024": {"AI": {"GENERAL": 900}}, "2025": {"AI": {"GENERAL": 1000}}}
        self.assertEqual(F.lookup_closing_rank(ranks, "AI", "GENERAL"), 1000)

    def test_lookup_falls_back_to_general(self):
        ranks = {"2025": {"AI": {"GENERAL": 1000}}}
        self.assertEqual(F.lookup_closing_rank(ranks, "AI", "ST"), 1000)

    def test_a_missing_pwd_list_uses_the_students_own_category(self):
        table = {"2025": {"AI": {"GENERAL": 1000, "SC": 6000}}}
        self.assertEqual(F.lookup_closing_rank(table, "AI", "PWD", own_category="SC"), 6000)
        self.assertEqual(F.lookup_closing_rank(table, "AI", "PWD"), 1000)
        marks = {"2025": {"GENERAL": 95, "SC": 87}}
        self.assertEqual(F.merit_cutoff_required(marks, "PWD", own_category="SC"), 87)

    def test_a_state_cet_rank_only_counts_in_the_students_own_state(self):
        exams = {"STATE_CET": {"rank": 500}, "JEE_MAIN": {"rank": 9000}}
        self.assertEqual(F.pick_exam_rank(exams, "STATE_CET"), (500, "STATE_CET"))
        rank, source = F.pick_exam_rank(exams, "STATE_CET", another_state=True)
        self.assertEqual(rank, 9000)
        self.assertIn("JEE_MAIN", source)
        self.assertEqual(F.pick_exam_rank({"STATE_CET": {"rank": 500}}, "STATE_CET",
                                          another_state=True), (None, None))

    def test_the_label_names_the_list_that_was_read(self):
        ranks = {"2025": {"HS": {"GENERAL": 1000, "SC": 6000}, "OS": {"GENERAL": 900}}}
        self.assertEqual(F.listed_category(ranks, "SC", "HS"), "SC")
        self.assertEqual(F.listed_category(ranks, "SC", "OS"), "GENERAL")
        self.assertEqual(F.listed_category(ranks, "PWD", "HS", own_category="SC"), "SC")
        self.assertEqual(F.listed_category({"2025": {"GENERAL": 95}}, "OBC"), "GENERAL")
        self.assertEqual(F.listed_category(None, "OBC"), "OBC", "nothing listed, nothing to correct")

    def test_lookup_falls_back_to_another_quota(self):
        ranks = {"2025": {"HS": {"GENERAL": 4000}}}
        self.assertEqual(F.lookup_closing_rank(ranks, "OS", "GENERAL"), 4000)

    def test_lookup_handles_missing(self):
        self.assertIsNone(F.lookup_closing_rank({}, "AI", "GENERAL"))

    def test_pick_exam_rank_direct(self):
        rank, source = F.pick_exam_rank({"JEE_MAIN": {"rank": 5000}}, "JEE_MAIN")
        self.assertEqual((rank, source), (5000, "JEE_MAIN"))

    def test_state_cet_falls_back_to_jee_main(self):
        rank, source = F.pick_exam_rank({"JEE_MAIN": {"rank": 5000}}, "STATE_CET")
        self.assertEqual(rank, 5000)
        self.assertIn("JEE_MAIN", source)

    def test_no_usable_rank(self):
        self.assertEqual(F.pick_exam_rank({"NEET_UG": {"rank": 900}}, "JEE_MAIN"), (None, None))

    def test_min_marks_rule(self):
        rule = {"general": 75, "reserved": 65}
        self.assertEqual(F.min_marks_required(rule, "GENERAL"), 75)
        self.assertEqual(F.min_marks_required(rule, "OBC"), 75)
        self.assertEqual(F.min_marks_required(rule, "SC"), 65)
        self.assertEqual(F.min_marks_required(rule, "PWD"), 65)
        self.assertIsNone(F.min_marks_required({}, "GENERAL"))

    def test_neet_relaxes_the_mark_for_obc_but_josaa_does_not(self):
        rule = {"general": 50, "reserved": 40}
        self.assertEqual(F.min_marks_required(rule, "OBC", "NEET_UG"), 40)
        self.assertEqual(F.min_marks_required(rule, "GENERAL", "NEET_UG"), 50)
        self.assertEqual(F.min_marks_required(rule, "OBC", "JEE_MAIN"), 50)


class TestFeatureRow(unittest.TestCase):
    def _row(self, **overrides):
        kwargs = dict(
            student_rank=10000, closing_rank=40000, reach_margin=0.1,
            distance_km=200, max_distance_km=1000,
            total_first_year_fee=150000, budget=200000, value_norm=0.6,
            placement={"placement_percent": 85, "median_package_lpa": 9,
                       "avg_package_lpa": 11, "highest_package_lpa": 40},
            environment={k: 4.0 for k in F.BASE_ENVIRONMENT_WEIGHTS},
            accreditation={"nirf_rank": 50, "naac_grade": "A"},
            established=1970, gender="F", hostel_required=True,
        )
        kwargs.update(overrides)
        return F.build_feature_row(**kwargs)

    def test_shape_and_bounds(self):
        row = self._row()
        self.assertEqual(len(row), 6)
        for value in row:
            self.assertGreaterEqual(value, 0.0)
            self.assertLessEqual(value, 1.0)

    def test_closer_college_scores_better_on_distance(self):
        near = self._row(distance_km=50)[1]
        far = self._row(distance_km=900)[1]
        self.assertGreater(near, far)

    def test_cheaper_college_scores_better_on_fees(self):
        cheap = self._row(total_first_year_fee=60000)[2]
        pricey = self._row(total_first_year_fee=380000)[2]
        self.assertGreater(cheap, pricey)


class TestAdmissionMargin(unittest.TestCase):
    """
    The common form underneath both admission channels. It has to behave
    identically whether the scale improves downward (ranks, optimum 0) or
    upward (class-12 percentages, optimum 100).
    """

    def test_at_the_requirement_is_zero_on_either_scale(self):
        self.assertAlmostEqual(F.admission_margin(50000, 50000, optimum=0.0), 0.0)
        self.assertAlmostEqual(F.admission_margin(88.0, 88.0, optimum=100.0), 0.0)

    def test_at_the_optimum_is_one_on_either_scale(self):
        self.assertAlmostEqual(F.admission_margin(0, 50000, optimum=0.0), 1.0)
        self.assertAlmostEqual(F.admission_margin(100.0, 88.0, optimum=100.0), 1.0)

    def test_below_the_requirement_is_negative_on_either_scale(self):
        self.assertLess(F.admission_margin(60000, 50000, optimum=0.0), 0.0)
        self.assertLess(F.admission_margin(80.0, 88.0, optimum=100.0), 0.0)

    def test_halfway_to_the_optimum_is_one_half_on_either_scale(self):
        """This is the property that makes the two channels comparable."""
        self.assertAlmostEqual(F.admission_margin(25000, 50000, optimum=0.0), 0.5)
        self.assertAlmostEqual(F.admission_margin(94.0, 88.0, optimum=100.0), 0.5)

    def test_rank_branch_matches_the_original_formula(self):
        """
        The refactor to a shared form must not have moved any rank-based
        score, or every previously reported match percentage changes.
        """
        for rank, closing in ((1000, 50000), (25000, 50000), (49000, 50000), (52000, 50000)):
            expected = (closing - rank) / closing
            self.assertAlmostEqual(F.admission_margin(rank, closing, optimum=0.0), expected)


class TestMeritSafety(unittest.TestCase):
    def test_comfortably_above_the_cutoff_scores_high(self):
        self.assertGreater(F.merit_safety_score(96.0, 70.0, 0.1), 0.8)

    def test_at_the_cutoff_scores_low(self):
        self.assertAlmostEqual(F.merit_safety_score(88.0, 88.0, 0.1), 0.1 / 1.1, places=4)

    def test_monotonic_in_marks(self):
        scores = [F.merit_safety_score(m, 75.0, 0.1) for m in (95, 88, 80, 76)]
        self.assertEqual(scores, sorted(scores, reverse=True))

    def test_bounded(self):
        for marks in (40.0, 100.0):
            score = F.merit_safety_score(marks, 75.0, 0.1)
            self.assertGreaterEqual(score, 0.0)
            self.assertLessEqual(score, 1.0)

    def test_missing_data_is_neutral(self):
        self.assertEqual(F.merit_safety_score(None, 75.0, 0.1), 0.5)
        self.assertEqual(F.merit_safety_score(85.0, None, 0.1), 0.5)

    def test_comparable_to_the_rank_channel(self):
        """
        A student halfway from the cutoff to the best attainable value should
        score the same on either scale. Without this the KNN distance is not
        meaningful for a candidate list that mixes both kinds of programme.
        """
        by_rank = F.cutoff_safety_score(25000, 50000, 0.1)
        by_marks = F.merit_safety_score(94.0, 88.0, 0.1)
        self.assertAlmostEqual(by_rank, by_marks, places=6)


class TestMeritStatus(unittest.TestCase):
    def test_safe_match_reach(self):
        self.assertEqual(F.merit_status(95.0, 85.0), "Safe")
        self.assertEqual(F.merit_status(90.0, 85.0), "Safe")   # exactly at the 5-point boundary
        self.assertEqual(F.merit_status(87.0, 85.0), "Match")
        self.assertEqual(F.merit_status(83.0, 85.0), "Reach")

    def test_unknown_without_data(self):
        self.assertEqual(F.merit_status(None, 85.0), "Unknown")
        self.assertEqual(F.merit_status(85.0, None), "Unknown")


class TestMeritCutoffLookup(unittest.TestCase):
    CUTOFFS = {
        "2025": {"GENERAL": 95.0, "OBC": 91.5, "SC": 87.0},
        "2024": {"GENERAL": 94.0, "OBC": 90.5, "SC": 86.0},
    }

    def test_latest_year_wins(self):
        self.assertEqual(F.merit_cutoff_required(self.CUTOFFS, "GENERAL"), 95.0)

    def test_category_is_used(self):
        self.assertEqual(F.merit_cutoff_required(self.CUTOFFS, "SC"), 87.0)

    def test_missing_category_falls_back_to_general(self):
        self.assertEqual(F.merit_cutoff_required(self.CUTOFFS, "ST"), 95.0)

    def test_empty_is_none(self):
        self.assertIsNone(F.merit_cutoff_required({}, "GENERAL"))


class TestAdmissionSafetyDispatch(unittest.TestCase):
    def test_direct_admission_is_capped(self):
        score = F.admission_safety(
            channel=F.CHANNEL_DIRECT, student_rank=None, closing_rank=None,
            marks_12=98.0, required_percent=45.0, reach_margin=0.1,
        )
        self.assertLessEqual(score, F.DIRECT_ADMISSION_SAFETY_CAP)

    def test_exam_or_merit_takes_the_better_route(self):
        """A strong rank and a weak merit position should score on the rank."""
        score = F.admission_safety(
            channel=F.CHANNEL_EXAM_OR_MERIT, student_rank=500, closing_rank=50000,
            marks_12=71.0, required_percent=70.0, reach_margin=0.1,
        )
        by_rank = F.cutoff_safety_score(500, 50000, 0.1)
        self.assertAlmostEqual(score, by_rank)

    def test_unknown_channel_is_neutral(self):
        score = F.admission_safety(
            channel="SOMETHING_ELSE", student_rank=None, closing_rank=None,
            marks_12=None, required_percent=None, reach_margin=0.1,
        )
        self.assertEqual(score, 0.5)


class TestReputationWithoutNIRF(unittest.TestCase):
    """
    NIRF ranks a couple of hundred institutions; most merit-admission colleges
    have a NAAC grade and no NIRF rank at all. A missing signal must be treated
    as unknown, not as a bad score.
    """

    def test_unranked_top_naac_beats_ranked_weak_naac(self):
        unranked = F.reputation_score({"naac_grade": "A++"}, established=1950)
        ranked_weak = F.reputation_score({"nirf_rank": 150, "naac_grade": "B"}, established=1950)
        self.assertGreater(unranked, ranked_weak)

    def test_nirf_still_dominates_when_present(self):
        top = F.reputation_score({"nirf_rank": 2, "naac_grade": "A++"}, established=1950)
        mid = F.reputation_score({"nirf_rank": 120, "naac_grade": "A++"}, established=1950)
        self.assertGreater(top, mid)

    def test_naac_grade_still_orders_unranked_colleges(self):
        grades = [F.reputation_score({"naac_grade": g}, established=1960)
                  for g in ("A++", "A", "B+", "C")]
        self.assertEqual(grades, sorted(grades, reverse=True))

    def test_no_accreditation_at_all_is_below_the_midpoint(self):
        score = F.reputation_score({}, established=2015)
        self.assertLess(score, 0.5)
        self.assertGreater(score, 0.0)

    def test_fully_accredited_scores_are_unchanged_by_the_renormalisation(self):
        """
        Every college in the exam-based half of the seed has both a NIRF rank
        and a NAAC grade, so their weights still sum to 1.0 and their scores
        must be identical to the fixed-weight blend they had before.
        """
        accreditation = {"nirf_rank": 40, "naac_grade": "A"}
        legacy = F.clamp((2026 - 1960) / 75.0)
        expected = F.clamp(
            0.55 * F.clamp(1.0 - 40 / F.NIRF_REFERENCE_RANK)
            + 0.35 * F.NAAC_SCORES["A"]
            + 0.10 * legacy
        )
        self.assertAlmostEqual(
            F.reputation_score(accreditation, established=1960), expected, places=9
        )


class TestScoreChannel(unittest.TestCase):
    """
    CUET-UG and the central universities: a merit score, bounded above by the
    paper total, rather than a rank or a class-12 percentage.
    """

    def test_bounded_safety_is_scale_invariant(self):
        """
        The whole reason the score scale is a data field rather than a
        constant: the same relative position must score the same whether the
        paper is marked out of 100 or out of 1000.
        """
        on_100 = F.bounded_safety_score(94.0, 88.0, 100.0, 0.1)
        on_1000 = F.bounded_safety_score(940.0, 880.0, 1000.0, 0.1)
        self.assertAlmostEqual(on_100, on_1000, places=9)

    def test_comparable_to_the_rank_channel(self):
        """Halfway to the optimum scores the same on every scale."""
        by_rank = F.cutoff_safety_score(25000, 50000, 0.1)
        by_score = F.score_safety_score(900.0, 800.0, 1000.0, 0.1)
        self.assertAlmostEqual(by_rank, by_score, places=6)

    def test_at_the_cutoff_scores_low(self):
        self.assertAlmostEqual(
            F.score_safety_score(780.0, 780.0, 1000.0, 0.1), 0.1 / 1.1, places=4
        )

    def test_monotonic_in_score(self):
        scores = [F.score_safety_score(v, 700.0, 1000.0, 0.1) for v in (980, 900, 800, 720)]
        self.assertEqual(scores, sorted(scores, reverse=True))

    def test_missing_scale_is_neutral(self):
        # Without a maximum there is no scale to measure headroom against.
        self.assertEqual(F.score_safety_score(780.0, 700.0, None, 0.1), 0.5)
        self.assertEqual(F.score_safety_score(None, 700.0, 1000.0, 0.1), 0.5)

    def test_status_margins_scale_with_the_paper(self):
        # Safe is 5% of the scale above the cutoff: 5 points on 100, 50 on 1000.
        self.assertEqual(F.score_status(750.0, 700.0, 1000.0), "Safe")
        self.assertEqual(F.score_status(749.0, 700.0, 1000.0), "Match")
        self.assertEqual(F.score_status(699.0, 700.0, 1000.0), "Reach")
        self.assertEqual(F.merit_status(75.0, 70.0), "Safe")
        self.assertEqual(F.merit_status(74.0, 70.0), "Match")

    def test_score_cutoff_lookup_matches_the_merit_one(self):
        table = {"2026": {"GENERAL": 782.0, "OBC": 747.0}, "2025": {"GENERAL": 775.0}}
        self.assertEqual(F.score_cutoff_required(table, "GENERAL"), 782.0)
        self.assertEqual(F.score_cutoff_required(table, "OBC"), 747.0)
        self.assertEqual(F.score_cutoff_required(table, "ST"), 782.0)   # GENERAL fallback
        self.assertIsNone(F.score_cutoff_required({}, "GENERAL"))

    def test_pick_exam_score_does_not_substitute_another_exam(self):
        exams = {"JEE_MAIN": {"rank": 4000}, "CUET_UG": {"score": 742.0}}
        self.assertEqual(F.pick_exam_score(exams, "CUET_UG"), (742.0, "CUET_UG"))
        # A JEE rank cannot stand in for a CUET score.
        self.assertEqual(F.pick_exam_score(exams, "NEET_UG"), (None, None))
        self.assertEqual(F.pick_exam_score(exams, None), (None, None))

    def test_dispatch_routes_to_the_score_branch(self):
        direct = F.score_safety_score(820.0, 760.0, 1000.0, 0.1)
        dispatched = F.admission_safety(
            channel=F.CHANNEL_EXAM_SCORE, student_rank=None, closing_rank=None,
            marks_12=None, required_percent=None, reach_margin=0.1,
            exam_score=820.0, required_score=760.0, score_max=1000.0,
        )
        self.assertAlmostEqual(dispatched, direct)


if __name__ == "__main__":
    unittest.main()
