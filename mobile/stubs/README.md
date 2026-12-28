# Stub packages (no longer used)

These folders are stand-ins from when the real packages could not be downloaded.
`package.json` now installs the real `react-native-maps` and `expo-notifications`,
and the app no longer uses `expo-location` at all.

Nothing in the app refers to this folder, so it can be deleted. Do not copy these
into `node_modules`: they would replace the real packages, and the map and the
reminders would stop working.
