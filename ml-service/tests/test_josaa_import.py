"""
Tests for the JoSAA / CSAB closing-rank importer (data/josaa_import.py).

Every mistake here is a silent one: the output parses, the app runs, and a
college carries somebody else's closing ranks. So these check where each rank
ends up, not only that the import finishes.
"""

import contextlib
import csv
import importlib.util
import io
import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest import mock

from app import config

_spec = importlib.util.spec_from_file_location(
    "josaa_import", config.COLLEGES_DATA_PATH.parent / "josaa_import.py")
josaa = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(josaa)

HEADER = ["Year", "Round", "Institute", "Academic Program Name", "Quota", "Seat Type",
          "Gender", "Closing Rank"]
IIT_DELHI = "Indian Institute of Technology Delhi"
NIT_DELHI = "National Institute of Technology, Delhi"
CSE = "Computer Science and Engineering (4 Years, Bachelor of Technology)"


def college(cid, name, short):
    old = {"2024": {"AI": {"GENERAL": 1, "OBC": 2}}}
    return {"college_id": cid, "name": name, "short_name": short, "programs": [
        {"program_id": f"{cid}--cse", "branch": "Computer Science and Engineering",
         "branch_code": "CSE", "closing_ranks": old}]}


def row(institute, closing, *, program=CSE, round_no=6, quota="AI", seat="OPEN", year=2025):
    return [year, round_no, institute, program, quota, seat, "Gender-Neutral", closing]


