import type { z } from "zod";
import type {
  AddItemsRequestSchema,
  AddItemsResponseSchema,
  AgentTokenPublicSchema,
  AgentTokenSchema,
  AgentTokenScopeSchema,
  AmbiguousItemCandidateSchema,
  AmbiguousItemDetailsSchema,
  BootstrapSpaceRequestSchema,
  BootstrapSpaceResponseSchema,
  BoxDetailResponseSchema,
  BoxItemsResponseSchema,
  BoxLocationSnapshotSchema,
  BoxRefSchema,
  BoxSchema,
  BoxSerialNumberSchema,
  BoxWithRoomResponseSchema,
  BoxWithRoomSummarySchema,
  CreateAgentTokenRequestSchema,
  CreateAgentTokenResponseSchema,
  CreateBoxRequestSchema,
  CreateRoomRequestSchema,
  CrossBoxHintSchema,
  DeleteBoxQuerySchema,
  DeleteBoxResponseSchema,
  DeleteResponseSchema,
  ErrorCodeSchema,
  ErrorEnvelopeSchema,
  ItemNotInSourceBoxDetailsSchema,
  ItemSchema,
  ItemWithLocationResponseSchema,
  ListAgentTokensResponseSchema,
  ListBoxesQuerySchema,
  ListBoxesResponseSchema,
  ListRoomsResponseSchema,
  MoveItemByIdRequestSchema,
  MoveItemBySerialRequestSchema,
  MoveItemRequestSchema,
  MoveItemResponseSchema,
  OverviewBoxSchema,
  OverviewResponseSchema,
  OverviewRoomSchema,
  RemoveBoxItemRequestSchema,
  RemoveBoxItemResponseSchema,
  RevokeAgentTokenResponseSchema,
  RoomRefSchema,
  RoomResponseSchema,
  RoomSchema,
  RoomSummarySchema,
  SearchItemMatchSchema,
  SearchItemsQuerySchema,
  SearchItemsResponseSchema,
  SerialLockSchema,
  SpaceSchema,
  UpdateBoxRequestSchema,
  UpdateItemRequestSchema,
  UpdateRoomRequestSchema,
  UserMappingSchema,
} from "./schemas";

export const MIN_BOX_SERIAL = 1;
export const MAX_BOX_SERIAL = 99999;
export const AGENT_TOKEN_PREFIX = "bxw_live_";
export const AGENT_TOKEN_SCOPES = ["inventory:read", "inventory:write"] as const;

/** Canonical room uniqueness key (D5): trimmed and lowercased. */
export function normalizeRoomName(name: string): string {
  return name.trim().toLowerCase();
}

/** Formats a positive integer box serial number as its Firestore `serials/{n}` lock key (D4). */
export function toSerialLockKey(serialNumber: number): string {
  if (!Number.isInteger(serialNumber) || serialNumber < MIN_BOX_SERIAL || serialNumber > MAX_BOX_SERIAL) {
    throw new RangeError(
      `Box serialNumber must be an integer between ${MIN_BOX_SERIAL} and ${MAX_BOX_SERIAL}; got ${serialNumber}`,
    );
  }
  return String(serialNumber);
}

/** Formats a box serial number for UI and error messages (D4). */
export function formatBoxSerial(serialNumber: number): string {
  return `#${toSerialLockKey(serialNumber)}`;
}

// Entity & Domain Types (D4, D5)
export type BoxSerialNumber = z.infer<typeof BoxSerialNumberSchema>;
export type UserMapping = z.infer<typeof UserMappingSchema>;
export type Space = z.infer<typeof SpaceSchema>;
export type Room = z.infer<typeof RoomSchema>;
export type Box = z.infer<typeof BoxSchema>;
export type SerialLock = z.infer<typeof SerialLockSchema>;
export type Item = z.infer<typeof ItemSchema>;
export type AgentTokenScope = z.infer<typeof AgentTokenScopeSchema>;
export type AgentToken = z.infer<typeof AgentTokenSchema>;
export type AgentTokenPublic = z.infer<typeof AgentTokenPublicSchema>;

