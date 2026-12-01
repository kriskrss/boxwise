# Boxwise Production Deployment Runbook

Exact ordered runbook to take Boxwise from local emulators to Firebase Hosting + 2nd-Gen Cloud Functions + Cloud Firestore while keeping steady-state cost at **$0.00/month** (`D9`, `D15`, `D16`).

---

## Part 1 — Owner's 5 Firebase Console Steps (~10–15 Minutes)

1. **Create project**: Open [Firebase Console](https://console.firebase.google.com/) -> **Create a project** (e.g., `boxwise-home`), toggle **Google Analytics OFF**, and finish creation.
2. **Enable Blaze + $1 safety alert**: Upgrade the project from Spark to **Blaze (pay-as-you-go)** (required by Google Cloud to deploy 2nd-Gen Cloud Functions) and set a **$1.00/month Billing Budget Alert** under **Google Cloud Billing -> Budgets & alerts**.
3. **Enable Google Sign-In**: Open **Build -> Authentication -> Get started -> Sign-in method** -> select **Google** -> toggle **Enable** ON, set **Project public-facing name** to `Boxwise`, pick your **Project support email**, and click **Save** (leave **Email/Password** disabled, and never place an OAuth client secret in `.env`). Confirm `localhost`, `<project-id>.firebaseapp.com`, and `<project-id>.web.app` appear under **Authentication -> Settings -> Authorized domains**, and confirm **Link accounts that use the same email** is enabled under **Settings -> User account management**.
4. **Create Firestore Database**: Open **Build -> Firestore Database -> Create database** -> **Standard edition**, location **`nam5` (or `us-central1`)**, start in **Production mode** (`firestore.rules` in this repo sets access rules on deploy).
5. **Register Web App & authenticate CLI**:
   - In **Project Settings (gear icon) -> General -> Your apps**, click **`</>` (Web)**, name it `Boxwise Web`, check **Also set up Firebase Hosting**, and copy the `firebaseConfig` values.
   - Create `.env` from `.env.example` and paste the values:
     ```bash
     cp .env.example .env
     ```
     Populate `EXPO_PUBLIC_FIREBASE_API_KEY`, `EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN`, `EXPO_PUBLIC_FIREBASE_PROJECT_ID`, and `EXPO_PUBLIC_FIREBASE_APP_ID` (plus optional `STORAGE_BUCKET` / `MESSAGING_SENDER_ID` if present). Leave `EXPO_PUBLIC_USE_EMULATORS` unset/false.
   - Run `npx firebase-tools login` once on this Mac.

---

## Part 2 — Commands JARVIS Runs to Deploy

Run from `/Users/test/workspace/github/boxwise` after Part 1 is complete:

1. **Verify Firebase CLI login and select the project**:
   ```bash
   npx firebase-tools login:list
   npx firebase-tools use <project-id>
   ```
   Confirm `.env` contains non-empty values for all four `EXPO_PUBLIC_FIREBASE_*` keys and does **not** set `EXPO_PUBLIC_USE_EMULATORS=true`.

2. **Run preflight checks and build the production Functions + Web SPA (`dist/`)**:
   ```bash
   npm run deploy:prepare
   ```
   This runs `typecheck`, `openapi:check`, `npm test`, `functions:build`, and `npx expo export --platform web` (which statically inlines `.env`'s `EXPO_PUBLIC_FIREBASE_*` values into `dist/`).

3. **Configure the Artifact Registry 1-day cleanup policy (`D16` — prevents the 500 MB free-tier trap)**:
   ```bash
   npm run firebase:artifacts:policy
   # Equivalent: npx firebase-tools functions:artifacts:setpolicy --location us-central1 --days 1
   ```
   > **Note**: If the Artifact Registry `gcf-artifacts` repository does not exist yet prior to the very first Cloud Functions deploy, deploy Functions first in step 4 and immediately re-run `npm run firebase:artifacts:policy -- --force` once the first deploy succeeds.

4. **Deploy Firestore Rules, 2nd-Gen Cloud Functions, and Firebase Hosting**:
   ```bash
   npx firebase-tools deploy --only firestore:rules,functions,hosting
   ```

---

## Part 3 — Production Smoke Test

1. **Sign in with Google & mint an agent token**:
   - Open `https://<project-id>.web.app` in Chrome or Safari.
   - Click **Sign in with Google**, choose your Google account in the popup, and verify landing on `/` (`Space: Home`) with your email shown in the header.
   - Reload the page once to confirm the session persists, then click **Agent Keys** -> mint a key (e.g., `JARVIS-Smoke` or `JARVIS`) and copy the one-time `bxw_live_...` token.

2. **Run the production smoke script**:
   - Optional read-only dry run first (`0` Firestore writes):
     ```bash
     BOXWISE_BASE_URL="https://<project-id>.web.app" \
     BOXWISE_AGENT_TOKEN="bxw_live_..." \
     npm run smoke:prod -- --dry-run
     ```
   - Full end-to-end move & cleanup smoke test (creates temporary high-serial smoke rooms/boxes, moves `"Coleman camping stove"` via fuzzy query, verifies `GET /api/v1/items/search` and `404 ITEM_NOT_IN_SOURCE_BOX`, and deletes the temporary smoke records afterward):
     ```bash
     BOXWISE_BASE_URL="https://<project-id>.web.app" \
     BOXWISE_AGENT_TOKEN="bxw_live_..." \
     npm run smoke:prod
     ```

3. **Verify `/api/docs` interactively**:
   - Visit `https://<project-id>.web.app/api/docs` in a browser and confirm the Scalar API Reference renders `openapi/boxwise-v1.openapi.yaml` (`GET /api/v1/openapi.json`).
   - Optionally test `GET /api/v1/overview` inside Scalar using your `bxw_live_...` token. If you minted a dedicated `JARVIS-Smoke` token, revoke it in **Agent Keys** once verification is done.

---

## Part 4 — Built-In D16 Cost Guardrails (`$0.00/mo` Target)

- **Cloud Functions (`functions/src/config.ts`)**: `region: "us-central1"`, `minInstances: 0` (zero idle billing), `maxInstances: 5`, `memory: "256MiB"`, `timeoutSeconds: 15`.
- **Artifact Registry**: `functions:artifacts:setpolicy --location us-central1 --days 1` purges stale deploy container images after 24 hours so storage stays below the `500 MB` free cap.
- **Firestore reads**: `inventoryVersion` warm-memory cache on `/api/v1/overview` and `/api/v1/items/search`; UI search (`/search`) runs 100% client-side over the live `onSnapshot` cache with `0` extra reads.
- **Hosting caching**: Immutable `Cache-Control` headers for `/_expo/static/**` and `/assets/**`; `no-cache` for `/index.html`.