class ImporterCase(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.dir = Path(folder.name)
        self.dataset = {"colleges": [
            college("iit-delhi", IIT_DELHI, "IIT Delhi"),
            college("nit-delhi", "National Institute of Technology Delhi", "NIT Delhi"),
        ]}

    def csv(self, name, rows):
        path = self.dir / name
        with path.open("w", newline="", encoding="utf-8") as fh:
            csv.writer(fh).writerows([HEADER, *rows])
        return path

    def run_import(self, *files, common_ranks=False):
        """Import the files and return ({college_id: closing_ranks}, stats)."""
        stats, rows = Counter(), []
        for path in files:
            rows += josaa.read_rows(path, stats, common_ranks=common_ranks)[1]
        rows = josaa.final_round_only(rows, stats)
        josaa.merge(self.dataset, rows, None, "neutral", "test", stats)
        return {c["college_id"]: c["programs"][0]["closing_ranks"]
                for c in self.dataset["colleges"]}, stats


class TestInstitutes(ImporterCase):
    def test_an_iit_and_an_nit_in_the_same_city_keep_their_own_ranks(self):
        ranks, _ = self.run_import(self.csv("a.csv", [
            row(IIT_DELHI, 118), row(NIT_DELHI, 9500, quota="HS"),
        ]))
        self.assertEqual(ranks["iit-delhi"], {"2025": {"AI": {"GENERAL": 118}}})
        self.assertEqual(ranks["nit-delhi"], {"2025": {"HS": {"GENERAL": 9500}}})

    def test_an_institute_outside_the_dataset_is_reported_not_guessed(self):
        index = josaa.build_college_index(self.dataset["colleges"])
        for name in ("National Institute of Technology, Patna",
                     "Indian Institute of Information Technology (IIIT) Delhi",
                     "Institute of Technology"):
            self.assertIsNone(josaa.match_college(name, index), name)

    def test_a_longer_official_name_still_matches(self):
        index = josaa.build_college_index([college(
            "bit-mesra", "Birla Institute of Technology, Mesra", "BIT Mesra")])
        match = lambda name: josaa.match_college(name, index)
        self.assertEqual(match("Birla Institute of Technology, Mesra, Ranchi"), "bit-mesra")
        self.assertIsNone(match("Birla Institute of Technology, Patna Off-Campus"))


class TestRounds(ImporterCase):
    def test_only_the_last_round_counts(self):
        ranks, stats = self.run_import(self.csv("a.csv", [
            row(IIT_DELHI, 90, round_no=1), row(IIT_DELHI, 118, round_no=6),
        ]))
        self.assertEqual(ranks["iit-delhi"]["2025"]["AI"]["GENERAL"], 118)
        self.assertEqual(stats["dropped_superseded_round"], 1)

    def test_csab_rounds_are_not_dropped_for_being_numbered_from_one_again(self):
        josaa_file = self.csv("josaa.csv", [row(NIT_DELHI, 9500, round_no=6, quota="HS")])
        csab_file = self.csv("csab.csv", [row(NIT_DELHI, 10200, round_no=1, quota="HS"),
                                          row(NIT_DELHI, 11800, round_no=2, quota="HS")])
        ranks, _ = self.run_import(josaa_file, csab_file)
        self.assertEqual(ranks["nit-delhi"]["2025"]["HS"]["GENERAL"], 11800)

    def test_a_list_that_ends_a_round_earlier_is_kept(self):
        ranks, _ = self.run_import(self.csv("a.csv", [
            row(IIT_DELHI, 118, round_no=6), row(NIT_DELHI, 9900, round_no=7, quota="HS"),
        ]))
        self.assertEqual(ranks["iit-delhi"]["2025"]["AI"]["GENERAL"], 118)


class TestValues(ImporterCase):
    def test_category_ranks_are_left_out_unless_the_source_has_common_ranks(self):
        path = self.csv("a.csv", [row(IIT_DELHI, 118), row(IIT_DELHI, 64, seat="SC")])
        ranks, stats = self.run_import(path)
        self.assertEqual(ranks["iit-delhi"]["2025"]["AI"], {"GENERAL": 118})
        self.assertEqual(stats["dropped_category_rank"], 1)

        ranks, _ = self.run_import(path, common_ranks=True)
        self.assertEqual(ranks["iit-delhi"]["2025"]["AI"], {"GENERAL": 118, "SC": 64})

    def test_quotas_are_read_in_full_words_and_unknown_ones_dropped(self):
        ranks, stats = self.run_import(self.csv("a.csv", [
            row(NIT_DELHI, 9500, quota="Home State"),
            row(NIT_DELHI, 4100, quota="Other State"),
            row(NIT_DELHI, 77, quota="Management"),
        ]))
        self.assertEqual(ranks["nit-delhi"]["2025"],
                         {"HS": {"GENERAL": 9500}, "OS": {"GENERAL": 4100}})
        self.assertEqual(stats["dropped_unknown_quota"], 1)

    def test_a_specialisation_does_not_replace_the_course_itself(self):
        special = "Computer Science and Engineering (Cyber Security) (4 Years, Bachelor of Technology)"
        for order in ([(CSE, 118), (special, 300)], [(special, 300), (CSE, 118)]):
            ranks, stats = self.run_import(self.csv("a.csv", [
                row(IIT_DELHI, closing, program=name) for name, closing in order]))
            self.assertEqual(ranks["iit-delhi"]["2025"]["AI"]["GENERAL"], 118)
            self.assertEqual(stats["programmes_sharing_a_branch"], 1)


class TestCommand(ImporterCase):
    def run_main(self, *extra):
        source = self.dir / "in.json"
        source.write_text(json.dumps(self.dataset), encoding="utf-8")
        # What JoSAA really publishes: the SC rank is a place in the SC list.
        ranks = self.csv("josaa.csv", [row(IIT_DELHI, 118), row(IIT_DELHI, 64, seat="SC")])
        out = self.dir / "out.json"
        argv = ["josaa_import.py", "--ranks", str(ranks), "--dataset", str(source),
                "--out", str(out), *extra]
        printed = io.StringIO()
        with mock.patch("sys.argv", argv), contextlib.redirect_stdout(printed):
            code = josaa.main()
        return code, out, printed.getvalue()

    def test_a_genuine_josaa_file_imports(self):
        code, out, printed = self.run_main()
        self.assertEqual(code, 0, printed)
        first = json.loads(out.read_text(encoding="utf-8"))["colleges"][0]["programs"][0]
        self.assertEqual(first["closing_ranks"], {"2025": {"AI": {"GENERAL": 118}}})
        self.assertIn("category rank, not a common rank", printed)

    def test_category_ranks_passed_off_as_common_ranks_are_refused(self):
        code, out, printed = self.run_main("--common-ranks")
        self.assertEqual(code, 2)
        self.assertFalse(out.exists())
        self.assertIn("SANITY CHECK FAILED", printed)
        self.assertIn("drop --common-ranks", printed)


if __name__ == "__main__":
    unittest.main()
