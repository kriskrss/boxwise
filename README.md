# Boxwise

Home storage, organized — a single-codebase Expo / React Native (TypeScript) app backed by Firebase and a documented REST API built for external agents (such as JARVIS).

> The initial native Android/Kotlin scaffold (`600cac1`) is preserved under the git tag `archive/kotlin-v0.1-scaffold`.

## Workspace Layout

- `app/` — Expo Router routes (Phase 3+)
- `src/` — UI components, hooks, Firebase/API helpers, and Warm Workshop theme (`src/theme/`)
- `shared/` — Pure TypeScript domain types, Zod schemas, serial-number invariants, and fuzzy item matcher (`shared/fuzzy.ts`)
- `functions/` — Firebase Cloud Functions (2nd Gen) REST API (`@hono/zod-openapi`)
- `openapi/` — Checked-in OpenAPI 3.1 contract (`openapi/boxwise-v1.openapi.yaml`)
- `docs/` — Agent integration guide ([AGENT_API.md](./docs/AGENT_API.md))
- `assets-source/` — Source icon and splash artwork masters
- `scripts/` — OpenAPI YAML generator and drift check (`scripts/generate-openapi.ts`)
- `tests/` — Unit tests for schemas, fuzzy search, and OpenAPI spec consistency

## Commands

```bash
npm install
npm run typecheck         # Typecheck root workspace and functions/
npm run functions:build   # Bundle Cloud Functions into functions/lib/index.js
npm test                  # Run schema, fuzzy matcher, API logic, and OpenAPI drift tests
npm run e2e               # Run E2E move proof against local Firebase Emulators (requires Java 21)
npm run openapi:generate  # Regenerate openapi/boxwise-v1.openapi.yaml
npm run openapi:check     # Verify openapi/boxwise-v1.openapi.yaml is up to date
```

## License

MIT — see [LICENSE](./LICENSE).
