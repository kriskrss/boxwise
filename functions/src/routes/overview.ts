import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { OverviewResponseSchema } from "../../../shared/schemas";
import { AUTH_SECURITY, errorResponse, stubHandler } from "./helpers";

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

export function registerOverviewRoutes(app: OpenAPIHono) {
  app.openapi(getOverviewRoute, stubHandler());
}
