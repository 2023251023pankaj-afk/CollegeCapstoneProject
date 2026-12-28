# Viva notes

Questions an examiner is likely to ask, and answers you can actually defend.
Read `docs/KNN_DESIGN.md` first - this is the short form.

---

**"Explain your algorithm in one minute."**

Two stages. First a hard filter: a course only survives if the student's rank
clears last year's closing rank for their own category and quota (or their marks
or CUET score clear the cutoff, where a course admits on those), their class 12
marks meet the requirement, and the course, type, hostel and distance match what
they asked for. Then ranking: each surviving course becomes a six-number vector -
admission safety, distance, fees, placements, campus environment, reputation -
where 1.0 is best. The student's six priority sliders become weights. We scale
both the candidate matrix and the "ideal college" point by the square root of
those weights and run scikit-learn's `NearestNeighbors`, so the Euclidean
distance it computes is exactly the weighted distance to the ideal. The match
percentage is `100 × (1 − distance)`.

---

**"Why KNN? Why not collaborative filtering, or a neural network?"**

Collaborative filtering needs interaction history, and a student chooses a
college once in their life - it is the cold-start problem in its purest form.
A neural ranker needs labelled outcomes we do not have; with 485 courses and no
admission-outcome dataset, it would memorise noise. The features that decide
this problem are all known and measurable, so a content-based nearest-neighbour
match uses the data that actually exists, trains in milliseconds when cutoffs
update each year, and can explain every result - which matters when a student is
making a five-year decision.

---

**"Where exactly is KNN in your code? Show me."**

`ml-service/app/recommender.py`, in `recommend()`:
`NearestNeighbors(n_neighbors=n, metric='euclidean').fit(Xw)` then
`knn.kneighbors(ideal)`. It is used a second time in `similar()` - a separate
index over student-independent features that answers "what else is like this
college?"

---

**"Your weights are just multiplied in. How is that K-Nearest Neighbors and not
a weighted average?"**

Because the query is a point in the same space, not a formula. We scale every
feature column by `√wᵢ`, which turns plain Euclidean distance into weighted
Euclidean distance:
`√(Σ(√wᵢxᵢ − √wᵢ·1)²) = √(Σwᵢ(1 − xᵢ)²)`.
The neighbours of the ideal point in that scaled space are the recommendations.
A weighted sum would treat a college that is perfect on five factors and useless
on the sixth the same as one that is mediocre on all six; squared distance
penalises that single bad factor much harder, which is the behaviour we want.

---

**"How did you choose K?"**

`experiments/k_selection.py` sweeps K over 400 synthetic students (186 of them
have enough eligible courses to be scored), scoring against a rule-based counsellor shortlist that is independent of the model.
Precision falls with K, recall and diversity rise; F1 peaks at K = 3, but we
ship 10. The reason is worth stating: precision@K cannot exceed `|relevant|/K`,
and the median relevance set is 3 courses, so F1 is structurally biased towards
small K on this dataset. K = 10 holds 69% recall, fills a phone screen properly,
and leaves room for the diversity cap.

*Being able to say why you did not follow the metric is the strongest answer
here.*

---

**"How do you know it works?"**

Three ways. Unit tests on the maths and the rules - 384 across both services. Behavioural
tests that assert the model responds correctly to input: raising the distance
slider genuinely lowers the average distance of the results, raising the fee
slider lowers the average fee, raising placements raises the average package.
And the K-selection experiment, which measures precision, recall and diversity
against an independent relevance rule.

---

**"Your data is fake. Isn't the whole project fake then?"**

Partly, and the app says which part. The institutions, cities and coordinates
are real. So are the campus ratings of 61 of the 99 colleges and the fees of 188
courses, from a public student-review dataset, and the fees of 47 more courses,
from published 2025-26 figures. The cutoffs, seats, placements and rankings are
clearly labelled synthetic placeholders, because official closing ranks come
from JoSAA, CSAB and MCC, and inventing them and calling them real would be
dishonest. The system is built so the real data drops in without a code change:
`data/ingest_csv.py` imports official CSVs into the same schema, and
`data/josaa_import.py` replaces only the closing ranks. Every college carries
`dataSource: "synthetic-placeholder"`, and the app shows a "Placeholder data" or
"Partly real data" notice on each college while that is true.

