"""
Checks on the shipped dataset that the December 2026 review found broken:
fees that did not match published figures, and closing ranks larger than the
number of candidates who sit the exam.
"""

import json
import sys
import unittest
from pathlib import Path

from app import config

DATA_DIR = Path(config.COLLEGES_DATA_PATH).resolve().parent
sys.path.insert(0, str(DATA_DIR))
import official_fees  # noqa: E402

CEILING = {"JEE_ADVANCED": 180_000, "JEE_MAIN": 1_000_000, "NEET_UG": 1_200_000, "STATE_CET": 400_000}


class TestPublishedFees(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.payload = json.loads(Path(config.COLLEGES_DATA_PATH).read_text(encoding="utf-8"))
        cls.by_id = {c["college_id"]: c for c in cls.payload["colleges"]}
        cls.entries = official_fees.load_entries()

    def test_every_checked_fee_is_in_the_dataset(self):
        for entry in self.entries:
            college = self.by_id[entry["college_id"]]
            programs = [p for p in college["programs"]
                        if entry["branches"] == "*" or p["branch_code"] in entry["branches"]]
            self.assertTrue(programs, entry["college_id"])
            for program in programs:
                self.assertEqual(program["annual_fee_inr"], entry["annual_fee_inr"], program["program_id"])

    def test_published_fees_carry_their_source(self):
        published = [p for c in self.payload["colleges"] for p in c["programs"]
                     if str(p.get("fee_source", "")).endswith("-published")]
        self.assertGreaterEqual(len(published), 40)
        for program in published:
            self.assertTrue(program["fee_source_url"].startswith("https://"))
            self.assertTrue(program["fee_basis"])
            self.assertTrue(program["fee_year"])

    def test_the_figures_found_wrong_are_corrected(self):
        def fee(cid, branch=None):
            progs = self.by_id[cid]["programs"]
            return next(p for p in progs if branch is None or p["branch_code"] == branch)["annual_fee_inr"]
        self.assertEqual(fee("aiims-delhi", "MBBS"), 1628)       # was up to Rs 91,000
        self.assertGreater(fee("iit-madras"), 200000)            # was Rs 75,116
        self.assertGreater(fee("mnit-jaipur"), 150000)           # was Rs 94,333
        self.assertGreater(fee("srcc-delhi", "BCOM_H"), 25000)   # was Rs 15,000

    def test_apply_reports_unknown_colleges_instead_of_failing(self):
        payload = {"colleges": []}
        report = official_fees.apply(payload)
        self.assertTrue(report["problems"])


class TestRankCeilings(unittest.TestCase):
    def test_no_closing_rank_exceeds_the_candidates_in_its_exam(self):
        payload = json.loads(Path(config.COLLEGES_DATA_PATH).read_text(encoding="utf-8"))
        worst = 0
        for college in payload["colleges"]:
            ceiling = CEILING.get(college.get("exam"))
            for program in college["programs"]:
                for quotas in (program.get("closing_ranks") or {}).values():
                    for cats in quotas.values():
                        for value in cats.values():
                            worst = max(worst, value)
                            if ceiling:
                                self.assertLessEqual(value, ceiling, program["program_id"])
        self.assertLessEqual(worst, max(CEILING.values()))


if __name__ == "__main__":
    unittest.main()
