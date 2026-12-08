# FindYourCollege

**AI-Powered College Recommendation Engine** — B.Tech final year project,
Department of Computer Science & Engineering, Sharda School of Engineering and
Technology, Sharda University.

A mobile application that recommends colleges **and courses** to Indian
students after class 12. It first removes every course the student cannot get
into, then ranks the rest with a *weighted nearest-neighbor ranking*
(distance to the student's ideal course, with the student's own priorities as
weights), and explains every result.

Research paper: *Personalized Multi-Criteria College Recommendation Using
Weighted Nearest-Neighbor Ranking*.

**Team:** Pankaj Kumar (development), Rishika (UI/UX), Pratyush Thakur (research).
**Guide:** Dr. Javed Ahmad. **Co-guide:** Mr. Durgesh Kumar.

One codebase runs on Android and iOS. A student enters their marks, exam rank,
category and preferences; the app filters to courses they are actually eligible
for, then ranks those by weighted distance from their idea of a perfect college,
and explains every result.

---

## What makes a recommendation

**Stage 1 - eligibility (hard rules).** A course only survives if the student
can genuinely take it: their rank clears last year's closing rank *for their own
category and quota* (with a 10% margin so near-misses still show as "reach"),
their class 12 marks meet the requirement (75% / 65% for JoSAA institutes, 50% /
40% in PCB for NEET), and the course, institute type, hostel need and distance
limit all match what they asked for.

**Stage 2 - weighted KNN ranking (soft preferences).** Every surviving course
becomes a six-dimensional vector where 1.0 is best:

| Factor | What it measures |
| --- | --- |
| `cutoff_safety` | how comfortably the rank clears the cutoff |
| `distance` | how far the campus is from home (Haversine on real coordinates) |
| `fees` | affordability against the stated budget, plus fee-to-placement value |
| `placement` | placement rate, median, average and highest package |
| `environment` | infrastructure, hostel, faculty ratio, safety, activities, student rating |
| `reputation` | NIRF rank, NAAC grade, how long the institute has existed |

The student's six priority sliders become a weight vector `w` normalised to sum
1. Both the candidate matrix and the "ideal college" (all ones) are scaled by
`sqrt(w)`, so the Euclidean distance scikit-learn's `NearestNeighbors` computes
in that space is exactly the weighted distance to the ideal:

```
d(c) = sqrt( Σ wᵢ · (1 − xᵢ)² )   ∈ [0, 1]
match score = 100 · (1 − d)
```

Because the weights sum to 1 and every `(1 − xᵢ)` is in `[0, 1]`, the score is a
real percentage rather than an arbitrary scale.

**Stage 3 - re-ranking (explicit business rules).** An over-budget penalty, a
preferred-state bonus, a bonus where women's supernumerary seats exist, and a
diversity cap so one institute cannot fill the whole list with its own branches.
These are deliberately kept *out* of the distance metric so the KNN step stays
interpretable.

A second, classical use of KNN powers "similar colleges": nearest neighbours in
a student-independent space of competitiveness, fees, placements, environment
and reputation.

Full write-up, including why KNN rather than collaborative filtering, is in
[`docs/KNN_DESIGN.md`](docs/KNN_DESIGN.md).

---

## Architecture

```
  ┌──────────────────────┐
  │  React Native (Expo) │   Android + iOS, one codebase
  └──────────┬───────────┘
             │  REST + JWT
  ┌──────────▼───────────┐        ┌──────────────┐
  │  Node.js + Express   │◄──────►│   MongoDB    │  users, profiles,
  │  accounts, catalogue │        │              │  colleges, bookmarks
  │  shortlists, proxy   │        └──────────────┘
  └──────────┬───────────┘
             │  JSON
  ┌──────────▼───────────────────────────┐
  │  Python + Flask + scikit-learn       │  eligibility filter,
  │  the recommendation engine           │  weighted KNN, explanations
  └──────────────────────────────────────┘
```

The ML service holds no user data and no database connection, so it can be
tested, profiled and redeployed on its own. The API owns everything personal.

| Layer | Technology | Why |
| --- | --- | --- |
| Mobile | React Native + Expo, React Navigation, Zustand | one codebase for both platforms |
| API | Node.js, Express, Mongoose, JWT, bcrypt | matches the approved project stack |
| Recommender | Python, Flask, scikit-learn, NumPy | the strongest KNN tooling, kept separate |
| Database | MongoDB | flexible enough for cutoff data that changes shape by quota |
| Testing | Node's built-in runner, Python `unittest`, Postman | no heavyweight test tooling to install |