// Error Envelope Types (D7)
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;
export type ErrorEnvelope = z.infer<typeof ErrorEnvelopeSchema>;
export type AmbiguousItemCandidate = z.infer<typeof AmbiguousItemCandidateSchema>;
export type AmbiguousItemDetails = z.infer<typeof AmbiguousItemDetailsSchema>;
export type CrossBoxHint = z.infer<typeof CrossBoxHintSchema>;
export type ItemNotInSourceBoxDetails = z.infer<typeof ItemNotInSourceBoxDetailsSchema>;

// API DTO Types (D6)
export type BootstrapSpaceRequest = z.infer<typeof BootstrapSpaceRequestSchema>;
export type BootstrapSpaceResponse = z.infer<typeof BootstrapSpaceResponseSchema>;
export type OverviewBox = z.infer<typeof OverviewBoxSchema>;
export type OverviewRoom = z.infer<typeof OverviewRoomSchema>;
export type OverviewResponse = z.infer<typeof OverviewResponseSchema>;
export type RoomRef = z.infer<typeof RoomRefSchema>;
export type RoomSummary = z.infer<typeof RoomSummarySchema>;
export type ListRoomsResponse = z.infer<typeof ListRoomsResponseSchema>;
export type CreateRoomRequest = z.infer<typeof CreateRoomRequestSchema>;
export type RoomResponse = z.infer<typeof RoomResponseSchema>;
export type UpdateRoomRequest = z.infer<typeof UpdateRoomRequestSchema>;
export type DeleteResponse = z.infer<typeof DeleteResponseSchema>;
export type BoxRef = z.infer<typeof BoxRefSchema>;
export type BoxWithRoomSummary = z.infer<typeof BoxWithRoomSummarySchema>;
export type ListBoxesQuery = z.infer<typeof ListBoxesQuerySchema>;
export type ListBoxesResponse = z.infer<typeof ListBoxesResponseSchema>;
export type CreateBoxRequest = z.infer<typeof CreateBoxRequestSchema>;
export type BoxWithRoomResponse = z.infer<typeof BoxWithRoomResponseSchema>;
export type BoxDetailResponse = z.infer<typeof BoxDetailResponseSchema>;
export type BoxItemsResponse = z.infer<typeof BoxItemsResponseSchema>;
export type UpdateBoxRequest = z.infer<typeof UpdateBoxRequestSchema>;
export type DeleteBoxQuery = z.infer<typeof DeleteBoxQuerySchema>;
export type DeleteBoxResponse = z.infer<typeof DeleteBoxResponseSchema>;
export type AddItemsRequest = z.infer<typeof AddItemsRequestSchema>;
export type AddItemsResponse = z.infer<typeof AddItemsResponseSchema>;
export type UpdateItemRequest = z.infer<typeof UpdateItemRequestSchema>;
export type ItemWithLocationResponse = z.infer<typeof ItemWithLocationResponseSchema>;
export type RemoveBoxItemRequest = z.infer<typeof RemoveBoxItemRequestSchema>;
export type RemoveBoxItemResponse = z.infer<typeof RemoveBoxItemResponseSchema>;
export type SearchItemsQuery = z.infer<typeof SearchItemsQuerySchema>;
export type SearchItemMatch = z.infer<typeof SearchItemMatchSchema>;
export type SearchItemsResponse = z.infer<typeof SearchItemsResponseSchema>;
export type MoveItemBySerialRequest = z.infer<typeof MoveItemBySerialRequestSchema>;
export type MoveItemByIdRequest = z.infer<typeof MoveItemByIdRequestSchema>;
export type MoveItemRequest = z.infer<typeof MoveItemRequestSchema>;
export type BoxLocationSnapshot = z.infer<typeof BoxLocationSnapshotSchema>;
export type MoveItemResponse = z.infer<typeof MoveItemResponseSchema>;
export type ListAgentTokensResponse = z.infer<typeof ListAgentTokensResponseSchema>;
export type CreateAgentTokenRequest = z.infer<typeof CreateAgentTokenRequestSchema>;
export type CreateAgentTokenResponse = z.infer<typeof CreateAgentTokenResponseSchema>;
export type RevokeAgentTokenResponse = z.infer<typeof RevokeAgentTokenResponseSchema>;
