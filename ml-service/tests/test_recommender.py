"""
Tests for the two-stage recommendation engine.

The first group uses the hand-built fixture (known numbers, exact assertions);
the second runs against the real seed dataset to check the behaviour a marker
or an evaluator would actually probe - "does raising the distance slider bring
colleges closer to home?".
"""

import unittest
from collections import Counter

from app import config
from app import features as F
from app.data_loader import load_dataset
from app.recommender import Recommender
from app.schemas import FEATURE_ORDER, RecommendRequest

from tests.fixtures import BASE_PROFILE, merit_dataset, mini_dataset, women_only_dataset


def request_for(profile=None, preferences=None, weights=None, **kwargs):
    payload = {
        "profile": profile or dict(BASE_PROFILE),
        "preferences": preferences or {},
        "weights": weights or {},
    }
    payload.update(kwargs)
    return RecommendRequest(**payload)


class TestRankingOnFixture(unittest.TestCase):
    def setUp(self):
        self.recommender = Recommender(mini_dataset())

    # These use a single non-zero slider so the assertion isolates one factor.
    # With mixed weights the answer is a genuine trade-off rather than a
    # property of the factor under test.

    def test_distance_priority_favours_the_nearby_college(self):
        response = self.recommender.recommend(request_for(
            weights={"cutoff_safety": 0, "distance": 5, "fees": 0,
                     "placement": 0, "environment": 0, "reputation": 0},
            k=1,
        ))
        self.assertEqual(response.results[0].college_id, "near-cheap")

    def test_placement_priority_favours_the_premium_college(self):
        response = self.recommender.recommend(request_for(
            weights={"cutoff_safety": 0, "distance": 0, "fees": 0,
                     "placement": 5, "environment": 0, "reputation": 0},
            k=1,
        ))
        self.assertEqual(response.results[0].college_id, "far-premium")

    def test_fee_priority_favours_the_cheap_college(self):
        response = self.recommender.recommend(request_for(
            weights={"cutoff_safety": 0, "distance": 0, "fees": 5,
                     "placement": 0, "environment": 0, "reputation": 0},
            preferences={"max_annual_fee_inr": 150000},
            k=1,
        ))
        self.assertEqual(response.results[0].college_id, "near-cheap")

    def test_a_balanced_profile_picks_the_all_round_option(self):
        """With every slider equal, the college that is decent at everything wins."""
        response = self.recommender.recommend(request_for(
            weights={name: 3 for name in
                     ("cutoff_safety", "distance", "fees", "placement",
                      "environment", "reputation")},
            k=1,
        ))
        self.assertEqual(response.results[0].college_id, "mid-balanced")

    def test_scores_are_percentages_in_descending_order(self):
        response = self.recommender.recommend(request_for(k=6, max_per_college=0))
        scores = [r.match_score for r in response.results]
        self.assertEqual(scores, sorted(scores, reverse=True))
        for score in scores:
            self.assertGreaterEqual(score, 0.0)
            self.assertLessEqual(score, 100.0)

    def test_knn_distance_never_exceeds_one(self):
        response = self.recommender.recommend(request_for(k=6, max_per_college=0))
        for result in response.results:
            self.assertLessEqual(result.knn_distance, 1.0 + 1e-9)

    def test_factor_breakdown_is_bounded(self):
        response = self.recommender.recommend(request_for(k=6, max_per_college=0))
        for result in response.results:
            for value in result.factors.model_dump().values():
                self.assertGreaterEqual(value, 0.0)
                self.assertLessEqual(value, 1.0)

    def test_results_are_deterministic(self):
        first = self.recommender.recommend(request_for(k=5, max_per_college=0))
        second = self.recommender.recommend(request_for(k=5, max_per_college=0))
        self.assertEqual([r.program_id for r in first.results],
                         [r.program_id for r in second.results])
        self.assertEqual([r.match_score for r in first.results],
                         [r.match_score for r in second.results])

    def test_over_budget_options_are_penalised_and_flagged(self):
        response = self.recommender.recommend(request_for(
            preferences={"max_annual_fee_inr": 120000}, k=6, max_per_college=0
        ))
        premium = [r for r in response.results if r.college_id == "far-premium"]
        self.assertTrue(premium, "expected the premium college to still be listed")
        self.assertIn("above_budget", premium[0].flags)

    def test_preferred_state_bonus_is_flagged(self):
        response = self.recommender.recommend(request_for(
            preferences={"preferred_states": ["Rajasthan"]}, k=6, max_per_college=0
        ))
        jaipur = [r for r in response.results if r.college_id == "mid-balanced"]
        self.assertTrue(jaipur)
        self.assertIn("preferred_state", jaipur[0].flags)

    def test_every_result_is_actually_eligible(self):
        response = self.recommender.recommend(request_for(k=10, max_per_college=0))
        for result in response.results:
            self.assertLessEqual(result.your_rank, result.closing_rank * (1 + config.REACH_MARGIN))

    def test_explanations_are_present(self):
        response = self.recommender.recommend(request_for(k=3, max_per_college=0))
        for result in response.results:
            self.assertTrue(result.why, "every recommendation should say why it matched")

    def test_diversity_cap_limits_programmes_per_college(self):
        # The fixture has 3 colleges, so a cap of 1 can satisfy k=3 exactly.
        response = self.recommender.recommend(request_for(k=3, max_per_college=1))
        counts = Counter(r.college_id for r in response.results)
        self.assertEqual(len(response.results), 3)
        self.assertTrue(all(count == 1 for count in counts.values()))

    def test_cap_is_best_effort_and_backfills_to_reach_k(self):
        """
        The cap is a diversity preference, not a hard limit: returning 3 results
        when the student asked for 6 would be worse than showing a second branch
        from a college they already saw.
        """
        response = self.recommender.recommend(request_for(k=6, max_per_college=1))
        self.assertEqual(len(response.results), 6)
        leaders = [r.college_id for r in response.results[:3]]
        self.assertEqual(len(set(leaders)), 3, "the capped pass should come first")

    def test_disabling_the_cap_allows_repeats(self):
        response = self.recommender.recommend(request_for(k=6, max_per_college=0))
        counts = Counter(r.college_id for r in response.results)
        self.assertTrue(any(count > 1 for count in counts.values()))


