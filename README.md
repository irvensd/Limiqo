# Limiqo

Limiqo is a personal planner for Today’s three unfinished steps, goals, projects and ideas. iOS and Android save planner data in SQLite. The web build uses browser storage.

## Run locally

Use Node.js 24 and install the locked dependencies.

```sh
npm ci
npm start
```

Open the app on iOS or Android through Expo, or run `npm run web`. Create a local profile by entering a display name. A Supabase account and environment variables are optional.

### Open on a phone

Install the locked dependencies, then sign in to Expo CLI with the account you use in Expo Go on your iPhone. Expo opens the sign-in page in your computer's browser.

```sh
npm ci
npx expo login
npx expo start --go --tunnel
```

Scan the terminal QR with Camera on iPhone or Expo Go on Android. This build uses SDK 58. To use the local network, replace `--tunnel` with `--lan` and connect your phone and computer to the same Wi-Fi. [Expo Go sign-in guide](https://docs.expo.dev/troubleshooting/expo-go-sign-in-required/)

## Command Center

- **Today** shows the three unfinished priority slots, Up next, and a Quick Capture shortcut.
- **Plan** brings together goals, projects, and tasks. Filter by workspace or task status, and move waiting tasks onto Today.
- **Capture** files tasks in Up next and ideas in Idea Quarantine. Choose a workspace before saving.
- **Life** opens tools like Finance, Career, and Learning. Switch to Workspaces to group plans and ideas or create, rename, and hide workspaces. Renaming updates their existing items.
- **Review** shows recorded completions for the week and saves your check-in progress.

## Import and back up lists

- Choose **Bring over existing lists** on the welcome screen or **Import or back up lists** in Settings. Preview a device snapshot and confirm the import.
- If the old lists exist only in Supabase, configure the public URL and publishable key from `.env.example` in `.env.local`. Restart Expo and choose **Read old cloud lists** on the Planner data screen. Use credentials from the existing account.
- **Merge lists** adds missing records and keeps the device version of matching IDs. **Replace planner** restores the selected lists. Both keep a recovery copy of the previous planner. The original legacy snapshot stays available in its original storage.
- **Export backup** downloads JSON on web and opens the system share sheet with JSON on mobile. Keep a copy of that JSON. To restore it, paste it into **Backup JSON**, preview the result, and confirm.

The optional Supabase importer reads the existing account’s planner data. Local planner edits and resets write only to device storage. A backup includes the planner’s contents, so save it somewhere private.

## Run the checks

```sh
npm run typecheck
npm test
```

The test suite runs the planner rules and migration, consistency and restart checks on local SQLite. To run the browser smoke test, install Python Playwright and its Chromium browser, or set `CHROMIUM_PATH` to an installed Chromium executable.

```sh
npx expo export --platform web
python tests/serve_export.py dist
```

In another terminal run the browser smoke test.

```sh
python tests/smoke_web.py http://127.0.0.1:8082
```

For the cloud-import test, export with test-only settings and serve that build on a separate port.

```sh
EXPO_PUBLIC_SUPABASE_URL=https://limiqo.test EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=mock-publishable-key \
  npx expo export --platform web --output-dir dist/cloud-test --clear
python tests/serve_export.py dist/cloud-test --port 8083
```

```sh
python tests/smoke_cloud.py http://127.0.0.1:8083
```

The cloud smoke test intercepts all requests to the fake endpoint. On a real iOS or Android device, verify a cold start and edits in airplane mode, then stop and reopen the app to confirm the lists persist.
