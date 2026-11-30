import assert from "node:assert/strict";

const AUTH_BASE = "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1";
const FIRESTORE_DOC_BASE =
  "http://127.0.0.1:8080/v1/projects/demo-boxwise/databases/(default)/documents";
const API_ORIGIN = "http://127.0.0.1:5001/demo-boxwise/us-central1/api";

async function jsonFetch(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let json = null;
  if (text.length > 0) {
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
  }
  return { status: res.status, headers: res.headers, json, text };
}

async function apiCall(path, { method = "GET", token, body, logLabel } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const res = await jsonFetch(`${API_ORIGIN}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  if (logLabel) {
    console.log(`\n=== ${logLabel} ===`);
    console.log(`REQUEST: ${method} ${path}`);
    if (body !== undefined) {
      console.log(`REQUEST BODY: ${JSON.stringify(body)}`);
    }
    console.log(`RESPONSE (${res.status}): ${JSON.stringify(res.json, null, 2)}`);
  }

  return res;
}

async function createEmulatorUser(email, password) {
  const res = await jsonFetch(`${AUTH_BASE}/accounts:signUp?key=fake-api-key`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(res.status, 200, `Failed to sign up emulator user ${email}: ${res.text}`);
  return res.json;
}

async function main() {
  console.log("Starting Boxwise Phase 2 E2E test against Firebase Emulators...");

  // 1. Create owner user in Auth Emulator and bootstrap space
  const owner = await createEmulatorUser("owner@boxwise.test", "passwordless-e2e-test");
  const ownerJwt = owner.idToken;
  const uid = owner.localId;

  const bootstrapRes = await apiCall("/api/v1/space/bootstrap", {
    method: "POST",
    token: ownerJwt,
    body: {},
  });
  assert.equal(bootstrapRes.status, 200);
  assert.equal(bootstrapRes.json.space.id, uid);
  assert.equal(bootstrapRes.json.space.ownerUid, uid);
  assert.equal(bootstrapRes.json.space.nextBoxSerial, 1);
  console.log(`[1] Bootstrapped space '${bootstrapRes.json.space.id}' for ${owner.email}`);

  // 2. Mint bxw_live_ agent token as user, verify list, then drop user JWT for inventory steps
  const mintRes = await apiCall("/api/v1/auth/tokens", {
    method: "POST",
    token: ownerJwt,
    body: { name: "JARVIS" },
  });
  assert.equal(mintRes.status, 201);
  const agentToken = mintRes.json.token;
  const tokenId = mintRes.json.tokenId;
  assert.match(agentToken, /^bxw_live_[A-Za-z0-9_-]{43}$/);

  const listTokensRes = await apiCall("/api/v1/auth/tokens", { token: ownerJwt });
  assert.equal(listTokensRes.status, 200);
  assert.equal(listTokensRes.json.tokens.length, 1);
  assert.equal(listTokensRes.json.tokens[0].tokenPrefix, agentToken.slice(0, 13));
  assert.equal("tokenHash" in listTokensRes.json.tokens[0], false);
  console.log(`[2] Minted agent token ${mintRes.json.tokenPrefix}... (${tokenId})`);

  // 3. Create rooms ("Garage", "Basement") and check duplicate conflict
  const garageRes = await apiCall("/api/v1/rooms", {
    method: "POST",
    token: agentToken,
    body: { name: "Garage" },
  });
  assert.equal(garageRes.status, 201);
  const garageId = garageRes.json.room.id;

  const basementRes = await apiCall("/api/v1/rooms", {
    method: "POST",
    token: agentToken,
    body: { name: "Basement" },
  });
  assert.equal(basementRes.status, 201);
  const basementId = basementRes.json.room.id;

  const dupRoomRes = await apiCall("/api/v1/rooms", {
    method: "POST",
    token: agentToken,
    body: { name: "  garage  " },
  });
  assert.equal(dupRoomRes.status, 409);
  assert.equal(dupRoomRes.json.error.code, "ROOM_NAME_CONFLICT");

  const listRoomsRes = await apiCall("/api/v1/rooms", { token: agentToken });
  assert.equal(listRoomsRes.status, 200);
  assert.equal(listRoomsRes.json.rooms.length, 2);
  console.log(`[3] Created rooms Garage (${garageId}) and Basement (${basementId})`);

  // 4. Create boxes & verify D4 space-global serial invariants
  const autoBox1Res = await apiCall("/api/v1/boxes", {
    method: "POST",
    token: agentToken,
    body: { roomName: "Garage", label: "Auto One" },
  });
  assert.equal(autoBox1Res.status, 201);
  assert.equal(autoBox1Res.json.box.serialNumber, 1);

  const box3Res = await apiCall("/api/v1/boxes", {
    method: "POST",
    token: agentToken,
    body: { roomName: "Garage", serialNumber: 3, label: "Outdoor gear" },
  });
  assert.equal(box3Res.status, 201);
  assert.equal(box3Res.json.box.serialNumber, 3);

  const box5Res = await apiCall("/api/v1/boxes", {
    method: "POST",
    token: agentToken,
    body: { roomId: basementId, serialNumber: 5, label: "Camping" },
  });
  assert.equal(box5Res.status, 201);
  assert.equal(box5Res.json.box.serialNumber, 5);

  const conflictBoxRes = await apiCall("/api/v1/boxes", {
    method: "POST",
    token: agentToken,
    body: { roomName: "Basement", serialNumber: 3 },
  });
  assert.equal(conflictBoxRes.status, 409);
  assert.equal(conflictBoxRes.json.error.code, "SERIAL_CONFLICT");

  const autoBox6Res = await apiCall("/api/v1/boxes", {
    method: "POST",
    token: agentToken,
    body: { roomName: "Basement", label: "Auto Six" },
  });
  assert.equal(autoBox6Res.status, 201);
  assert.equal(autoBox6Res.json.box.serialNumber, 6);

  const getBox3Res = await apiCall("/api/v1/boxes/by-serial/3", { token: agentToken });
  assert.equal(getBox3Res.status, 200);
  assert.equal(getBox3Res.json.room.name, "Garage");

  const missingBoxRes = await apiCall("/api/v1/boxes/by-serial/99", { token: agentToken });
  assert.equal(missingBoxRes.status, 404);
  assert.equal(missingBoxRes.json.error.code, "BOX_SERIAL_NOT_FOUND");
  console.log("[4] Verified auto serials (#1, #6), explicit serials (#3, #5), and conflict checks");

  // 5. Add items to Box #3
  const addItemsRes = await apiCall("/api/v1/boxes/by-serial/3/items", {
    method: "POST",
    token: agentToken,
    body: { names: ["Coleman camping stove", "Extension cord"] },
  });
  assert.equal(addItemsRes.status, 201);
  assert.equal(addItemsRes.json.items.length, 2);
  console.log("[5] Added 'Coleman camping stove' and 'Extension cord' to Box #3");

  // 6. Fuzzy search with reversed word order + typo
  const searchTypoRes = await apiCall("/api/v1/items/search?q=stove+campng", {
    token: agentToken,
  });
  assert.equal(searchTypoRes.status, 200);
  assert.equal(searchTypoRes.json.matches[0].item.name, "Coleman camping stove");
  assert.equal(searchTypoRes.json.matches[0].box.serialNumber, 3);
  assert.equal(searchTypoRes.json.matches[0].room.name, "Garage");
  console.log("[6] Verified fuzzy search 'stove campng' -> Box #3 (Garage)");

  // 7. Owner's move sentence: move "Coleman camping stove" from box 3 to box 5
  const moveOkRes = await apiCall("/api/v1/items/move", {
    method: "POST",
    token: agentToken,
    body: { fromSerialNumber: 3, toSerialNumber: 5, itemQuery: "campng stove" },
    logLabel: "E2E MOVE SCENARIO 1: Move 'campng stove' from Box #3 to Box #5 (200 OK)",
  });
  assert.equal(moveOkRes.status, 200);
  assert.equal(moveOkRes.json.item.name, "Coleman camping stove");
  assert.equal(moveOkRes.json.fromBox.serialNumber, 3);
  assert.equal(moveOkRes.json.fromBox.room.name, "Garage");
  assert.equal(moveOkRes.json.toBox.serialNumber, 5);
  assert.equal(moveOkRes.json.toBox.room.name, "Basement");
  const movedStoveId = moveOkRes.json.item.id;

  // 8. Verify post-move state across box listings, search, and overview
  const box3ItemsAfter = await apiCall("/api/v1/boxes/by-serial/3/items", { token: agentToken });
  assert.equal(box3ItemsAfter.status, 200);
  assert.equal(box3ItemsAfter.json.items.length, 1);
  assert.equal(box3ItemsAfter.json.items[0].name, "Extension cord");

  const box5ItemsAfter = await apiCall("/api/v1/boxes/by-serial/5/items", { token: agentToken });
  assert.equal(box5ItemsAfter.status, 200);
  assert.equal(box5ItemsAfter.json.items.length, 1);
  assert.equal(box5ItemsAfter.json.items[0].name, "Coleman camping stove");

  const searchAfterMove = await apiCall("/api/v1/items/search?q=camping+stove", {
    token: agentToken,
  });
  assert.equal(searchAfterMove.status, 200);
  assert.equal(searchAfterMove.json.matches[0].box.serialNumber, 5);
  assert.equal(searchAfterMove.json.matches[0].room.name, "Basement");

  const overviewRes = await apiCall("/api/v1/overview", { token: agentToken });
  assert.equal(overviewRes.status, 200);
  assert.equal(overviewRes.json.totals.roomCount, 2);
  assert.equal(overviewRes.json.totals.boxCount, 4);
  assert.equal(overviewRes.json.totals.itemCount, 2);

  // 8b. Wrong-box hint: trying to move stove again from Box #3 -> 404 ITEM_NOT_IN_SOURCE_BOX
  const wrongBoxRes = await apiCall("/api/v1/items/move", {
    method: "POST",
    token: agentToken,
    body: { fromSerialNumber: 3, toSerialNumber: 5, itemQuery: "Coleman camping stove" },
    logLabel: "E2E MOVE SCENARIO 2: Wrong-box hint (404 ITEM_NOT_IN_SOURCE_BOX)",
  });
  assert.equal(wrongBoxRes.status, 404);
  assert.equal(wrongBoxRes.json.error.code, "ITEM_NOT_IN_SOURCE_BOX");
  assert.ok(wrongBoxRes.json.error.details.foundInOtherBoxes.length >= 1);
  assert.equal(wrongBoxRes.json.error.details.foundInOtherBoxes[0].serialNumber, 5);
  assert.equal(wrongBoxRes.json.error.details.foundInOtherBoxes[0].roomName, "Basement");

  // 9. Ambiguous match (409 AMBIGUOUS_ITEM_MATCH) + retry by itemId
  const addHdmiRes = await apiCall("/api/v1/boxes/by-serial/5/items", {
    method: "POST",
    token: agentToken,
    body: { names: ["HDMI cable 6ft", "HDMI cable 10ft"] },
  });
  assert.equal(addHdmiRes.status, 201);

  const ambiguousRes = await apiCall("/api/v1/items/move", {
    method: "POST",
    token: agentToken,
    body: { fromSerialNumber: 5, toSerialNumber: 3, itemQuery: "hdmi cable" },
    logLabel: "E2E MOVE SCENARIO 3a: Ambiguous item match (409 AMBIGUOUS_ITEM_MATCH)",
  });
  assert.equal(ambiguousRes.status, 409);
  assert.equal(ambiguousRes.json.error.code, "AMBIGUOUS_ITEM_MATCH");
  assert.equal(ambiguousRes.json.error.details.candidates.length, 2);
  const chosenItemId = ambiguousRes.json.error.details.candidates[0].itemId;

  const retryMoveRes = await apiCall("/api/v1/items/move", {
    method: "POST",
    token: agentToken,
    body: { itemId: chosenItemId, toSerialNumber: 3 },
    logLabel: "E2E MOVE SCENARIO 3b: Clarified retry by itemId (200 OK)",
  });
  assert.equal(retryMoveRes.status, 200);
  assert.equal(retryMoveRes.json.item.id, chosenItemId);
  assert.equal(retryMoveRes.json.toBox.serialNumber, 3);

  // 9b. Remaining CRUD checks (PATCH item/box/room, remove item, force delete box, delete empty room)
  const patchItemRes = await apiCall(`/api/v1/items/${movedStoveId}`, {
    method: "PATCH",
    token: agentToken,
    body: { name: "Coleman 2-burner camping stove" },
  });
  assert.equal(patchItemRes.status, 200);
  assert.equal(patchItemRes.json.item.name, "Coleman 2-burner camping stove");

  const removeCordRes = await apiCall("/api/v1/boxes/by-serial/3/items/remove", {
    method: "POST",
    token: agentToken,
    body: { itemQuery: "extension cord" },
  });
  assert.equal(removeCordRes.status, 200);
  assert.equal(removeCordRes.json.deleted, true);

  const patchBox1Res = await apiCall(`/api/v1/boxes/${autoBox1Res.json.box.id}`, {
    method: "PATCH",
    token: agentToken,
    body: { roomName: "Basement", serialNumber: 12, label: "Moved Bin" },
  });
  assert.equal(patchBox1Res.status, 200);
  assert.equal(patchBox1Res.json.box.serialNumber, 12);
  assert.equal(patchBox1Res.json.room.name, "Basement");

  const deleteNonEmptyBoxRes = await apiCall(`/api/v1/boxes/${box5Res.json.box.id}`, {
    method: "DELETE",
    token: agentToken,
  });
  assert.equal(deleteNonEmptyBoxRes.status, 409);
  assert.equal(deleteNonEmptyBoxRes.json.error.code, "BOX_NOT_EMPTY");

  const deleteForceBoxRes = await apiCall(`/api/v1/boxes/${box5Res.json.box.id}?force=true`, {
    method: "DELETE",
    token: agentToken,
  });
  assert.equal(deleteForceBoxRes.status, 200);
  assert.equal(deleteForceBoxRes.json.deleted, true);
  assert.equal(deleteForceBoxRes.json.deletedItemCount, 2);

  const deleteNonEmptyRoomRes = await apiCall(`/api/v1/rooms/${garageId}`, {
    method: "DELETE",
    token: agentToken,
  });
  assert.equal(deleteNonEmptyRoomRes.status, 409);
  assert.equal(deleteNonEmptyRoomRes.json.error.code, "ROOM_NOT_EMPTY");

  const atticRes = await apiCall("/api/v1/rooms", {
    method: "POST",
    token: agentToken,
    body: { name: "Attic" },
  });
  assert.equal(atticRes.status, 201);
  const renameAtticRes = await apiCall(`/api/v1/rooms/${atticRes.json.room.id}`, {
    method: "PATCH",
    token: agentToken,
    body: { name: "Loft", sortOrder: 10 },
  });
  assert.equal(renameAtticRes.status, 200);
  assert.equal(renameAtticRes.json.room.name, "Loft");
  const deleteLoftRes = await apiCall(`/api/v1/rooms/${atticRes.json.room.id}`, {
    method: "DELETE",
    token: agentToken,
  });
  assert.equal(deleteLoftRes.status, 200);
  console.log("[9b] Verified remaining CRUD endpoints (PATCH/DELETE boxes, items, rooms)");

  // 10. Privilege isolation & token revocation
  for (const [method, path, body] of [
    ["POST", "/api/v1/auth/tokens", { name: "Rogue" }],
    ["GET", "/api/v1/auth/tokens", undefined],
    ["DELETE", `/api/v1/auth/tokens/${tokenId}`, undefined],
    ["POST", "/api/v1/space/bootstrap", {}],
  ]) {
    const res = await apiCall(path, { method, token: agentToken, body });
    assert.equal(res.status, 403);
    assert.equal(res.json.error.code, "FORBIDDEN_FOR_AGENT_TOKEN");
  }

  const revokeRes = await apiCall(`/api/v1/auth/tokens/${tokenId}`, {
    method: "DELETE",
    token: ownerJwt,
  });
  assert.equal(revokeRes.status, 200);
  assert.equal(revokeRes.json.revoked, true);

  const afterRevokeRes = await apiCall("/api/v1/overview", { token: agentToken });
  assert.equal(afterRevokeRes.status, 401);
  assert.equal(afterRevokeRes.json.error.code, "UNAUTHORIZED");
  console.log("[10] Verified agent token privilege boundary (403) and immediate revocation (401)");

  // 11. Firestore Security Rules verification (D3)
  const ownerReadRooms = await jsonFetch(`${FIRESTORE_DOC_BASE}/spaces/${uid}/rooms`, {
    headers: { Authorization: `Bearer ${ownerJwt}` },
  });
  assert.equal(ownerReadRooms.status, 200, `Expected owner Firestore read 200, got ${ownerReadRooms.status}: ${ownerReadRooms.text}`);

  const ownerWriteRooms = await jsonFetch(`${FIRESTORE_DOC_BASE}/spaces/${uid}/rooms`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ownerJwt}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields: { name: { stringValue: "Unauthorized Client Room" } } }),
  });
  assert.equal(ownerWriteRooms.status, 403, `Expected client write 403, got ${ownerWriteRooms.status}`);

  const stranger = await createEmulatorUser("stranger@boxwise.test", "stranger-test-pass");
  const strangerReadRooms = await jsonFetch(`${FIRESTORE_DOC_BASE}/spaces/${uid}/rooms`, {
    headers: { Authorization: `Bearer ${stranger.idToken}` },
  });
  assert.equal(strangerReadRooms.status, 403, `Expected non-member read 403, got ${strangerReadRooms.status}`);

  const ownerReadTokens = await jsonFetch(`${FIRESTORE_DOC_BASE}/agentTokens`, {
    headers: { Authorization: `Bearer ${ownerJwt}` },
  });
  assert.equal(ownerReadTokens.status, 403, `Expected agentTokens read 403, got ${ownerReadTokens.status}`);
  console.log("[11] Verified Firestore Security Rules: owner read 200, client write 403, non-member 403, agentTokens 403");

  // 12. Live OpenAPI & Docs endpoints
  const openApiRes = await apiCall("/api/v1/openapi.json");
  assert.equal(openApiRes.status, 200);
  assert.equal(openApiRes.json.openapi, "3.1.0");

  const docsRes = await jsonFetch(`${API_ORIGIN}/api/docs`);
  assert.equal(docsRes.status, 200);
  assert.ok(docsRes.text.includes("@scalar/api-reference"));
  console.log("[12] Verified GET /api/v1/openapi.json and GET /api/docs");

  console.log("\nALL E2E ASSERTIONS PASSED!");
}

main().catch((err) => {
  console.error("E2E TEST FAILED:", err);
  process.exit(1);
});
