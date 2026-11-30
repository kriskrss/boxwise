import { createRoute, z } from "@hono/zod-openapi";
import {
  BoxDetailResponseSchema,
  BoxItemsResponseSchema,
  BoxSerialParamSchema,
  BoxWithRoomResponseSchema,
  CreateBoxRequestSchema,
  DeleteBoxQuerySchema,
  DeleteBoxResponseSchema,
  EntityIdSchema,
  ListBoxesQuerySchema,
  ListBoxesResponseSchema,
  UpdateBoxRequestSchema,
} from "../../../shared/schemas";
import type { BoxwiseApp } from "../middleware/auth";
import type { InventoryService } from "../services/inventory";
import { AUTH_SECURITY, errorResponse } from "./helpers";

const SerialParamsSchema = z.object({
  serialNumber: BoxSerialParamSchema,
});

const BoxIdParamsSchema = z.object({
  boxId: EntityIdSchema,
});

export const listBoxesRoute = createRoute({
  method: "get",
  path: "/api/v1/boxes",
  tags: ["Boxes"],
  summary: "List boxes (optionally filtered by roomId or roomName)",
  security: AUTH_SECURITY,
  request: {
    query: ListBoxesQuerySchema,
  },
  responses: {
    200: {
      description: "Boxes sorted by serialNumber ascending",
      content: { "application/json": { schema: ListBoxesResponseSchema } },
    },
    401: errorResponse("Unauthorized"),
    404: errorResponse("Room not found when filter does not match"),
  },
});

export const createBoxRoute = createRoute({
  method: "post",
  path: "/api/v1/boxes",
  tags: ["Boxes"],
  summary: "Create a box (auto-assigns serialNumber or claims explicit integer serial)",
  security: AUTH_SECURITY,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: CreateBoxRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Box created",
      content: { "application/json": { schema: BoxWithRoomResponseSchema } },
    },
    400: errorResponse("Validation error"),
    401: errorResponse("Unauthorized"),
    404: errorResponse("Target room not found"),
    409: errorResponse("Explicit serialNumber already in use (SERIAL_CONFLICT)"),
  },
});

export const getBoxBySerialRoute = createRoute({
  method: "get",
  path: "/api/v1/boxes/by-serial/{serialNumber}",
  tags: ["Boxes"],
  summary: "Resolve a box by its space-global integer serial number",
  security: AUTH_SECURITY,
  request: {
    params: SerialParamsSchema,
  },
  responses: {
    200: {
      description: "Box details, room, and items",
      content: { "application/json": { schema: BoxDetailResponseSchema } },
    },
    400: errorResponse("Invalid serialNumber"),
    401: errorResponse("Unauthorized"),
    404: errorResponse("Box serial not found (BOX_SERIAL_NOT_FOUND)"),
  },
});

export const getBoxItemsBySerialRoute = createRoute({
  method: "get",
  path: "/api/v1/boxes/by-serial/{serialNumber}/items",
  tags: ["Boxes", "Items"],
  summary: "List items in a box by serial number",
  security: AUTH_SECURITY,
  request: {
    params: SerialParamsSchema,
  },
  responses: {
    200: {
      description: "Box summary, room, and items",
      content: { "application/json": { schema: BoxItemsResponseSchema } },
    },
    400: errorResponse("Invalid serialNumber"),
    401: errorResponse("Unauthorized"),
    404: errorResponse("Box serial not found"),
  },
});

export const getBoxByIdRoute = createRoute({
  method: "get",
  path: "/api/v1/boxes/{boxId}",
  tags: ["Boxes"],
  summary: "Get box details by immutable boxId",
  security: AUTH_SECURITY,
  request: {
    params: BoxIdParamsSchema,
  },
  responses: {
    200: {
      description: "Box details, room, and items",
      content: { "application/json": { schema: BoxDetailResponseSchema } },
    },
    401: errorResponse("Unauthorized"),
    404: errorResponse("Box not found"),
  },
});

