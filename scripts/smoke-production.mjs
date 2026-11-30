import assert from "node:assert/strict";

const DEFAULT_EMULATOR_HOSTING = "http://127.0.0.1:5050";
const DEFAULT_EMULATOR_AUTH = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";

function printHelp() {
  console.log(`Usage: node scripts/smoke-production.mjs [options]

Options:
  --base-url <url>   Target Hosting origin (or env BOXWISE_BASE_URL), e.g. https://<project-id>.web.app
  --token <token>    Agent token bxw_live_... (or env BOXWISE_AGENT_TOKEN)
  --dry-run          Run read-only Hosting, /api/docs, OpenAPI, auth, and 403 boundary checks only
  --emulator         Auto-provision an ephemeral Auth Emulator user + agent token against :5050/:9099
  --keep-data        Skip deleting temporary smoke rooms/boxes after the move scenario
  -h, --help         Show this help text
`);
}

function parseArgs(argv) {
  const opts = {
    baseUrl: process.env.BOXWISE_BASE_URL?.trim() || "",
    token: process.env.BOXWISE_AGENT_TOKEN?.trim() || "",
    dryRun: false,
    emulator: false,
    keepData: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--emulator") {
      opts.emulator = true;
    } else if (arg === "--keep-data") {
      opts.keepData = true;
    } else if (arg === "--base-url") {
      const val = argv[++i];
      if (!val) throw new Error("--base-url requires a value");
      opts.baseUrl = val.trim();
    } else if (arg.startsWith("--base-url=")) {
      opts.baseUrl = arg.slice("--base-url=".length).trim();
    } else if (arg === "--token") {
      const val = argv[++i];
      if (!val) throw new Error("--token requires a value");
      opts.token = val.trim();
    } else if (arg.startsWith("--token=")) {
      opts.token = arg.slice("--token=".length).trim();
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return opts;
}

async function rawFetch(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let json = null;
  if (text.length > 0) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { status: res.status, text, json };
}

async function apiCall(baseUrl, path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  return rawFetch(`${baseUrl}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function provisionEmulatorAgentToken(baseUrl) {
  const email = `smoke-${Date.now()}@boxwise.test`;
  const signUp = await rawFetch(`${DEFAULT_EMULATOR_AUTH}/accounts:signUp?key=fake-api-key`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password: "smoke-emulator-password",
      returnSecureToken: true,
    }),
  });
  assert.equal(signUp.status, 200, `Auth emulator sign-up failed: ${signUp.text}`);
  const idToken = signUp.json?.idToken;
  assert.ok(idToken, "Expected idToken from Auth emulator");

  const bootstrap = await apiCall(baseUrl, "/api/v1/space/bootstrap", {
    method: "POST",
    token: idToken,
    body: {},
  });
  assert.equal(bootstrap.status, 200, `Bootstrap failed: ${bootstrap.text}`);

  const mint = await apiCall(baseUrl, "/api/v1/auth/tokens", {
    method: "POST",
    token: idToken,
    body: { name: "Smoke Test" },
  });
  assert.equal(mint.status, 201, `Mint agent token failed: ${mint.text}`);

  return {
    agentToken: mint.json.token,
    tokenId: mint.json.tokenId,
    ownerJwt: idToken,
  };
}

function pickUnusedHighSerials(usedSerials, count = 2) {
  const picked = [];
  for (let candidate = 99999; candidate >= 1 && picked.length < count; candidate--) {
    if (!usedSerials.has(candidate)) {
      picked.push(candidate);
    }
  }
  assert.equal(picked.length, count, "Could not find unused serial numbers for smoke test");
  return picked;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const baseUrl = (opts.baseUrl || (opts.emulator ? DEFAULT_EMULATOR_HOSTING : "")).replace(
    /\/+$/,
    "",
  );
  if (!baseUrl) {
    throw new Error(
      "Missing target URL. Pass --base-url https://<project-id>.web.app (or set BOXWISE_BASE_URL, or use --emulator).",
    );
  }

  let agentToken = opts.token;
  let emulatorAuth = null;

  if (!agentToken && opts.emulator) {
    emulatorAuth = await provisionEmulatorAgentToken(baseUrl);
    agentToken = emulatorAuth.agentToken;
    console.log(`[0] Provisioned ephemeral Auth Emulator user & agent token (${agentToken.slice(0, 13)}...)`);
  }

  if (!agentToken) {
    throw new Error(
      "Missing agent token. Pass --token bxw_live_... (or set BOXWISE_AGENT_TOKEN, or use --emulator).",
    );
  }

  const modeLabel = opts.dryRun ? "DRY-RUN (read-only)" : "FULL SMOKE (write + move + cleanup)";
  console.log(`Starting Boxwise smoke test against ${baseUrl} [${modeLabel}]...`);

  const createdBoxIds = [];
  const createdRoomIds = [];

  try {
    // 1. Hosting SPA rewrites
    for (const route of ["/", "/overview", "/search"]) {
      const page = await rawFetch(`${baseUrl}${route}`);
      assert.equal(page.status, 200, `Expected HTTP 200 for ${route}, got ${page.status}`);
      assert.ok(
        page.text.includes('<div id="root">'),
        `Expected Expo SPA root HTML at ${route}`,
      );
    }
    console.log("[1] Verified Hosting SPA routes (/, /overview, /search) return HTTP 200");

    // 2. OpenAPI & interactive Scalar docs
    const openApiRes = await apiCall(baseUrl, "/api/v1/openapi.json");
    assert.equal(openApiRes.status, 200, `GET /api/v1/openapi.json failed: ${openApiRes.text}`);
    assert.equal(openApiRes.json?.openapi, "3.1.0");

    const docsRes = await rawFetch(`${baseUrl}/api/docs`);
    assert.equal(docsRes.status, 200, `GET /api/docs failed: ${docsRes.status}`);
    assert.ok(
      docsRes.text.includes("@scalar/api-reference"),
      "Expected Scalar API reference script in /api/docs",
    );
    console.log("[2] Verified GET /api/v1/openapi.json (3.1.0) and GET /api/docs");

    // 3. Agent auth baseline overview
    const initialOverview = await apiCall(baseUrl, "/api/v1/overview", { token: agentToken });
    assert.equal(
      initialOverview.status,
      200,
      `GET /api/v1/overview failed (${initialOverview.status}): ${initialOverview.text}`,
    );
    const initialTotals = initialOverview.json.totals;
    const usedSerials = new Set();
    for (const room of initialOverview.json.rooms || []) {
      for (const box of room.boxes || []) {
        usedSerials.add(box.serialNumber);
      }
    }
    console.log(
      `[3] Authenticated GET /api/v1/overview (${initialTotals.roomCount} rooms, ${initialTotals.boxCount} boxes, ${initialTotals.itemCount} items)`,
    );

    // 4. Privilege isolation check
    const tokenMintProbe = await apiCall(baseUrl, "/api/v1/auth/tokens", {
      method: "POST",
      token: agentToken,
      body: { name: "Unauthorized Probe" },
    });
    assert.equal(tokenMintProbe.status, 403);
    assert.equal(tokenMintProbe.json?.error?.code, "FORBIDDEN_FOR_AGENT_TOKEN");
    console.log("[4] Verified agent token privilege boundary (403 FORBIDDEN_FOR_AGENT_TOKEN)");

    if (opts.dryRun) {
      console.log("\nDRY-RUN SMOKE CHECKS PASSED (0 writes performed).");
      return;
    }

    // 5. Full non-destructive move scenario using unique suffix + high unused serials
    const suffix = Date.now();
    const [toSerial, fromSerial] = pickUnusedHighSerials(usedSerials, 2);

    const garageRes = await apiCall(baseUrl, "/api/v1/rooms", {
      method: "POST",
      token: agentToken,
      body: { name: `Smoke Garage ${suffix}` },
    });
    assert.equal(garageRes.status, 201, `Create source room failed: ${garageRes.text}`);
    const garageId = garageRes.json.room.id;
    createdRoomIds.push(garageId);

    const basementRes = await apiCall(baseUrl, "/api/v1/rooms", {
      method: "POST",
      token: agentToken,
      body: { name: `Smoke Basement ${suffix}` },
    });
    assert.equal(basementRes.status, 201, `Create dest room failed: ${basementRes.text}`);
    const basementId = basementRes.json.room.id;
    createdRoomIds.push(basementId);

    const fromBoxRes = await apiCall(baseUrl, "/api/v1/boxes", {
      method: "POST",
      token: agentToken,
      body: { roomId: garageId, serialNumber: fromSerial, label: "Smoke Source" },
    });
    assert.equal(fromBoxRes.status, 201, `Create source box failed: ${fromBoxRes.text}`);
    createdBoxIds.push(fromBoxRes.json.box.id);

    const toBoxRes = await apiCall(baseUrl, "/api/v1/boxes", {
      method: "POST",
      token: agentToken,
      body: { roomId: basementId, serialNumber: toSerial, label: "Smoke Target" },
    });
    assert.equal(toBoxRes.status, 201, `Create target box failed: ${toBoxRes.text}`);
    createdBoxIds.push(toBoxRes.json.box.id);

    const addItemsRes = await apiCall(baseUrl, `/api/v1/boxes/by-serial/${fromSerial}/items`, {
      method: "POST",
      token: agentToken,
      body: { names: ["Coleman camping stove", "Extension cord"] },
    });
    assert.equal(addItemsRes.status, 201, `Add items failed: ${addItemsRes.text}`);
    console.log(
      `[5] Seeded smoke rooms & boxes (#${fromSerial} -> #${toSerial}) with 2 items`,
    );

    const preMoveSearch = await apiCall(baseUrl, "/api/v1/items/search?q=stove+campng", {
      token: agentToken,
    });
    assert.equal(preMoveSearch.status, 200);
    assert.ok(
      preMoveSearch.json.matches.some(
        (m) => m.item.name === "Coleman camping stove" && m.box.serialNumber === fromSerial,
      ),
      `Expected fuzzy search 'stove campng' to locate Coleman camping stove in #${fromSerial}`,
    );

    const moveRes = await apiCall(baseUrl, "/api/v1/items/move", {
      method: "POST",
      token: agentToken,
      body: {
        fromSerialNumber: fromSerial,
        toSerialNumber: toSerial,
        itemQuery: "campng stove",
      },
    });
    assert.equal(moveRes.status, 200, `Move item failed: ${moveRes.text}`);
    assert.equal(moveRes.json.item.name, "Coleman camping stove");
    assert.equal(moveRes.json.fromBox.serialNumber, fromSerial);
    assert.equal(moveRes.json.toBox.serialNumber, toSerial);
    console.log(`[6] Executed POST /api/v1/items/move (#${fromSerial} -> #${toSerial})`);

    const fromItemsAfter = await apiCall(baseUrl, `/api/v1/boxes/by-serial/${fromSerial}/items`, {
      token: agentToken,
    });
    assert.equal(fromItemsAfter.status, 200);
    assert.deepEqual(
      fromItemsAfter.json.items.map((it) => it.name),
      ["Extension cord"],
    );

    const toItemsAfter = await apiCall(baseUrl, `/api/v1/boxes/by-serial/${toSerial}/items`, {
      token: agentToken,
    });
    assert.equal(toItemsAfter.status, 200);
    assert.deepEqual(
      toItemsAfter.json.items.map((it) => it.name),
      ["Coleman camping stove"],
    );

    const postMoveSearch = await apiCall(baseUrl, "/api/v1/items/search?q=camping+stove", {
      token: agentToken,
    });
    assert.equal(postMoveSearch.status, 200);
    assert.ok(
      postMoveSearch.json.matches.some(
        (m) => m.item.name === "Coleman camping stove" && m.box.serialNumber === toSerial,
      ),
      `Expected fuzzy search after move to report Box #${toSerial}`,
    );

    const wrongBoxHint = await apiCall(baseUrl, "/api/v1/items/move", {
      method: "POST",
      token: agentToken,
      body: {
        fromSerialNumber: fromSerial,
        toSerialNumber: toSerial,
        itemQuery: "Coleman camping stove",
      },
    });
    assert.equal(wrongBoxHint.status, 404);
    assert.equal(wrongBoxHint.json?.error?.code, "ITEM_NOT_IN_SOURCE_BOX");
    assert.ok(
      wrongBoxHint.json.error.details.foundInOtherBoxes.some(
        (entry) => entry.serialNumber === toSerial,
      ),
    );
    console.log("[7] Verified post-move listings, fuzzy search, and 404 ITEM_NOT_IN_SOURCE_BOX hint");

    if (!opts.keepData) {
      for (const boxId of createdBoxIds.splice(0).reverse()) {
        const delBox = await apiCall(baseUrl, `/api/v1/boxes/${boxId}?force=true`, {
          method: "DELETE",
          token: agentToken,
        });
        assert.equal(delBox.status, 200, `Failed to cleanup smoke box ${boxId}: ${delBox.text}`);
      }
      for (const roomId of createdRoomIds.splice(0).reverse()) {
        const delRoom = await apiCall(baseUrl, `/api/v1/rooms/${roomId}`, {
          method: "DELETE",
          token: agentToken,
        });
        assert.equal(delRoom.status, 200, `Failed to cleanup smoke room ${roomId}: ${delRoom.text}`);
      }

      const finalOverview = await apiCall(baseUrl, "/api/v1/overview", { token: agentToken });
      assert.equal(finalOverview.status, 200);
      assert.deepEqual(finalOverview.json.totals, initialTotals);
      console.log("[8] Cleaned up temporary smoke data and verified original inventory totals");
    }

    console.log("\nALL SMOKE CHECKS PASSED!");
  } finally {
    if (!opts.keepData) {
      for (const boxId of [...createdBoxIds].reverse()) {
        await apiCall(baseUrl, `/api/v1/boxes/${boxId}?force=true`, {
          method: "DELETE",
          token: agentToken,
        }).catch(() => {});
      }
      for (const roomId of [...createdRoomIds].reverse()) {
        await apiCall(baseUrl, `/api/v1/rooms/${roomId}`, {
          method: "DELETE",
          token: agentToken,
        }).catch(() => {});
      }
    }

    if (emulatorAuth) {
      await apiCall(baseUrl, `/api/v1/auth/tokens/${emulatorAuth.tokenId}`, {
        method: "DELETE",
        token: emulatorAuth.ownerJwt,
      }).catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error("SMOKE TEST FAILED:", err);
  process.exit(1);
});