class TestEligibilityRules(unittest.TestCase):
    def setUp(self):
        self.recommender = Recommender(mini_dataset())

    def test_rank_above_cutoff_is_rejected(self):
        profile = dict(BASE_PROFILE, exams={"JEE_MAIN": {"rank": 900000}})
        response = self.recommender.recommend(request_for(profile=profile, k=5))
        self.assertEqual(response.results, [])
        self.assertGreater(response.meta.filtered_out.get("rank_above_cutoff", 0), 0)
        self.assertTrue(response.meta.notes)

    def test_class_12_marks_below_requirement_is_rejected(self):
        profile = dict(BASE_PROFILE, marks_12=60)  # fixture requires 75 for GENERAL
        response = self.recommender.recommend(request_for(profile=profile, k=5))
        self.assertEqual(response.results, [])
        self.assertGreater(response.meta.filtered_out.get("class_12_marks", 0), 0)

    def test_reserved_category_gets_the_relaxed_marks_rule(self):
        profile = dict(BASE_PROFILE, marks_12=68, category="SC")  # 65 required for SC
        response = self.recommender.recommend(request_for(profile=profile, k=5))
        self.assertTrue(response.results)

    def test_branch_filter_is_respected(self):
        response = self.recommender.recommend(request_for(
            preferences={"branches": ["ME"]}, k=10, max_per_college=0
        ))
        self.assertTrue(response.results)
        self.assertTrue(all(r.branch_code == "ME" for r in response.results))

    def test_distance_limit_is_respected(self):
        response = self.recommender.recommend(request_for(
            preferences={"max_distance_km": 400}, k=10, max_per_college=0
        ))
        self.assertTrue(response.results)
        for result in response.results:
            self.assertLessEqual(result.distance_km, 400)

    def test_reach_options_can_be_excluded(self):
        profile = dict(BASE_PROFILE, exams={"JEE_MAIN": {"rank": 20500}})
        with_reach = self.recommender.recommend(
            request_for(profile=profile, k=10, include_reach=True, max_per_college=0))
        without_reach = self.recommender.recommend(
            request_for(profile=profile, k=10, include_reach=False, max_per_college=0))
        self.assertIn("Reach", [r.rank_status for r in with_reach.results])
        self.assertNotIn("Reach", [r.rank_status for r in without_reach.results])

    def _cse_result(self, profile):
        response = self.recommender.recommend(request_for(
            profile=profile, preferences={"branches": ["CSE"]}, k=5, max_per_college=0
        ))
        return next((r for r in response.results if r.program_id == "near-cheap--cse"), None)

    def test_category_changes_the_cutoff_used(self):
        """The same programme is judged against the student's own category list."""
        general = self._cse_result(dict(BASE_PROFILE, category="GENERAL"))
        obc = self._cse_result(dict(BASE_PROFILE, category="OBC"))
        self.assertEqual(general.closing_rank, 20000)
        self.assertEqual(general.category_used, "GENERAL")
        self.assertEqual(obc.closing_rank, 42000)
        self.assertEqual(obc.category_used, "OBC")

    def test_reserved_cutoff_makes_a_borderline_rank_eligible(self):
        # CSE closes at 20000 for GENERAL (25000 is past the 10% reach margin)
        # but at 42000 for OBC, so the same rank flips from ineligible to Safe.
        borderline = dict(BASE_PROFILE, exams={"JEE_MAIN": {"rank": 25000}})
        self.assertIsNone(self._cse_result(dict(borderline, category="GENERAL")))
        self.assertIsNotNone(self._cse_result(dict(borderline, category="OBC")))

    def test_pwd_uses_the_pwd_list(self):
        profile = dict(BASE_PROFILE, exams={"JEE_MAIN": {"rank": 25000}},
                       category="GENERAL", pwd=True)
        result = self._cse_result(profile)
        self.assertIsNotNone(result)
        self.assertEqual(result.category_used, "PWD")

    def test_the_card_names_the_list_its_closing_rank_came_from(self):
        """The fixture has no EWS list, so an EWS student is judged on GENERAL's."""
        result = self._cse_result(dict(BASE_PROFILE, category="EWS",
                                       exams={"JEE_MAIN": {"rank": 15000}}))
        self.assertEqual(result.closing_rank, 20000)
        self.assertEqual(result.category_used, "GENERAL")

    def test_no_rank_excludes_rank_based_programmes(self):
        """
        A student with no entrance-exam rank must not be shown programmes that
        admit only on one.

        This test previously asserted the opposite - that the recommender fell
        back to ranking rank-based programmes on preferences alone, marking
        them "Unknown". That behaviour was a defect, not a feature: a candidate
        with no NEET rank was being shown AIIMS Delhi MBBS as a top match,
        because skipping the cutoff check let every medical programme through
        the filter. Recommending a seat the student cannot apply for is worse
        than recommending nothing, so the fallback was removed and the
        programmes are now rejected with a `needs_exam_rank` reason. The
        courses such a student *can* enter are the merit- and direct-admission
        programmes, which this fixture (all JEE_MAIN colleges) deliberately
        contains none of - see TestMeritAdmission for that half.
        """
        profile = {"marks_10": 90, "category": "GENERAL"}
        response = self.recommender.recommend(request_for(profile=profile, k=4))
        self.assertEqual(response.results, [])
        self.assertGreater(response.meta.filtered_out.get("needs_exam_rank", 0), 0)
        self.assertTrue(any("no entrance-exam rank" in note.lower()
                            for note in response.meta.notes))


