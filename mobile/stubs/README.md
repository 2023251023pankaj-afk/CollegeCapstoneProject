# Stub packages

`expo-notifications`, `expo-location`, and `react-native-maps` are **soft**
dependencies: `RemindersScreen.js`, `PersonalScreen.js`, and
`CollegeDetailScreen.js` already `require()` them lazily, inside `try/catch`,
specifically so the app keeps working if a build doesn't include them.

That pattern handles a module that's *installed but not natively linked*.
It does not handle a module that isn't installed at all - Metro (the bundler)
resolves every `require()` it finds at **bundle time**, before any try/catch
ever runs, so a genuinely missing module fails the whole bundle, not just the
one screen.

Since `npm install` couldn't reach the registry when this project was put
together, these three folders are minimal stand-ins: real npm packages with a
`package.json` and one `index.js`, so Metro resolves them successfully, but
the `index.js` immediately `throw`s a clear error the moment it's required.
That throw is exactly what the existing `try/catch` blocks in the three
screens above were already written to handle, so the app degrades to its
designed fallback (a plain-text distance instead of a map, a clear "couldn't
get your location" message, a "reminders aren't available" alert) with no
other code changes.

**To use the real packages instead**, once you have normal internet access:

```bash
cd mobile
npx expo install expo-notifications expo-location react-native-maps
```

That replaces the stubs in `node_modules` with the real packages. You'll also
want to add the `expo-location` config plugin back to `app.json`:

```json
"plugins": [
  ["expo-location", { "locationWhenInUsePermission": "FindYourCollege uses your location only to measure how far each campus is from home." }]
]
```

If `node_modules` is ever deleted and reinstalled and the real packages
still aren't available to you, restore the stand-ins with:

```bash
cp -R stubs/expo-notifications stubs/expo-location stubs/react-native-maps node_modules/
```
