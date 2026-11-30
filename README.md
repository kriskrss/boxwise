# Boxwise

Home storage, organized — a single-codebase Expo / React Native (TypeScript) app backed by Firebase and a documented REST API built for external agents (such as JARVIS).

> The initial native Android/Kotlin scaffold (`600cac1`) is preserved under the git tag `archive/kotlin-v0.1-scaffold`.

## Workspace Layout

- `app/` — Expo Router routes (6 MVP screens: Sign-In, Rooms, Room View, Box View, Storage Overview, Item Search)
- `src/` — UI components, hooks, Firebase/API helpers, and Warm Workshop theme (`src/theme/`)
- `shared/` — Pure TypeScript domain types, Zod schemas, serial-number invariants, and fuzzy item matcher (`shared/fuzzy.ts`)
- `functions/` — Firebase Cloud Functions (2nd Gen) REST API (`@hono/zod-openapi`)
- `openapi/` — Checked-in OpenAPI 3.1 contract (`openapi/boxwise-v1.openapi.yaml`)
- `docs/` — Agent integration guide ([AGENT_API.md](./docs/AGENT_API.md)) and production deployment runbook ([DEPLOY.md](./docs/DEPLOY.md))
- `assets-source/` — Source icon and splash artwork masters
- `scripts/` — OpenAPI generator, emulator E2E suites, and production smoke script (`scripts/smoke-production.mjs`)
- `tests/` — Unit tests for schemas, fuzzy search, inventory utilities, deploy config, and OpenAPI spec consistency

## Commands

```bash
npm install
npm run typecheck          # Typecheck root workspace and functions/
npm run functions:build    # Bundle Cloud Functions into functions/lib/index.js
npm test                   # Run all unit tests + OpenAPI drift check
npm run openapi:generate   # Regenerate openapi/boxwise-v1.openapi.yaml
npm run openapi:check      # Verify openapi/boxwise-v1.openapi.yaml is up to date
npm run web:start          # Start Expo Web dev server in local emulator mode
npm run web:export         # Production SPA export to dist/ (requires .env Firebase config)
npm run web:export:emulator # Local emulator SPA export to dist/
npm run e2e                # Phase 2 Agent API move + rules E2E (emulators)
npm run e2e:auth           # Phase 3 Auth, theme, SPA & Agent Keys E2E (emulators)
npm run e2e:crud           # Phase 4 Rooms/Room/Box CRUD & live reactivity E2E (emulators)
npm run e2e:phase5         # Phase 5 Storage Overview & fuzzy Search UI E2E (emulators)
npm run smoke:emulator     # Run production smoke script against local emulators
npm run smoke:emulator:dry # Read-only --dry-run smoke check against local emulators
npm run smoke:prod         # Run smoke check against deployed Hosting URL
npm run deploy:prepare     # Full pre-deploy verification + Functions/Web build
```

See [docs/DEPLOY.md](./docs/DEPLOY.md) for the complete Firebase Console setup, deployment commands, and production smoke test runbook.

## License

MIT — see [LICENSE](./LICENSE).
