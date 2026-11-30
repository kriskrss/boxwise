import { createRoute } from "@hono/zod-openapi";
import { OverviewResponseSchema } from "../../../shared/schemas";
import type { BoxwiseApp } from "../middleware/auth";
import type { InventoryService } from "../services/inventory";
import { AUTH_SECURITY, errorResponse } from "./helpers";

export const getOverviewRoute = createRoute({
  method: "get",
  path: "/api/v1/overview",
  tags: ["Overview"],
  summary: "Get whole-space storage overview",
  description: "Returns summary totals, rooms, and boxes with item counts for UI overview and agent context.",
  security: AUTH_SECURITY,
  responses: {
    200: {
      description: "Space storage overview",
      content: {
        "application/json": {
          schema: OverviewResponseSchema,
        },
      },
    },
    401: errorResponse("Unauthorized"),
  },
});

export function registerOverviewRoutes(app: BoxwiseApp, inventoryService: InventoryService) {
  app.openapi(getOverviewRoute, async (c) => {
    const auth = c.get("auth");
    const overview = await inventoryService.getOverview(auth.spaceId);
    return c.json(overview, 200);
  });
}
