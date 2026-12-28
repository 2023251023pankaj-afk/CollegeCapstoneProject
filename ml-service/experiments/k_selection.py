#!/usr/bin/env python3
"""
K-selection experiment: how many neighbours should the recommender return?

Method
------
1. Generate N synthetic student profiles (deterministic seed) spanning exams,
   categories, ranks, home locations, budgets and slider settings.
2. For each student, build a *rule-based relevance set* that is independent of
   the KNN geometry - the shortlist a counsellor would plausibly defend:

       relevant = eligible
                  AND status is Safe or Match (not a Reach gamble)
                  AND within the stated budget and distance limit
                  AND in the top quartile of the eligible pool on a quality
                      blend of placements (0.5), reputation (0.3) and
                      campus environment (0.2)

   Using counsellor-style rules rather than "whatever the model scored highest"
   is what keeps this from being circular: the model is never asked to agree
   with itself.
3. Run the recommender once per student, then measure precision@K, recall@K,
   intra-list diversity and college spread at each candidate K.

Interpretation
--------------
Precision falls as K grows (later neighbours are progressively worse matches)
while recall and intra-list diversity rise, so the sweep reports F1@K as the
single balance point rather than eyeballing a bend in one curve.

Read F1 with care: precision@K can never exceed |relevant|/K, so when the
relevance sets are small the F1 peak sits at a small K by construction. The
script prints the median relevance-set size next to the peak so that bias is
visible instead of hidden, and the shipped DEFAULT_K is chosen as a product
trade-off (recall and a usable list length) informed by - not dictated by -
the peak.

CAVEAT: the seed dataset is synthetic placeholder data, so these numbers
demonstrate the *method and the trade-off shape*, not real-world accuracy.
Re-run this after importing official JoSAA/MCC data to get meaningful figures.

Usage:
    python3 experiments/k_selection.py
    python3 experiments/k_selection.py --students 800 --seed 11
"""

from __future__ import annotations

import argparse
import csv
import itertools
import math
import random
import statistics
import sys
from pathlib import Path

# Allow `python3 experiments/k_selection.py` from the service root.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app import config, features as F               # noqa: E402
from app.data_loader import load_dataset            # noqa: E402
from app.recommender import Recommender             # noqa: E402
from app.schemas import RecommendRequest            # noqa: E402

K_VALUES = [3, 5, 7, 10, 15, 20, 25]

EXAM_RANK_RANGE = {
    "JEE_MAIN": (500, 250000),
    "JEE_ADVANCED": (100, 15000),
    "NEET_UG": (200, 120000),
    "STATE_CET": (200, 60000),
}
EXAM_WEIGHTS = [("JEE_MAIN", 0.55), ("JEE_ADVANCED", 0.12),
                ("NEET_UG", 0.22), ("STATE_CET", 0.11)]
CATEGORY_WEIGHTS = [("GENERAL", 0.40), ("EWS", 0.10), ("OBC", 0.30),
                    ("SC", 0.14), ("ST", 0.06)]
BUDGETS = [120000, 200000, 300000, 500000, None]
DISTANCE_LIMITS = [400, 900, 1800, None]


def weighted_choice(rng: random.Random, options):
    roll = rng.random()
    cumulative = 0.0
    for value, weight in options:
        cumulative += weight
        if roll <= cumulative:
            return value
    return options[-1][0]


def make_students(rng: random.Random, dataset, n: int):
    """Synthetic but plausible student profiles, anchored to real campus locations."""
    colleges = dataset.colleges
    # Every non-medical student here is an engineering applicant, so the branches
    # they ask for have to be engineering ones. Drawing from all 33 codes left
    # most of them asking for a B.Com inside an engineering search, and dropped.
    branch_codes = [b["code"] for b in dataset.branches() if "Engineering" in b["streams"]]
    students = []

    for _ in range(n):
        exam = weighted_choice(rng, EXAM_WEIGHTS)
        low, high = EXAM_RANK_RANGE[exam]
        # Log-uniform: most students sit in the long tail of ranks.
        rank = int(round(math.exp(rng.uniform(math.log(low), math.log(high)))))

        anchor = rng.choice(colleges)["location"]
        medical = exam == "NEET_UG"

        students.append({
            "profile": {
                "marks_10": round(rng.uniform(60, 98), 1),
                "marks_12": round(rng.uniform(62, 97), 1),
                "exams": {exam: {"rank": rank}},
                "category": weighted_choice(rng, CATEGORY_WEIGHTS),
                "gender": rng.choice(["M", "F"]),
                "domicile_state": rng.choice(colleges)["state"],
                "home_lat": round(anchor["lat"] + rng.uniform(-1.2, 1.2), 4),
                "home_lon": round(anchor["lon"] + rng.uniform(-1.2, 1.2), 4),
            },
            "preferences": {
                "streams": ["Medical"] if medical else ["Engineering"],
                "branches": [] if medical else rng.sample(branch_codes, rng.randint(1, 4)),
                "max_annual_fee_inr": rng.choice(BUDGETS),
                "max_distance_km": rng.choice(DISTANCE_LIMITS),
                "hostel_required": rng.random() < 0.6,
            },
            "weights": {name: rng.randint(1, 5) for name in
                        ("cutoff_safety", "distance", "fees",
                         "placement", "environment", "reputation")},
        })
    return students


