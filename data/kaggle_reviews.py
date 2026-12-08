#!/usr/bin/env python3
"""
Overlay real student-review data from the Kaggle college dataset onto the
FindYourCollege dataset.

Source file: data/external/cleaned_college_data.csv (Kaggle). One row per
college and stream, with a UG fee and seven review ratings out of 10:
Rating, Academic, Accommodation, Faculty, Infrastructure, Placement and
Social_Life.

What it replaces, only for colleges listed in kaggle_mapping.json:

* campus environment ratings (converted from /10 to /5)
    infrastructure        <- Infrastructure
    hostel_mess           <- Accommodation
    faculty_student_ratio <- Faculty
    extracurricular       <- Social_Life
    student_rating        <- Rating (overall)
  `safety` has no equivalent in the dataset and stays as generated.
* annual fee of every programme, when the dataset has a UG fee for the
  college's own stream and the mapping does not switch fees off.

What it never touches: closing ranks, seats, placement percentages and
packages, NIRF/NAAC, coordinates. Those stay synthetic placeholders, so
`data_source` stays "synthetic-placeholder" and the app keeps its warning,
reworded to say which fields are real.

The college names in the dataset are matched through an explicit, reviewed
mapping (kaggle_mapping.json), never by fuzzy matching at run time: a wrong
match would quietly attach another institution's fees to a college.

Usage:
    python3 kaggle_reviews.py                 # apply to colleges.sample.json in place
    python3 kaggle_reviews.py --report        # show what would change, write nothing
    python3 kaggle_reviews.py --in X.json --out Y.json
"""
from __future__ import annotations

import argparse
import csv
import json
import statistics
from pathlib import Path
from typing import Dict, List, Optional

HERE = Path(__file__).resolve().parent
DEFAULT_CSV = HERE / "external" / "cleaned_college_data.csv"
DEFAULT_MAPPING = HERE / "kaggle_mapping.json"
DEFAULT_DATASET = HERE / "colleges.sample.json"

SOURCE_LABEL = "Kaggle college dataset (student review ratings and fees)"
FEE_SOURCE = "kaggle-student-reviews"

RATING_COLUMNS = {
    "overall": "Rating",
    "academic": "Academic",
    "accommodation": "Accommodation",
    "faculty": "Faculty",
    "infrastructure": "Infrastructure",
    "placement": "Placement",
    "social_life": "Social_Life",
}
# environment key in our schema -> rating key above
ENVIRONMENT_FROM_REVIEWS = {
    "infrastructure": "infrastructure",
    "hostel_mess": "accommodation",
    "faculty_student_ratio": "faculty",
    "extracurricular": "social_life",
    "student_rating": "overall",
}
# our stream -> the dataset's stream label for the UG fee
STREAM_FOR_FEE = {
    "Engineering": "Engineering",
    "Medical": "Medical",
    "Commerce": "Commerce",
    "Science": "Science",
    "Arts & Humanities": "Arts",
}
MIN_FEE, MAX_FEE = 500, 1_500_000   # anything outside is a parsing error, not a fee


def _num(value: str) -> Optional[float]:
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    return None if v != v else v   # NaN -> None


