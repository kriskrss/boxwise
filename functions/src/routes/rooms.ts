import { createRoute, z } from "@hono/zod-openapi";
import {
  CreateRoomRequestSchema,
  DeleteResponseSchema,
  EntityIdSchema,
  ListBoxesResponseSchema,
  ListRoomsResponseSchema,
  RoomResponseSchema,
  UpdateRoomRequestSchema,
} from "../../../shared/schemas";
import type { BoxwiseApp } from "../middleware/auth";
import type { InventoryService } from "../services/inventory";
import { AUTH_SECURITY, errorResponse } from "./helpers";

const RoomIdParamsSchema = z.object({
  roomId: EntityIdSchema,
});

export const listRoomsRoute = createRoute({
  method: "get",
  path: "/api/v1/rooms",
  tags: ["Rooms"],
  summary: "List rooms in space",
  security: AUTH_SECURITY,
  responses: {
    200: {
      description: "Rooms sorted by sortOrder and name",
      content: { "application/json": { schema: ListRoomsResponseSchema } },
    },
    401: errorResponse("Unauthorized"),
  },
});

export const createRoomRoute = createRoute({
  method: "post",
  path: "/api/v1/rooms",
  tags: ["Rooms"],
  summary: "Create a room",
  security: AUTH_SECURITY,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: CreateRoomRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Room created",
      content: { "application/json": { schema: RoomResponseSchema } },
    },
    400: errorResponse("Validation error"),
    401: errorResponse("Unauthorized"),
    409: errorResponse("Case-insensitive duplicate room name (ROOM_NAME_CONFLICT)"),
  },
});

export const updateRoomRoute = createRoute({
  method: "patch",
  path: "/api/v1/rooms/{roomId}",
  tags: ["Rooms"],
  summary: "Rename or reorder a room",
  security: AUTH_SECURITY,
  request: {
    params: RoomIdParamsSchema,
    body: {
      required: true,
      content: { "application/json": { schema: UpdateRoomRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Room updated",
      content: { "application/json": { schema: RoomResponseSchema } },
    },
    400: errorResponse("Validation error"),
    401: errorResponse("Unauthorized"),
    404: errorResponse("Room not found"),
    409: errorResponse("Room name conflict"),
  },
});

export const deleteRoomRoute = createRoute({
  method: "delete",
  path: "/api/v1/rooms/{roomId}",
  tags: ["Rooms"],
  summary: "Delete an empty room",
  security: AUTH_SECURITY,
  request: {
    params: RoomIdParamsSchema,
  },
  responses: {
    200: {
      description: "Empty room deleted",
      content: { "application/json": { schema: DeleteResponseSchema } },
    },
    401: errorResponse("Unauthorized"),
    404: errorResponse("Room not found"),
    409: errorResponse("Room still contains boxes (ROOM_NOT_EMPTY)"),
  },
});

export const listRoomBoxesRoute = createRoute({
  method: "get",
  path: "/api/v1/rooms/{roomId}/boxes",
  tags: ["Rooms", "Boxes"],
  summary: "List boxes in a room",
  security: AUTH_SECURITY,
  request: {
    params: RoomIdParamsSchema,
  },
  responses: {
    200: {
      description: "Boxes in room sorted by serialNumber",
      content: { "application/json": { schema: ListBoxesResponseSchema } },
    },
    401: errorResponse("Unauthorized"),
    404: errorResponse("Room not found"),
  },
});

export function registerRoomRoutes(app: BoxwiseApp, inventoryService: InventoryService) {
  app.openapi(listRoomsRoute, async (c) => {
    const auth = c.get("auth");
    const result = await inventoryService.listRooms(auth.spaceId);
    return c.json(result, 200);
  });

  app.openapi(createRoomRoute, async (c) => {
    const auth = c.get("auth");
    const body = c.req.valid("json");
    const result = await inventoryService.createRoom(auth.spaceId, body);
    return c.json(result, 201);
  });

  app.openapi(updateRoomRoute, async (c) => {
    const auth = c.get("auth");
    const { roomId } = c.req.valid("param");
    const body = c.req.valid("json");
    const result = await inventoryService.updateRoom(auth.spaceId, roomId, body);
    return c.json(result, 200);
  });

  app.openapi(deleteRoomRoute, async (c) => {
    const auth = c.get("auth");
    const { roomId } = c.req.valid("param");
    const result = await inventoryService.deleteRoom(auth.spaceId, roomId);
    return c.json(result, 200);
  });

  app.openapi(listRoomBoxesRoute, async (c) => {
    const auth = c.get("auth");
    const { roomId } = c.req.valid("param");
    const result = await inventoryService.listRoomBoxes(auth.spaceId, roomId);
    return c.json(result, 200);
  });
}
