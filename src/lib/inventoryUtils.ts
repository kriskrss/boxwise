import { searchItemsFuzzy } from "../../shared/fuzzy";
import { MAX_BOX_SERIAL, MIN_BOX_SERIAL, type Box, type ErrorCode, type Item, type Room } from "../../shared/types";

export interface RoomSummaryEntry {
  room: Room;
  boxes: Box[];
  boxCount: number;
  itemCount: number;
}

export interface InventoryIndexes {
  roomById: Map<string, Room>;
  boxById: Map<string, Box>;
  boxBySerial: Map<number, Box>;
  boxesByRoomId: Map<string, Box[]>;
  itemsByBoxId: Map<string, Item[]>;
  itemCountByBoxId: Map<string, number>;
  roomSummaries: RoomSummaryEntry[];
  p90BoxItemCount: number;
}

/**
 * Computes the 90th-percentile item count across all boxes in the space (D11),
 * used with `max(12, p90)` for Tier 3 density shading on large inventories.
 */
export function computeP90BoxItemCount(
  boxes: readonly Box[],
  itemCountByBoxId: ReadonlyMap<string, number>,
): number {
  if (boxes.length === 0) {
    return 0;
  }
  const counts = boxes
    .map((box) => itemCountByBoxId.get(box.id) ?? 0)
    .sort((a, b) => a - b);
  const index = Math.min(counts.length - 1, Math.floor(0.9 * (counts.length - 1)));
  return counts[index];
}

/**
 * Builds deterministic lookup maps and sorted room/box/item groupings from live
 * `useSpaceInventory` slices.
 */
export function buildInventoryIndexes(
  rooms: readonly Room[],
  boxes: readonly Box[],
  items: readonly Item[],
): InventoryIndexes {
  const roomById = new Map<string, Room>();
  for (const room of rooms) {
    roomById.set(room.id, room);
  }

  const boxById = new Map<string, Box>();
  const boxBySerial = new Map<number, Box>();
  const boxesByRoomId = new Map<string, Box[]>();

  const sortedBoxes = [...boxes].sort((a, b) => a.serialNumber - b.serialNumber);
  for (const box of sortedBoxes) {
    boxById.set(box.id, box);
    boxBySerial.set(box.serialNumber, box);
    const list = boxesByRoomId.get(box.roomId);
    if (list) {
      list.push(box);
    } else {
      boxesByRoomId.set(box.roomId, [box]);
    }
  }

  const itemsByBoxId = new Map<string, Item[]>();
  const itemCountByBoxId = new Map<string, number>();
  for (const item of items) {
    const list = itemsByBoxId.get(item.boxId);
    if (list) {
      list.push(item);
    } else {
      itemsByBoxId.set(item.boxId, [item]);
    }
    itemCountByBoxId.set(item.boxId, (itemCountByBoxId.get(item.boxId) ?? 0) + 1);
  }

  const sortedRooms = [...rooms].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name),
  );
  const roomSummaries: RoomSummaryEntry[] = sortedRooms.map((room) => {
    const roomBoxes = boxesByRoomId.get(room.id) ?? [];
    const itemCount = roomBoxes.reduce(
      (sum, box) => sum + (itemCountByBoxId.get(box.id) ?? 0),
      0,
    );
    return {
      room,
      boxes: roomBoxes,
      boxCount: roomBoxes.length,
      itemCount,
    };
  });

  const p90BoxItemCount = computeP90BoxItemCount(sortedBoxes, itemCountByBoxId);

  return {
    roomById,
    boxById,
    boxBySerial,
    boxesByRoomId,
    itemsByBoxId,
    itemCountByBoxId,
    roomSummaries,
    p90BoxItemCount,
  };
}

export interface ClientSearchResult {
  item: Item;
  box: Box;
  room: Room;
  score: number;
  matchedTokens: string[];
}

/**
 * Runs shared fuzzy search (D12) in-memory against already-subscribed space inventory
 * with zero extra Firestore reads.
 */
export function searchSpaceInventory(
  indexes: InventoryIndexes,
  items: readonly Item[],
  query: string,
  limit = 50,
): ClientSearchResult[] {
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return [];
  }
  const hits = searchItemsFuzzy(items, trimmed, { limit });
  const results: ClientSearchResult[] = [];
  for (const hit of hits) {
    const box = indexes.boxById.get(hit.item.boxId);
    if (!box) continue;
    const room = indexes.roomById.get(box.roomId);
    if (!room) continue;
    results.push({
      item: hit.item,
      box,
      room,
      score: hit.score,
      matchedTokens: hit.matchedTokens,
    });
  }
  return results;
}

const SERIAL_INPUT_ERROR = `Enter a whole box number between ${MIN_BOX_SERIAL} and ${MAX_BOX_SERIAL}.`;
const SERIAL_DIGITS_RE = /^[1-9]\d{0,4}$/;

/**
 * Validates an optional box serial input field (empty => auto-assign per D4).
 */
export function parsePositiveSerialInput(
  raw: string,
): { valid: true; serial: number | undefined } | { valid: false; error: string } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { valid: true, serial: undefined };
  }
  if (!SERIAL_DIGITS_RE.test(trimmed)) {
    return { valid: false, error: SERIAL_INPUT_ERROR };
  }
  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < MIN_BOX_SERIAL || parsed > MAX_BOX_SERIAL) {
    return { valid: false, error: SERIAL_INPUT_ERROR };
  }
  return { valid: true, serial: parsed };
}

/**
 * Validates a required box serial input field (e.g. box re-numbering).
 */
export function parseRequiredSerialInput(
  raw: string,
): { valid: true; serial: number } | { valid: false; error: string } {
  const parsed = parsePositiveSerialInput(raw);
  if (!parsed.valid) {
    return parsed;
  }
  if (parsed.serial === undefined) {
    return { valid: false, error: SERIAL_INPUT_ERROR };
  }
  return { valid: true, serial: parsed.serial };
}

/**
 * Safely parses Expo Router `[serial]` route params into a valid serial integer or `null`.
 */
export function parseRouteSerialParam(raw: string | string[] | undefined): number | null {
  const single = Array.isArray(raw) ? raw[0] : raw;
  if (typeof single !== "string") {
    return null;
  }
  const parsed = parseRequiredSerialInput(single);
  return parsed.valid ? parsed.serial : null;
}

interface ApiErrorLike {
  name?: unknown;
  code?: ErrorCode | "NETWORK_ERROR" | "UNKNOWN_ERROR" | string;
  message?: unknown;
}

/**
 * Formats API and unexpected errors into plain, user-friendly messages without
 * leaking server query-parameter hints into the UI.
 */
export function formatApiError(err: unknown, fallback: string): string {
  if (err && typeof err === "object") {
    const candidate = err as ApiErrorLike;
    if (candidate.name === "BoxwiseApiError" || typeof candidate.code === "string") {
      switch (candidate.code) {
        case "BOX_NOT_EMPTY":
          return "This box still contains items. Move or remove all items before deleting it.";
        case "ROOM_NOT_EMPTY":
          return "This room still holds boxes. Move or delete its boxes before deleting the room.";
        case "NETWORK_ERROR":
          return "Could not reach Boxwise API. Check your connection and try again.";
        default:
          if (typeof candidate.message === "string" && candidate.message.trim().length > 0) {
            return candidate.message;
          }
      }
    }
  }
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message;
  }
  return fallback;
}