def load_rows(csv_path: Path) -> Dict[str, List[dict]]:
    rows: Dict[str, List[dict]] = {}
    with csv_path.open(newline="", encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            name = (row.get("College_Name") or "").strip()
            if name:
                rows.setdefault(name, []).append(row)
    return rows


def summarise(rows: List[dict], stream: Optional[str]) -> dict:
    """Median of each rating across the college's rows, and the median UG fee
    for one stream."""
    ratings = {}
    for key, col in RATING_COLUMNS.items():
        values = [v for v in (_num(r.get(col)) for r in rows) if v is not None]
        ratings[key] = round(statistics.median(values), 1) if values else None
    fee = None
    if stream:
        fees = [v for v in (_num(r.get("UG_fee")) for r in rows if r.get("Stream") == stream)
                if v is not None and MIN_FEE <= v <= MAX_FEE]
        fee = int(round(statistics.median(fees))) if fees else None
    return {"ratings": ratings, "fee": fee}


def apply(payload: dict, csv_path: Path = DEFAULT_CSV, mapping_path: Path = DEFAULT_MAPPING) -> dict:
    """Apply the overlay to `payload` in place and return a report."""
    rows_by_name = load_rows(csv_path)
    mapping = json.loads(mapping_path.read_text(encoding="utf-8"))["colleges"]

    report = {"matched": [], "fee_updated": [], "programs_with_real_fee": 0,
              "unmatched": [], "problems": []}
    by_id = {c["college_id"]: c for c in payload["colleges"]}

    for college_id, spec in mapping.items():
        college = by_id.get(college_id)
        if college is None:
            report["problems"].append(f"{college_id}: not in the dataset")
            continue
        rows = rows_by_name.get(spec["name"], [])
        states = {s.lower() for s in spec.get("states", [])}
        if states:
            rows = [r for r in rows if (r.get("State") or "").strip().lower() in states]
        if not rows:
            report["problems"].append(f"{college_id}: no rows named {spec['name']!r}")
            continue

        stream = STREAM_FOR_FEE.get(college.get("stream")) if spec.get("fee", True) else None
        summary = summarise(rows, stream)
        ratings = summary["ratings"]

        env = dict(college.get("environment") or {})
        for env_key, rating_key in ENVIRONMENT_FROM_REVIEWS.items():
            value = ratings.get(rating_key)
            if value is not None:
                env[env_key] = round(min(5.0, max(0.0, value / 2.0)), 1)
        college["environment"] = env

        real_fields = ["environment"]
        if summary["fee"] is not None:
            for program in college.get("programs", []):
                program["annual_fee_inr"] = summary["fee"]
                program["fee_source"] = FEE_SOURCE
                report["programs_with_real_fee"] += 1
            real_fields.append("annual_fee_inr")
            report["fee_updated"].append(college_id)

        college["real_fields"] = real_fields
        college["reviews"] = {
            "source": SOURCE_LABEL,
            "matched_name": spec["name"],
            "rows": len(rows),
            "ratings_out_of_10": ratings,
            "fee_stream": stream if summary["fee"] is not None else None,
        }
        report["matched"].append(college_id)

    matched = set(report["matched"])
    report["unmatched"] = [c["college_id"] for c in payload["colleges"] if c["college_id"] not in matched]

    meta = payload.setdefault("_meta", {})
    meta["review_overlay"] = {
        "source": SOURCE_LABEL,
        "file": "data/external/cleaned_college_data.csv",
        "mapping": "data/kaggle_mapping.json",
        "colleges_with_real_reviews": len(report["matched"]),
        "colleges_with_real_fee": len(report["fee_updated"]),
        "programs_with_real_fee": report["programs_with_real_fee"],
        "fields": "environment ratings (all but safety) and annual fee; everything else stays synthetic",
    }
    disclaimer = meta.get("data_disclaimer", "")
    note = (" For the colleges listed in _meta.review_overlay, campus environment ratings and "
            "annual fees come from a Kaggle dataset of student reviews; closing ranks, seats, "
            "placement figures and rankings remain synthetic.")
    if note.strip() not in disclaimer:
        meta["data_disclaimer"] = disclaimer + note
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--mapping", type=Path, default=DEFAULT_MAPPING)
    parser.add_argument("--in", dest="src", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--out", type=Path, default=None, help="default: overwrite --in")
    parser.add_argument("--report", action="store_true", help="print the report, write nothing")
    args = parser.parse_args()

    payload = json.loads(args.src.read_text(encoding="utf-8"))
    report = apply(payload, args.csv, args.mapping)
    print(f"real review ratings : {len(report['matched'])} of {len(payload['colleges'])} colleges")
    print(f"real annual fee     : {len(report['fee_updated'])} colleges, "
          f"{report['programs_with_real_fee']} programmes")
    print(f"still synthetic     : {len(report['unmatched'])} colleges")
    for p in report["problems"]:
        print("  problem:", p)
    if report["problems"]:
        raise SystemExit("refusing to write: fix the mapping first")
    if args.report:
        return
    out = args.out or args.src
    out.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
