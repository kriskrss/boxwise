import { createRoute, z } from "@hono/zod-openapi";
import {
  AddItemsRequestSchema,
  AddItemsResponseSchema,
  BoxSerialParamSchema,
  DeleteResponseSchema,
  EntityIdSchema,
  ItemWithLocationResponseSchema,
  MoveItemRequestSchema,
  MoveItemResponseSchema,
  RemoveBoxItemRequestSchema,
  RemoveBoxItemResponseSchema,
  SearchItemsQuerySchema,
  SearchItemsResponseSchema,
  UpdateItemRequestSchema,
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

const ItemIdParamsSchema = z.object({
  itemId: EntityIdSchema,
});

export const searchItemsRoute = createRoute({
  method: "get",
  path: "/api/v1/items/search",
  tags: ["Items"],
  summary: "Fuzzy search items across space (shared/fuzzy.ts)",
  security: AUTH_SECURITY,
  request: {
    query: SearchItemsQuerySchema,
  },
  responses: {
    200: {
      description: "Ranked fuzzy item matches with box serial and room",
      content: { "application/json": { schema: SearchItemsResponseSchema } },
    },
    400: errorResponse("Validation error"),
    401: errorResponse("Unauthorized"),
  },
});

export const moveItemRoute = createRoute({
  method: "post",
  path: "/api/v1/items/move",
  tags: ["Items"],
  summary: "Atomically move an item between boxes by serial+query or by itemId",
  security: AUTH_SECURITY,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: MoveItemRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Item moved atomically",
      content: { "application/json": { schema: MoveItemResponseSchema } },
    },
    400: errorResponse("Validation error (e.g. fromSerialNumber === toSerialNumber)"),
    401: errorResponse("Unauthorized"),
    404: errorResponse("Box serial not found or ITEM_NOT_IN_SOURCE_BOX (with cross-box hints)"),
    409: errorResponse("Multiple plausible matches in source box (AMBIGUOUS_ITEM_MATCH)"),
  },
});

export const addItemsBySerialRoute = createRoute({
  method: "post",
  path: "/api/v1/boxes/by-serial/{serialNumber}/items",
  tags: ["Items", "Boxes"],
  summary: "Add one or more items to a box by serial number",
  security: AUTH_SECURITY,
  request: {
    params: SerialParamsSchema,
    body: {
      required: true,
      content: { "application/json": { schema: AddItemsRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Item(s) created in box",
      content: { "application/json": { schema: AddItemsResponseSchema } },
    },
    400: errorResponse("Validation error"),
    401: errorResponse("Unauthorized"),
    404: errorResponse("Box serial not found"),
  },
});

export const removeBoxItemBySerialRoute = createRoute({
  method: "post",
  path: "/api/v1/boxes/by-serial/{serialNumber}/items/remove",
  tags: ["Items", "Boxes"],
  summary: "Remove an item from a box by itemId or fuzzy itemQuery",
  security: AUTH_SECURITY,
  request: {
    params: SerialParamsSchema,
    body: {
      required: true,
      content: { "application/json": { schema: RemoveBoxItemRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Item removed from box",
      content: { "application/json": { schema: RemoveBoxItemResponseSchema } },
    },
    400: errorResponse("Validation error"),
    401: errorResponse("Unauthorized"),
    404: errorResponse("Box serial or item not found"),
    409: errorResponse("Multiple items match itemQuery (AMBIGUOUS_ITEM_MATCH)"),
  },
});

export const addItemsByBoxIdRoute = createRoute({
  method: "post",
  path: "/api/v1/boxes/{boxId}/items",
  tags: ["Items", "Boxes"],
  summary: "Add one or more items to a box by immutable boxId",
  security: AUTH_SECURITY,
  request: {
    params: BoxIdParamsSchema,
    body: {
      required: true,
      content: { "application/json": { schema: AddItemsRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Item(s) created in box",
      content: { "application/json": { schema: AddItemsResponseSchema } },
    },
    400: errorResponse("Validation error"),
    401: errorResponse("Unauthorized"),
    404: errorResponse("Box not found"),
  },
});

export const updateItemRoute = createRoute({
  method: "patch",
  path: "/api/v1/items/{itemId}",
  tags: ["Items"],
  summary: "Rename an item and/or move it directly by itemId",
  security: AUTH_SECURITY,
  request: {
    params: ItemIdParamsSchema,
    body: {
      required: true,
      content: { "application/json": { schema: UpdateItemRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Item updated",
      content: { "application/json": { schema: ItemWithLocationResponseSchema } },
    },
    400: errorResponse("Validation error"),
    401: errorResponse("Unauthorized"),
    404: errorResponse("Item or target box not found"),
  },
});

export const deleteItemRoute = createRoute({
  method: "delete",
  path: "/api/v1/items/{itemId}",
  tags: ["Items"],
  summary: "Delete an item by itemId",
  security: AUTH_SECURITY,
  request: {
    params: ItemIdParamsSchema,
  },
  responses: {
    200: {
      description: "Item deleted",
      content: { "application/json": { schema: DeleteResponseSchema } },
    },
    401: errorResponse("Unauthorized"),
    404: errorResponse("Item not found"),
  },
});

export function registerItemRoutes(app: BoxwiseApp, inventoryService: InventoryService) {
  // Register /items/search and /items/move before /items/{itemId}
  app.openapi(searchItemsRoute, async (c) => {
    const auth = c.get("auth");
    const query = c.req.valid("query");
    const result = await inventoryService.searchItems(auth.spaceId, query);
    return c.json(result, 200);
  });

  app.openapi(moveItemRoute, async (c) => {
    const auth = c.get("auth");
    const body = c.req.valid("json");
    const result = await inventoryService.moveItem(auth.spaceId, body);
    return c.json(result, 200);
  });

  app.openapi(addItemsBySerialRoute, async (c) => {
    const auth = c.get("auth");
    const { serialNumber } = c.req.valid("param");
    const body = c.req.valid("json");
    const names = "names" in body ? body.names : [body.name];
    const result = await inventoryService.addItemsBySerial(auth.spaceId, serialNumber, names);
    return c.json(result, 201);
  });

  app.openapi(removeBoxItemBySerialRoute, async (c) => {
    const auth = c.get("auth");
    const { serialNumber } = c.req.valid("param");
    const body = c.req.valid("json");
    const result = await inventoryService.removeBoxItemBySerial(auth.spaceId, serialNumber, body);
    return c.json(result, 200);
  });

  app.openapi(addItemsByBoxIdRoute, async (c) => {
    const auth = c.get("auth");
    const { boxId } = c.req.valid("param");
    const body = c.req.valid("json");
    const names = "names" in body ? body.names : [body.name];
    const result = await inventoryService.addItemsByBoxId(auth.spaceId, boxId, names);
    return c.json(result, 201);
  });

  app.openapi(updateItemRoute, async (c) => {
    const auth = c.get("auth");
    const { itemId } = c.req.valid("param");
    const body = c.req.valid("json");
    const result = await inventoryService.updateItem(auth.spaceId, itemId, body);
    return c.json(result, 200);
  });

  app.openapi(deleteItemRoute, async (c) => {
    const auth = c.get("auth");
    const { itemId } = c.req.valid("param");
    const result = await inventoryService.deleteItem(auth.spaceId, itemId);
    return c.json(result, 200);
  });
}