---

## Getting it running

You need Python 3.9+, Node 18+, and MongoDB (local `mongod`, or a free MongoDB
Atlas cluster).

**1. Build the dataset**

```bash
cd data
python3 generate_dataset.py
```

**2. Start the recommendation service**

```bash
cd ml-service
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python3 -m app.main                       # http://localhost:8000
```

**3. Start the API**

```bash
cd server
npm install
cp .env.example .env                      # set MONGODB_URI and JWT_SECRET
npm run seed                              # load the dataset into MongoDB
npm run dev                               # http://localhost:4000
```

Check `http://localhost:4000/api/health` - it reports the database and the ML
service, so it is the fastest way to find what is not up.

**4. Start the app**

```bash
cd mobile
npm install
npx expo install --fix
npx expo start
```

Press `a` for Android or `i` for iOS. On a physical phone, open **Server
settings** on the sign-in screen and enter your computer's LAN address.

Each part has its own README with more detail: [`ml-service/`](ml-service/README.md),
[`server/`](server/README.md), [`mobile/`](mobile/README.md).

---

## Tests

```bash
cd ml-service && python3 -m unittest discover -s tests -t .    # 175 tests
cd server     && npm test                                      # 126 tests
```

The ML suite covers the feature maths, the eligibility rules, ranking behaviour
(does raising the distance slider actually bring colleges closer to home?) and
every HTTP endpoint. The server suite covers distance, validation, the
camelCase/snake_case mapping between the two services, the comparison builder,
the dataset transform, and a static check that every route still points at a
controller function that exists.

Tune K with:

```bash
cd ml-service && python3 experiments/k_selection.py --students 400
```

---

## About the data

**Institution names, cities, states and approximate coordinates are real public
information. Every number - closing ranks, fees, placement figures, environment
ratings, NIRF ranks - is a synthetic placeholder** generated by
`data/generate_dataset.py` so the system can be built and demonstrated. They are
plausible in shape and ordering, and they are not official admission data.

The app says so on screen, the API returns `dataSource: "synthetic-placeholder"`
on every record, and `/meta` carries the disclaimer.

Before treating any output as advice, import real data:

```bash
cd data
python3 ingest_csv.py --template                     # blank CSVs with the schema
python3 ingest_csv.py --colleges colleges.csv \
                      --programs programs.csv \
                      --out colleges.json \
                      --source "JoSAA 2025 archive"
```

Then point `COLLEGES_DATA_PATH` (ML service) and `DATASET_PATH` (API) at
`data/colleges.json` and re-run `npm run seed`. Nothing else changes.

Official sources: **JoSAA / CSAB** for JEE Main and Advanced seat allocation,
**MCC** for NEET UG counselling, the relevant **state CET authority** for state
quota, **NIRF** for rankings, **NAAC / AICTE / UGC / NMC** for accreditation,
and each institute's own site for fees and placement reports.

---

## Repository layout

```
data/          dataset generator, CSV importer, the JSON the services read
ml-service/    Python recommendation engine (Flask + scikit-learn) and its tests
server/        Express + MongoDB REST API and its tests
mobile/        React Native (Expo) app
postman/       collection covering every endpoint
docs/          architecture, KNN design, K-selection results, viva notes
```

---

## Privacy note

Category (and PwD status) are stored because seat allocation genuinely depends
on them. They are used only to choose which closing-rank list a course is judged
against - the same lookup a student would do by hand on the counselling site.
They are never returned by a public endpoint, and only the student's own token
can read them back.

## Team

Pankaj Kumar, Rishika, Pratyush Thakur - B.Tech CSE, Sharda University.
Guide: Dr. Javed Ahmad. Co-guide: Durgesh Kumar.


## Data note

Institution names, cities and locations are real. Closing ranks, cutoffs and
placement figures are generated placeholders. Campus ratings for 61 colleges
come from a public Kaggle student-review dataset, and fees for 47 programmes at
12 colleges are checked against published 2025-26 figures
(`data/official_fees.json`, with a source link for each). The Kaggle CSV itself
is not in this repository; download it into `data/external/` to regenerate the
dataset (`python3 data/generate_dataset.py`). The shipped
`data/colleges.sample.json` already includes its values.
