import { z } from "zod";
import { MAX_BOX_SERIAL, MIN_BOX_SERIAL, normalizeRoomName } from "./types";

// ---------------------------------------------------------------------------
// Primitives & D4 Serial-Number Invariants
// ---------------------------------------------------------------------------

export const EntityIdSchema = z.string().trim().min(1).max(128);
export const IsoTimestampSchema = z.iso.datetime();

export const BoxSerialNumberSchema = z
  .number()
  .int()
  .min(MIN_BOX_SERIAL)
  .max(MAX_BOX_SERIAL);

export const BoxSerialParamSchema = z.coerce
  .number()
  .int()
  .min(MIN_BOX_SERIAL)
  .max(MAX_BOX_SERIAL);

export const SerialLockKeySchema = z.string().regex(/^[1-9]\d{0,4}$/);

export const QueryBooleanFlagSchema = z.enum(["true", "false"]);

export const RoomNameSchema = z.string().trim().min(1).max(80);
export const BoxLabelSchema = z.string().trim().min(1).max(80).nullable();
export const ItemNameSchema = z.string().trim().min(1).max(200);

// ---------------------------------------------------------------------------
// D5 Entity Schemas
// ---------------------------------------------------------------------------

export const UserMappingSchema = z.object({
  uid: EntityIdSchema,
  email: z.email(),
  defaultSpaceId: EntityIdSchema,
  createdAt: IsoTimestampSchema,
  lastLoginAt: IsoTimestampSchema,
});

export const SpaceSchema = z
  .object({
    id: EntityIdSchema,
    name: z.string().trim().min(1).max(80),
    ownerUid: EntityIdSchema,
    memberUids: z.array(EntityIdSchema).min(1),
    nextBoxSerial: z.number().int().min(MIN_BOX_SERIAL),
    inventoryVersion: z.number().int().min(1),
    createdAt: IsoTimestampSchema,
  })
  .refine((space) => space.memberUids.includes(space.ownerUid), {
    message: "ownerUid must be present in memberUids",
    path: ["memberUids"],
  });

export const RoomSchema = z
  .object({
    id: EntityIdSchema,
    name: RoomNameSchema,
    normalizedName: z.string().trim().min(1).max(80),
    sortOrder: z.number().int().min(0),
    createdAt: IsoTimestampSchema,
    updatedAt: IsoTimestampSchema,
  })
  .refine((room) => room.normalizedName === normalizeRoomName(room.name), {
    message: "normalizedName must equal trimmed lowercase name",
    path: ["normalizedName"],
  });

export const BoxSchema = z.object({
  id: EntityIdSchema,
  roomId: EntityIdSchema,
  serialNumber: BoxSerialNumberSchema,
  label: BoxLabelSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});

export const SerialLockSchema = z.object({
  serialNumber: BoxSerialNumberSchema,
  boxId: EntityIdSchema,
});

// Strict MVP item shape (D5): name only; no quantity, notes, or photoPath.
export const ItemSchema = z.strictObject({
  id: EntityIdSchema,
  boxId: EntityIdSchema,
  name: ItemNameSchema,
  createdAt: IsoTimestampSchema,
  updatedAt: IsoTimestampSchema,
});

// ---------------------------------------------------------------------------
// D2 Agent Token Schemas
// ---------------------------------------------------------------------------

export const AgentTokenScopeSchema = z.enum(["inventory:read", "inventory:write"]);

// 9 chars ("bxw_live_") + 43 base64url chars (32 random bytes) = 52 chars total
export const RawAgentTokenSchema = z.string().regex(/^bxw_live_[A-Za-z0-9_-]{43}$/);

// First 13 chars shown in UI ("bxw_live_" + 4 chars)
export const AgentTokenPrefixSchema = z.string().regex(/^bxw_live_[A-Za-z0-9_-]{4}$/);

