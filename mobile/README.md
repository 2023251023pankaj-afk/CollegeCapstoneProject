# FindYourCollege - Mobile App

React Native (Expo) app. One codebase, runs on both Android and iOS.

## Run it

```bash
cd mobile
npm install
npx expo install --fix     # aligns every package with your installed Expo SDK
npx expo start
```

Then press `a` for an Android emulator, `i` for an iOS simulator, or scan the QR
code with Expo Go on a phone.

> **Run `npx expo install --fix` once after the first install.** The versions
> pinned in `package.json` are a known-good starting point, and `--fix` rewrites
> them to match whichever Expo SDK you actually have. Skipping it is the usual
> cause of "the bundler starts but the app crashes on launch".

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

## What is in here

```
App.js                     entry point, restores the saved session
src/
  config.js                API address, factor list, category/exam vocabulary
  theme.js                 colours, spacing, type, Indian number formatting
  api/client.js            fetch wrapper: base URL, bearer token, timeouts
  api/endpoints.js         every server call in one place
  store/useAuth.js         session + student profile (Zustand)
  store/useShortlist.js    saved courses, shared across screens
  data/cities.js           offline city -> coordinates table
  components/              Button/Card/Chip/Field, MatchScore, FactorBars,
                           CollegeCard, PrioritySlider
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

Onboarding is a separate stack on purpose: the recommender needs a rank and a
home location before it can say anything useful, so a half-finished profile
cannot reach the results screen. Each step saves on its own, so a student can
close the app and come back.

## Things worth knowing

**The sliders are the model.** The six priority sliders become the weight vector
in the KNN distance calculation. Moving one re-ranks the results for real - the
app is not sorting a fixed list.

**Every result explains itself.** `FactorBars` shows the six feature scores that
produced the match percentage, alongside the weight the student gave each one,
and the card states the biggest trade-off in words.

**Works offline, up to a point.** The last set of results is cached, so opening
the app without a network shows the previous matches with a banner rather than
an error screen.

**Native modules are loaded defensively.** Maps, location and notifications are
each required lazily so a build without one of them degrades (a coordinate line
instead of a map) rather than crashing the whole app.

**Notifications are local, not push.** Counselling reminders are scheduled on
the device - no Firebase project, no server, nothing to configure. Moving to
real push later means replacing one function.
