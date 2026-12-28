#!/usr/bin/env python3
"""
FindYourCollege - CSV -> dataset importer
=========================================

Converts real, officially-sourced admission data in CSV form into the exact
JSON schema the ML service and API consume, so replacing the synthetic seed
data needs no code changes anywhere else.

It covers admission by entrance-exam rank only. Colleges that admit on a CUET
score, a class 12 merit list or a minimum mark have no closing rank to put in
programs.csv; those are built by merit_admission.py.

Two input files are expected.

colleges.csv
------------
college_id,name,short_name,type,city,state,lat,lon,exam,quota_scheme,established,
stream,nirf_rank,naac_grade,approvals,placement_percent,median_package_lpa,
avg_package_lpa,highest_package_lpa,top_recruiters,infrastructure,hostel_mess,
faculty_student_ratio,safety,extracurricular,student_rating,hostel_available,
women_only,female_supernumerary_seats,min_12_general,min_12_reserved

  type ............ Government | Private | Deemed
  exam ............ JEE_MAIN | JEE_ADVANCED | NEET_UG | STATE_CET
  quota_scheme .... AI (single all-India list) | NIT (HS/OS) | STATE (HS/OS)
  stream .......... Engineering | Medical
  approvals ....... pipe-separated, e.g. AICTE|UGC
  top_recruiters .. pipe-separated
  ratings ......... 1-5 scale
  booleans ........ true/false, yes/no, 1/0

programs.csv
------------
college_id,branch,branch_code,degree,duration_years,seats,annual_fee_inr,
hostel_fee_inr,year,quota,category,closing_rank

  One row per (programme, year, quota, category) closing rank. Rows are grouped
  automatically, so a programme with 3 years x 2 quotas x 6 categories is 36 rows.
  quota ...... AI | HS | OS   (must match the college's quota_scheme)
  category ... GENERAL | EWS | OBC | SC | ST | PWD

Usage
-----
    python3 ingest_csv.py --template               # write blank template CSVs
    python3 ingest_csv.py --colleges colleges.csv --programs programs.csv \
                          --out colleges.json --source "JoSAA 2025 archive"
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent

COLLEGE_COLUMNS = [
    "college_id", "name", "short_name", "type", "city", "state", "lat", "lon",
    "exam", "quota_scheme", "established", "stream", "nirf_rank", "naac_grade",
    "approvals", "placement_percent", "median_package_lpa", "avg_package_lpa",
    "highest_package_lpa", "top_recruiters", "infrastructure", "hostel_mess",
    "faculty_student_ratio", "safety", "extracurricular", "student_rating",
    "hostel_available", "women_only", "female_supernumerary_seats",
    "min_12_general", "min_12_reserved",
]

PROGRAM_COLUMNS = [
    "college_id", "branch", "branch_code", "degree", "duration_years", "seats",
    "annual_fee_inr", "hostel_fee_inr", "year", "quota", "category", "closing_rank",
]

VALID_EXAMS = {"JEE_MAIN", "JEE_ADVANCED", "NEET_UG", "STATE_CET"}
VALID_TYPES = {"Government", "Private", "Deemed"}
VALID_STREAMS = {"Engineering", "Medical"}
# Which quotas each scheme has. A programme filed under a quota its college does
# not use is never found by the recommender, which then reads another list.
QUOTAS_BY_SCHEME = {"AI": {"AI"}, "NIT": {"HS", "OS"}, "STATE": {"HS", "OS"}}
VALID_CATEGORIES = {"GENERAL", "EWS", "OBC", "SC", "ST", "PWD"}


class IngestError(Exception):
    pass


def as_bool(value: str, default: bool = False) -> bool:
    if value is None or str(value).strip() == "":
        return default
    return str(value).strip().lower() in {"1", "true", "yes", "y"}


def as_float(value: str, field: str, row: int) -> float:
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        raise IngestError(f"row {row}: '{field}' must be a number, got {value!r}")


def as_int(value: str, field: str, row: int) -> int:
    return int(round(as_float(value, field, row)))


def one_of(value: str, allowed: set, field: str, row: int) -> str:
    if value not in allowed:
        raise IngestError(f"row {row}: {field} must be one of {sorted(allowed)}, got {value!r}")
    return value


def pipe_list(value: str) -> list:
    if not value:
        return []
    return [part.strip() for part in str(value).split("|") if part.strip()]


def read_colleges(path: Path) -> dict:
    colleges = {}
    with path.open(newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        missing = [c for c in COLLEGE_COLUMNS if c not in (reader.fieldnames or [])]
        if missing:
            raise IngestError(f"{path.name} is missing columns: {', '.join(missing)}")

        for i, row in enumerate(reader, start=2):
            cid = (row["college_id"] or "").strip()
            if not cid:
                continue
            exam = one_of((row["exam"] or "").strip().upper(), VALID_EXAMS, "exam", i)
            scheme = one_of((row["quota_scheme"] or "AI").strip().upper(),
                            set(QUOTAS_BY_SCHEME), "quota_scheme", i)

            colleges[cid] = {
                "college_id": cid,
                "name": row["name"].strip(),
                "short_name": (row["short_name"] or row["name"]).strip(),
                "type": one_of((row["type"] or "").strip().title(), VALID_TYPES, "type", i),
                "city": row["city"].strip(),
                "state": row["state"].strip(),
                "location": {
                    "lat": as_float(row["lat"], "lat", i),
                    "lon": as_float(row["lon"], "lon", i),
                    "geo_precision": "provided",
                },
                "exam": exam,
                "quota_scheme": scheme,
                "established": as_int(row["established"] or 0, "established", i),
                "stream": one_of((row["stream"] or "Engineering").strip().title(),
                                 VALID_STREAMS, "stream", i),
                "accreditation": {
                    "nirf_rank": as_int(row["nirf_rank"] or 0, "nirf_rank", i) or None,
                    "naac_grade": (row["naac_grade"] or "").strip() or None,
                    "approvals": pipe_list(row["approvals"]),
                },
                "placement": {
                    "placement_percent": as_float(row["placement_percent"], "placement_percent", i),
                    "median_package_lpa": as_float(row["median_package_lpa"], "median_package_lpa", i),
                    "avg_package_lpa": as_float(row["avg_package_lpa"], "avg_package_lpa", i),
                    "highest_package_lpa": as_float(row["highest_package_lpa"], "highest_package_lpa", i),
                    "top_recruiters": pipe_list(row["top_recruiters"]),
                    "metrics_context": "Imported from CSV.",
                },
                "environment": {
                    "infrastructure": as_float(row["infrastructure"], "infrastructure", i),
                    "hostel_mess": as_float(row["hostel_mess"], "hostel_mess", i),
                    "faculty_student_ratio": as_float(row["faculty_student_ratio"], "faculty_student_ratio", i),
                    "safety": as_float(row["safety"], "safety", i),
                    "extracurricular": as_float(row["extracurricular"], "extracurricular", i),
                    "student_rating": as_float(row["student_rating"], "student_rating", i),
                },
                "hostel_available": as_bool(row["hostel_available"], True),
                "women_only": as_bool(row["women_only"]),
                "female_supernumerary_seats": as_bool(row["female_supernumerary_seats"]),
                "min_12_percent": {
                    "general": as_float(row["min_12_general"] or 0, "min_12_general", i),
                    "reserved": as_float(row["min_12_reserved"] or 0, "min_12_reserved", i),
                    "subject_note": "As per official eligibility notice.",
                },
                "programs": [],
                "data_source": "csv-import",
            }
    if not colleges:
        raise IngestError(f"{path.name} contained no usable rows")
    return colleges


def read_programs(path: Path, colleges: dict) -> None:
    # (college_id, branch_code) -> programme skeleton
    grouped: dict = {}
    ranks: dict = defaultdict(lambda: defaultdict(lambda: defaultdict(dict)))

    with path.open(newline="", encoding="utf-8-sig") as fh:
        reader = csv.DictReader(fh)
        missing = [c for c in PROGRAM_COLUMNS if c not in (reader.fieldnames or [])]
        if missing:
            raise IngestError(f"{path.name} is missing columns: {', '.join(missing)}")

        for i, row in enumerate(reader, start=2):
            cid = (row["college_id"] or "").strip()
            if not cid:
                continue
            if cid not in colleges:
                raise IngestError(f"row {i}: unknown college_id {cid!r} (not in colleges.csv)")

            code = (row["branch_code"] or "").strip().upper()
            if not code:
                raise IngestError(f"row {i}: branch_code is required")
            key = (cid, code)

            if key not in grouped:
                grouped[key] = {
                    "program_id": f"{cid}--{code.lower()}",
                    "branch": row["branch"].strip(),
                    "branch_code": code,
                    "degree": (row["degree"] or "B.Tech").strip(),
                    "duration_years": as_float(row["duration_years"] or 4, "duration_years", i),
                    "seats": as_int(row["seats"] or 0, "seats", i),
                    "annual_fee_inr": as_int(row["annual_fee_inr"], "annual_fee_inr", i),
                    "hostel_fee_inr": as_int(row["hostel_fee_inr"] or 0, "hostel_fee_inr", i),
                    "closing_ranks": {},
                    "data_source": "csv-import",
                }

            category = one_of((row["category"] or "").strip().upper(), VALID_CATEGORIES, "category", i)
            quota = one_of((row["quota"] or "AI").strip().upper(),
                           QUOTAS_BY_SCHEME[colleges[cid]["quota_scheme"]], "quota", i)
            year = str(as_int(row["year"], "year", i))
            ranks[key][year][quota][category] = as_int(row["closing_rank"], "closing_rank", i)

    for key, program in grouped.items():
        program["closing_ranks"] = {
            year: {quota: dict(cats) for quota, cats in quotas.items()}
            for year, quotas in sorted(ranks[key].items(), reverse=True)
        }
        colleges[key[0]]["programs"].append(program)

    empty = [cid for cid, c in colleges.items() if not c["programs"]]
    if empty:
        raise IngestError(f"these colleges have no programmes in programs.csv: {', '.join(empty)}")


def write_templates(out_dir: Path) -> None:
    for name, cols in (("colleges.template.csv", COLLEGE_COLUMNS),
                       ("programs.template.csv", PROGRAM_COLUMNS)):
        path = out_dir / name
        with path.open("w", newline="", encoding="utf-8") as fh:
            csv.writer(fh).writerow(cols)
        print(f"wrote {path.name}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Import real admission data from CSV.")
    parser.add_argument("--colleges", type=Path, help="path to colleges.csv")
    parser.add_argument("--programs", type=Path, help="path to programs.csv")
    parser.add_argument("--out", type=Path, default=HERE / "colleges.json",
                        help="output JSON path (point the services at this file)")
    parser.add_argument("--source", default="official CSV import",
                        help="provenance string recorded in the dataset metadata")
    parser.add_argument("--template", action="store_true", help="write blank template CSVs and exit")
    args = parser.parse_args()

    if args.template:
        write_templates(HERE)
        return

    if not args.colleges or not args.programs:
        parser.error("--colleges and --programs are required (or use --template)")

    colleges = read_colleges(args.colleges)
    read_programs(args.programs, colleges)

    ordered = list(colleges.values())
    n_programs = sum(len(c["programs"]) for c in ordered)
    payload = {
        "_meta": {
            "dataset": "FindYourCollege imported dataset",
            "imported_at": datetime.now(timezone.utc).isoformat(),
            "provenance": args.source,
            "college_count": len(ordered),
            "program_count": n_programs,
            "data_disclaimer": "Imported from CSV. Verify against the official source before publishing.",
        },
        "colleges": ordered,
    }

    args.out.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {args.out}: {len(ordered)} colleges, {n_programs} programmes")
    print("Point COLLEGES_DATA_PATH (ml-service) and DATASET_PATH (server) at this file.")


if __name__ == "__main__":
    try:
        main()
    except IngestError as exc:
        raise SystemExit(f"import failed: {exc}")
