# K-selection results

- students evaluated: **186** of 400 generated (seed 42); the rest had fewer than 3 eligible programmes, or none a counsellor would shortlist
- dataset: 99 colleges / 485 programmes
- K maximising F1@K: **3** (F1 = 0.502)
- median relevance-set size: **3** programmes per student
- shipped default: `DEFAULT_K = 10`

| K | students | precision@K | recall@K | F1@K | mean match score | intra-list diversity | unique-college ratio |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3 | 186 | 0.498 | 0.506 | 0.502 | 66.62 | 0.364 | 0.781 |
| 5 | 158 | 0.410 | 0.589 | 0.483 | 66.31 | 0.386 | 0.739 |
| 7 | 145 | 0.366 | 0.684 | 0.477 | 65.19 | 0.414 | 0.726 |
| 10 | 112 | 0.323 | 0.688 | 0.440 | 65.22 | 0.431 | 0.696 |
| 15 | 90 | 0.278 | 0.745 | 0.405 | 62.99 | 0.461 | 0.663 |
| 20 | 72 | 0.260 | 0.794 | 0.392 | 62.09 | 0.474 | 0.642 |
| 25 | 56 | 0.250 | 0.811 | 0.382 | 62.42 | 0.470 | 0.583 |

Precision@K is bounded above by |relevant|/K, so with a median relevance set of
3 programmes the F1 peak sits at a small K by construction. The shipped
default of 10 deliberately trades some precision for recall and a scrollable
list; re-tune it once real counselling data is loaded.

Relevance is a rule-based counsellor shortlist (Safe/Match status, inside the
stated budget and distance limit, top quartile of the eligible pool on a
placements/reputation/environment quality blend) - deliberately independent of
the KNN ranking so the evaluation is not circular.

**Caveat:** the seed dataset is synthetic placeholder data, so these figures
demonstrate the method and the precision/diversity trade-off, not real-world
accuracy. Re-run after importing official JoSAA/CSAB/MCC data.
