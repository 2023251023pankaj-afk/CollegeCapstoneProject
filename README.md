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
limit all match what they asked for. Courses that admit on class 12 marks or a
CUET score are judged on those instead of a rank.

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
| Mobile | React Native + Expo, React Navigation, a small built-in store | one codebase for both platforms |
| API | Node.js, Express, Mongoose, JWT, bcrypt | matches the approved project stack |
| Recommender | Python, Flask, scikit-learn, NumPy | the strongest KNN tooling, kept separate |
| Database | MongoDB | flexible enough for cutoff data that changes shape by quota |
| Testing | Node's built-in runner, Python `unittest`, Postman | no heavyweight test tooling to install |

---

## Running it on another device

Everything needed to run the app is in this repository. A few things are
deliberately **not** committed; each one is rebuilt or recreated on the new
machine:

| Not in the repo | Why | What to do |
| --- | --- | --- |
| `node_modules/` | large, machine-specific | `npm install` in `server/` and `mobile/` |
| `ml-service/.venv/`, `__pycache__/` | machine-specific | `pip install -r requirements.txt` (below) |
| `server/.env` | holds secrets | copy `server/.env.example` to `server/.env` and fill it in |
| `data/external/cleaned_college_data.csv` | third-party Kaggle data | not needed to run; only to regenerate the dataset |
| `*.log` | runtime output | created automatically |

The dataset both services read, `data/colleges.sample.json`, **is** in the
repo, so there is no data step. Do not run `data/generate_dataset.py` unless
you have downloaded the Kaggle CSV into `data/external/`: without it the
script rebuilds the file without the student-review ratings.

### 1. Install the prerequisites

- **Git**
- **Python 3.9+** (`python3 --version`)
- **Node.js 18+** (`node --version`)
- **MongoDB**: either a local install (`mongod`), or a free
  [MongoDB Atlas](https://www.mongodb.com/atlas) cluster
- **Expo Go** on your phone (Android or iOS), or an Android emulator / iOS
  simulator. The app uses Expo SDK 54, so install the current Expo Go.

### 2. Get the code

```bash
git clone https://github.com/2023251023pankaj-afk/CollegeCapstoneProject.git
cd CollegeCapstoneProject
```

### 3. Start the recommendation service (terminal 1)

macOS / Linux:

```bash
cd ml-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 -m app.main                       # http://localhost:8000
```

Windows (PowerShell):

```powershell
cd ml-service
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
py -m app.main                            # http://localhost:8000
```

On macOS / Linux, once the virtual environment exists, `./start-ml.sh` from the
repository root starts the service in the background instead
(`./start-ml.sh status`, `./start-ml.sh stop`). `stop` only stops a service the
script started itself.

### 4. Configure and start the API (terminal 2)

```bash
cd server
npm install
cp .env.example .env                      # Windows: copy .env.example .env
```

Edit `server/.env`:

- `MONGODB_URI`: leave the default for a local MongoDB, or paste your Atlas
  connection string (`mongodb+srv://<user>:<password>@<cluster>/findyourcollege`)
- `JWT_SECRET`: any long random string, e.g. the output of `openssl rand -hex 32`

Then load the data and start the server:

```bash
npm run seed                              # first time only: loads the colleges into MongoDB
npm run dev                               # http://localhost:4000
```

Open `http://localhost:4000/api/health` in a browser. It reports the database
and the recommendation service, so it is the quickest way to see what is not up.

### 5. Start the mobile app (terminal 3)

```bash
cd mobile
npm install                               # again after every pull that changes package.json
npx expo start
```

- **Android emulator**: press `a`
- **iOS simulator** (macOS only): press `i`
- **Real phone**: scan the QR code with Expo Go. The phone and the computer
  must be on the **same Wi-Fi network**. On the sign-in screen, open
  **Server settings** and enter `http://<your-computer's-IP>:4000/api`, because
  `localhost` on a phone means the phone itself.
  Find the IP with `ipconfig getifaddr en0` (macOS), `hostname -I` (Linux) or
  `ipconfig` (Windows).

The campus map and the counselling reminders work in Expo Go with no extra
setup. An installed Android build needs two more things, described in
[`mobile/README.md`](mobile/README.md#build-an-installable-app).

### Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| "Cannot reach the recommendation service" | terminal 1 is not running, or the virtual environment is not activated |
| `/api/health` shows the database as down | `mongod` is not running, or `MONGODB_URI` in `server/.env` is wrong (Atlas: allow your IP under Network Access) |
| The app on a phone cannot sign in or load anything | Server settings still says `localhost`, the phone is on a different network, or a firewall is blocking port 4000 |
| No colleges appear | `npm run seed` was not run against this database |
| The app does not start, "Unable to resolve module" | `npm install` has not been run in `mobile/` since the last pull |
| Changes to the dataset do not show in the app | restart the recommendation service and run `npm run seed` again; each keeps its own copy |

Each part has its own README with more detail: [`ml-service/`](ml-service/README.md),
[`server/`](server/README.md), [`mobile/`](mobile/README.md).

---

## Tests

```bash
cd ml-service && python3 -m unittest discover -s tests -t .    # 220 tests
cd server     && npm test                                      # 164 tests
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

The dataset holds 99 colleges and 485 courses.

| What | Where it comes from |
| --- | --- |
| Institution names, cities, states, approximate coordinates | real, public information |
| Campus ratings for 61 colleges | real student reviews (a public Kaggle dataset), except the safety rating |
| Fees for 188 courses | the same student-review dataset |
| Fees for 47 courses at 12 colleges | published 2025-26 figures, with a source link for each in `data/official_fees.json` |
| **Closing ranks, cutoffs, seats, placement figures, NIRF ranks, all other fees and ratings** | **synthetic placeholders** generated by `data/generate_dataset.py` |
| Counselling dates | illustrative placeholders |

The placeholders are plausible in shape and ordering, and they are not official
admission data. The app says so on screen, the API returns
`dataSource: "synthetic-placeholder"` on every college, and `/meta` carries the
disclaimer. Colleges with some real figures also list them in `realFields`.

The Kaggle CSV itself is not in this repository; download it into
`data/external/` to regenerate the dataset. The shipped
`data/colleges.sample.json` already includes its values. Details are in
[`data/README.md`](data/README.md).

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
`data/colleges.json`, restart the ML service and re-run `npm run seed`. Nothing
else changes.

To replace only the closing ranks and keep everything else, use
`data/josaa_import.py` on a CSV of JoSAA / CSAB ranks. It takes the OPEN list
only: JoSAA publishes the reserved lists as category ranks, and the app asks for
the common rank, so the two cannot be compared.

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
docs/          architecture, KNN design, viva notes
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
