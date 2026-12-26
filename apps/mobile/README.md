# NightKlass app

The iPhone and Android app, built with Expo. Plan: `docs/nightklass/13-mobile-app-spec.md`.

It is not one of the npm workspaces, so installing it never changes what the website and API deploy.

```bash
cd apps/mobile
npm install
npm start            # uses the live API; press i for the iPhone simulator, or scan with Expo Go
npm run type-check
npm test
```

## Working against a local API

Needs a local Postgres database called `nightklass_exam_test`, migrated, and a built API
(`npm run build` in `apps/api`). AI replies are canned, so it costs nothing.

```bash
# from the repo root
DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:55440/nightklass_exam_test \
  node apps/api/test/nightklass-app-server.cjs
# from apps/mobile
EXPO_PUBLIC_API_URL=http://127.0.0.1:3101/api/v1 npm start
```

Sign in as `ada@example.test` (university) or `chidi@example.test` (WAEC and JAMB). Both use `Study-night-42`.

## Google and Apple sign-in

The email form always works. Google and Apple need these first:

| What | Where it comes from | Where it goes |
| --- | --- | --- |
| Google web client ID | Google Cloud, allowed origin `https://nightklass.com` | `eas.json`, Vercel `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, Railway `GOOGLE_CLIENT_IDS` |
| Google iOS client ID | Google Cloud, bundle ID `com.nightklass.app` | `eas.json` as `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, Railway `GOOGLE_CLIENT_IDS` (after a comma) |
| Google Android client | Google Cloud, package `com.nightklass.app` and the SHA-1 of each signing key: EAS, then Google Play | Nowhere. It only has to exist |
| Apple app ID | Apple Developer, `com.nightklass.app` with Sign in with Apple on | Railway `APPLE_CLIENT_IDS`, first |
| Apple services ID | Apple Developer, `com.nightklass.app.web`, return URL `https://nightklass.com/login` | Railway `APPLE_CLIENT_IDS` (after a comma), Vercel `NEXT_PUBLIC_APPLE_CLIENT_ID` |
| Apple key | Apple Developer, a Sign in with Apple key | Railway only: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`. Also set `APPLE_WEB_REDIRECT_URI=https://nightklass.com/login` |

Client IDs are public. The Apple key is secret and must never be committed. The Google button is
hidden in Expo Go, which does not contain Google's code, so test it in an EAS build.

## Building

```bash
npx eas-cli login
npx eas-cli init                                      # once; put the project ID it prints in app.json
npx eas-cli build --profile preview --platform android  # an APK to install directly
npx eas-cli build --profile production --platform ios --auto-submit  # goes to TestFlight
npx eas-cli build --profile production --platform android            # the file Google Play takes
```

## How it fits together

- `src/lib/session.ts`: one signed-in session. Being offline never signs a student out.
- `src/lib/lock-screen.ts`: keeps a lesson playing with the screen locked. Android stops `setTimeout`
  then, so waits in the audio code use `alarms`.
- `src/lib/use-load.ts`: loads on every visit and shows the last answer meanwhile.
- `src/components/dom/`: the parts drawn with web technology (lessons, formulas, diagrams). Their
  fonts are packed into the app by `scripts/build-reader-css.mjs`, so they work with no internet.
- `src/components/Rich.tsx`: ordinary AI text is native; formulas and tables use the web renderer.
