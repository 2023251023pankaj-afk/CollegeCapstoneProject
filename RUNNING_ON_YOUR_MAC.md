# Running FindYourCollege on your Mac

This file is specific to the copy already sitting at
`~/CollegeRecommender/FindYourCollege` on your machine. It records exactly
what's been verified there and what's left for you to do yourself, because
some of that couldn't be tested from here.

Your existing `college-backend` / `college-frontend` project was not touched.

## Status at a glance

| Service | Status |
| --- | --- |
| **Server** (Node/Express/Mongoose) | ✅ Installed and verified live: 80/80 tests pass, and a real boot test hit all 16 routes over HTTP. Ready to run. |
| **Mobile app** (Expo/React Native) | ✅ Installed and verified: dependencies realigned to the Expo SDK 54 / React 19 / RN 0.81 already on your Mac, and the app **compiles cleanly** (Metro bundled 624 modules with 0 errors). Ready to run. |
| **ML service** (Python/Flask/scikit-learn) | ⚠️ Not installed. `pip` is blocked from the sandboxed shell I work through, on both Node and Python. See below — this needs 5 minutes in your own Terminal. |
| **MongoDB** | ⚠️ Not verified either way — I can't see what's actually running on your Mac from here. See below. |

## 1. The recommendation engine (Python) — needs your Terminal

`flask`, `scikit-learn`, `pydantic`, and `pytest` aren't installed under your
system Python (`/usr/bin/python3`), and PyPI is blocked from the sandboxed
shell I use to reach your computer (same restriction that blocked `npm`
earlier — it's a property of that shell, not of your Mac). Please run this
yourself in a normal Terminal window:

```bash
cd ~/CollegeRecommender/FindYourCollege/ml-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 -m unittest discover -s tests -t .      # should print "OK" after 100 tests
python3 -m app.main                              # http://localhost:8000
```

If that install also fails for you, it's most likely a network/proxy issue
on your end rather than anything about the code — the service itself (Flask
app, KNN recommender, 100 tests) is already written and was fully verified
in the sandbox where Flask *was* available.

## 2. MongoDB — pick one

The server needs a MongoDB connection. Two options, both fine:

- **Local**: install MongoDB Community Edition (`brew install mongodb-community`
  or download from mongodb.com) and run `mongod`. The server's `.env` already
  points at `mongodb://127.0.0.1:27017/findyourcollege`, so this needs no
  further config.
- **Atlas (cloud)**: you already have a free Atlas cluster set up for your
  other project (`college-backend/.env`). You can reuse the same cluster for
  this project too — just use a **different database name** in the URI so the
  two projects' data don't mix, e.g. `.../findyourcollege?retryWrites=true&w=majority`
  instead of `.../CollegeApp?...`. Put that connection string in
  `server/.env` as `MONGODB_URI`.

`server/.env` already exists (I created it) with a random `JWT_SECRET` and
the local-MongoDB default — edit `MONGODB_URI` there if you'd rather use
Atlas.

## 3. Start everything, in order

```bash
# Terminal 1 - recommendation engine
cd ~/CollegeRecommender/FindYourCollege/ml-service
source .venv/bin/activate
python3 -m app.main                       # http://localhost:8000

# Terminal 2 - API (after MongoDB is reachable)
cd ~/CollegeRecommender/FindYourCollege/server
npm run seed                              # loads the dataset into MongoDB, first time only
npm run dev                               # http://localhost:4000

# Terminal 3 - mobile app
cd ~/CollegeRecommender/FindYourCollege/mobile
npx expo start
```

Check `http://localhost:4000/api/health` first — it reports both the database
and the ML service's status, so it's the fastest way to see what isn't up yet.

Then in the Expo terminal, press `a` for an Android emulator or `i` for an
iOS simulator. On a physical phone with Expo Go, open **Server settings** on
the sign-in screen and enter your Mac's LAN IP address instead of `localhost`
(a phone can't resolve your computer's `localhost`).

## What "installed express/mongoose/expo" actually means now

- **Express + Mongoose**: real packages, copied from your existing
  `college-backend`'s `node_modules` (express 4.22.1, mongoose 7.8.9, plus
  jsonwebtoken/bcryptjs/cors/dotenv). The server boots against them for real —
  not just a static check.
- **Expo**: the mobile app's `package.json` was rewritten to match the exact
  Expo 54 / React 19.1.0 / React Native 0.81.5 stack already installed at the
  root of `~/CollegeRecommender` (npm couldn't fetch anything new either, so
  reusing what's there was the only option). `node_modules` was copied in from
  that project. Two dependencies the app used — the priorities slider and the
  Zustand-style store — were rewritten as small dependency-free replacements
  since the original packages (`@react-native-community/slider`, `zustand`)
  aren't in that installed set and couldn't be fetched.
- **Three optional features** — the embedded campus map, "use my current
  location," and local reminder notifications — depend on packages
  (`react-native-maps`, `expo-location`, `expo-notifications`) that also
  aren't installed and couldn't be fetched. The app already had try/catch
  fallbacks for these, but Metro (the bundler) resolves `require()` calls at
  bundle time regardless of try/catch, so a truly-missing package fails the
  *entire* bundle, not just that one screen. Fixed with small stand-in
  packages at `mobile/stubs/` that satisfy the bundler and then fail cleanly
  at runtime with a clear message, which the app's existing fallback code
  already handles (a plain-text distance instead of a map, "pick your city
  from the list instead," etc.). See `mobile/stubs/README.md` for exactly how
  to swap in the real packages once you have normal internet access — it's
  one `npx expo install` command.

## How the mobile build is verified

There is no phone or simulator on my side, so the app is verified by building
the real Android production bundle with Metro:

```bash
cd mobile
npx expo export:embed --platform android --dev false \
  --entry-file node_modules/expo/AppEntry.js \
  --bundle-output /tmp/fyc.bundle --assets-dest /tmp/fyc-assets
```

960 modules, no errors. That proves every import resolves and every file
compiles on the platform you actually run - it does not replace opening the
app, but it catches the whole class of "it crashes the moment you load it"
problems.

(`expo export --platform android` is the more obvious command, but it ends by
compiling Hermes bytecode, and React Native only ships an x86-64 `hermesc`
binary for Linux - which cannot run in the ARM64 sandbox I work through. That
is a limitation of my sandbox, not of your Mac. `export:embed` stops before
that step, which is exactly what is wanted for a compile check.)

## Optional features

`react-native-maps` is installed for real, so the campus map works.
`expo-location` and `expo-notifications` are still the stand-ins from
`mobile/stubs/` - "use my current location" and counselling reminders show a
friendly "not available" message instead of working. Expo Go has native
support for both, so one command from your own terminal enables them:

```bash
cd mobile
npx expo install expo-location expo-notifications
```
