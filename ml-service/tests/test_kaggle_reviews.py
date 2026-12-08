"""
Tests for the Kaggle student-review overlay (data/kaggle_reviews.py).

The first group runs the overlay on a tiny hand-made CSV and mapping so every
number is known. The second checks the shipped dataset: which fields became
real, and that everything the overlay must not touch is still marked synthetic.
"""

import csv
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

from app import config

DATA_DIR = config.COLLEGES_DATA_PATH.parent
_spec = importlib.util.spec_from_file_location("kaggle_reviews", DATA_DIR / "kaggle_reviews.py")
kaggle_reviews = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(kaggle_reviews)

HEADER = ["College_Name", "State", "Stream", "UG_fee", "PG_fee", "Rating", "Academic",
          "Accommodation", "Faculty", "Infrastructure", "Placement", "Social_Life"]


def _college(cid, stream="Engineering", fee=100000):
    return {
        "college_id": cid,
        "stream": stream,
        "environment": {"infrastructure": 1.0, "hostel_mess": 1.0, "faculty_student_ratio": 1.0,
                        "safety": 1.5, "extracurricular": 1.0, "student_rating": 1.0},
        "programs": [{"program_id": f"{cid}--a", "annual_fee_inr": fee},
                     {"program_id": f"{cid}--b", "annual_fee_inr": fee + 5000}],
        "data_source": "synthetic-placeholder",
    }


