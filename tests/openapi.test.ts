import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { createApp, getOpenApiDocument, getOpenApiYaml } from "../functions/src/app";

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

  it("serves live /api/v1/openapi.json and /api/docs", async () => {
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

  it("returns 501 NOT_IMPLEMENTED stubs for valid requests and 400 VALIDATION_ERROR for invalid payloads", async () => {
    const app = createApp();

    const overviewRes = await app.request("/api/v1/overview");
    assert.equal(overviewRes.status, 501);
    const overviewBody = (await overviewRes.json()) as { error: { code: string } };
    assert.equal(overviewBody.error.code, "NOT_IMPLEMENTED");

    const bySerialRes = await app.request("/api/v1/boxes/by-serial/3");
    assert.equal(bySerialRes.status, 501);

    const validMoveRes = await app.request("/api/v1/items/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fromSerialNumber: 3,
        toSerialNumber: 5,
        itemQuery: "camping stove",
      }),
    });
    assert.equal(validMoveRes.status, 501);

    const sameSerialMoveRes = await app.request("/api/v1/items/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fromSerialNumber: 3,
        toSerialNumber: 3,
        itemQuery: "camping stove",
      }),
    });
    assert.equal(sameSerialMoveRes.status, 400);
    const validationBody = (await sameSerialMoveRes.json()) as { error: { code: string } };
    assert.equal(validationBody.error.code, "VALIDATION_ERROR");

    const badSerialParamRes = await app.request("/api/v1/boxes/by-serial/0");
    assert.equal(badSerialParamRes.status, 400);
    const badSerialBody = (await badSerialParamRes.json()) as { error: { code: string } };
    assert.equal(badSerialBody.error.code, "VALIDATION_ERROR");
  });
});
