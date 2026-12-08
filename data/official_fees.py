"""
Published fee overlay.

The Kaggle overlay (kaggle_reviews.py) supplies fees that students reported in
reviews. A December 2026 check against published 2025-26 figures found several
of those far off - mixed years, fee-waiver students, unclear whether hostel was
included - and some generated fees badly wrong (AIIMS MBBS). This overlay
replaces the fees that were checked with the published figure, records where
each came from, and is applied last so it wins.

Every replaced programme gets:
    fee_source      "official-published" or "third-party-published"
    fee_source_url  the document or page the figure came from
    fee_basis       how the annual figure was worked out
    fee_year        the academic year the figure belongs to
"""

from __future__ import annotations

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULT_PATH = HERE / "official_fees.json"


def load_entries(path: Path = DEFAULT_PATH) -> list:
    return json.loads(Path(path).read_text(encoding="utf-8"))["entries"]


def apply(payload: dict, path: Path = DEFAULT_PATH) -> dict:
    """Apply the published fees in place. Returns a report; problems are listed, not raised."""
    report = {"programs_updated": 0, "colleges_updated": [], "problems": []}
    by_id = {c["college_id"]: c for c in payload.get("colleges", [])}

    for entry in load_entries(path):
        college = by_id.get(entry["college_id"])
        if college is None:
            report["problems"].append(f"unknown college_id {entry['college_id']}")
            continue
        branches = entry["branches"]
        matched = [p for p in college.get("programs", [])
                   if branches == "*" or p.get("branch_code") in branches]
        if not matched:
            report["problems"].append(f"{entry['college_id']}: no programme matches {branches}")
            continue
        fee = int(entry["annual_fee_inr"])
        if fee <= 0:
            report["problems"].append(f"{entry['college_id']}: fee must be positive")
            continue
        label = "official-published" if entry["source_type"] == "official" else "third-party-published"
        for program in matched:
            program["annual_fee_inr"] = fee
            program["fee_source"] = label
            program["fee_source_url"] = entry["source_url"]
            program["fee_basis"] = entry["basis"]
            program["fee_year"] = entry["year"]
            report["programs_updated"] += 1
        real = list(college.get("real_fields") or [])
        if "annual_fee_inr" not in real:
            real.append("annual_fee_inr")
        college["real_fields"] = real
        if entry["college_id"] not in report["colleges_updated"]:
            report["colleges_updated"].append(entry["college_id"])

    meta = payload.setdefault("_meta", {})
    meta["published_fee_overlay"] = {
        "file": "data/official_fees.json",
        "colleges": len(report["colleges_updated"]),
        "programs": report["programs_updated"],
        "note": "Published fees checked in Dec 2026; these replace review-reported or generated fees.",
    }
    return report