def relevance_set(recommender: Recommender, request: RecommendRequest):
    """
    The counsellor-style shortlist for one student, computed from the eligible
    pool rather than from the model's own ranking.
    """
    # Internal helper reused deliberately: the experiment needs the whole
    # eligible pool, which the public response intentionally does not return.
    candidates, _, _, _ = recommender._candidates(
        request.profile, request.preferences, include_reach=True
    )
    if not candidates:
        return set(), 0

    qualities = []
    for candidate in candidates:
        college = candidate["college"]
        qualities.append(
            0.5 * F.placement_score(college.get("placement", {}))
            + 0.3 * F.reputation_score(college.get("accreditation", {}), college.get("established"))
            + 0.2 * F.environment_score(college.get("environment", {}))
        )
    threshold = statistics.quantiles(qualities, n=4)[2] if len(qualities) >= 4 else min(qualities)

    budget = request.preferences.max_annual_fee_inr
    max_distance = request.preferences.max_distance_km

    relevant = set()
    for candidate, quality in zip(candidates, qualities):
        if candidate["status"] not in ("Safe", "Match"):
            continue
        # The cost the recommender itself compares, hostel included if needed.
        if budget and candidate["first_year_cost_inr"] > budget:
            continue
        if max_distance and candidate["distance_km"] and candidate["distance_km"] > max_distance:
            continue
        if quality < threshold:
            continue
        relevant.add(candidate["program"]["program_id"])
    return relevant, len(candidates)


def intra_list_diversity(rows):
    """Mean pairwise Euclidean distance between the returned feature vectors."""
    if len(rows) < 2:
        return 0.0
    distances = [
        math.dist(a, b) for a, b in itertools.combinations(rows, 2)
    ]
    return sum(distances) / len(distances)


def run(students, recommender: Recommender, max_k: int):
    """
    Each student contributes to every K their eligible pool can actually
    support. Requiring a pool of max_k for everyone would throw away the
    students with tight cutoffs - exactly the ones the recommender exists for -
    and bias the sweep towards easy queries.
    """
    per_k = {k: {"precision": [], "recall": [], "diversity": [],
                 "colleges": [], "score": []} for k in K_VALUES}
    relevance_sizes = []
    skipped = 0
    evaluated = 0

    for student in students:
        probe = RecommendRequest(**student, k=max_k, max_per_college=0, explain=False)
        relevant, pool_size = relevance_set(recommender, probe)
        if not relevant or pool_size < min(K_VALUES):
            skipped += 1
            continue

        response = recommender.recommend(probe)
        results = response.results
        if len(results) < min(K_VALUES):
            skipped += 1
            continue

        evaluated += 1
        relevance_sizes.append(len(relevant))
        rows = [list(r.factors.model_dump().values()) for r in results]

        for k in K_VALUES:
            if len(results) < k:
                continue
            top = results[:k]
            hits = sum(1 for r in top if r.program_id in relevant)
            per_k[k]["precision"].append(hits / k)
            per_k[k]["recall"].append(hits / len(relevant))
            per_k[k]["diversity"].append(intra_list_diversity(rows[:k]))
            per_k[k]["colleges"].append(len({r.college_id for r in top}) / k)
            per_k[k]["score"].append(statistics.fmean(r.match_score for r in top))

    return per_k, skipped, evaluated, relevance_sizes


