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
