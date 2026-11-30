import type { Context, Handler } from "hono";
import { ErrorEnvelopeSchema } from "../../../shared/schemas";

export const AUTH_SECURITY = [{ BearerAuth: [] }];

export function errorResponse(description: string) {
  return {
    description,
    content: {
      "application/json": {
        schema: ErrorEnvelopeSchema,
      },
    },
  };
}

export const notImplementedHandler: Handler = (c: Context) => {
  return c.json(
    {
      error: {
        code: "NOT_IMPLEMENTED" as const,
        message: "Endpoint stub — implementation arrives in Phase 2.",
      },
    },
    501,
  );
};

/**
 * Returns the Phase 1 501 stub handler typed as `never` so `app.openapi()`
 * accepts it for any route signature without adding synthetic 501 responses
 * to the generated OpenAPI specification.
 */
export function stubHandler(): never {
  return notImplementedHandler as never;
}
