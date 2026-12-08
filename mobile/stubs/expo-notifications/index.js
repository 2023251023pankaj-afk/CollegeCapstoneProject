// Stand-in for the real `expo-notifications` package - see ../README.md.
// Throwing here is deliberate: RemindersScreen.js already catches this
// require() failing and shows the user a clear "not available" message.
throw new Error(
  "expo-notifications isn't installed in this build (no network access when " +
    "the project was set up). Run `npx expo install expo-notifications` " +
    'with a normal internet connection to enable local reminders for real.'
);
