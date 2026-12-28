# Architecture

## The three services

```
┌───────────────────────────────────────────────────────────────┐
│  mobile/  React Native + Expo                                 │
│  Android + iOS from one codebase                              │
│  small stores · React Navigation · AsyncStorage cache         │
└───────────────────────────┬───────────────────────────────────┘
                            │ HTTPS, JSON, Bearer JWT
                            ▼
┌───────────────────────────────────────────────────────────────┐
│  server/  Node.js + Express                                   │
│  accounts, student profiles, college catalogue, shortlists,    │
│  counselling calendar, recommendation proxy + hydration        │
└───────┬───────────────────────────────────────┬───────────────┘
        │ Mongoose                              │ fetch, JSON
        ▼                                       ▼
┌──────────────────┐              ┌────────────────────────────┐
│  MongoDB         │              │  ml-service/  Python+Flask │
│  users           │              │  eligibility filter        │
│  colleges        │              │  weighted KNN (sklearn)    │
│  bookmarks       │              │  explanations, similar     │
└──────────────────┘              └────────────┬───────────────┘
                                                │ reads
                                                ▼
                                   ┌────────────────────────────┐
                                   │  data/colleges.sample.json │
                                   └────────────────────────────┘
```

## Why the recommender is a separate service

It could have been a module inside the Express app. Splitting it buys:

- **The right language for each job.** scikit-learn and NumPy for the maths,
  Node for the web API - rather than reimplementing weighted KNN in JavaScript.
- **A testable core.** The ML service has no database connection and stores no
  user data, so its 220 tests run in about a second with no fixtures.
- **Independent deployment.** The engine can be restarted, profiled or scaled
  without touching sessions or the database.
- **A clean privacy boundary.** Personal data lives in one service. The
  recommender receives an anonymous feature payload and returns rankings; it
  never learns who the student is.

The cost is one more process to run and one network hop. `GET /api/health`
reports the status of both dependencies so a failure is obvious.

## A recommendation request, end to end

1. The app sends `POST /api/recommend` with its JWT, optionally overriding `k`,
   `includeReach` or the sliders for this one request.
2. `requireAuth` verifies the token and loads the user (not just the token
   payload - a deleted account cannot keep using an unexpired token).
3. `profileMapper.buildRecommendPayload` converts the camelCase Mongoose
   document into the snake_case wire format, merging any per-request overrides
   without saving them.
4. `mlClient.recommend` POSTs to the ML service inside an AbortController
   timeout. A hung engine becomes a clean 503, not a hanging request.
5. The engine filters, ranks and explains, returning programme ids with scores,
   the six-factor breakdown, reasons and flags.
6. `recommendController.hydrate` fetches those colleges from MongoDB in one
   query and attaches display data the engine does not carry - recruiters, the
   environment breakdown, coordinates, seat counts, cutoff history.
7. The response is normalised to camelCase and returned. The app caches it in
   AsyncStorage so the next cold start has something to show offline.

## Data model

**Programmes, not colleges, are the unit.** "CSE at NIT Trichy" is what a
student applies to, and it is what the project title means by *course*
recommendation. The dataset is college-shaped for readability, and the ML
service flattens it into programme records at start-up.

Closing ranks are stored as `year → quota → category → rank`. The quota level
matters: all-India institutes have one list, NITs split home-state and
other-state, state colleges have a tight all-India slice. Storing it this way is
why the same rank can be Safe for one student and Reach for another.

## Conventions at the boundaries

| Boundary | Convention |
| --- | --- |
| Dataset JSON and the ML service | `snake_case` |
| MongoDB and the mobile app | `camelCase` |
| Translation | `server/src/services/profileMapper.js` and `mlClient.js`, both unit tested |
| Dataset → MongoDB | `server/src/seed/transform.js`, unit tested against the whole real dataset |

Two conventions is a deliberate choice - each side is idiomatic for its
language - and the translation is tested rather than trusted, including a test
that asserts no `snake_case` key ever leaks into an API response.

## Testing strategy

| Layer | Tool | What it proves |
| --- | --- | --- |
| Feature maths | `unittest` | distance, scoring, normalisation, eligibility helpers |
| Ranking behaviour | `unittest` | raising a slider actually changes results in the right direction |
| ML HTTP layer | Flask test client | every endpoint, including validation failures |
| Pure server logic | `node --test` | validation, mapping, comparison, dataset transform |
| Route wiring | `node --test` | every route points at a controller function that exists, in the right order, with auth |
| Mobile | Metro bundle | `npx expo export` resolves every import and compiles every file for Android and iOS; there are no automated UI tests |

No Jest, no pytest required, no database needed for any test. Once the
dependencies are installed, `npm test` and
`python3 -m unittest discover -s tests -t .` work on a fresh clone.

## Deployment sketch

| Piece | Where | Notes |
| --- | --- | --- |
| MongoDB | Atlas free tier | set `MONGODB_URI` |
| API | Render / Railway | `npm start`, set `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, `ML_SERVICE_URL` and `TRUST_PROXY=1` |
| ML service | Render / Railway | `pip install gunicorn`, then `gunicorn 'app.main:app'`. It has no login, so keep it on the private network |
| App | Expo EAS Build | `eas build -p android` for a shareable APK |

Set `expo.extra.apiBaseUrl` in `app.json` to the deployed API's `https://`
address before building; an installed Android app blocks plain `http://`. For a
local demo, use Expo Go and the in-app Server settings screen.