class TestMeritAdmission(unittest.TestCase):
    """
    The half of Indian undergraduate admission that is not decided by an
    entrance-exam rank: class-12 merit lists and open admission.
    """

    def setUp(self):
        self.recommender = Recommender(merit_dataset())

    def _ids(self, response):
        return {r.college_id for r in response.results}

    @staticmethod
    def _profile(marks_12, category="GENERAL", **extra):
        base = {
            "marks_10": marks_12,
            "marks_12": marks_12,
            "exams": {},
            "category": category,
            "gender": "F",
            "domicile_state": "Uttar Pradesh",
            "home_lat": 28.4744,
            "home_lon": 77.4820,
        }
        base.update(extra)
        return base

    def test_a_student_with_no_exam_still_gets_recommendations(self):
        response = self.recommender.recommend(
            request_for(profile=self._profile(72), k=10, max_per_college=0)
        )
        self.assertTrue(response.results)
        self.assertNotIn("rank-only", self._ids(response))

    def test_merit_cutoff_is_enforced(self):
        """A 72% student clears the modest list and not the 95% one."""
        response = self.recommender.recommend(
            request_for(profile=self._profile(72), k=10, max_per_college=0)
        )
        ids = self._ids(response)
        self.assertIn("modest-merit", ids)
        self.assertIn("open-direct", ids)
        self.assertNotIn("selective-merit", ids)

    def test_high_marks_unlock_the_selective_list(self):
        response = self.recommender.recommend(
            request_for(profile=self._profile(97), k=10, max_per_college=0)
        )
        self.assertIn("selective-merit", self._ids(response))

    def test_reserved_categories_get_the_lower_cutoff(self):
        """
        The selective list closes at 95% for GENERAL and 87% for SC, so the
        same 90% flips from ineligible to eligible with the category.
        """
        general = self.recommender.recommend(
            request_for(profile=self._profile(90, "GENERAL"), k=10, max_per_college=0)
        )
        sc = self.recommender.recommend(
            request_for(profile=self._profile(90, "SC"), k=10, max_per_college=0)
        )
        self.assertNotIn("selective-merit", self._ids(general))
        self.assertIn("selective-merit", self._ids(sc))

    def test_direct_admission_is_reported_as_open(self):
        response = self.recommender.recommend(
            request_for(profile=self._profile(60), k=10, max_per_college=0)
        )
        direct = [r for r in response.results if r.college_id == "open-direct"]
        self.assertTrue(direct)
        self.assertEqual(direct[0].rank_status, "Open")
        self.assertEqual(direct[0].admission_channel, "DIRECT")
        self.assertIsNone(direct[0].closing_rank)

    def test_merit_results_report_the_cutoff_they_cleared(self):
        response = self.recommender.recommend(
            request_for(profile=self._profile(97), k=10, max_per_college=0)
        )
        selective = [r for r in response.results if r.college_id == "selective-merit"][0]
        self.assertEqual(selective.admission_channel, "MERIT_12")
        self.assertAlmostEqual(selective.cutoff_percent_12, 95.0)
        self.assertAlmostEqual(selective.your_marks_12, 97.0)
        self.assertEqual(selective.rank_status, "Match")

    def test_a_rank_student_sees_both_kinds_of_programme(self):
        """
        Having a JEE rank must not hide the merit options - a student can hold
        a rank and still want a B.Com.
        """
        profile = self._profile(97, exams={"JEE_MAIN": {"rank": 15000}})
        response = self.recommender.recommend(
            request_for(profile=profile, k=10, max_per_college=0)
        )
        channels = {r.admission_channel for r in response.results}
        self.assertIn("EXAM_RANK", channels)
        self.assertIn("MERIT_12", channels)

    def test_open_admission_does_not_saturate_the_safety_feature(self):
        """
        Open admission has no competitive cutoff, so left uncapped it would
        score a perfect 1.0 on safety for every student and dominate the
        ranking regardless of the other five factors.
        """
        response = self.recommender.recommend(
            request_for(profile=self._profile(95), k=10, max_per_college=0)
        )
        direct = [r for r in response.results if r.college_id == "open-direct"][0]
        self.assertLessEqual(direct.factors.cutoff_safety, 0.85 + 1e-9)


class TestWomenOnlyInstitutions(unittest.TestCase):
    def setUp(self):
        self.recommender = Recommender(women_only_dataset())

    def test_hidden_from_male_students(self):
        profile = dict(BASE_PROFILE, gender="M")
        response = self.recommender.recommend(request_for(profile=profile, k=10, max_per_college=0))
        self.assertTrue(response.results)
        self.assertNotIn("women-college", {r.college_id for r in response.results})

    def test_shown_to_female_students(self):
        profile = dict(BASE_PROFILE, gender="F")
        response = self.recommender.recommend(request_for(profile=profile, k=10, max_per_college=0))
        self.assertIn("women-college", {r.college_id for r in response.results})


