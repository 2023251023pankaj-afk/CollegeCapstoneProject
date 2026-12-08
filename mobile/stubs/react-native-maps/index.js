// Stand-in for the real `react-native-maps` package - see ../README.md.
// Throwing here is deliberate: CollegeDetailScreen.js's CampusMap already
// catches this require() failing and falls back to plain-text coordinates.
throw new Error(
  "react-native-maps isn't installed in this build (no network access when " +
    "the project was set up). Run `npx expo install react-native-maps` " +
    'with a normal internet connection to enable the embedded campus map.'
);