// SHA-256 hex digest (64 lowercase hex chars)
export const TokenHashSchema = z.string().regex(/^[0-9a-f]{64}$/);

export const AgentTokenSchema = z.object({
  tokenHash: TokenHashSchema,
  tokenId: EntityIdSchema,
  uid: EntityIdSchema,
  spaceId: EntityIdSchema,
  name: z.string().trim().min(1).max(80),
  tokenPrefix: AgentTokenPrefixSchema,
  scopes: z.array(AgentTokenScopeSchema).min(1),
  createdAt: IsoTimestampSchema,
  lastUsedAt: IsoTimestampSchema.nullable(),
  revokedAt: IsoTimestampSchema.nullable(),
});

export const AgentTokenPublicSchema = AgentTokenSchema.omit({
  tokenHash: true,
});

// ---------------------------------------------------------------------------
// D7 Error Envelope & Canonical Codes
// ---------------------------------------------------------------------------

export const ErrorCodeSchema = z.enum([
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "FORBIDDEN_FOR_AGENT_TOKEN",
  "ROOM_NOT_FOUND",
  "BOX_NOT_FOUND",
  "BOX_SERIAL_NOT_FOUND",
  "ITEM_NOT_FOUND",
  "ITEM_NOT_IN_SOURCE_BOX",
  "ROOM_NAME_CONFLICT",
  "SERIAL_CONFLICT",
  "AMBIGUOUS_ITEM_MATCH",
  "ROOM_NOT_EMPTY",
  "BOX_NOT_EMPTY",
  "RATE_LIMITED",
  "INTERNAL_ERROR",
  "NOT_IMPLEMENTED",
]);

export const AmbiguousItemCandidateSchema = z.object({
  itemId: EntityIdSchema,
  name: ItemNameSchema,
  score: z.number().min(0).max(1),
});

export const AmbiguousItemDetailsSchema = z.object({
  serialNumber: BoxSerialNumberSchema,
  candidates: z.array(AmbiguousItemCandidateSchema).min(2),
});

export const CrossBoxHintSchema = z.object({
  itemId: EntityIdSchema,
  name: ItemNameSchema,
  serialNumber: BoxSerialNumberSchema,
  roomName: RoomNameSchema,
  score: z.number().min(0).max(1),
});

export const ItemNotInSourceBoxDetailsSchema = z.object({
  fromSerialNumber: BoxSerialNumberSchema,
  itemQuery: z.string().min(1),
  foundInOtherBoxes: z.array(CrossBoxHintSchema),
});

