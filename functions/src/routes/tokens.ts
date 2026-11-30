import { createRoute, z } from "@hono/zod-openapi";
import {
  CreateAgentTokenRequestSchema,
  CreateAgentTokenResponseSchema,
  EntityIdSchema,
  ListAgentTokensResponseSchema,
  RevokeAgentTokenResponseSchema,
} from "../../../shared/schemas";
import { requireUserActor, type BoxwiseApp } from "../middleware/auth";
import type { AgentTokenService } from "../services/tokens";
import { AUTH_SECURITY, errorResponse } from "./helpers";

const TokenIdParamsSchema = z.object({
  tokenId: EntityIdSchema,
});

export const listAgentTokensRoute = createRoute({
  method: "get",
  path: "/api/v1/auth/tokens",
  tags: ["Agent Tokens"],
  summary: "List agent tokens (User Firebase JWT only)",
  security: AUTH_SECURITY,
  responses: {
    200: {
      description: "Token prefixes and usage metadata",
      content: { "application/json": { schema: ListAgentTokensResponseSchema } },
    },
    401: errorResponse("Unauthorized"),
    403: errorResponse("Agent tokens cannot manage tokens (FORBIDDEN_FOR_AGENT_TOKEN)"),
  },
});

export const createAgentTokenRoute = createRoute({
  method: "post",
  path: "/api/v1/auth/tokens",
  tags: ["Agent Tokens"],
  summary: "Mint a new revocable bxw_live_ agent token (User Firebase JWT only)",
  security: AUTH_SECURITY,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: CreateAgentTokenRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Token minted; plaintext token returned once",
      content: { "application/json": { schema: CreateAgentTokenResponseSchema } },
    },
    400: errorResponse("Validation error"),
    401: errorResponse("Unauthorized"),
    403: errorResponse("Agent tokens cannot mint tokens (FORBIDDEN_FOR_AGENT_TOKEN)"),
  },
});

export const revokeAgentTokenRoute = createRoute({
  method: "delete",
  path: "/api/v1/auth/tokens/{tokenId}",
  tags: ["Agent Tokens"],
  summary: "Revoke an agent token immediately (User Firebase JWT only)",
  security: AUTH_SECURITY,
  request: {
    params: TokenIdParamsSchema,
  },
  responses: {
    200: {
      description: "Token revoked",
      content: { "application/json": { schema: RevokeAgentTokenResponseSchema } },
    },
    401: errorResponse("Unauthorized"),
    403: errorResponse("Agent tokens cannot revoke tokens (FORBIDDEN_FOR_AGENT_TOKEN)"),
    404: errorResponse("Token not found"),
  },
});

export function registerTokenRoutes(app: BoxwiseApp, tokenService: AgentTokenService) {
  app.openapi(listAgentTokensRoute, async (c) => {
    const auth = requireUserActor(c);
    const tokens = await tokenService.listTokens(auth.uid, auth.spaceId);
    return c.json({ tokens }, 200);
  });

  app.openapi(createAgentTokenRoute, async (c) => {
    const auth = requireUserActor(c);
    const body = c.req.valid("json");
    const created = await tokenService.createToken(auth.uid, auth.spaceId, body.name);
    return c.json(created, 201);
  });

  app.openapi(revokeAgentTokenRoute, async (c) => {
    const auth = requireUserActor(c);
    const { tokenId } = c.req.valid("param");
    const result = await tokenService.revokeToken(auth.uid, auth.spaceId, tokenId);
    return c.json(result, 200);
  });
}
