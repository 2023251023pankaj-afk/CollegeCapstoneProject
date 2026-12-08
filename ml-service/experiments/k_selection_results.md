# K-selection results

- students evaluated: **74** (seed 42)
- dataset: 99 colleges / 485 programmes
- K maximising F1@K: **3** (F1 = 0.596)
- median relevance-set size: **2** programmes per student
- shipped default: `DEFAULT_K = 10`

| K | students | precision@K | recall@K | F1@K | mean match score | intra-list diversity | unique-college ratio |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3 | 74 | 0.518 | 0.701 | 0.596 | 65.48 | 0.436 | 0.883 |
| 5 | 56 | 0.364 | 0.751 | 0.491 | 66.59 | 0.434 | 0.868 |
| 7 | 47 | 0.319 | 0.805 | 0.457 | 65.62 | 0.456 | 0.866 |
| 10 | 35 | 0.283 | 0.837 | 0.423 | 64.54 | 0.470 | 0.869 |
| 15 | 24 | 0.253 | 0.912 | 0.396 | 61.37 | 0.511 | 0.853 |
| 20 | 16 | 0.222 | 0.924 | 0.358 | 60.13 | 0.495 | 0.834 |
| 25 | 12 | 0.193 | 0.913 | 0.319 | 60.86 | 0.495 | 0.870 |

Precision@K is bounded above by |relevant|/K, so with a median relevance set of
2 programmes the F1 peak sits at a small K by construction. The shipped
default of 10 deliberately trades some precision for recall and a scrollable
list; re-tune it once real counselling data is loaded.

Relevance is a rule-based counsellor shortlist (Safe/Match status, inside the
stated budget and distance limit, top quartile of the eligible pool on a
placements/reputation/environment quality blend) - deliberately independent of
the KNN ranking so the evaluation is not circular.

**Caveat:** the seed dataset is synthetic placeholder data, so these figures
demonstrate the method and the precision/diversity trade-off, not real-world
accuracy. Re-run after importing official JoSAA/CSAB/MCC data.