class TestOverlayMechanics(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        tmp = Path(self.tmp.name)
        self.csv = tmp / "reviews.csv"
        rows = [
            ["Alpha Institute", "Uttar pradesh", "Engineering", "84000", "", "8.0", "8.4", "7.0",
             "8.0", "9.0", "8.8", "7.6"],
            ["Alpha Institute", "Uttar pradesh", "Science", "20000", "", "8.0", "8.4", "7.0",
             "8.0", "9.0", "8.8", "7.6"],
            ["Beta College", "Delhi ncr", "Engineering", "90000", "", "6.0", "", "", "", "", "", ""],
            ["Beta College", "Punjab", "Engineering", "500000", "", "9.9", "", "", "", "", "", ""],
            ["Gamma University", "Kerala", "Engineering", "99999999", "", "7.0", "", "", "", "", "", ""],
        ]
        with self.csv.open("w", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh)
            w.writerow(HEADER)
            w.writerows(rows)
        self.mapping = tmp / "mapping.json"
        self.mapping.write_text(json.dumps({"colleges": {
            "alpha": {"name": "Alpha Institute"},
            "beta": {"name": "Beta College", "states": ["Delhi ncr"]},
            "gamma": {"name": "Gamma University"},
            "delta": {"name": "Alpha Institute", "fee": False},
        }}), encoding="utf-8")
        self.payload = {"_meta": {"data_disclaimer": "All synthetic."},
                        "colleges": [_college("alpha"), _college("beta"), _college("gamma"),
                                     _college("delta"), _college("omega")]}
        self.report = kaggle_reviews.apply(self.payload, self.csv, self.mapping)
        self.by_id = {c["college_id"]: c for c in self.payload["colleges"]}

    def tearDown(self):
        self.tmp.cleanup()

    def test_ratings_are_converted_from_ten_to_five(self):
        env = self.by_id["alpha"]["environment"]
        self.assertEqual(env["infrastructure"], 4.5)
        self.assertEqual(env["hostel_mess"], 3.5)
        self.assertEqual(env["faculty_student_ratio"], 4.0)
        self.assertEqual(env["extracurricular"], 3.8)
        self.assertEqual(env["student_rating"], 4.0)

    def test_safety_is_never_overwritten(self):
        for cid in ("alpha", "beta", "gamma", "delta"):
            self.assertEqual(self.by_id[cid]["environment"]["safety"], 1.5)

    def test_fee_comes_from_the_colleges_own_stream(self):
        fees = {p["annual_fee_inr"] for p in self.by_id["alpha"]["programs"]}
        self.assertEqual(fees, {84000})
        self.assertTrue(all(p["fee_source"] == "kaggle-student-reviews"
                            for p in self.by_id["alpha"]["programs"]))
        self.assertEqual(self.by_id["alpha"]["real_fields"], ["environment", "annual_fee_inr"])

    def test_state_filter_picks_the_right_campus(self):
        self.assertEqual(self.by_id["beta"]["programs"][0]["annual_fee_inr"], 90000)
        self.assertEqual(self.by_id["beta"]["environment"]["student_rating"], 3.0)
        # Missing ratings leave the generated value alone.
        self.assertEqual(self.by_id["beta"]["environment"]["infrastructure"], 1.0)

    def test_implausible_fee_is_ignored(self):
        programs = self.by_id["gamma"]["programs"]
        self.assertEqual(programs[0]["annual_fee_inr"], 100000)
        self.assertNotIn("fee_source", programs[0])
        self.assertEqual(self.by_id["gamma"]["real_fields"], ["environment"])

    def test_fee_can_be_switched_off_in_the_mapping(self):
        self.assertEqual(self.by_id["delta"]["programs"][0]["annual_fee_inr"], 100000)
        self.assertEqual(self.by_id["delta"]["real_fields"], ["environment"])

    def test_unmapped_college_is_untouched(self):
        omega = self.by_id["omega"]
        self.assertNotIn("reviews", omega)
        self.assertNotIn("real_fields", omega)
        self.assertEqual(omega["environment"]["infrastructure"], 1.0)
        self.assertIn("omega", self.report["unmatched"])

    def test_admission_data_stays_marked_synthetic(self):
        for college in self.payload["colleges"]:
            self.assertEqual(college["data_source"], "synthetic-placeholder")

    def test_applying_twice_changes_nothing(self):
        once = json.dumps(self.payload, sort_keys=True)
        kaggle_reviews.apply(self.payload, self.csv, self.mapping)
        self.assertEqual(json.dumps(self.payload, sort_keys=True), once)

    def test_unknown_name_is_reported_not_guessed(self):
        self.mapping.write_text(json.dumps({"colleges": {"alpha": {"name": "No Such College"}}}))
        payload = {"colleges": [_college("alpha")]}
        report = kaggle_reviews.apply(payload, self.csv, self.mapping)
        self.assertTrue(report["problems"])
        self.assertNotIn("reviews", payload["colleges"][0])


class TestShippedDataset(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.payload = json.loads(config.COLLEGES_DATA_PATH.read_text(encoding="utf-8"))
        cls.by_id = {c["college_id"]: c for c in cls.payload["colleges"]}

    def test_overlay_metadata_is_recorded(self):
        meta = self.payload["_meta"]["review_overlay"]
        self.assertGreaterEqual(meta["colleges_with_real_reviews"], 50)
        self.assertIn("Kaggle", self.payload["_meta"]["data_disclaimer"])

    def test_reviewed_colleges_carry_their_source(self):
        reviewed = [c for c in self.payload["colleges"] if "environment" in (c.get("real_fields") or [])]
        self.assertTrue(reviewed)
        for college in reviewed:
            self.assertIn("reviews", college)
            self.assertEqual(college["data_source"], "synthetic-placeholder")
            for value in college["environment"].values():
                self.assertGreaterEqual(value, 0.0)
                self.assertLessEqual(value, 5.0)

    def test_known_government_college_uses_real_values(self):
        # MNNIT's review-reported fee (84,666) was a fee-waiver figure; the
        # published 2025-26 fee replaces it, while its ratings stay from reviews.
        mnnit = self.by_id["mnnit-allahabad"]
        self.assertEqual(mnnit["reviews"]["matched_name"], "MNNIT Allahabad")
        self.assertEqual({p["annual_fee_inr"] for p in mnnit["programs"]}, {161000})
        iitb = self.by_id["iit-bombay"]
        self.assertEqual({p["fee_source"] for p in iitb["programs"]}, {"kaggle-student-reviews"})

    def test_cutoffs_are_untouched(self):
        for college in self.payload["colleges"]:
            for program in college["programs"]:
                self.assertEqual(program.get("data_source"), "synthetic-placeholder")


if __name__ == "__main__":
    unittest.main()
