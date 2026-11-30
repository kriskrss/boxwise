import { createRoute } from "@hono/zod-openapi";
import { BootstrapSpaceRequestSchema, BootstrapSpaceResponseSchema } from "../../../shared/schemas";
import { requireUserActor, type BoxwiseApp } from "../middleware/auth";
import type { AgentTokenService } from "../services/tokens";
import { AUTH_SECURITY, errorResponse } from "./helpers";

export const bootstrapSpaceRoute = createRoute({
  method: "post",
  path: "/api/v1/space/bootstrap",
  tags: ["Space"],
  summary: "Bootstrap user mapping and default space",
  description: "Ensures users/{uid} and spaces/{spaceId} exist on first sign-in.",
  security: AUTH_SECURITY,
  request: {
    body: {
      required: false,
      content: {
        "application/json": {
          schema: BootstrapSpaceRequestSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Existing or newly bootstrapped space",
      content: {
        "application/json": {
          schema: BootstrapSpaceResponseSchema,
        },
      },
    },
    401: errorResponse("Unauthorized"),
    403: errorResponse("Forbidden for agent token"),
  },
});

export function registerSpaceRoutes(app: BoxwiseApp, tokenService: AgentTokenService) {
  app.openapi(bootstrapSpaceRoute, async (c) => {
    const auth = requireUserActor(c);
    const space = await tokenService.bootstrapSpace(auth.uid, auth.email ?? null);
    return c.json({ space }, 200);
  });
}
