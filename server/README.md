# FindYourCollege - REST API

Express + MongoDB service. It owns accounts, student profiles, the college
catalogue and shortlists, and it calls the Python recommendation microservice
for the actual matching.

## Run it

```bash
cd server
npm install
cp .env.example .env          # then edit MONGODB_URI and JWT_SECRET
npm run seed                  # load the dataset into MongoDB
npm run dev                   # http://localhost:4000
```

You need MongoDB running (`mongod` locally, or a free MongoDB Atlas cluster -
paste its connection string into `MONGODB_URI`) and the ML service up on
`ML_SERVICE_URL`. `GET /api/health` reports the status of both, so start there
if something is not working.

## Test it

```bash
npm test
```

Runs 164 tests on Node's built-in test runner - no Jest, no extra install. They
cover the pure logic that is easiest to get quietly wrong: distance maths,
input validation, the camelCase/snake_case mapping between this API and the ML
service, the comparison-table builder, the dataset transform, and a static
wiring check that every route still points at a controller function that exists.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | - | API, database and ML service status |
| POST | `/api/auth/register` | - | Create an account, returns a JWT |
| POST | `/api/auth/login` | - | Sign in, returns a JWT |
| GET | `/api/auth/me` | Bearer | Current user |
| GET | `/api/profile` | Bearer | Saved profile, preferences and sliders |
| PUT | `/api/profile` | Bearer | Partial update - each onboarding step saves independently |
| GET | `/api/colleges` | optional | Browse and search, with filters and pagination |
| GET | `/api/colleges/filters` | - | Filter vocabulary for the UI |
| GET | `/api/colleges/:collegeId` | optional | Full college record |
| POST | `/api/colleges/compare` | optional | Side-by-side table for 2-4 programmes |
| POST | `/api/recommend` | Bearer | Weighted-KNN recommendations for the signed-in student |
| GET | `/api/recommend/similar/:programId` | - | "Colleges like this one" |
| GET | `/api/bookmarks` | Bearer | Shortlist |
| POST | `/api/bookmarks` | Bearer | Save a programme |
| DELETE | `/api/bookmarks/:programId` | Bearer | Remove from shortlist |
| GET | `/api/reminders` | - | Counselling calendar (`?exam=`, `?upcoming=true`) |

Signed-in requests send `Authorization: Bearer <token>`. Routes marked
*optional* work either way - a signed-in student additionally gets
`distanceKm` computed from their saved home location.

`postman/FindYourCollege.postman_collection.json` in the repo root exercises
every endpoint in order and stores the token automatically after login.

## How a recommendation request flows

```
app  ->  POST /api/recommend  (JWT)
          |
          |  load the user, map camelCase profile -> snake_case ML payload
          v
       POST http://ml-service:8000/recommend
          |
          |  eligibility filter -> weighted KNN -> post-ranking adjustments
          v
       ranked programmes + factor breakdown + explanations
          |
          |  hydrate from MongoDB (recruiters, environment detail, coordinates)
          v
app  <-  camelCase results + meta
```

The split matters: the ML service holds no user data and no database
connection, so it can be tested, profiled and redeployed on its own.

## Notes on the design

**Category data.** `profile.category` is stored because seat allocation
genuinely depends on it. It is only ever used to pick which closing-rank list a
programme is judged against, it is never returned on a public endpoint, and only
the student's own token can read it back.

**Passwords** are hashed with bcrypt (10 rounds) and the hash is `select: false`,
so it is never loaded unless a login explicitly asks for it. Login returns the
same message whether the email exists or the password is wrong.

**The ML service is treated as untrusted infrastructure**: every call has an
AbortController timeout, and a hung or missing service surfaces as a clean 503
rather than a request that never returns.

**No HTTP client dependency** - Node's built-in `fetch` (Node 18+) does the job.

## Configuration

See `.env.example`. The ones that matter: `MONGODB_URI`, `JWT_SECRET` (the
server refuses to start in production with the development default),
`ML_SERVICE_URL`, and `DATASET_PATH` for the seeder.

`TRUST_PROXY` is the number of reverse proxies in front of the API: `1` on
Render, Railway or behind nginx, `0` when phones connect to it directly. The
sign-in limiter counts attempts per address, so a wrong value either puts every
user under one shared limit or lets an attacker invent a new address for each
attempt. Left unset, it is `1` in production and `0` otherwise.
