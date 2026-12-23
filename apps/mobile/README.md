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

## How it fits together

- `src/lib/session.ts`: one signed-in session. Being offline never signs a student out.
- `src/lib/use-load.ts`: loads on every visit and shows the last answer meanwhile.
- `src/components/dom/`: the parts drawn with web technology (lessons, formulas, diagrams). Their
  fonts are packed into the app by `scripts/build-reader-css.mjs`, so they work with no internet.
- `src/components/Rich.tsx`: ordinary AI text is native; formulas and tables use the web renderer.
