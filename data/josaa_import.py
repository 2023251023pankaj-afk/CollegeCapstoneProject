#!/usr/bin/env python3
"""
FindYourCollege - JoSAA / CSAB closing-rank importer
====================================================

Replaces synthetic closing ranks in the dataset with real, officially-sourced
ones, and reports honestly on how much of the dataset it could actually cover.

Why this exists
---------------
Every closing rank in the development seed is generated. No claim about
recommendation *quality* can rest on generated cutoffs - only claims about
mechanism. This importer is the one change that moves the project from "design
paper" to "design paper with a real-data case study".

Why it is an importer and not a scraper
---------------------------------------
JoSAA publishes opening and closing ranks through a required-dropdown ASP.NET
form at josaa.admissions.nic.in with no export of any kind, and CSAB uses the
same module. There is no bulk endpoint to call. The data therefore arrives as a
CSV you obtain separately - a community mirror, your own scrape of the form, or
a state counselling authority's export - and this script's job is to normalise
it and merge it in.

Input format
------------
One row per (year, round, institute, programme, quota, seat type, gender pool),
with a closing rank. The exact column *names* differ between sources, so the
importer detects them from a list of known spellings rather than demanding one
schema; run with --inspect to see what it found before committing to a merge.

    year, round, institute, program, quota, seat_type, gender, closing_rank

What it does with them
----------------------
* keeps only the last round each list appears in, because that is the rank that
  actually decided admission - earlier rounds are superseded. Rounds are counted
  per file: CSAB numbers its special rounds from 1 again after JoSAA's last one
* keeps only the OPEN list. JoSAA and CSAB publish the EWS, OBC-NCL, SC, ST and
  PwD ranks as positions in that category's own list, while the app asks for the
  Common Rank List position, so the two cannot be compared. A source that gives
  common ranks for every category can be imported in full with --common-ranks
* keeps only the gender-neutral pool by default (--gender-pool female for the
  female-only lists, which are a genuinely different cutoff)
* maps JoSAA seat types and quotas onto the dataset's vocabulary
* matches institutes and programmes onto the colleges already in the dataset,
  so their coordinates, fees and placement data survive
* writes per-programme provenance, and REPORTS COVERAGE - which programmes got
  real ranks and which are still synthetic

That last point is the one to take seriously. Mixed provenance inside a single
ranked list is worse than uniformly synthetic data, because match scores stop
being comparable between rows. Read the coverage report before shipping a
dataset this has touched.

Usage
-----
    python3 josaa_import.py --inspect josaa_ranks.csv
    python3 josaa_import.py --ranks josaa_ranks.csv --dry-run
    python3 josaa_import.py --ranks josaa_ranks.csv --ranks csab_ranks.csv \\
                            --dataset colleges.sample.json \\
                            --out colleges.real.json --year 2025
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

HERE = Path(__file__).resolve().parent


class ImportError_(Exception):
    """A problem with the input that the operator has to resolve."""


# ---------------------------------------------------------------------------
# Column detection
# ---------------------------------------------------------------------------
# Sources spell these differently: a scrape of the JoSAA form yields "Academic
# Program Name", a community mirror yields "program", a state export yields
# "Course Name". Rather than demand one schema, each field lists the spellings
# seen in the wild, normalised to lowercase with non-letters stripped.

COLUMN_ALIASES = {
    "year": ["year", "ay", "academicyear"],
    "round": ["round", "roundno", "roundnumber", "rd"],
    "institute": ["institute", "institutename", "college", "collegename", "instituteid"],
    "program": ["program", "programme", "academicprogramname", "branch", "course",
                "coursename", "branchname"],
    "quota": ["quota", "quotaname"],
    "seat_type": ["seattype", "category", "seatcategory", "seattypename"],
    "gender": ["gender", "genderpool", "seatgender"],
    "closing_rank": ["closingrank", "closing", "cr", "closingranks", "crank",
                     "closingrankcr"],
    "opening_rank": ["openingrank", "opening", "or", "orank"],
    "institute_type": ["institutetype", "type", "insttype"],
}

REQUIRED_FIELDS = ["institute", "program", "seat_type", "closing_rank"]


def _norm_header(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (value or "").lower())


def detect_columns(fieldnames: List[str]) -> Dict[str, str]:
    """Map our field names onto whatever this file happens to call them."""
    normalised = {_norm_header(name): name for name in (fieldnames or [])}
    found: Dict[str, str] = {}
    for field, aliases in COLUMN_ALIASES.items():
        for alias in aliases:
            if alias in normalised:
                found[field] = normalised[alias]
                break
    missing = [f for f in REQUIRED_FIELDS if f not in found]
    if missing:
        raise ImportError_(
            "could not find these columns: " + ", ".join(missing)
            + f"\n  file has: {', '.join(fieldnames or [])}"
            + "\n  add the spelling to COLUMN_ALIASES, or rename the column."
        )
    return found


# ---------------------------------------------------------------------------
# Value vocabularies
# ---------------------------------------------------------------------------

# JoSAA seat types -> the dataset's category buckets.
#
# Everything but GENERAL is only used with --common-ranks (see the docstring).
# An SC list that closed at 800 closed at the 800th SC candidate, who may well be
# 25,000th on the common list. Read as a common rank it would turn away nearly
# every SC student it was meant for.
#
# A deliberate simplification is recorded here: JoSAA publishes a separate PwD
# list *per category* (OPEN-PwD, OBC-NCL-PwD, SC-PwD, ...), while the
# recommender collapses disability to a single PWD bucket - `effective_category`
# returns "PWD" regardless of the student's category. Rather than silently pick
# one, the importer maps only OPEN (PwD) into PWD and drops the other PwD
# lists, so the PWD figure means one definite thing: the general-category PwD
# closing rank. Modelling the full category x PwD grid is a real improvement
# and would need a change to the recommender, not just to this file.
SEAT_TYPE_MAP = {
    "open": "GENERAL",
    "gen": "GENERAL",
    "general": "GENERAL",
    "openpwd": "PWD",
    "genpwd": "PWD",
    "generalpwd": "PWD",
    "ews": "EWS",
    "genews": "EWS",
    "obcncl": "OBC",
    "obc": "OBC",
    "sc": "SC",
    "st": "ST",
}

# PwD lists we deliberately drop, tracked so the report can say how many rows
# were skipped and why rather than losing them silently.
DROPPED_SEAT_TYPES = {"ewspwd", "obcnclpwd", "obcpwd", "scpwd", "stpwd"}

QUOTA_MAP = {
    "ai": "AI",     # all-India (IITs, IIITs, and the AI pool at NITs)
    "allindia": "AI",
    "": "AI",       # left blank, or no such column: a source with a single list
    "hs": "HS",     # home state
    "homestate": "HS",
    "os": "OS",     # other than home state
    "otherstate": "OS",
}
# Goa / Jammu & Kashmir / Ladakh supernumerary pools. Real, but tiny and
# state-specific, and the dataset has no way to express them.
DROPPED_QUOTAS = {"go", "jk", "la"}

GENDER_NEUTRAL = "neutral"
GENDER_FEMALE = "female"


def _norm_value(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (value or "").lower())


def classify_gender(value: str) -> str:
    """Gender-neutral pool, or the female-only (incl. supernumerary) pool."""
    if "female" in (value or "").lower():
        return GENDER_FEMALE
    return GENDER_NEUTRAL


# ---------------------------------------------------------------------------
# Programme names -> branch codes
# ---------------------------------------------------------------------------
# JoSAA programme names carry a degree and duration suffix, e.g.
# "Computer Science and Engineering (4 Years, Bachelor of Technology)".
# The suffix is stripped, then the remainder is matched against the branch
# vocabulary the dataset already uses.

BRANCH_PATTERNS: List[Tuple[str, str]] = [
    (r"computer science", "CSE"),
    (r"\bcse\b", "CSE"),
    (r"artificial intelligence|data science|mathematics and comput", "AI-DS"),
    (r"information technology", "IT"),
    (r"electronics and communication|electronics & communication", "ECE"),
    (r"electrical and electronics|electrical & electronics", "EEE"),
    (r"^electrical engineering", "EEE"),
    (r"mechanical", "ME"),
    (r"civil", "CE"),
    (r"chemical", "CHE"),
    (r"metallurg|materials", "MME"),
    (r"bio ?tech|biological", "BT"),
]


def strip_degree_suffix(name: str) -> str:
    """Drop the '(4 Years, Bachelor of Technology)' tail JoSAA appends."""
    return re.sub(r"\s*\([^)]*\)\s*$", "", (name or "").strip())


def branch_code(program_name: str) -> Optional[str]:
    base = strip_degree_suffix(program_name).lower()
    for pattern, code in BRANCH_PATTERNS:
        if re.search(pattern, base):
            return code
    return None


# ---------------------------------------------------------------------------
# Institute names -> college ids
# ---------------------------------------------------------------------------

STOPWORDS = {"the", "of", "and", "institute", "institutes", "national", "indian"}

# Three families of institutes, many of them in the same cities, that differ only
# in words a loose comparison ignores. Shortened first, or IIT Delhi and NIT Delhi
# are both just "technology delhi" and one receives the other's closing ranks.
INSTITUTE_FAMILIES = [
    (r"(indian|international) institute of information technology", "iiit"),
    (r"indian institute of technology", "iit"),
    (r"national institute of technology", "nit"),
]


def name_key(name: str) -> str:
    """A comparison key that survives the drift between 'NIT Tiruchirappalli' and
    'National Institute of Technology, Tiruchirappalli'."""
    text = " ".join(re.findall(r"[a-z0-9]+", (name or "").lower()))
    for full, short in INSTITUTE_FAMILIES:
        text = re.sub(full, short, text)
    # Repeats go too: JoSAA writes "... Information Technology (IIIT) Kota".
    return " ".join(w for w in dict.fromkeys(text.split()) if w not in STOPWORDS)


def build_college_index(colleges: List[Dict]) -> Dict[str, str]:
    """Every spelling we know for each college, mapped to its id."""
    index: Dict[str, str] = {}
    for college in colleges:
        cid = college["college_id"]
        for spelling in (college.get("name"), college.get("short_name"), cid.replace("-", " ")):
            if spelling:
                index.setdefault(name_key(spelling), cid)
    return index


def match_college(institute: str, index: Dict[str, str]) -> Optional[str]:
    """
    Exact key match, then containment.

    Containment matters because one side often adds something: JoSAA has "Birla
    Institute of Technology, Mesra, Ranchi" where the dataset stops at Mesra. It
    compares whole words, so "iit delhi" is not found inside "iiit delhi", and is
    only accepted when exactly one college matches, so an ambiguous name is
    reported rather than guessed at.
    """
    key = name_key(institute)
    if not key:
        return None
    if key in index:
        return index[key]
    padded = f" {key} "
    hits = {cid for known, cid in index.items()
            if known and (f" {known} " in padded or padded in f" {known} ")}
    return hits.pop() if len(hits) == 1 else None


# ---------------------------------------------------------------------------
# Reading
# ---------------------------------------------------------------------------

class Row:
    __slots__ = ("source", "year", "round", "institute", "program", "quota",
                 "category", "gender", "closing_rank")

    def __init__(self, **kw):
        for slot in self.__slots__:
            setattr(self, slot, kw.get(slot))


def read_rows(path: Path, stats: Counter, inspect_only: bool = False,
              common_ranks: bool = False):
    """Return normalised rows, counting everything dropped and why."""
    with path.open(newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        columns = detect_columns(reader.fieldnames or [])
        if inspect_only:
            return columns, []

        rows = []
        for raw in reader:
            stats["rows_read"] += 1

            seat_raw = _norm_value(raw.get(columns["seat_type"], ""))
            if seat_raw in DROPPED_SEAT_TYPES:
                stats["dropped_pwd_subcategory"] += 1
                continue
            category = SEAT_TYPE_MAP.get(seat_raw)
            if not category:
                stats["dropped_unknown_seat_type"] += 1
                continue
            if category != "GENERAL" and not common_ranks:
                stats["dropped_category_rank"] += 1
                continue

            quota_raw = _norm_value(raw.get(columns.get("quota", ""), "") if "quota" in columns else "ai")
            if quota_raw in DROPPED_QUOTAS:
                stats["dropped_state_supernumerary_quota"] += 1
                continue
            quota = QUOTA_MAP.get(quota_raw)
            if not quota:
                stats["dropped_unknown_quota"] += 1
                continue

            closing = (raw.get(columns["closing_rank"]) or "").strip()
            # JoSAA marks preparatory-list ranks with a trailing P.
            preparatory = closing.upper().endswith("P")
            closing = closing.rstrip("Pp").replace(",", "").strip()
            if preparatory:
                stats["dropped_preparatory_list"] += 1
                continue
            if not closing or not closing.isdigit():
                stats["dropped_unparseable_rank"] += 1
                continue

            code = branch_code(raw.get(columns["program"], ""))
            if not code:
                stats["dropped_unmapped_branch"] += 1
                continue

            rows.append(Row(
                source=str(path),
                year=str(raw.get(columns.get("year", ""), "") or "").strip()[:4],
                round=str(raw.get(columns.get("round", ""), "") or "").strip(),
                institute=(raw.get(columns["institute"]) or "").strip(),
                program=(raw.get(columns["program"]) or "").strip(),
                quota=quota,
                category=category,
                gender=classify_gender(raw.get(columns.get("gender", ""), "") if "gender" in columns else ""),
                closing_rank=int(closing),
            ))
        return columns, rows


def final_round_only(rows: List[Row], stats: Counter) -> List[Row]:
    """
    Keep the last round in which each list appears.

    Earlier rounds are superseded: a seat that closed at rank 9,000 in round 1
    and 14,000 in round 5 was, in the end, available at 14,000. Ranking a
    student against round 1 would tell them they cannot get in somewhere they
    demonstrably could.

    Counted for each list of each file on its own, because rounds do not line up:
    CSAB starts from 1 again after JoSAA's last round, and in some years the IITs
    stop a round before the NITs. One maximum for everything dropped both.
    """
    def round_num(value: str) -> int:
        digits = re.findall(r"\d+", value or "")
        return int(digits[0]) if digits else 0

    def closing_list(row: Row) -> Tuple:
        return (row.source, row.year, row.institute, row.program, row.quota,
                row.category, row.gender)

    last_round: Dict[Tuple, int] = {}
    for row in rows:
        key = closing_list(row)
        last_round[key] = max(last_round.get(key, 0), round_num(row.round))

    kept = [r for r in rows if round_num(r.round) == last_round[closing_list(r)]]
    stats["dropped_superseded_round"] += len(rows) - len(kept)
    return kept


# ---------------------------------------------------------------------------
# Merging
# ---------------------------------------------------------------------------

def merge(dataset: Dict, rows: List[Row], years: Optional[List[str]],
          gender_pool: str, source_label: str, stats: Counter) -> Dict:
    colleges = dataset["colleges"]
    index = build_college_index(colleges)
    branch_names = {(c["college_id"], p["branch_code"]): strip_degree_suffix(p["branch"]).lower()
                    for c in colleges for p in c["programs"]}

    # (college_id, branch_code) -> year -> quota -> category -> rank
    ranks: Dict[Tuple[str, str], Dict] = defaultdict(
        lambda: defaultdict(lambda: defaultdict(dict))
    )
    unmatched_institutes: Counter = Counter()
    # Which programmes of the file ended up on each branch code. "Computer Science
    # (Cyber Security)" is CSE to this script as much as plain Computer Science is.
    sources: Dict[Tuple[str, str], set] = defaultdict(set)

    def is_exact(row: Row) -> bool:
        cid = match_college(row.institute, index)
        name = strip_degree_suffix(row.program).lower()
        return branch_names.get((cid, branch_code(row.program))) == name

    # Later rows overwrite earlier ones, so the programme with the dataset's own
    # name goes last. Within each group the order of the files is kept.
    for row in sorted(rows, key=is_exact):
        if row.gender != gender_pool:
            stats["dropped_other_gender_pool"] += 1
            continue
        if years and row.year not in years:
            stats["dropped_other_year"] += 1
            continue

        cid = match_college(row.institute, index)
        if not cid:
            unmatched_institutes[row.institute] += 1
            stats["dropped_unmatched_institute"] += 1
            continue

        code = branch_code(row.program)
        if (cid, code) not in branch_names:
            stats["dropped_programme_not_in_dataset"] += 1
            continue

        sources[(cid, code)].add(strip_degree_suffix(row.program).lower())
        ranks[(cid, code)][row.year or "unknown"][row.quota][row.category] = row.closing_rank
        stats["merged"] += 1

    # Apply
    imported_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    real, synthetic = 0, 0
    for college in colleges:
        for program in college["programs"]:
            key = (college["college_id"], program["branch_code"])
            if key in ranks:
                program["closing_ranks"] = {
                    year: {quota: dict(cats) for quota, cats in quotas.items()}
                    for year, quotas in sorted(ranks[key].items(), reverse=True)
                }
                program["data_source"] = source_label
                program["data_imported_at"] = imported_at
                real += 1
            elif program.get("closing_ranks"):
                synthetic += 1

    stats["programmes_sharing_a_branch"] = sum(len(names) > 1 for names in sources.values())
    stats["programmes_with_real_ranks"] = real
    stats["programmes_still_synthetic"] = synthetic
    dataset.setdefault("_meta", {})["closing_rank_provenance"] = {
        "source": source_label,
        "imported_at": imported_at,
        "programmes_real": real,
        "programmes_synthetic": synthetic,
        "gender_pool": gender_pool,
        "note": (
            "Rank-based programmes carry real closing ranks where this import "
            "matched them and generated placeholders otherwise; match scores are "
            "only comparable between rows of the same provenance."
        ),
    }
    return {"unmatched_institutes": unmatched_institutes}


# ---------------------------------------------------------------------------
# Sanity checks
# ---------------------------------------------------------------------------
# On one common rank list, reservation makes admission easier, never harder, so
# within one programme, year and quota the general closing rank is the tightest
# number and every reserved category sits at or above it.
#
# Two dangerous mistakes break that order. One is category ranks imported with
# --common-ranks. The other is a wrong column: map the opening rank onto
# closing_rank, or mis-detect the seat type, and you get a dataset that parses
# cleanly, imports without error, and is quietly wrong in a way no amount of
# staring at row counts reveals.

RELAXATION_ORDER = ["GENERAL", "EWS", "OBC", "SC", "ST"]


def check_category_ordering(dataset: Dict, sample_limit: int = 8) -> Dict:
    violations, checked = [], 0
    for college in dataset["colleges"]:
        for program in college["programs"]:
            for year, quotas in (program.get("closing_ranks") or {}).items():
                for quota, cats in quotas.items():
                    general = cats.get("GENERAL")
                    if not general or not any(cats.get(c) for c in RELAXATION_ORDER[1:]):
                        continue
                    checked += 1
                    for category in RELAXATION_ORDER[1:]:
                        rank = cats.get(category)
                        if rank and rank < general:
                            violations.append(
                                f"{college['college_id']}/{program['branch_code']} "
                                f"{year} {quota}: {category} closes at {rank:,} but "
                                f"GENERAL closes at {general:,}"
                            )
    return {"checked": checked, "violations": violations, "sample": violations[:sample_limit]}


# ---------------------------------------------------------------------------
# Reporting
# ---------------------------------------------------------------------------

def print_report(stats: Counter, extras: Dict) -> None:
    order = [
        ("rows_read", "rows read"),
        ("dropped_pwd_subcategory", "dropped: per-category PwD list (see SEAT_TYPE_MAP)"),
        ("dropped_unknown_seat_type", "dropped: unrecognised seat type"),
        ("dropped_category_rank", "dropped: category rank, not a common rank (see --common-ranks)"),
        ("dropped_state_supernumerary_quota", "dropped: GO/JK/LA supernumerary quota"),
        ("dropped_unknown_quota", "dropped: unrecognised quota (see QUOTA_MAP)"),
        ("dropped_preparatory_list", "dropped: preparatory-list rank"),
        ("dropped_unparseable_rank", "dropped: rank not a number"),
        ("dropped_unmapped_branch", "dropped: branch not in the dataset vocabulary"),
        ("dropped_superseded_round", "dropped: superseded by a later round"),
        ("dropped_other_gender_pool", "dropped: other gender pool"),
        ("dropped_other_year", "dropped: year not requested"),
        ("dropped_unmatched_institute", "dropped: institute not in the dataset"),
        ("dropped_programme_not_in_dataset", "dropped: programme not in the dataset"),
        ("merged", "MERGED"),
    ]
    print("\nImport report")
    print("-" * 62)
    for key, label in order:
        if stats.get(key):
            print(f"  {stats[key]:>9,}  {label}")

    real = stats.get("programmes_with_real_ranks", 0)
    synth = stats.get("programmes_still_synthetic", 0)
    total = real + synth
    print("-" * 62)
    if total:
        print(f"  {real:>9,}  programmes now on REAL closing ranks "
              f"({real / total * 100:.0f}% of rank-based programmes)")
        print(f"  {synth:>9,}  programmes STILL SYNTHETIC")
        if synth:
            print("\n  Mixed provenance: match scores are not comparable between a")
            print("  real row and a synthetic one. Either mark synthetic rows in the")
            print("  interface, or restrict the dataset to the covered colleges.")

    if real and stats.get("dropped_category_rank"):
        print("\n  Those programmes now have an OPEN closing rank only. The app judges")
        print("  EWS, OBC, SC, ST and PwD students on it too, and says so on the card,")
        print("  so it will not show them the seats that only their category opens up.")

    shared = stats.get("programmes_sharing_a_branch", 0)
    if shared:
        print(f"\n  {shared:,} programmes got rows from more than one course in the file, such")
        print("  as Computer Science and Computer Science (Cyber Security). The course")
        print("  with the dataset's own name was used, or the last one if none had it.")

    check = extras.get("ordering_check") or {}
    if check.get("checked"):
        bad = len(check["violations"])
        if bad:
            print(f"\n  SANITY CHECK FAILED: {bad:,} of {check['checked']:,} "
                  f"(programme, year, quota) groups in the output dataset have a")
            print("  reserved category closing TIGHTER than general, which cannot happen")
            print("  on a common rank list. Either the file holds category ranks, as")
            print("  JoSAA's and CSAB's do (drop --common-ranks), or a column was mapped")
            print("  wrongly - opening rank read as closing rank is the classic. Run")
            print("  --inspect and check.")
            for line in check["sample"]:
                print(f"    {line}")
        else:
            print(f"\n  Sanity check passed: general is the tightest rank in all "
                  f"{check['checked']:,} (programme, year, quota) groups of the")
            print("  output dataset - imported and synthetic alike.")

    unmatched = extras.get("unmatched_institutes") or Counter()
    if unmatched:
        print(f"\n  {len(unmatched)} institute names did not match a college in the dataset.")
        print("  The most frequent, with row counts - add aliases if any should have matched:")
        for name, count in unmatched.most_common(12):
            print(f"    {count:>7,}  {name}")


# ---------------------------------------------------------------------------

def main() -> int:
    parser = argparse.ArgumentParser(
        description="Import real JoSAA/CSAB closing ranks into the dataset.")
    parser.add_argument("--ranks", action="append", type=Path, default=[],
                        help="closing-rank CSV; repeat for JoSAA + CSAB, latest last, "
                             "because a later file overrides an earlier one")
    parser.add_argument("--inspect", type=Path,
                        help="show the detected columns for a file and exit")
    parser.add_argument("--dataset", type=Path, default=HERE / "colleges.sample.json")
    parser.add_argument("--out", type=Path, default=HERE / "colleges.real.json")
    parser.add_argument("--year", action="append", default=[],
                        help="restrict to these years; repeat. Default: all")
    parser.add_argument("--gender-pool", choices=["neutral", "female"], default="neutral")
    parser.add_argument("--all-rounds", action="store_true",
                        help="keep every round instead of only the final one")
    parser.add_argument("--common-ranks", action="store_true",
                        help="the files give every category's closing rank on the common "
                             "rank list, so import the reserved categories too. Not true "
                             "of JoSAA or CSAB, which publish category ranks")
    parser.add_argument("--source", default=None, help="provenance label")
    parser.add_argument("--dry-run", action="store_true",
                        help="report coverage without writing the dataset")
    parser.add_argument("--force", action="store_true",
                        help="write even if the category-ordering sanity check fails")
    args = parser.parse_args()

    if args.inspect:
        columns, _ = read_rows(args.inspect, Counter(), inspect_only=True)
        print(f"\nDetected columns in {args.inspect.name}:")
        for field, column in columns.items():
            print(f"  {field:<16} <- {column!r}")
        unused = set(COLUMN_ALIASES) - set(columns)
        if unused:
            print(f"  not found (optional): {', '.join(sorted(unused))}")
        return 0

    if not args.ranks:
        parser.error("give at least one --ranks CSV, or use --inspect")

    stats: Counter = Counter()
    rows: List[Row] = []
    for path in args.ranks:
        if not path.exists():
            raise ImportError_(f"no such file: {path}")
        _, file_rows = read_rows(path, stats, common_ranks=args.common_ranks)
        rows.extend(file_rows)

    if not args.all_rounds:
        rows = final_round_only(rows, stats)

    dataset = json.loads(args.dataset.read_text(encoding="utf-8"))
    label = args.source or ("JoSAA/CSAB closing ranks, final round"
                            + (f", {'/'.join(args.year)}" if args.year else ""))
    extras = merge(dataset, rows, args.year or None, args.gender_pool, label, stats)
    extras["ordering_check"] = check_category_ordering(dataset)

    print_report(stats, extras)

    if extras["ordering_check"]["violations"] and not args.dry_run and not args.force:
        print("\nRefusing to write a dataset that fails the sanity check. "
              "Re-run with --force if you are certain the data is right.")
        return 2

    if args.dry_run:
        print("\n(dry run - nothing written)")
        return 0

    args.out.write_text(json.dumps(dataset, indent=1, ensure_ascii=False) + "\n",
                        encoding="utf-8")
    print(f"\nwrote {args.out}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except ImportError_ as error:
        print(f"error: {error}", file=sys.stderr)
        sys.exit(1)
