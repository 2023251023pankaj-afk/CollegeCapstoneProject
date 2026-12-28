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
   institutes, 50% in PCB (40% for OBC/SC/ST/PwD) for NEET.
6. **Admission** - judged the way that course actually admits:
   - *on an exam rank*: the student's rank in that exam against last year's
     closing rank *for their category and their quota*, with a 10% margin so
     near-misses appear as "reach" rather than silently disappearing. A state
     CET rank counts only in the student's own state, because each state runs
     its own exam; elsewhere the JEE Main rank is used.
   - *on a CUET score*: against last year's lowest score for their category.
   - *on class 12 marks*: against the merit cutoff, or only the minimum mark
     where admission is direct.
   - *either route*: some private institutes take both; the better one is shown.

The budget is not in this list on purpose. A course over budget is ranked lower
and labelled (stage 3), because fees can be covered by a loan or a scholarship
and a rank cannot.

Quota is resolved from domicile: all-India institutes have one list; NITs and
state institutes split home-state and other-state, which is why the same rank
can clear a college for one student and not another.

Every rejection is counted and returned in `meta.filtered_out`, so the app can
tell a student *why* their list is short instead of showing an empty screen.

A student with no rank is not shown courses that admit only on a rank: offering
an IIT seat to someone who never sat the exam is worse than offering nothing.
They still see every course that admits on class 12 marks or directly, and a
note says what was left out and which rank or score would bring it back. That is
a real use case - a commerce student, or one still waiting for a result.

### Stage 2: weighted KNN ranking

Each surviving course becomes a six-feature vector, oriented so **1.0 is always
best for this student**:

| Feature | Definition | Scale |
| --- | --- | --- |
| `cutoff_safety` | `(closing − rank) / closing`, clipped to `[−0.1, 1]`, shifted into `[0, 1]`; for marks and scores, how far above the cutoff they are | absolute |
| `distance` | `1 − km / limit` (or a 2000 km reference) | absolute |
| `fees` | `0.7 · affordability + 0.3 · value`, where affordability is 1.0 free, 0.5 at budget, 0 at twice budget; the yearly cost includes the hostel when one is needed | mixed |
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

`n` is the number of surviving courses, so every one of them is scored and
ranked; K is applied after stage 3, when the list is cut to length. Asking KNN
for only K neighbours would let a course that stage 3 lifts be lost before it
was ever considered.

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
  the student cares about *and* this college is good at. A factor set to zero is
  never given as a reason.
- **Trade-off**: the largest contributor to the distance, `argmax wᵢ·(1−xᵢ)²`,
  among the factors that are neither strengths nor already described, reported
  when it accounts for at least 25% of `d²`. The same 0.55 line separates the two
  lists, so a card cannot praise a factor and complain about it as well.

That is where "Only 176 km from home" and "Placement record is modest" come
from. Nothing is hand-written per college.

### Similar colleges

`similar()` is a second nearest-neighbour index, over five features that do not
depend on the student: competitiveness, fees, placements, environment and
reputation. Most of those describe the college rather than the course, so a
plain query would return the other courses of the same college. It therefore
returns one course per *other* college in the same stream, and prefers the same
course where that college teaches it.

## Choosing K

`experiments/k_selection.py` generates synthetic students, builds a **rule-based
relevance set** for each (Safe or Match status, inside budget and distance, top
quartile of the eligible pool on a placements/reputation/environment blend), and
sweeps K. The relevance rules are deliberately independent of the KNN geometry -
the model is never asked to agree with itself.

Results on the seed dataset (400 students generated with seed 42, 186 evaluated;
the rest had fewer than 3 eligible courses or none a counsellor would
shortlist). A student counts at a given K only if they have at least K eligible
courses, so the group shrinks down the table:

| K | students | precision@K | recall@K | F1@K | mean match score | intra-list diversity | unique colleges |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 3 | 186 | 0.498 | 0.506 | 0.502 | 66.6 | 0.364 | 0.781 |
| 5 | 158 | 0.410 | 0.589 | 0.483 | 66.3 | 0.386 | 0.739 |
| 7 | 145 | 0.366 | 0.684 | 0.477 | 65.2 | 0.414 | 0.726 |
| **10** | **112** | **0.323** | **0.688** | **0.440** | **65.2** | **0.431** | **0.696** |
| 15 | 90 | 0.278 | 0.745 | 0.405 | 63.0 | 0.461 | 0.663 |
| 20 | 72 | 0.260 | 0.794 | 0.392 | 62.1 | 0.474 | 0.642 |
| 25 | 56 | 0.250 | 0.811 | 0.382 | 62.4 | 0.470 | 0.583 |

The shape is the classic trade-off: precision falls as K grows, recall and
diversity rise.

**F1 peaks at K = 3, and the shipped default is 10.** That is a deliberate
disagreement, and the reason matters: precision@K is bounded above by
`|relevant| / K`, and the median relevance set here is only 3 courses. With a
relevance set that small, F1 *must* peak at a small K regardless of how good the
ranking is - it is measuring the size of the ground truth, not the quality of
the model. Shipping K = 3 would mean showing a student three colleges and
calling it a recommendation.

K = 10 keeps 69% recall against the counsellor shortlist, fits a scrollable
phone list, and leaves room for the diversity cap to show more than one campus.
Re-run the sweep after importing real counselling data and re-tune.

## Honest limitations

- **The cutoffs are synthetic.** Institution names and places are real, and so
  are the campus ratings of 61 colleges and the fees of 235 courses. Closing
  ranks, placement figures and rankings are generated, so every figure in the
  table above demonstrates the method, not real-world accuracy.
- **Reserved-category ranks need another question.** JoSAA publishes the
  reserved lists as category ranks, while the app asks for the common rank. The
  importer therefore takes only the OPEN list, which is strict for those students.
- **Cutoffs predict the past.** Last year's closing rank is the best available
  proxy, but it is not a promise about this year's counselling.
- **The evaluation has no human ground truth.** A rule-based counsellor proxy is
  better than the model grading itself, but the honest next step is asking real
  counsellors or students to rate the output.
- **Sub-weights are chosen, not learned.** The safety and hostel adjustments are
  reasoned policy, and reasonable people could set them differently.
- **The campus ratings are opinions.** For 61 colleges they come from student
  reviews collected by the author of a public dataset, not from an official
  survey; for the other 38 they are generated.
