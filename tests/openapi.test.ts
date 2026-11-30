import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { createApp, getOpenApiDocument, getOpenApiYaml } from "../functions/src/app";
import type { BearerVerifier } from "../functions/src/middleware/auth";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OPENAPI_YAML_PATH = resolve(__dirname, "../openapi/boxwise-v1.openapi.yaml");

const EXPECTED_ENDPOINTS: Array<[string, string]> = [
  ["/api/v1/space/bootstrap", "post"],
  ["/api/v1/overview", "get"],
  ["/api/v1/rooms", "get"],
  ["/api/v1/rooms", "post"],
  ["/api/v1/rooms/{roomId}", "patch"],
  ["/api/v1/rooms/{roomId}", "delete"],
  ["/api/v1/rooms/{roomId}/boxes", "get"],
  ["/api/v1/boxes", "get"],
  ["/api/v1/boxes", "post"],
  ["/api/v1/boxes/by-serial/{serialNumber}", "get"],
  ["/api/v1/boxes/by-serial/{serialNumber}/items", "get"],
  ["/api/v1/boxes/by-serial/{serialNumber}/items", "post"],
  ["/api/v1/boxes/by-serial/{serialNumber}/items/remove", "post"],
  ["/api/v1/boxes/{boxId}", "get"],
  ["/api/v1/boxes/{boxId}", "patch"],
  ["/api/v1/boxes/{boxId}", "delete"],
  ["/api/v1/boxes/{boxId}/items", "get"],
  ["/api/v1/boxes/{boxId}/items", "post"],
  ["/api/v1/items/search", "get"],
  ["/api/v1/items/move", "post"],
  ["/api/v1/items/{itemId}", "patch"],
  ["/api/v1/items/{itemId}", "delete"],
  ["/api/v1/auth/tokens", "get"],
  ["/api/v1/auth/tokens", "post"],
  ["/api/v1/auth/tokens/{tokenId}", "delete"],
];

describe("D6-D8 OpenAPI contract & drift check", () => {
  it("matches committed openapi/boxwise-v1.openapi.yaml byte-for-byte", () => {
    const committed = readFileSync(OPENAPI_YAML_PATH, "utf8");
    const generated = getOpenApiYaml();
    assert.equal(committed, generated, "Run 'npm run openapi:generate' to update OpenAPI spec");
  });

  it("declares OpenAPI 3.1.0, BearerAuth, and all 25 /api/v1 endpoints", () => {
    const doc = getOpenApiDocument();
    assert.equal(doc.openapi, "3.1.0");
    assert.ok(doc.components?.securitySchemes?.BearerAuth);

    const paths = doc.paths ?? {};
    for (const [path, method] of EXPECTED_ENDPOINTS) {
      const pathItem = paths[path] as Record<string, unknown> | undefined;
      assert.ok(pathItem, `Missing path in OpenAPI spec: ${path}`);
      assert.ok(pathItem[method], `Missing method ${method.toUpperCase()} on ${path}`);
    }
  });

  it("serves live /api/v1/openapi.json and /api/docs without requiring auth", async () => {
    const app = createApp();

    const specRes = await app.request("/api/v1/openapi.json");
    assert.equal(specRes.status, 200);
    const specJson = (await specRes.json()) as { openapi: string };
    assert.equal(specJson.openapi, "3.1.0");

    const docsRes = await app.request("/api/docs");
    assert.equal(docsRes.status, 200);
    const docsHtml = await docsRes.text();
    assert.ok(docsHtml.includes("/api/v1/openapi.json"));
    assert.ok(docsHtml.includes("@scalar/api-reference"));
  });

  it("enforces 401 UNAUTHORIZED, 400 VALIDATION_ERROR, and 403 FORBIDDEN_FOR_AGENT_TOKEN", async () => {
    const unauthApp = createApp();

    const overviewRes = await unauthApp.request("/api/v1/overview");
    assert.equal(overviewRes.status, 401);
    const overviewBody = (await overviewRes.json()) as { error: { code: string } };
    assert.equal(overviewBody.error.code, "UNAUTHORIZED");

    const bySerialRes = await unauthApp.request("/api/v1/boxes/by-serial/3");
    assert.equal(bySerialRes.status, 401);

    const unauthMoveRes = await unauthApp.request("/api/v1/items/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fromSerialNumber: 3,
        toSerialNumber: 5,
        itemQuery: "camping stove",
      }),
    });
    assert.equal(unauthMoveRes.status, 401);

    const mockAgentVerifier: BearerVerifier = async () => ({
      actorType: "agent",
      uid: "uid_test",
      spaceId: "uid_test",
      tokenId: "tok_test",
      scopes: ["inventory:read", "inventory:write"],
    });
    const authedApp = createApp({ verifyBearer: mockAgentVerifier });

    const sameSerialMoveRes = await authedApp.request("/api/v1/items/move", {
      method: "POST",
      headers: {
        Authorization: "Bearer bxw_live_mock",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        fromSerialNumber: 3,
        toSerialNumber: 3,
        itemQuery: "camping stove",
      }),
    });
    assert.equal(sameSerialMoveRes.status, 400);
    const validationBody = (await sameSerialMoveRes.json()) as { error: { code: string } };
    assert.equal(validationBody.error.code, "VALIDATION_ERROR");

    const badSerialParamRes = await authedApp.request("/api/v1/boxes/by-serial/0", {
      headers: { Authorization: "Bearer bxw_live_mock" },
    });
    assert.equal(badSerialParamRes.status, 400);
    const badSerialBody = (await badSerialParamRes.json()) as { error: { code: string } };
    assert.equal(badSerialBody.error.code, "VALIDATION_ERROR");

    for (const [method, path, body] of [
      ["GET", "/api/v1/auth/tokens", undefined],
      ["POST", "/api/v1/auth/tokens", JSON.stringify({ name: "JARVIS" })],
      ["DELETE", "/api/v1/auth/tokens/tok_123", undefined],
      ["POST", "/api/v1/space/bootstrap", JSON.stringify({})],
    ] as const) {
      const res = await authedApp.request(path, {
        method,
        headers: {
          Authorization: "Bearer bxw_live_mock",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body } : {}),
      });
      assert.equal(res.status, 403, `Expected 403 for agent token on ${method} ${path}`);
      const err = (await res.json()) as { error: { code: string } };
      assert.equal(err.error.code, "FORBIDDEN_FOR_AGENT_TOKEN");
    }
  });
});
