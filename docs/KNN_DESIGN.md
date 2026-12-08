# The recommendation engine

Everything here maps to code in `ml-service/app/` - `features.py` for the
maths, `recommender.py` for the pipeline, `experiments/k_selection.py` for the
evaluation.

## Why K-Nearest Neighbors for this problem

The obvious alternative is collaborative filtering ("students like you also
chose..."), and it is the wrong tool here for three reasons.

**There is no interaction history to learn from.** A student picks a college
once, in their life, and then leaves the system. Collaborative filtering needs
many users interacting with many items repeatedly; college admission is the
textbook cold-start problem where almost every user and every decision is new.

**The features are the point, and they are known.** Unlike films or music, the
things that decide a college choice are all explicitly measurable - cutoff rank,
fees, distance, placement record, campus ratings, accreditation. There is no
hidden taste vector to discover. Content-based nearest-neighbour matching uses
the data that actually exists.

**It has to be explainable.** A student is making a five-year, several-lakh
decision, and a project like this has to be defended in a viva. KNN in an
interpretable feature space lets the app say *"this ranked third because it is
176 km away and inside your budget, but its placement record is the weakest of
your top five"*. A matrix-factorisation model cannot say that.

The cost of KNN - it does not learn - is not a real cost here, because there is
nothing to learn from yet. What it does need is good features and honest
weighting, which is where the design effort went.

## The pipeline

### Stage 1: eligibility filter (hard constraints)

Nothing a student cannot actually take should ever be ranked. In order:

1. **Stream, institute type, course, degree** - whatever they explicitly asked for.
2. **Women-only institutions** - hidden from students who did not select female.
3. **Hostel** - dropped if a hostel is required and the institute has none.
4. **Distance** - dropped beyond the stated limit.
5. **Class 12 marks** - the real rule: 75% (65% for SC/ST/PwD) for JoSAA
   institutes, 50% in PCB (40% reserved) for NEET.
6. **Rank vs closing rank** - the student's rank in the exam that course admits
   through, compared against last year's closing rank *for their category and
   their quota*, with a 10% margin so near-misses appear as "reach" rather than
   silently disappearing.

Quota is resolved from domicile: all-India institutes have one list; NITs and
state institutes split home-state and other-state, which is why the same rank
can clear a college for one student and not another.

Every rejection is counted and returned in `meta.filtered_out`, so the app can
tell a student *why* their list is short instead of showing an empty screen.

If the student has no rank at all, the cutoff stage is skipped entirely and the
results are preference-only, with a note saying so. That is a real use case - a
class 11 student exploring before any exam.

### Stage 2: weighted KNN ranking

Each surviving course becomes a six-feature vector, oriented so **1.0 is always
best for this student**:

| Feature | Definition | Scale |
| --- | --- | --- |
| `cutoff_safety` | `(closing − rank) / closing`, clipped to `[−0.1, 1]`, shifted into `[0, 1]` | absolute |
| `distance` | `1 − km / limit` (or a 2000 km reference) | absolute |
| `fees` | `0.7 · affordability + 0.3 · value`, where affordability is 1.0 free, 0.5 at budget, 0 at twice budget | mixed |
| `placement` | `0.35·placed% + 0.35·median + 0.20·average + 0.10·highest`, each against a reference ceiling | absolute |
| `environment` | weighted mean of six 1-5 sub-ratings ÷ 5 | absolute |
| `reputation` | `0.55·NIRF + 0.35·NAAC + 0.10·age` | absolute |

Then, with sliders `w` normalised to sum 1:

```python
Xw    = X * np.sqrt(w)                 # scale each column by sqrt(weight)
ideal = np.ones(6) * np.sqrt(w)        # the perfect college, same space
knn   = NearestNeighbors(n_neighbors=n, metric='euclidean').fit(Xw)
distances, indices = knn.kneighbors([ideal])
match_score = 100 * (1 - distance)
```

Scaling by `sqrt(w)` before a plain Euclidean distance is what makes
scikit-learn compute a *weighted* distance:

```
d = sqrt( Σ (√wᵢ·xᵢ − √wᵢ·1)² ) = sqrt( Σ wᵢ·(1 − xᵢ)² )
```

Since `Σwᵢ = 1` and each `(1 − xᵢ) ∈ [0,1]`, `d ∈ [0,1]`, so `100·(1−d)` is a
genuine percentage. That is why the app can print "73% match" and mean it.

**Why absolute scales, not min-max over the candidate set.** Most features are
scored against fixed reference points rather than rescaled to whatever happens
to be in one query. It costs a little contrast, and it buys two things: a 73%
match means the same thing for every student, and adding one college to the
database cannot silently change everybody else's scores. Only the
fee-to-placement value ratio is min-max scaled, because "good value" is only
meaningful relative to the alternatives.

**Personalised sub-weights.** Inside `environment`, safety is weighted 0.28
instead of 0.15 for female students, and hostel quality 0.26 instead of 0.18
when a hostel is needed. These are policy choices, not learned - they live in
one function (`features.environment_weights`) so they are easy to inspect,
defend or change.

### Stage 3: post-ranking adjustments

Applied *after* the distance calculation, deliberately outside the metric:

| Rule | Effect |
| --- | --- |
| Fee above the stated budget | score × 0.85, flagged `above_budget` |
| In a preferred state | score × 1.03 |
| Women's supernumerary seats, female student | score × 1.02 |
| Diversity cap | at most 2 courses per institute (best-effort - it backfills rather than returning a short list) |

Keeping these here means the KNN step stays a clean similarity computation, and
every adjustment is a line you can point at. This is the standard candidate
generation → ranking → re-ranking shape of a production recommender.

### Explanations

For each result, with feature row `x` and weights `w`:

- **Strengths**: the factors with the highest `wᵢ · xᵢ` and `xᵢ ≥ 0.55` - things
  the student cares about *and* this college is good at.
- **Trade-off**: the largest single contributor to the distance,
  `argmax wᵢ·(1−xᵢ)²`, reported when it accounts for over 25% of `d²`.

That is where "Only 176 km from home" and "Placement record is modest" come
from. Nothing is hand-written per college.

## Choosing K

`experiments/k_selection.py` generates synthetic students, builds a **rule-based
relevance set** for each (Safe or Match status, inside budget and distance, top
quartile of the eligible pool on a placements/reputation/environment blend), and
sweeps K. The relevance rules are deliberately independent of the KNN geometry -
the model is never asked to agree with itself.

Results on the seed dataset (208 students evaluated, seed 42):

| K | precision@K | recall@K | F1@K | mean match score | intra-list diversity | unique colleges |
| --- | --- | --- | --- | --- | --- | --- |
| 3 | 0.564 | 0.522 | 0.542 | 67.7 | 0.374 | 0.814 |
| 5 | 0.467 | 0.615 | 0.530 | 67.0 | 0.401 | 0.754 |
| 7 | 0.414 | 0.678 | 0.514 | 65.7 | 0.426 | 0.732 |
| **10** | **0.371** | **0.722** | **0.490** | **64.9** | **0.440** | **0.697** |
| 15 | 0.341 | 0.765 | 0.472 | 63.7 | 0.454 | 0.672 |
| 20 | 0.308 | 0.767 | 0.439 | 62.9 | 0.457 | 0.659 |
| 25 | 0.294 | 0.810 | 0.432 | 62.1 | 0.470 | 0.626 |

The shape is the classic trade-off: precision falls as K grows, recall and
diversity rise.

**F1 peaks at K = 3, and the shipped default is 10.** That is a deliberate
disagreement, and the reason matters: precision@K is bounded above by
`|relevant| / K`, and the median relevance set here is only 3 courses. With a
relevance set that small, F1 *must* peak at a small K regardless of how good the
ranking is - it is measuring the size of the ground truth, not the quality of
the model. Shipping K = 3 would mean showing a student three colleges and
calling it a recommendation.

K = 10 keeps 72% recall against the counsellor shortlist, fits a scrollable
phone list, and leaves room for the diversity cap to show more than one campus.
Re-run the sweep after importing real counselling data and re-tune.

## Honest limitations

- **The seed data is synthetic.** Real institution names and places, invented
  numbers. Every figure in the table above demonstrates the method, not
  real-world accuracy.
- **Cutoffs predict the past.** Last year's closing rank is the best available
  proxy, but it is not a promise about this year's counselling.
- **The evaluation has no human ground truth.** A rule-based counsellor proxy is
  better than the model grading itself, but the honest next step is asking real
  counsellors or students to rate the output.
- **Sub-weights are chosen, not learned.** The safety and hostel adjustments are
  reasoned policy, and reasonable people could set them differently.
- **Environment ratings would need real review data** to mean anything in
  production; the schema is ready for it, the numbers are not.
