import { createRoute, z, type OpenAPIHono } from "@hono/zod-openapi";
import {
  CreateAgentTokenRequestSchema,
  CreateAgentTokenResponseSchema,
  EntityIdSchema,
  ListAgentTokensResponseSchema,
  RevokeAgentTokenResponseSchema,
} from "../../../shared/schemas";
import { AUTH_SECURITY, errorResponse, stubHandler } from "./helpers";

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

export function registerTokenRoutes(app: OpenAPIHono) {
  app.openapi(listAgentTokensRoute, stubHandler());
  app.openapi(createAgentTokenRoute, stubHandler());
  app.openapi(revokeAgentTokenRoute, stubHandler());
}
