# FindYourCollege - Recommendation Microservice

The Python service that does the actual matching. The Node/Express API calls it;
it never talks to MongoDB and holds no user data, which keeps it easy to test
and easy to redeploy on its own.

## Run it

```bash
cd ml-service
python3 -m venv .venv && source .venv/bin/activate      # optional but recommended
pip install -r requirements.txt
python3 -m app.main                                      # http://localhost:8000
```

If the dataset is missing, generate it first:

```bash
python3 ../data/generate_dataset.py
```

## Test it

```bash
python3 -m unittest discover -s tests -t .      # no extra dependencies
pytest                                          # same suite, if pytest is installed
```

220 tests cover the feature maths, the eligibility rules, ranking behaviour and
every HTTP endpoint. They also cover the JoSAA importer in `../data`.

## Tune K

```bash
python3 experiments/k_selection.py --students 400
```

Sweeps K over synthetic students and writes `experiments/k_selection_results.md`
and `.csv`. See `docs/KNN_DESIGN.md` for how to read the output.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Service and dataset status |
| GET | `/meta` | Branches, states, types, categories, fee range - the filter vocabulary the app builds its UI from |
| POST | `/recommend` | Weighted-KNN recommendations for a student profile |
| GET | `/similar/<program_id>?k=6` | Nearest neighbours of a programme in student-independent feature space |
| GET | `/programs/<program_id>` | Full programme record including cutoff history |

### POST /recommend

```json
{
  "profile": {
    "marks_10": 88, "marks_12": 91,
    "exams": { "JEE_MAIN": { "rank": 25000 } },
    "category": "OBC", "pwd": false, "gender": "F",
    "domicile_state": "Uttar Pradesh",
    "home_lat": 28.4744, "home_lon": 77.4820
  },
  "preferences": {
    "branches": ["CSE", "IT"],
    "streams": ["Engineering"],
    "max_annual_fee_inr": 250000,
    "max_distance_km": 1500,
    "hostel_required": true,
    "college_types": ["Government", "Private"],
    "preferred_states": ["Uttar Pradesh", "Delhi"]
  },
  "weights": {
    "cutoff_safety": 4, "distance": 4, "fees": 4,
    "placement": 5, "environment": 3, "reputation": 3
  },
  "k": 10,
  "include_reach": true,
  "max_per_college": 2
}
```

Every field is optional. A request with no exam rank still returns results: the
courses that admit on class 12 marks or directly. Courses that admit only on a
rank or a CUET score are left out, and `meta.notes` says so and names what would
bring them back. `meta.filtered_out` counts every course removed, by reason.

A `STATE_CET` rank counts only for colleges in `domicile_state`, because each
state runs its own exam. Elsewhere the JEE Main rank is used.

Each result carries `match_score` (0-100), `rank_status` (Safe / Match / Reach,
Open for direct admission, Unknown when there is nothing to judge it on),
the six-factor `factors` breakdown that produced the score, `why` (the reasons
it ranked well) and `tradeoff` (its biggest weakness).

## Layout

```
app/
  config.py        environment-driven settings and reference scales
  schemas.py       Pydantic request/response models, FEATURE_ORDER
  features.py      pure feature maths - haversine, scoring, eligibility helpers
  data_loader.py   loads the JSON dataset, flattens colleges into programmes
  recommender.py   the two-stage engine plus the similar-programmes index
  main.py          Flask HTTP layer
experiments/
  k_selection.py   precision/recall/diversity sweep over K
tests/             unittest suite (also runs under pytest)
```

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `COLLEGES_DATA_PATH` | `../data/colleges.sample.json` | Dataset to serve. Point at `data/colleges.json` after a CSV import. |
| `ML_HOST` / `ML_PORT` | `127.0.0.1` / `8000` | Bind address. The service has no login, so it listens on this machine only; set `ML_HOST=0.0.0.0` if the Node API runs on another one |
| `DEFAULT_K` | `10` | Default result count |
| `REACH_MARGIN` | `0.10` | How far past last year's closing rank still counts as a reach |
| `DISTANCE_REFERENCE_KM` | `2000` | Distance that scores 0 when the student sets no limit |
| `FEE_REFERENCE_INR` | `800000` | Fee that scores 0 when the student states no budget |

## A note on the data

The bundled dataset uses real institution names and locations, real campus
ratings for 61 colleges and real fees for 235 courses. Cutoffs, seats, placements,
rankings and everything else are **synthetic placeholder numbers**. It exists so
the engine can be built and demonstrated. Before treating any output as advice,
import official JoSAA / CSAB / MCC / state-CET data with `data/ingest_csv.py`, or
only the closing ranks with `data/josaa_import.py`, and restart this service: it
reads the dataset once, when it starts.
