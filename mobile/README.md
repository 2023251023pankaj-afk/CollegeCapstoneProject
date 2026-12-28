# FindYourCollege - Mobile App

React Native (Expo) app. One codebase, runs on both Android and iOS.

## Run it

```bash
cd mobile
npm install                # again after every pull that changes package.json
npx expo start
```

Then press `a` for an Android emulator, `i` for an iOS simulator, or scan the QR
code with Expo Go on a phone.

> `package.json` and `package-lock.json` already match Expo SDK 54, so nothing
> else is needed. If you move to another SDK, run `npx expo install --fix`
> afterwards; it rewrites the versions to fit.

## Point it at your API

The default API address depends on where the app is running:

| Running on | Default it uses |
| --- | --- |
| Android emulator | `http://10.0.2.2:4000/api` |
| iOS simulator | `http://localhost:4000/api` |
| **A real phone** | neither works - see below |

On a physical phone, `localhost` is the phone itself. Open **Server settings**
on the sign-in screen and enter your computer's LAN address, for example
`http://192.168.1.5:4000/api`, with the phone on the same Wi-Fi. The screen has
a "test connection" button that reports whether the API, the database and the
recommendation service are all up. The value is saved on the device.

You can also set it permanently in `app.json` under `expo.extra.apiBaseUrl`.

## Build an installable app

```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview     # produces an APK you can share
eas build -p ios --profile preview         # needs an Apple developer account
```

The first `eas build` asks to create `eas.json`; its `preview` profile is the one
used here. An installed app differs from Expo Go in two ways:

- **It needs an `https://` API address.** Android blocks plain `http://` in an
  installed app, so `http://192.168.1.5:4000/api` works in Expo Go and fails in
  the APK. Deploy the API and set `expo.extra.apiBaseUrl` before building.
- **The Android map needs a Google Maps key.** Without one, opening a map would
  crash the app, so the map is off in Android builds and the college page offers
  "Open in a maps app" instead. To turn it on, add the key under
  `expo.android.config.googleMaps.apiKey` in `app.json` and set
  `expo.extra.androidMaps` to `true`. iOS and Expo Go need no key.

## What is in here

```
App.js                     entry point, restores the saved session
src/
  config.js                API address, factor list, category/exam vocabulary
  theme.js                 colours, spacing, type, Indian number formatting
  api/client.js            fetch wrapper: base URL, bearer token, timeouts
  api/endpoints.js         every server call in one place
  store/createStore.js     the small store both of these are built on
  store/useAuth.js         session + student profile
  store/useShortlist.js    saved courses, shared across screens
  notifications.js         schedules and cancels the counselling reminders
  data/cities.js           offline city -> coordinates table
  components/              Button/Card/Chip/Field, MatchScore, FactorBars,
                           CollegeCard, PrioritySlider, Slip (the green panel),
                           SeatMap (one dot per course checked, lit if open to you)
  navigation/index.js      auth stack -> onboarding stack -> tab app
  screens/
    WelcomeScreen, LoginScreen, SignupScreen
    onboarding/            Academics -> Personal -> Preferences -> Priorities
    ResultsScreen          the matches, with compare mode and offline cache
    ExploreScreen          search and browse the whole catalogue
    CollegeDetailScreen    factor breakdown, cutoff history, map, similar colleges
    CompareScreen          side-by-side table with the better value highlighted
    ShortlistScreen        saved courses
    ProfileScreen          profile summary, priorities, sign out
    RemindersScreen        counselling dates with local notifications
```

## Screen flow

```
not signed in ->  Welcome -> Login / Signup
signed in, profile incomplete ->  Academics -> Personal -> Preferences -> Priorities
signed in, profile complete   ->  Tabs: For you | Explore | Shortlist | Profile
                                   plus College detail, Compare, Reminders
```

Onboarding is a separate stack on purpose: the results depend on the marks,
category, home and preferences it collects, so a half-finished profile cannot
reach the results screen. An exam rank is optional; without one the student sees
the courses that admit on class 12 marks. Each step saves on its own, so a
student can close the app and come back.

## Things worth knowing

**The look is settled.** A main screen has at most one deep green panel (`Slip`),
and it holds the fact that screen is about. Marigold marks what belongs to the
student, such as the seats open to them and their own rank, and nothing else.
Status colours are green for Safe, ink for Match, amber for Reach and blue for
Open. Everything else stays paper, ink and one green. Colours, sizes and spacing
live in `theme.js`, so change them there rather than on a screen.

**The sliders are the model.** The six priority sliders become the weight vector
in the KNN distance calculation. Moving one re-ranks the results for real - the
app is not sorting a fixed list.

**Every result explains itself.** `FactorBars` shows the six feature scores that
produced the match percentage, alongside the weight the student gave each one,
and the card states the biggest trade-off in words.

**Works offline, up to a point.** The last set of results is cached, so opening
the app without a network shows the previous matches with a banner rather than
an error screen.

**Native modules are loaded defensively.** Maps and notifications are required
lazily, so a build without one of them degrades (a coordinate line instead of a
map) rather than crashing the whole app. The home location is picked from the
city list; the app never asks for the phone's location.

**A session can end while the app is open.** When the API answers 401, the app
signs out, clears what it stored and says why on the welcome screen.

**Notifications are local, not push.** Counselling reminders are scheduled on
the device - no Firebase project, no server, nothing to configure. Moving to
real push later means replacing one function.
