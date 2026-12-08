// Stand-in for the real `expo-location` package - see ../README.md.
// Throwing here is deliberate: PersonalScreen.js already catches this
// require() failing and falls back to picking a city from the list.
throw new Error(
  "expo-location isn't installed in this build (no network access when the " +
    "project was set up). Run `npx expo install expo-location` with a " +
    "normal internet connection to enable 'use my current location' for real."
);