export const ErrorEnvelopeSchema = z.object({
  error: z.object({
    code: ErrorCodeSchema,
    message: z.string().min(1),
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});

// ---------------------------------------------------------------------------
// D6 API Request & Response DTO Schemas
// ---------------------------------------------------------------------------

// Space
export const BootstrapSpaceRequestSchema = z.object({}).optional().default({});
export const BootstrapSpaceResponseSchema = z.object({
  space: SpaceSchema,
});

// Overview
export const OverviewBoxSchema = z.object({
  id: EntityIdSchema,
  serialNumber: BoxSerialNumberSchema,
  label: BoxLabelSchema,
  itemCount: z.number().int().min(0),
});

export const OverviewRoomSchema = z.object({
  id: EntityIdSchema,
  name: RoomNameSchema,
  sortOrder: z.number().int().min(0),
  boxCount: z.number().int().min(0),
  itemCount: z.number().int().min(0),
  boxes: z.array(OverviewBoxSchema),
});

export const OverviewResponseSchema = z.object({
  totals: z.object({
    roomCount: z.number().int().min(0),
    boxCount: z.number().int().min(0),
    itemCount: z.number().int().min(0),
  }),
  rooms: z.array(OverviewRoomSchema),
});

// Rooms
export const RoomRefSchema = z.object({
  id: EntityIdSchema,
  name: RoomNameSchema,
});

export const RoomSummarySchema = z.object({
  id: EntityIdSchema,
  name: RoomNameSchema,
  sortOrder: z.number().int().min(0),
  boxCount: z.number().int().min(0),
  itemCount: z.number().int().min(0),
});

export const ListRoomsResponseSchema = z.object({
  rooms: z.array(RoomSummarySchema),
});

export const CreateRoomRequestSchema = z.object({
  name: RoomNameSchema,
});

export const RoomResponseSchema = z.object({
  room: RoomSchema,
});

export const UpdateRoomRequestSchema = z
  .object({
    name: RoomNameSchema.optional(),
    sortOrder: z.number().int().min(0).optional(),
  })
  .refine((v) => v.name !== undefined || v.sortOrder !== undefined, {
    message: "At least one of name or sortOrder must be provided",
  });

export const DeleteResponseSchema = z.object({
  deleted: z.literal(true),
});

// Boxes
export const BoxRefSchema = z.object({
  id: EntityIdSchema,
  serialNumber: BoxSerialNumberSchema,
  label: BoxLabelSchema,
});

export const BoxWithRoomSummarySchema = z.object({
  id: EntityIdSchema,
  serialNumber: BoxSerialNumberSchema,
  label: BoxLabelSchema,
  roomId: EntityIdSchema,
  roomName: RoomNameSchema,
  itemCount: z.number().int().min(0),
});

export const ListBoxesQuerySchema = z.object({
  roomId: EntityIdSchema.optional(),
  roomName: RoomNameSchema.optional(),
});

export const ListBoxesResponseSchema = z.object({
  room: RoomRefSchema.optional(),
  boxes: z.array(BoxWithRoomSummarySchema),
});

export const CreateBoxRequestSchema = z
  .object({
    roomId: EntityIdSchema.optional(),
    roomName: RoomNameSchema.optional(),
    serialNumber: BoxSerialNumberSchema.optional(),
    label: BoxLabelSchema.optional(),
  })
  .refine((v) => v.roomId !== undefined || v.roomName !== undefined, {
    message: "Provide either roomId or roomName",
  });

export const BoxWithRoomResponseSchema = z.object({
  box: BoxSchema,
  room: RoomRefSchema,
});

export const BoxDetailResponseSchema = z.object({
  box: BoxSchema,
  room: RoomRefSchema,
  items: z.array(ItemSchema),
});

export const BoxItemsResponseSchema = z.object({
  box: BoxRefSchema,
  room: RoomRefSchema,
  items: z.array(ItemSchema),
});

export const UpdateBoxRequestSchema = z
  .object({
    roomId: EntityIdSchema.optional(),
    roomName: RoomNameSchema.optional(),
    serialNumber: BoxSerialNumberSchema.optional(),
    label: BoxLabelSchema.optional(),
  })
  .refine(
    (v) =>
      v.roomId !== undefined ||
      v.roomName !== undefined ||
      v.serialNumber !== undefined ||
      v.label !== undefined,
    {
      message: "At least one field (roomId, roomName, serialNumber, label) must be provided",
    },
  );

export const DeleteBoxQuerySchema = z.object({
  force: QueryBooleanFlagSchema.optional(),
});

export const DeleteBoxResponseSchema = z.object({
  deleted: z.literal(true),
  deletedItemCount: z.number().int().min(0),
});

// Items
export const AddItemsRequestSchema = z.union([
  z.strictObject({
    name: ItemNameSchema,
  }),
  z.strictObject({
    names: z.array(ItemNameSchema).min(1).max(100),
  }),
]);

export const AddItemsResponseSchema = z.object({
  box: BoxRefSchema,
  items: z.array(ItemSchema).min(1),
});

export const UpdateItemRequestSchema = z
  .object({
    name: ItemNameSchema.optional(),
    toBoxId: EntityIdSchema.optional(),
    toSerialNumber: BoxSerialNumberSchema.optional(),
  })
  .refine(
    (v) => v.name !== undefined || v.toBoxId !== undefined || v.toSerialNumber !== undefined,
    {
      message: "At least one of name, toBoxId, or toSerialNumber must be provided",
    },
  )
  .refine((v) => !(v.toBoxId !== undefined && v.toSerialNumber !== undefined), {
    message: "Specify at most one of toBoxId or toSerialNumber",
  });

export const ItemWithLocationResponseSchema = z.object({
  item: ItemSchema,
  box: BoxRefSchema,
  room: RoomRefSchema,
});

export const RemoveBoxItemRequestSchema = z
  .object({
    itemId: EntityIdSchema.optional(),
    itemQuery: z.string().trim().min(1).max(200).optional(),
  })
  .refine((v) => (v.itemId !== undefined) !== (v.itemQuery !== undefined), {
    message: "Specify exactly one of itemId or itemQuery",
  });

export const RemoveBoxItemResponseSchema = z.object({
  deleted: z.literal(true),
  item: ItemSchema,
  box: BoxRefSchema,
});

export const SearchItemsQuerySchema = z.object({
  q: z.string().trim().min(1).max(200),
  limit: z.coerce.number().int().min(1).max(50).optional().default(10),
  serialNumber: BoxSerialParamSchema.optional(),
  roomId: EntityIdSchema.optional(),
});

export const SearchItemMatchSchema = z.object({
  item: z.object({
    id: EntityIdSchema,
    name: ItemNameSchema,
  }),
  box: BoxRefSchema,
  room: RoomRefSchema,
  score: z.number().min(0).max(1),
  matchedTokens: z.array(z.string()),
});

export const SearchItemsResponseSchema = z.object({
  query: z.string(),
  matches: z.array(SearchItemMatchSchema),
});

export const MoveItemBySerialRequestSchema = z
  .strictObject({
    fromSerialNumber: BoxSerialNumberSchema,
    toSerialNumber: BoxSerialNumberSchema,
    itemQuery: z.string().trim().min(1).max(200),
  })
  .refine((v) => v.fromSerialNumber !== v.toSerialNumber, {
    message: "fromSerialNumber and toSerialNumber must differ",
    path: ["toSerialNumber"],
  });

export const MoveItemByIdRequestSchema = z
  .strictObject({
    itemId: EntityIdSchema,
    toSerialNumber: BoxSerialNumberSchema.optional(),
    toBoxId: EntityIdSchema.optional(),
  })
  .refine((v) => (v.toSerialNumber !== undefined) !== (v.toBoxId !== undefined), {
    message: "Specify exactly one of toSerialNumber or toBoxId",
  });

export const MoveItemRequestSchema = z.union([
  MoveItemBySerialRequestSchema,
  MoveItemByIdRequestSchema,
]);

export const BoxLocationSnapshotSchema = z.object({
  id: EntityIdSchema,
  serialNumber: BoxSerialNumberSchema,
  label: BoxLabelSchema,
  room: RoomRefSchema,
});

export const MoveItemResponseSchema = z.object({
  item: ItemSchema,
  fromBox: BoxLocationSnapshotSchema,
  toBox: BoxLocationSnapshotSchema,
});

// Agent Tokens
export const ListAgentTokensResponseSchema = z.object({
  tokens: z.array(AgentTokenPublicSchema),
});

export const CreateAgentTokenRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

export const CreateAgentTokenResponseSchema = z.object({
  tokenId: EntityIdSchema,
  name: z.string().trim().min(1).max(80),
  tokenPrefix: AgentTokenPrefixSchema,
  scopes: z.array(AgentTokenScopeSchema).min(1),
  createdAt: IsoTimestampSchema,
  token: RawAgentTokenSchema,
});

export const RevokeAgentTokenResponseSchema = z.object({
  revoked: z.literal(true),
  tokenId: EntityIdSchema,
});
