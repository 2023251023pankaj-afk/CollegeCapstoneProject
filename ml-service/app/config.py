"""Runtime configuration for the FindYourCollege recommendation service."""

from __future__ import annotations

import os
from pathlib import Path

SERVICE_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = SERVICE_ROOT.parent

# Path to the dataset. Point this at data/colleges.json after importing real
# data with data/ingest_csv.py - nothing else needs to change.
COLLEGES_DATA_PATH = Path(
    os.getenv("COLLEGES_DATA_PATH", REPO_ROOT / "data" / "colleges.sample.json")
)

# This service has no login of its own and only the Node API calls it, so by
# default it listens on this machine alone. Set ML_HOST=0.0.0.0 when the API
# runs somewhere else, such as in another container.
HOST = os.getenv("ML_HOST", "127.0.0.1")
PORT = int(os.getenv("ML_PORT", "8000"))

# Default number of neighbours returned. The K-selection sweep in
# experiments/k_selection.py peaks on F1 at a very small K, but only because
# precision@K is capped by the size of the relevance set (median 3 on the seed
# data). 10 is the product trade-off: it captures ~70% of the counsellor
# shortlist (recall@10) and still fits a scrollable phone list. See
# docs/KNN_DESIGN.md and experiments/k_selection_results.md.
DEFAULT_K = int(os.getenv("DEFAULT_K", "10"))
MAX_K = int(os.getenv("MAX_K", "50"))

# How far beyond last year's closing rank a programme may still be shown, as a
# "reach" option. 0.10 = up to 10% worse than the closing rank.
REACH_MARGIN = float(os.getenv("REACH_MARGIN", "0.10"))

# Reference scales used to keep feature values comparable between queries
# instead of re-scaling to whatever happens to be in one candidate set.
DISTANCE_REFERENCE_KM = float(os.getenv("DISTANCE_REFERENCE_KM", "2000"))
FEE_REFERENCE_INR = float(os.getenv("FEE_REFERENCE_INR", "800000"))

# Post-ranking adjustment multipliers (applied after KNN ranking).
OVER_BUDGET_PENALTY = float(os.getenv("OVER_BUDGET_PENALTY", "0.85"))
PREFERRED_STATE_BONUS = float(os.getenv("PREFERRED_STATE_BONUS", "1.03"))
FEMALE_SUPERNUMERARY_BONUS = float(os.getenv("FEMALE_SUPERNUMERARY_BONUS", "1.02"))