class TestOnSeedDataset(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dataset = load_dataset(config.COLLEGES_DATA_PATH)
        cls.recommender = Recommender(cls.dataset)
        cls.profile = {
            "marks_10": 88, "marks_12": 91,
            "exams": {"JEE_MAIN": {"rank": 12000}},
            "category": "OBC", "gender": "F", "domicile_state": "Uttar Pradesh",
            "home_lat": 28.4744, "home_lon": 77.4820,
        }

    def _recommend(self, weights, **kwargs):
        return self.recommender.recommend(request_for(
            profile=dict(self.profile),
            preferences={"streams": ["Engineering"], "branches": ["CSE", "IT", "ECE"]},
            weights=weights, k=10, **kwargs,
        ))

    def test_distance_slider_actually_moves_results_closer(self):
        near = self._recommend({"distance": 5, "placement": 1, "fees": 1,
                                "reputation": 1, "environment": 1, "cutoff_safety": 1})
        far = self._recommend({"distance": 0, "placement": 5, "fees": 1,
                               "reputation": 5, "environment": 1, "cutoff_safety": 1})
        near_avg = sum(r.distance_km for r in near.results) / len(near.results)
        far_avg = sum(r.distance_km for r in far.results) / len(far.results)
        self.assertLess(near_avg, far_avg)

    def test_fee_slider_actually_lowers_fees(self):
        cheap = self._recommend({"fees": 5, "placement": 1, "distance": 1,
                                 "reputation": 1, "environment": 1, "cutoff_safety": 1})
        prestige = self._recommend({"fees": 0, "placement": 5, "distance": 1,
                                    "reputation": 5, "environment": 1, "cutoff_safety": 1})
        cheap_avg = sum(r.annual_fee_inr for r in cheap.results) / len(cheap.results)
        prestige_avg = sum(r.annual_fee_inr for r in prestige.results) / len(prestige.results)
        self.assertLess(cheap_avg, prestige_avg)

    def test_placement_slider_actually_raises_packages(self):
        strong = self._recommend({"placement": 5, "fees": 0, "distance": 0,
                                  "reputation": 1, "environment": 1, "cutoff_safety": 1})
        thrifty = self._recommend({"placement": 0, "fees": 5, "distance": 5,
                                   "reputation": 0, "environment": 1, "cutoff_safety": 1})
        strong_avg = sum(r.median_package_lpa for r in strong.results) / len(strong.results)
        thrifty_avg = sum(r.median_package_lpa for r in thrifty.results) / len(thrifty.results)
        self.assertGreater(strong_avg, thrifty_avg)

    def test_all_zero_weights_falls_back_to_uniform(self):
        response = self._recommend({"cutoff_safety": 0, "distance": 0, "fees": 0,
                                    "placement": 0, "environment": 0, "reputation": 0})
        self.assertTrue(response.results)
        self.assertAlmostEqual(sum(response.meta.weights_normalised.values()), 1.0, places=4)

    def test_normalised_weights_sum_to_one(self):
        response = self._recommend({"placement": 5, "fees": 3, "distance": 2,
                                    "reputation": 4, "environment": 1, "cutoff_safety": 3})
        self.assertAlmostEqual(sum(response.meta.weights_normalised.values()), 1.0, places=4)

    def test_medical_stream_returns_only_medical_programmes(self):
        response = self.recommender.recommend(request_for(
            profile={"exams": {"NEET_UG": {"rank": 20000}}, "category": "GENERAL", "marks_12": 85},
            preferences={"streams": ["Medical"]}, k=8,
        ))
        self.assertTrue(response.results)
        self.assertTrue(all(r.stream == "Medical" for r in response.results))

    def test_meta_counts_are_consistent(self):
        response = self._recommend({"placement": 3})
        self.assertEqual(response.meta.total_programs, self.dataset.program_count)
        self.assertEqual(response.meta.returned, len(response.results))
        self.assertLessEqual(response.meta.returned, response.meta.k)
        self.assertLessEqual(response.meta.eligible_programs, response.meta.total_programs)


class TestPrivateEngineeringWithoutRank(unittest.TestCase):
    """
    A student with no JEE rank who asks for private engineering must get
    results. Several private universities admit B.Tech on class 12 marks, and
    before those programmes were given the EXAM_OR_MERIT channel every
    engineering programme in the corpus was rank-only, so this request came
    back empty.
    """

    @classmethod
    def setUpClass(cls):
        cls.recommender = Recommender(load_dataset(config.COLLEGES_DATA_PATH))

    def _recommend(self, marks_12, exams=None):
        return self.recommender.recommend(request_for(
            profile={"marks_12": marks_12, "category": "GENERAL", "exams": exams or {}},
            preferences={"streams": ["Engineering"], "college_types": ["Private"]},
            k=10,
        ))

    def test_no_rank_still_returns_private_btech(self):
        response = self._recommend(85)
        self.assertTrue(response.results)
        self.assertEqual({r.admission_channel for r in response.results}, {"EXAM_OR_MERIT"})

    def test_rank_only_colleges_are_still_excluded(self):
        # LNMIIT and the state-CET colleges admit only on an exam.
        response = self._recommend(85)
        self.assertGreater(response.meta.filtered_out.get("needs_exam_rank", 0), 0)
        self.assertNotIn("LNMIIT Jaipur", {r.short_name for r in response.results})

    def test_marks_below_the_minimum_are_rejected(self):
        response = self._recommend(55)
        self.assertEqual(response.results, [])
        self.assertGreater(response.meta.filtered_out.get("class_12_marks", 0), 0)

    def test_a_jee_rank_is_used_when_the_student_has_one(self):
        response = self._recommend(85, {"JEE_MAIN": {"rank": 90000}})
        either = [r for r in response.results if r.admission_channel == "EXAM_OR_MERIT"]
        self.assertTrue(either)
        self.assertTrue(any(r.closing_rank for r in either))


class TestSimilarProgrammes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.recommender = Recommender(load_dataset(config.COLLEGES_DATA_PATH))

    def test_returns_requested_count_without_self(self):
        neighbours = self.recommender.similar("nit-trichy--cse", k=5)
        self.assertEqual(len(neighbours), 5)
        self.assertNotIn("nit-trichy--cse", [n["program_id"] for n in neighbours])

    def test_similarity_is_descending(self):
        scores = [n["similarity"] for n in self.recommender.similar("iit-bombay--cse", k=6)]
        self.assertEqual(scores, sorted(scores, reverse=True))

    def test_unknown_programme_returns_empty(self):
        self.assertEqual(self.recommender.similar("does-not-exist", k=5), [])

    def test_neighbours_of_a_top_institute_are_also_strong(self):
        neighbours = self.recommender.similar("iit-bombay--cse", k=5)
        ranked = [n["nirf_rank"] for n in neighbours if n["nirf_rank"]]
        self.assertTrue(ranked)
        self.assertLess(sum(ranked) / len(ranked), 60)


class TestWarningAgreesWithLabel(unittest.TestCase):
    """A Safe or Match card must never carry a warning that calls it a reach."""

    @classmethod
    def setUpClass(cls):
        cls.recommender = Recommender(load_dataset(config.COLLEGES_DATA_PATH))

    def _results(self, rank, category="OBC", **weights):
        return self.recommender.recommend(request_for(
            profile={"marks_12": 91, "exams": {"JEE_MAIN": {"rank": rank}}, "category": category,
                     "gender": "M", "domicile_state": "Uttar Pradesh",
                     "home_lat": 28.4744, "home_lon": 77.5040},
            preferences={"streams": ["Engineering"], "branches": ["CSE", "IT", "ECE"],
                         "max_annual_fee_inr": 300000},
            weights=weights, k=20,
        )).results

    def test_safe_and_match_cards_never_say_reach(self):
        for rank in (2000, 8000, 18450, 30000, 60000):
            for result in self._results(rank, fees=5):
                if result.rank_status in ("Safe", "Match") and result.tradeoff:
                    self.assertNotIn("reach", result.tradeoff.lower(),
                                     f"{result.program_id} is {result.rank_status}")

    def test_the_case_that_found_the_bug_now_reads_correctly(self):
        # JEE 18,450 OBC: MNNIT IT closes at 39,725 - Safe, yet the weakest factor
        # is still admission safety, so a softer warning is expected instead.
        cards = {r.program_id: r for r in self._results(18450, fees=5)}
        safe_with_safety_warning = [r for r in cards.values()
                                    if r.rank_status == "Safe" and r.tradeoff
                                    and "admission margin" in r.tradeoff]
        self.assertTrue(safe_with_safety_warning)

    def test_reach_cards_still_say_reach(self):
        reach = [r for r in self._results(60000, cutoff_safety=5) if r.rank_status == "Reach"]
        for result in reach:
            if result.tradeoff and "rank" in result.tradeoff:
                self.assertIn("reach", result.tradeoff.lower())


class TestNotices(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.recommender = Recommender(load_dataset(config.COLLEGES_DATA_PATH))
        cls.home = {"home_lat": 28.4744, "home_lon": 77.5040, "domicile_state": "Uttar Pradesh"}

    def test_tight_budget_is_explained(self):
        response = self.recommender.recommend(request_for(
            profile={**self.home, "marks_12": 90, "exams": {"JEE_MAIN": {"rank": 5000}}},
            preferences={"streams": ["Engineering"], "max_annual_fee_inr": 10000}))
        self.assertTrue(all("above_budget" in r.flags for r in response.results))
        self.assertTrue(any("fit your budget" in n for n in response.meta.notes))

    def test_no_budget_note_when_options_fit(self):
        response = self.recommender.recommend(request_for(
            profile={**self.home, "marks_12": 90, "exams": {"JEE_MAIN": {"rank": 5000}}},
            preferences={"streams": ["Engineering"], "max_annual_fee_inr": 500000}))
        self.assertFalse(any("fit your budget" in n for n in response.meta.notes))

    def test_medical_without_neet_says_neet_is_required(self):
        response = self.recommender.recommend(request_for(
            profile={**self.home, "marks_12": 95, "gender": "F"},
            preferences={"streams": ["Medical"]}))
        self.assertEqual(response.results, [])
        self.assertTrue(any("NEET-UG rank" in n for n in response.meta.notes))

    def test_neet_note_absent_when_rank_given(self):
        response = self.recommender.recommend(request_for(
            profile={**self.home, "marks_12": 95, "exams": {"NEET_UG": {"rank": 20000}}},
            preferences={"streams": ["Medical"]}))
        self.assertFalse(any("NEET-UG rank" in n for n in response.meta.notes))


class TestEitherRouteCards(unittest.TestCase):
    """
    Private universities that admit on a JEE rank *or* on class 12 marks. A card
    used to mix the two: the closing rank came from one route and the label from
    the other, so a rank past the cutoff could be shown as "Safe".
    """

    @classmethod
    def setUpClass(cls):
        cls.recommender = Recommender(load_dataset(config.COLLEGES_DATA_PATH))

    def _cards(self):
        for rank in (5000, 20000, 45000, 60000, 90000, 150000):
            for marks in (62, 70, 85, 95):
                for category in ("GENERAL", "OBC", "SC"):
                    response = self.recommender.recommend(request_for(
                        profile={"marks_12": marks, "exams": {"JEE_MAIN": {"rank": rank}},
                                 "category": category, "domicile_state": "Uttar Pradesh"},
                        preferences={"streams": ["Engineering"]}, k=50, max_per_college=0))
                    yield from (r for r in response.results
                                if r.admission_channel == "EXAM_OR_MERIT")

    def test_the_label_matches_the_numbers_on_the_card(self):
        checked = 0
        for card in self._cards():
            checked += 1
            if card.closing_rank:
                expected = F.rank_status(card.your_rank, card.closing_rank)
            else:
                expected = F.merit_status(card.your_marks_12, card.cutoff_percent_12)
            self.assertEqual(card.rank_status, expected, card.program_id)
        self.assertGreater(checked, 100)

    def test_a_card_shows_one_route_only(self):
        for card in self._cards():
            self.assertFalse(card.closing_rank and card.cutoff_percent_12, card.program_id)

    def test_a_card_never_says_clears_about_a_missed_cutoff(self):
        for card in self._cards():
            if card.closing_rank and card.your_rank > card.closing_rank:
                self.assertFalse(any("clears" in reason for reason in card.why), card.why)


class TestBudget(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.recommender = Recommender(load_dataset(config.COLLEGES_DATA_PATH))
        cls.patna = {"marks_12": 92, "exams": {"JEE_MAIN": {"rank": 8000}},
                     "home_lat": 25.5941, "home_lon": 85.1376, "domicile_state": "Bihar"}

    def _recommend(self, k=10, weights=None, **preferences):
        return self.recommender.recommend(request_for(
            profile=dict(self.patna), weights=weights, k=k,
            preferences={"streams": ["Engineering"], **preferences}))

    def test_affordable_courses_far_down_the_ranking_are_still_counted(self):
        """
        Only the nearest 40 of this student's 169 courses used to be looked at,
        and the six they could afford were not among them. The app then told
        them that nothing fitted their budget.
        """
        ignores_fees = {"cutoff_safety": 1, "distance": 1, "fees": 0,
                        "placement": 5, "environment": 3, "reputation": 5}
        response = self._recommend(max_annual_fee_inr=20000, weights=ignores_fees)
        self.assertGreater(response.meta.eligible_programs, 100)
        notes = " ".join(response.meta.notes)
        self.assertNotIn("None of the courses", notes)
        if all("above_budget" in r.flags for r in response.results):
            self.assertIn("6 of the courses you can join fit your budget", notes)

    def test_the_note_never_claims_nothing_fits_when_something_does(self):
        for budget in (10000, 20000, 50000, 80000, 120000):
            for weights in ({}, {"fees": 0, "placement": 5, "reputation": 5}):
                response = self._recommend(max_annual_fee_inr=budget, weights=weights)
                everything = self._recommend(max_annual_fee_inr=budget, weights=weights, k=100)
                if any("above_budget" not in r.flags for r in everything.results):
                    self.assertFalse(any("None of the courses" in n for n in response.meta.notes))

    def test_the_hostel_counts_towards_the_budget(self):
        """The app promises this: 'hostel fees are counted in the cost'."""
        for hostel in (False, True):
            response = self._recommend(max_annual_fee_inr=150000, hostel_required=hostel, k=50)
            for r in response.results:
                cost = r.annual_fee_inr + (r.hostel_fee_inr if hostel else 0)
                self.assertEqual(r.first_year_cost_inr, cost)
                self.assertEqual("above_budget" in r.flags, cost > 150000, r.program_id)
                if any("inside your budget" in reason for reason in r.why):
                    self.assertLessEqual(cost, 150000)


class TestExplanationsAreHonest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.recommender = Recommender(load_dataset(config.COLLEGES_DATA_PATH))

    def _reasons(self, weights, **kwargs):
        response = self.recommender.recommend(request_for(
            profile={"marks_12": 88, "exams": {"JEE_MAIN": {"rank": 20000}},
                     "home_lat": 25.5941, "home_lon": 85.1376, "domicile_state": "Bihar"},
            preferences={"streams": ["Engineering"]}, weights=weights, k=30, **kwargs))
        return [reason for r in response.results for reason in r.why]

    def test_a_factor_set_to_zero_is_never_a_reason(self):
        everything_but_distance = {name: 3 for name in FEATURE_ORDER if name != "distance"}
        reasons = self._reasons({**everything_but_distance, "distance": 0})
        self.assertTrue(reasons)
        self.assertFalse([r for r in reasons if "km from home" in r])

        reasons = self._reasons({name: (5 if name == "distance" else 0) for name in FEATURE_ORDER})
        self.assertTrue(reasons)
        self.assertTrue(all("km from home" in r for r in reasons), reasons[:3])

    def test_only_is_kept_for_colleges_that_are_near(self):
        reasons = self._reasons({"distance": 5})
        said_only = [int(r.split()[1].replace(",", "")) for r in reasons if r.startswith("Only ")]
        self.assertTrue(said_only)
        self.assertLessEqual(max(said_only), 300)

    def test_a_reach_card_never_says_the_cutoff_was_cleared(self):
        response = Recommender(mini_dataset()).recommend(request_for(
            profile=dict(BASE_PROFILE, exams={"JEE_MAIN": {"rank": 20500}}),
            weights={name: (5 if name == "cutoff_safety" else 0) for name in FEATURE_ORDER},
            k=10, max_per_college=0))
        reach = [r for r in response.results if r.rank_status == "Reach"]
        self.assertTrue(reach)
        for r in reach:
            self.assertFalse(any("clears" in reason for reason in r.why), r.why)

    def test_a_card_never_praises_and_criticises_the_same_factor(self):
        # JEE Main 8,000 used to get "Strong placements: 83% placed" and "Placement
        # record is modest (83% placed)" on one card, for a score just over the line.
        class NamesTheFactor(Recommender):
            def _phrase(self, feature, *args):
                return feature

            def _tradeoff_phrase(self, feature, *args):
                return feature

        recommender = NamesTheFactor(load_dataset(config.COLLEGES_DATA_PATH))
        warned = 0
        for rank in (3000, 8000, 20000, 48000, 80000):
            for budget in (None, 150000):
                for favourite in FEATURE_ORDER:
                    weights = {name: (5 if name == favourite else 2) for name in FEATURE_ORDER}
                    for card in recommender.recommend(request_for(
                            profile={"marks_12": 88, "exams": {"JEE_MAIN": {"rank": rank}},
                                     "home_lat": 28.4744, "home_lon": 77.482,
                                     "domicile_state": "Uttar Pradesh"},
                            preferences={"streams": ["Engineering"],
                                         "max_annual_fee_inr": budget},
                            weights=weights, k=20)).results:
                        self.assertNotIn(card.tradeoff, card.why, card.program_id)
                        warned += bool(card.tradeoff)
        self.assertTrue(warned, "cards should still name a weak point")

    def test_one_slider_on_says_the_one_thing_once(self):
        # Far enough down the list to reach colleges that score badly on distance.
        weights = {name: (5 if name == "distance" else 0) for name in FEATURE_ORDER}
        cards = self.recommender.recommend(request_for(
            profile={"marks_12": 88, "exams": {"JEE_MAIN": {"rank": 25000}},
                     "home_lat": 28.4744, "home_lon": 77.482, "domicile_state": "Uttar Pradesh"},
            preferences={"streams": ["Engineering"]}, weights=weights, k=100,
            max_per_college=0)).results
        self.assertGreater(max(card.distance_km for card in cards), 1000)
        for card in cards:
            self.assertEqual(len(card.why), 1)
            self.assertIsNone(card.tradeoff, card.program_id)

    def test_ranks_and_lists_are_written_the_way_the_app_writes_them(self):
        candidate = {"college": {}, "status": "Safe", "closing_rank": 119987,
                     "student_rank": 48000, "category": "GENERAL", "quota": "AI"}
        phrase = self.recommender._phrase("cutoff_safety", candidate, None, 0.8)
        self.assertEqual(
            phrase, "Your rank 48,000 clears the General all-India closing rank of 1,19,987")

        # The card prints "< 1 km" here, so the sentence must not say "Only 0 km".
        for km, said in ((0.04, "Less than 1 km from home (Pune)"),
                         (0.94, "Less than 1 km from home (Pune)"),
                         (0.96, "Only 1 km from home (Pune)"),
                         (13.3, "Only 13 km from home (Pune)"),
                         (1745.9, "1,746 km from home (Pune)")):
            candidate = {"college": {"city": "Pune"}, "distance_km": km}
            self.assertEqual(self.recommender._phrase("distance", candidate, None, 0.8), said)

    def test_open_admission_is_not_described_as_a_merit_cutoff(self):
        candidate = {"status": "Open", "channel": "DIRECT", "closing_rank": None}
        self.assertNotIn("merit cutoff", Recommender._safety_tradeoff(candidate))


class TestNotesFitTheStudent(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.recommender = Recommender(load_dataset(config.COLLEGES_DATA_PATH))

    def _notes(self, stream, exams=None):
        return " ".join(self.recommender.recommend(request_for(
            profile={"marks_12": 85, "exams": exams or {}, "home_lat": 28.6, "home_lon": 77.2},
            preferences={"streams": [stream]})).meta.notes)

    def test_a_commerce_student_is_not_told_to_add_a_jee_rank(self):
        self.assertNotIn("JEE", self._notes("Commerce", {"CUET_UG": {"score": 850}}))
        self.assertNotIn("JEE", self._notes("Commerce"))

    def test_a_missing_cuet_score_is_mentioned_where_it_matters(self):
        self.assertIn("CUET score", self._notes("Commerce"))
        self.assertNotIn("CUET score", self._notes("Commerce", {"CUET_UG": {"score": 850}}))
        self.assertNotIn("CUET score", self._notes("Engineering"))

    def test_a_medical_student_is_told_about_neet_once(self):
        notes = self._notes("Medical")
        self.assertIn("NEET-UG rank", notes)
        self.assertNotIn("No entrance-exam rank", notes)


class TestNeetMarksRule(unittest.TestCase):
    """NEET's 40% in PCB covers OBC as well; JoSAA's relaxed mark does not."""

    @classmethod
    def setUpClass(cls):
        cls.recommender = Recommender(load_dataset(config.COLLEGES_DATA_PATH))

    def _medical(self, category):
        return self.recommender.recommend(request_for(
            profile={"marks_12": 45, "exams": {"NEET_UG": {"rank": 5000}}, "category": category},
            preferences={"streams": ["Medical"]})).results

    def test_obc_students_get_the_relaxed_neet_mark(self):
        self.assertTrue(self._medical("OBC"))
        self.assertTrue(self._medical("SC"))
        self.assertEqual(self._medical("GENERAL"), [])
        self.assertEqual(self._medical("EWS"), [])


class TestSimilarColleges(unittest.TestCase):
    """The list is headed "Similar colleges", so the student's own college has no place in it."""

    @classmethod
    def setUpClass(cls):
        cls.dataset = load_dataset(config.COLLEGES_DATA_PATH)
        cls.recommender = Recommender(cls.dataset)

    def test_one_entry_per_other_college_in_the_same_stream(self):
        for program in self.dataset.programs:
            found = self.recommender.similar(program["program_id"], k=6)
            colleges = [n["college_id"] for n in found]
            self.assertNotIn(program["college_id"], colleges)
            self.assertEqual(len(colleges), len(set(colleges)))
            for n in found:
                other = self.dataset.by_college_id[n["college_id"]]
                self.assertEqual(other["stream"], program["college"]["stream"])

    def test_the_same_course_is_preferred(self):
        found = self.recommender.similar("nit-trichy--cse", k=6)
        self.assertEqual({n["branch_code"] for n in found}, {"CSE"})


class TestEmptyResultAdvice(unittest.TestCase):
    """With nothing to show, the advice has to be something that would help."""

    @classmethod
    def setUpClass(cls):
        cls.recommender = Recommender(load_dataset(config.COLLEGES_DATA_PATH))

    def _notes(self, **preferences):
        response = self.recommender.recommend(request_for(
            profile={"marks_12": 90}, preferences={"streams": ["Medical"], **preferences}))
        self.assertEqual(response.results, [])
        return " ".join(response.meta.notes)

    def test_no_filter_advice_when_only_the_rank_is_missing(self):
        notes = self._notes(max_annual_fee_inr=50000)
        self.assertIn("Add your NEET-UG rank", notes)
        self.assertNotIn("filters", notes)

    def test_only_the_filter_that_removed_courses_is_named(self):
        notes = self._notes(college_types=["Private"])
        self.assertIn("more types of institute", notes)
        self.assertNotIn("longer distance", notes)


class TestStateCetRank(unittest.TestCase):
    """Every state runs its own CET, so the rank only opens seats at home."""

    @classmethod
    def setUpClass(cls):
        cls.recommender = Recommender(load_dataset(config.COLLEGES_DATA_PATH))

    def _state_cet_results(self, exams, state="Maharashtra"):
        results = self.recommender.recommend(request_for(
            profile={"marks_12": 95, "domicile_state": state, "exams": exams},
            preferences={"streams": ["Engineering"], "branches": ["CSE"]}, k=100)).results
        return {r.college_id: r for r in results
                if r.college_id in {"coep-pune", "vjti-mumbai", "rvce-bengaluru", "pes-bengaluru",
                                    "psg-coimbatore", "dtu-delhi", "nsut-delhi"}}

    def test_only_the_students_own_state_is_opened(self):
        found = self._state_cet_results({"STATE_CET": {"rank": 100}})
        self.assertEqual(set(found), {"coep-pune", "vjti-mumbai"})

    def test_other_states_are_judged_on_jee_main(self):
        found = self._state_cet_results({"STATE_CET": {"rank": 100}, "JEE_MAIN": {"rank": 2500}})
        self.assertEqual(found["coep-pune"].your_rank, 100)
        self.assertEqual(found["rvce-bengaluru"].your_rank, 2500)

    def test_the_exam_named_is_the_one_the_student_sat(self):
        response = self.recommender.recommend(request_for(
            profile={"marks_12": 95, "domicile_state": "Karnataka",
                     "exams": {"JEE_MAIN": {"rank": 2500}}},
            preferences={"streams": ["Engineering"], "states": ["Karnataka"],
                         "branches": ["CSE"]}, k=100))
        self.assertIn("rvce-bengaluru", {r.college_id for r in response.results})
        self.assertEqual(response.meta.exam_used, "JEE_MAIN")

    def test_delhi_has_no_state_cet(self):
        # JAC Delhi fills DTU and NSUT on the JEE Main common rank.
        self.assertEqual(self._state_cet_results({"STATE_CET": {"rank": 100}}, state="Delhi"), {})
        found = self._state_cet_results({"JEE_MAIN": {"rank": 900}}, state="Delhi")
        self.assertEqual(found["dtu-delhi"].rank_source, "JEE_MAIN")


class TestSelectivityAxis(unittest.TestCase):
    def test_cuet_courses_are_not_read_as_open_admission(self):
        dataset = load_dataset(config.COLLEGES_DATA_PATH)
        cuet = [p for p in dataset.programs if p["admission"]["channel"] == "EXAM_SCORE"]
        self.assertTrue(cuet)
        for program in cuet:
            self.assertLess(Recommender._selectivity_proxy(program),
                            Recommender._LOG_RANK_WORST, program["program_id"])


if __name__ == "__main__":
    unittest.main()