export const getBoxItemsByIdRoute = createRoute({
  method: "get",
  path: "/api/v1/boxes/{boxId}/items",
  tags: ["Boxes", "Items"],
  summary: "List items in a box by immutable boxId",
  security: AUTH_SECURITY,
  request: {
    params: BoxIdParamsSchema,
  },
  responses: {
    200: {
      description: "Box summary, room, and items",
      content: { "application/json": { schema: BoxItemsResponseSchema } },
    },
    401: errorResponse("Unauthorized"),
    404: errorResponse("Box not found"),
  },
});

export const updateBoxRoute = createRoute({
  method: "patch",
  path: "/api/v1/boxes/{boxId}",
  tags: ["Boxes"],
  summary: "Move box between rooms, re-number serial, or relabel",
  security: AUTH_SECURITY,
  request: {
    params: BoxIdParamsSchema,
    body: {
      required: true,
      content: { "application/json": { schema: UpdateBoxRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Box updated",
      content: { "application/json": { schema: BoxWithRoomResponseSchema } },
    },
    400: errorResponse("Validation error"),
    401: errorResponse("Unauthorized"),
    404: errorResponse("Box or target room not found"),
    409: errorResponse("Target serialNumber already claimed (SERIAL_CONFLICT)"),
  },
});

export const deleteBoxRoute = createRoute({
  method: "delete",
  path: "/api/v1/boxes/{boxId}",
  tags: ["Boxes"],
  summary: "Delete a box (releases serial lock; requires force=true if non-empty)",
  security: AUTH_SECURITY,
  request: {
    params: BoxIdParamsSchema,
    query: DeleteBoxQuerySchema,
  },
  responses: {
    200: {
      description: "Box deleted",
      content: { "application/json": { schema: DeleteBoxResponseSchema } },
    },
    401: errorResponse("Unauthorized"),
    404: errorResponse("Box not found"),
    409: errorResponse("Box still contains items (BOX_NOT_EMPTY)"),
  },
});

export function registerBoxRoutes(app: BoxwiseApp, inventoryService: InventoryService) {
  app.openapi(listBoxesRoute, async (c) => {
    const auth = c.get("auth");
    const query = c.req.valid("query");
    const result = await inventoryService.listBoxes(auth.spaceId, query);
    return c.json(result, 200);
  });

  app.openapi(createBoxRoute, async (c) => {
    const auth = c.get("auth");
    const body = c.req.valid("json");
    const result = await inventoryService.createBox(auth.spaceId, body);
    return c.json(result, 201);
  });

  // Register /by-serial/* before /{boxId} so static segment takes precedence
  app.openapi(getBoxBySerialRoute, async (c) => {
    const auth = c.get("auth");
    const { serialNumber } = c.req.valid("param");
    const result = await inventoryService.getBoxBySerial(auth.spaceId, serialNumber);
    return c.json(result, 200);
  });

  app.openapi(getBoxItemsBySerialRoute, async (c) => {
    const auth = c.get("auth");
    const { serialNumber } = c.req.valid("param");
    const result = await inventoryService.getBoxItemsBySerial(auth.spaceId, serialNumber);
    return c.json(result, 200);
  });

  app.openapi(getBoxByIdRoute, async (c) => {
    const auth = c.get("auth");
    const { boxId } = c.req.valid("param");
    const result = await inventoryService.getBoxById(auth.spaceId, boxId);
    return c.json(result, 200);
  });

  app.openapi(getBoxItemsByIdRoute, async (c) => {
    const auth = c.get("auth");
    const { boxId } = c.req.valid("param");
    const result = await inventoryService.getBoxItemsById(auth.spaceId, boxId);
    return c.json(result, 200);
  });

  app.openapi(updateBoxRoute, async (c) => {
    const auth = c.get("auth");
    const { boxId } = c.req.valid("param");
    const body = c.req.valid("json");
    const result = await inventoryService.updateBox(auth.spaceId, boxId, body);
    return c.json(result, 200);
  });

  app.openapi(deleteBoxRoute, async (c) => {
    const auth = c.get("auth");
    const { boxId } = c.req.valid("param");
    const { force } = c.req.valid("query");
    const result = await inventoryService.deleteBox(auth.spaceId, boxId, force === "true");
    return c.json(result, 200);
  });
}