---

**"Why three separate services? Isn't that over-engineering for a college
project?"**

Each one has a different job and a different language that suits it. The
recommender needs scikit-learn; reimplementing weighted KNN in JavaScript would
be worse code. The split also means the engine has no database connection and no
user data, so its tests run in about a second with no fixtures, and personal data
stays in exactly one service. The cost is one extra process, and `/api/health`
reports whether it is up.

---

**"You store caste. Why, and is that safe?"**

Seat allocation in India genuinely depends on category - the same course closes
at different ranks for different categories, so ignoring it would give every
reserved-category student wrong answers. It is used for exactly one thing:
choosing which closing-rank list to compare against. It is never returned by a
public endpoint, only the student's own JWT can read it back, the field is
optional, and the app explains on screen what it is used for.

---

**"What happens if a student has no rank yet?"**

They see every course that admits on class 12 marks or directly - commerce,
science, arts, BCA, some private engineering. Courses that admit only on a JEE,
NEET or state CET rank are left out, because showing an IIT to someone with no
rank would promise a seat we cannot judge. A note says what was left out and
which rank would bring it back. That is a real user - a commerce student, or one
still waiting for a result.

---

**"What if the recommendation service is down?"**

The API returns a clean 503 with a message rather than hanging - every call is
wrapped in an AbortController timeout. The app falls back to the last results it
cached in AsyncStorage and shows a "showing saved results" banner.

---

**"What would you do next?"**

In order: import real JoSAA/CSAB/MCC data and re-run the K sweep, because every
number in the evaluation changes; collect real student reviews so the
environment ratings mean something; add a counselling choice-list simulator
(order these 20 choices for JoSAA); and once there is a season of real admission
outcomes, compare the KNN ranking against a learned ranker on data that actually
exists.

---

## Live demo script (about four minutes)

Before you start: run `npm install` in `mobile/`, and `npm run seed` in `server/`
if the dataset has changed since the last run.

1. **Show the health endpoint** - `GET /api/health`. API, database and
   recommender all green. Establishes that three services are really running.
2. **Sign up and complete onboarding** - class 12 marks 88, JEE Main rank 25000,
   OBC, Uttar Pradesh, Greater Noida, CSE and IT, budget 2.5L. Four screens, each saving on its own.
3. **The results screen** - point out the big 34 on the green panel and the seat
   map under it: one seat for each of the 485 courses checked, with the 34 you can
   enter lit up. Then the match percentages and the Safe/Match/Reach badges.
4. **The money shot: move a slider.** Open Priorities. Tap the last dot on *Close
   to home* and the first dot on the other five (the dots are tapped, not dragged),
   then *Save changes*. The nearest colleges inside the budget now come first:
   Sharda, Galgotias, Jamia Millia Islamia. Bennett and Amity are just as close,
   but they cost more than 2.5L, so they sit further down marked "Above your
   budget" (Stage 3, the re-ranking rules). If the student is female, NIT Delhi
   moves above Jamia Millia: colleges with extra seats for women get a 2% bonus,
   and the card says so. Then do the same for *Placements*, and
   MNNIT Allahabad and MNIT Jaipur take the top. This proves the model is live, not
   a sorted table.
5. **Open a college** - the six factor bars, the reasons, the trade-off line, the
   cutoff history for the student's own category, similar colleges from the
   second KNN index.
6. **Compare two** - the side-by-side table with the better value highlighted per
   row.
7. **Run the tests** - `npm test` and `python3 -m unittest discover -s tests -t .`
   in two terminals. 384 passing tests is a better answer than any slide.

If the network is unreliable on demo day, do step 4 first - it is the one that
shows the algorithm working.