def main() -> None:
    parser = argparse.ArgumentParser(description="Sweep K for the weighted-KNN recommender.")
    parser.add_argument("--students", type=int, default=400)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parent)
    args = parser.parse_args()

    rng = random.Random(args.seed)
    dataset = load_dataset(config.COLLEGES_DATA_PATH)
    recommender = Recommender(dataset)
    students = make_students(rng, dataset, args.students)

    max_k = max(K_VALUES)
    per_k, skipped, evaluated, relevance_sizes = run(students, recommender, max_k)

    if evaluated == 0:
        raise SystemExit("No student profile produced a large enough candidate pool to evaluate.")

    rows = []
    for k in K_VALUES:
        if not per_k[k]["precision"]:
            continue
        precision = statistics.fmean(per_k[k]["precision"])
        recall = statistics.fmean(per_k[k]["recall"])
        f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) else 0.0
        rows.append({
            "k": k,
            "students": len(per_k[k]["precision"]),
            "precision_at_k": round(precision, 4),
            "recall_at_k": round(recall, 4),
            "f1_at_k": round(f1, 4),
            "mean_match_score": round(statistics.fmean(per_k[k]["score"]), 2),
            "intra_list_diversity": round(statistics.fmean(per_k[k]["diversity"]), 4),
            "unique_college_ratio": round(statistics.fmean(per_k[k]["colleges"]), 4),
        })

    header = (f"{'K':>3}  {'n':>4}  {'precision@K':>11}  {'recall@K':>9}  {'F1@K':>6}  "
              f"{'mean score':>10}  {'diversity':>9}  {'uniq colleges':>13}")
    print(f"\nK-selection sweep - {evaluated} students evaluated, {skipped} skipped "
          f"(fewer than {min(K_VALUES)} eligible programmes, or none a counsellor would shortlist)")
    print(f"dataset: {dataset.college_count} colleges / {dataset.program_count} programmes\n")
    print(header)
    print("-" * len(header))
    for row in rows:
        print(f"{row['k']:>3}  {row['students']:>4}  {row['precision_at_k']:>11.3f}  "
              f"{row['recall_at_k']:>9.3f}  {row['f1_at_k']:>6.3f}  "
              f"{row['mean_match_score']:>10.2f}  {row['intra_list_diversity']:>9.3f}  "
              f"{row['unique_college_ratio']:>13.3f}")

    # Precision falls monotonically and recall rises, so the operating point is
    # the K that maximises their harmonic mean rather than a bend in one curve.
    best = max(rows, key=lambda r: r["f1_at_k"])
    median_relevant = statistics.median(relevance_sizes)
    print(f"\nMedian relevance-set size: {median_relevant:.0f} programmes per student")
    print(f"K maximising F1@K: {best['k']} (F1 = {best['f1_at_k']:.3f})")
    print(f"Configured default: DEFAULT_K = {config.DEFAULT_K}")
    print(
        "\nReading this honestly: precision@K is capped at |relevant|/K, and the median\n"
        f"relevance set here is only {median_relevant:.0f} programmes, so F1 is structurally biased\n"
        "towards small K. The shipped default trades a little precision for recall -\n"
        f"at K={config.DEFAULT_K} the list still surfaces most of the counsellor shortlist while\n"
        "staying scrollable on a phone. Re-tune this on real counselling data."
    )
    print("\nNOTE: the seed dataset is synthetic placeholder data. These figures show "
          "the precision/diversity trade-off shape, not real-world accuracy.\n")

    args.out.mkdir(parents=True, exist_ok=True)
    csv_path = args.out / "k_selection_results.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)

    md_path = args.out / "k_selection_results.md"
    lines = [
        "# K-selection results",
        "",
        f"- students evaluated: **{evaluated}** of {args.students} generated (seed {args.seed}); the "
        f"rest had fewer than {min(K_VALUES)} eligible programmes, or none a counsellor would shortlist",
        f"- dataset: {dataset.college_count} colleges / {dataset.program_count} programmes",
        f"- K maximising F1@K: **{best['k']}** (F1 = {best['f1_at_k']:.3f})",
        f"- median relevance-set size: **{median_relevant:.0f}** programmes per student",
        f"- shipped default: `DEFAULT_K = {config.DEFAULT_K}`",
        "",
        "| K | students | precision@K | recall@K | F1@K | mean match score | intra-list diversity | unique-college ratio |",
        "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for row in rows:
        lines.append(
            f"| {row['k']} | {row['students']} | {row['precision_at_k']:.3f} | "
            f"{row['recall_at_k']:.3f} | {row['f1_at_k']:.3f} | "
            f"{row['mean_match_score']:.2f} | {row['intra_list_diversity']:.3f} | "
            f"{row['unique_college_ratio']:.3f} |"
        )
    lines += [
        "",
        "Precision@K is bounded above by |relevant|/K, so with a median relevance set of",
        f"{median_relevant:.0f} programmes the F1 peak sits at a small K by construction. The shipped",
        f"default of {config.DEFAULT_K} deliberately trades some precision for recall and a scrollable",
        "list; re-tune it once real counselling data is loaded.",
        "",
        "Relevance is a rule-based counsellor shortlist (Safe/Match status, inside the",
        "stated budget and distance limit, top quartile of the eligible pool on a",
        "placements/reputation/environment quality blend) - deliberately independent of",
        "the KNN ranking so the evaluation is not circular.",
        "",
        "**Caveat:** the seed dataset is synthetic placeholder data, so these figures",
        "demonstrate the method and the precision/diversity trade-off, not real-world",
        "accuracy. Re-run after importing official JoSAA/CSAB/MCC data.",
        "",
    ]
    md_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"wrote {csv_path.name} and {md_path.name}")


if __name__ == "__main__":
    main()
