import { OpenAPIHono } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { stringify as stringifyYaml } from "yaml";
import { ApiError, toErrorBody } from "./errors";
import {
  createAuthMiddleware,
  createDefaultBearerVerifier,
  type AppVariables,
  type BearerVerifier,
  type BoxwiseApp,
} from "./middleware/auth";
import { registerBoxRoutes } from "./routes/boxes";
import { registerItemRoutes } from "./routes/items";
import { registerOverviewRoutes } from "./routes/overview";
import { registerRoomRoutes } from "./routes/rooms";
import { registerSpaceRoutes } from "./routes/space";
import { registerTokenRoutes } from "./routes/tokens";
import { getDb, getFirebaseAuth } from "./services/firebase";
import { InventoryService } from "./services/inventory";
import { AgentTokenService } from "./services/tokens";

const OPENAPI_CONFIG = {
  openapi: "3.1.0",
  info: {
    title: "Boxwise Agent & App API",
    version: "1.0.0",
    description:
      "REST API for Boxwise home storage management. Shared between the Expo UI and external voice/text agents (e.g., JARVIS).",
  },
  servers: [
    {
      url: "https://<project-id>.web.app",
      description: "Production Firebase Hosting origin",
    },
    {
      url: "http://localhost:5000",
      description: "Local Firebase Hosting emulator",
    },
  ],
  tags: [
    { name: "Space", description: "User-to-space initialization" },
    { name: "Overview", description: "Whole-space visual overview summary" },
    { name: "Rooms", description: "Room management" },
    { name: "Boxes", description: "Box CRUD and space-global serial lookup" },
    { name: "Items", description: "Item CRUD, fuzzy search, and atomic move" },
    { name: "Agent Tokens", description: "Revocable bxw_live_ personal access tokens (User JWT only)" },
  ],
};

const SCALAR_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Boxwise API Reference</title>
  </head>
  <body>
    <script id="api-reference" data-url="/api/v1/openapi.json"></script>
    <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
  </body>
</html>
`;

export interface CreateAppOptions {
  verifyBearer?: BearerVerifier;
  tokenService?: AgentTokenService;
  inventoryService?: InventoryService;
}

export function createApp(options: CreateAppOptions = {}): BoxwiseApp {
  const verifyBearer =
    options.verifyBearer ??
    createDefaultBearerVerifier(() => ({
      db: getDb(),
      auth: getFirebaseAuth(),
    }));
  const tokenService = options.tokenService ?? new AgentTokenService(getDb);
  const inventoryService = options.inventoryService ?? new InventoryService(getDb);

  const app = new OpenAPIHono<{ Variables: AppVariables }>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(
          toErrorBody(
            "VALIDATION_ERROR",
            result.error.issues.map((issue) => issue.message).join("; ") || "Invalid request",
            { issues: result.error.issues },
          ),
          400,
        );
      }
      return undefined;
    },
  });

  app.openAPIRegistry.registerComponent("securitySchemes", "BearerAuth", {
    type: "http",
    scheme: "bearer",
    bearerFormat: "bxw_live_... or Firebase ID JWT",
    description: "Use a revocable `bxw_live_...` agent token or a Firebase ID JWT.",
  });

  app.use(
    "/api/*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Authorization", "Content-Type"],
    }),
  );

  app.use("/api/v1/*", createAuthMiddleware(verifyBearer));

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json(toErrorBody(err.code, err.message, err.details), err.status);
    }
    if (err instanceof HTTPException) {
      if (err.status === 400) {
        return c.json(toErrorBody("VALIDATION_ERROR", err.message || "Malformed request body."), 400);
      }
      if (err.status === 401) {
        return c.json(toErrorBody("UNAUTHORIZED", err.message || "Unauthorized."), 401);
      }
      if (err.status === 403) {
        return c.json(toErrorBody("FORBIDDEN", err.message || "Forbidden."), 403);
      }
      if (err.status === 404) {
        return c.json(toErrorBody("ITEM_NOT_FOUND", err.message || "Not found."), 404);
      }
    }
    console.error("Unhandled API error:", err);
    return c.json(toErrorBody("INTERNAL_ERROR", "Internal server error."), 500);
  });

  app.notFound((c) => c.json(toErrorBody("ITEM_NOT_FOUND", "Endpoint not found."), 404));

  registerSpaceRoutes(app, tokenService);
  registerOverviewRoutes(app, inventoryService);
  registerRoomRoutes(app, inventoryService);
  registerBoxRoutes(app, inventoryService);
  registerItemRoutes(app, inventoryService);
  registerTokenRoutes(app, tokenService);

  app.get("/api/v1/openapi.json", (c) => c.json(app.getOpenAPI31Document(OPENAPI_CONFIG)));
  app.get("/api/docs", (c) => c.html(SCALAR_HTML));

  return app;
}

export function getOpenApiDocument(app: BoxwiseApp = createApp()) {
  return app.getOpenAPI31Document(OPENAPI_CONFIG);
}

export function getOpenApiYaml(app: BoxwiseApp = createApp()): string {
  const doc = getOpenApiDocument(app);
  const header = "# Auto-generated by scripts/generate-openapi.ts — DO NOT EDIT MANUALLY.\n";
  return header + stringifyYaml(doc, { sortMapEntries: false, lineWidth: 120, aliasDuplicateObjects: false });
}
