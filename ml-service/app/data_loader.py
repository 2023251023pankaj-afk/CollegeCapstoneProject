"""Dataset loading and flattening.

The JSON dataset is college-shaped (a college owns many programmes), but the
recommender ranks *programmes* - "CSE at NIT Trichy" is the unit a student
actually applies to, and the project is a college **course** recommender. This
module flattens the dataset once at start-up into a list of programme records
that each carry a reference to their college.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Dict, List, Optional

from .features import (
    CHANNEL_DIRECT,
    CHANNEL_EXAM_RANK,
    CHANNEL_EXAM_SCORE,
    CHANNEL_MERIT_12,
    ADMISSION_CHANNELS,
)


def normalise_admission(program: Dict, college: Dict) -> Dict:
    """
    Give every programme an explicit admission channel.

    The dataset grew up assuming entrance-exam admission, so the exam and the
    quota scheme live on the college and the closing ranks on the programme.
    Rather than rewrite every existing record, the channel is inferred here at
    load time and any record that declares `admission` outright wins. That
    keeps rank-based colleges byte-identical on disk while letting merit- and
    direct-admission colleges state their own rules.
    """
    declared = program.get("admission")
    if isinstance(declared, dict) and declared.get("channel") in ADMISSION_CHANNELS:
        admission = dict(declared)
    elif program.get("closing_ranks"):
        admission = {"channel": CHANNEL_EXAM_RANK}
    elif program.get("cutoff_score") or college.get("cutoff_score"):
        admission = {"channel": CHANNEL_EXAM_SCORE}
    elif program.get("cutoff_percent_12") or college.get("cutoff_percent_12"):
        admission = {"channel": CHANNEL_MERIT_12}
    else:
        admission = {"channel": CHANNEL_DIRECT}

    admission.setdefault("exam", college.get("exam"))
    admission.setdefault("quota_scheme", college.get("quota_scheme", "AI"))
    admission.setdefault(
        "cutoff_percent_12",
        program.get("cutoff_percent_12") or college.get("cutoff_percent_12") or {},
    )
    admission.setdefault(
        "cutoff_score",
        program.get("cutoff_score") or college.get("cutoff_score") or {},
    )
    admission.setdefault("score_max", program.get("score_max") or college.get("score_max"))
    admission.setdefault("min_12_percent", college.get("min_12_percent") or {})
    admission.setdefault("eligibility_subjects", college.get("eligibility_subjects") or [])

    if admission["channel"] == CHANNEL_DIRECT:
        # Direct admission is not exam-gated, so an inherited exam name would
        # make the programme look rank-based to the eligibility filter.
        admission["exam"] = None
    return admission


class Dataset:
    def __init__(self, payload: Dict, source_path: Optional[Path] = None):
        self.meta: Dict = payload.get("_meta", {})
        self.source_path = str(source_path) if source_path else None
        self.colleges: List[Dict] = payload.get("colleges", [])

        self.by_college_id: Dict[str, Dict] = {}
        self.programs: List[Dict] = []
        self.by_program_id: Dict[str, Dict] = {}

        for college in self.colleges:
            self.by_college_id[college["college_id"]] = college
            college_view = {k: v for k, v in college.items() if k != "programs"}
            for program in college.get("programs", []):
                record = dict(program)
                record["college_id"] = college["college_id"]
                record["college"] = college_view
                record["admission"] = normalise_admission(program, college)
                self.programs.append(record)
                self.by_program_id[record["program_id"]] = record

    # -- convenience accessors -------------------------------------------------

    @property
    def program_count(self) -> int:
        return len(self.programs)

    @property
    def college_count(self) -> int:
        return len(self.colleges)

    def branches(self) -> List[Dict]:
        """
        Every branch, with the streams it belongs to.

        The streams matter: the branch picker is shown after the student has
        chosen a stream, and without them it has no way to tell a B.Com from a
        B.Tech and lists all seventy. A branch can legitimately appear under
        more than one stream (B.Sc IT is offered as both Science and Computer
        Applications), hence a set rather than a single value.
        """
        seen: Dict[str, Dict] = {}
        for program in self.programs:
            code = program["branch_code"]
            entry = seen.setdefault(code, {
                "code": code,
                "name": program["branch"],
                "short": program.get("branch_short"),
                "streams": set(),
            })
            entry["streams"].add(program["college"].get("stream", "Engineering"))
        return [
            {**entry, "streams": sorted(entry["streams"])}
            for _, entry in sorted(seen.items())
        ]

    def states(self) -> List[str]:
        return sorted({c["state"] for c in self.colleges})

    def college_types(self) -> List[str]:
        return sorted({c["type"] for c in self.colleges})

    def exams(self) -> List[str]:
        return sorted({c["exam"] for c in self.colleges if c.get("exam")})

    def admission_channels(self) -> List[str]:
        return sorted({p["admission"]["channel"] for p in self.programs})

    def streams(self) -> List[str]:
        return sorted({c.get("stream", "Engineering") for c in self.colleges})

    def degrees(self) -> List[str]:
        return sorted({p.get("degree", "B.Tech") for p in self.programs})

    def fee_range(self) -> Dict[str, int]:
        fees = [int(p["annual_fee_inr"]) for p in self.programs] or [0]
        return {"min": min(fees), "max": max(fees)}


def load_dataset(path: Path) -> Dataset:
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(
            f"Dataset not found at {path}. Generate it with "
            f"`python3 data/generate_dataset.py`, or set COLLEGES_DATA_PATH."
        )
    payload = json.loads(path.read_text(encoding="utf-8"))
    dataset = Dataset(payload, source_path=path)
    if not dataset.programs:
        raise ValueError(f"Dataset at {path} contains no programmes")
    return dataset
