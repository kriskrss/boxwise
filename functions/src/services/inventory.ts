import { FieldValue, Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import {
  FUZZY_CLEAR_WINNER_MARGIN,
  FUZZY_CLEAR_WINNER_SCORE,
  FUZZY_EXACT_MATCH_THRESHOLD,
  searchItemsFuzzy,
  type FuzzySearchMatch,
} from "../../../shared/fuzzy";
import {
  MAX_BOX_SERIAL,
  formatBoxSerial,
  normalizeRoomName,
  toSerialLockKey,
  type AmbiguousItemCandidate,
  type Box,
  type BoxDetailResponse,
  type BoxItemsResponse,
  type BoxLocationSnapshot,
  type BoxWithRoomResponse,
  type BoxWithRoomSummary,
  type CreateBoxRequest,
  type CreateRoomRequest,
  type CrossBoxHint,
  type DeleteBoxResponse,
  type DeleteResponse,
  type Item,
  type ItemWithLocationResponse,
  type ListBoxesQuery,
  type ListBoxesResponse,
  type ListRoomsResponse,
  type MoveItemRequest,
  type MoveItemResponse,
  type OverviewBox,
  type OverviewResponse,
  type OverviewRoom,
  type RemoveBoxItemRequest,
  type RemoveBoxItemResponse,
  type Room,
  type RoomRef,
  type RoomResponse,
  type RoomSummary,
  type SearchItemMatch,
  type SearchItemsQuery,
  type SearchItemsResponse,
  type UpdateBoxRequest,
  type UpdateItemRequest,
  type UpdateRoomRequest,
} from "../../../shared/types";
import { ApiError, makeEntityId, timestampToIso } from "../errors";

export type FuzzyWinnerResolution<T extends { id: string; name: string }> =
  | { kind: "none" }
  | { kind: "winner"; match: FuzzySearchMatch<T> }
  | { kind: "ambiguous"; candidates: AmbiguousItemCandidate[] };

export function resolveFuzzyWinner<T extends { id: string; name: string }>(
  items: readonly T[],
  itemQuery: string,
): FuzzyWinnerResolution<T> {
  const matches = searchItemsFuzzy(items, itemQuery);
  if (matches.length === 0) {
    return { kind: "none" };
  }

  const exactMatches = matches.filter((m) => m.score >= FUZZY_EXACT_MATCH_THRESHOLD);
  if (exactMatches.length === 1) {
    return { kind: "winner", match: exactMatches[0] };
  }

  if (matches.length === 1) {
    return { kind: "winner", match: matches[0] };
  }

  if (
    matches[0].score >= FUZZY_CLEAR_WINNER_SCORE &&
    matches[0].score - matches[1].score >= FUZZY_CLEAR_WINNER_MARGIN
  ) {
    return { kind: "winner", match: matches[0] };
  }

  return {
    kind: "ambiguous",
    candidates: matches.map((m) => ({
      itemId: m.item.id,
      name: m.item.name,
      score: m.score,
    })),
  };
}

interface SpaceSnapshot {
  inventoryVersion: number;
  rooms: Room[];
  boxes: Box[];
  items: Item[];
  roomById: Map<string, Room>;
  boxById: Map<string, Box>;
  boxBySerial: Map<number, Box>;
}

function docToRoom(id: string, data: FirebaseFirestore.DocumentData): Room {
  return {
    id: (data.id as string | undefined) ?? id,
    name: data.name as string,
    normalizedName: data.normalizedName as string,
    sortOrder: data.sortOrder as number,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function docToBox(id: string, data: FirebaseFirestore.DocumentData): Box {
  return {
    id: (data.id as string | undefined) ?? id,
    roomId: data.roomId as string,
    serialNumber: data.serialNumber as number,
    label: (data.label as string | null | undefined) ?? null,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function docToItem(id: string, data: FirebaseFirestore.DocumentData): Item {
  return {
    id: (data.id as string | undefined) ?? id,
    boxId: data.boxId as string,
    name: data.name as string,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function toRoomRef(room: Room): RoomRef {
  return { id: room.id, name: room.name };
}

function toBoxLocationSnapshot(box: Box, room: Room): BoxLocationSnapshot {
  return {
    id: box.id,
    serialNumber: box.serialNumber,
    label: box.label,
    room: toRoomRef(room),
  };
}

export class InventoryService {
  private readonly snapshotCache = new Map<string, SpaceSnapshot>();

  constructor(private readonly getDb: () => Firestore) {}

  private spaceRef(spaceId: string) {
    return this.getDb().collection("spaces").doc(spaceId);
  }

  private async getSpaceSnapshot(spaceId: string): Promise<SpaceSnapshot> {
    const spaceRef = this.spaceRef(spaceId);
    const spaceSnap = await spaceRef.get();
    if (!spaceSnap.exists) {
      throw new ApiError(403, "FORBIDDEN", "Space not found.");
    }

    const inventoryVersion = (spaceSnap.data()?.inventoryVersion as number | undefined) ?? 1;
    const cached = this.snapshotCache.get(spaceId);
    if (cached && cached.inventoryVersion === inventoryVersion) {
      return cached;
    }

    const [roomsSnap, boxesSnap, itemsSnap] = await Promise.all([
      spaceRef.collection("rooms").get(),
      spaceRef.collection("boxes").get(),
      spaceRef.collection("items").get(),
    ]);

    const rooms = roomsSnap.docs
      .map((d) => docToRoom(d.id, d.data()))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    const boxes = boxesSnap.docs
      .map((d) => docToBox(d.id, d.data()))
      .sort((a, b) => a.serialNumber - b.serialNumber);
    const items = itemsSnap.docs
      .map((d) => docToItem(d.id, d.data()))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));

    const roomById = new Map<string, Room>();
    for (const room of rooms) roomById.set(room.id, room);

    const boxById = new Map<string, Box>();
    const boxBySerial = new Map<number, Box>();
    for (const box of boxes) {
      boxById.set(box.id, box);
      boxBySerial.set(box.serialNumber, box);
    }

    const snapshot: SpaceSnapshot = {
      inventoryVersion,
      rooms,
      boxes,
      items,
      roomById,
      boxById,
      boxBySerial,
    };
    this.snapshotCache.set(spaceId, snapshot);
    return snapshot;
  }

  private async resolveTargetRoomInTx(
    tx: Transaction,
    spaceId: string,
    roomId?: string,
    roomName?: string,
  ): Promise<Room> {
    const roomsCol = this.spaceRef(spaceId).collection("rooms");
    let roomFromId: Room | null = null;
    let roomFromName: Room | null = null;

    if (roomId !== undefined) {
      const snap = await tx.get(roomsCol.doc(roomId));
      if (!snap.exists) {
        throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${roomId}' was not found.`);
      }
      roomFromId = docToRoom(snap.id, snap.data()!);
    }

    if (roomName !== undefined) {
      const norm = normalizeRoomName(roomName);
      const snap = await tx.get(roomsCol.where("normalizedName", "==", norm).limit(1));
      if (snap.empty) {
        throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${roomName.trim()}' was not found.`);
      }
      const doc = snap.docs[0];
      roomFromName = docToRoom(doc.id, doc.data());
    }

    if (roomFromId && roomFromName && roomFromId.id !== roomFromName.id) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        `roomId '${roomFromId.id}' and roomName '${roomName}' refer to different rooms.`,
      );
    }

    const resolved = roomFromId ?? roomFromName;
    if (!resolved) {
      throw new ApiError(400, "VALIDATION_ERROR", "Provide either roomId or roomName.");
    }
    return resolved;
  }

  async getOverview(spaceId: string): Promise<OverviewResponse> {
    const snapshot = await this.getSpaceSnapshot(spaceId);
    const itemCountByBox = new Map<string, number>();
    for (const item of snapshot.items) {
      itemCountByBox.set(item.boxId, (itemCountByBox.get(item.boxId) ?? 0) + 1);
    }

    const boxesByRoom = new Map<string, OverviewBox[]>();
    for (const box of snapshot.boxes) {
      const list = boxesByRoom.get(box.roomId) ?? [];
      list.push({
        id: box.id,
        serialNumber: box.serialNumber,
        label: box.label,
        itemCount: itemCountByBox.get(box.id) ?? 0,
      });
      boxesByRoom.set(box.roomId, list);
    }

    const rooms: OverviewRoom[] = snapshot.rooms.map((room) => {
      const boxes = boxesByRoom.get(room.id) ?? [];
      const itemCount = boxes.reduce((sum, b) => sum + b.itemCount, 0);
      return {
        id: room.id,
        name: room.name,
        sortOrder: room.sortOrder,
        boxCount: boxes.length,
        itemCount,
        boxes,
      };
    });

    return {
      totals: {
        roomCount: rooms.length,
        boxCount: snapshot.boxes.length,
        itemCount: snapshot.items.length,
      },
      rooms,
    };
  }

  async listRooms(spaceId: string): Promise<ListRoomsResponse> {
    const snapshot = await this.getSpaceSnapshot(spaceId);
    const boxCountByRoom = new Map<string, number>();
    const itemCountByRoom = new Map<string, number>();
    const itemCountByBox = new Map<string, number>();

    for (const item of snapshot.items) {
      itemCountByBox.set(item.boxId, (itemCountByBox.get(item.boxId) ?? 0) + 1);
    }
    for (const box of snapshot.boxes) {
      boxCountByRoom.set(box.roomId, (boxCountByRoom.get(box.roomId) ?? 0) + 1);
      itemCountByRoom.set(
        box.roomId,
        (itemCountByRoom.get(box.roomId) ?? 0) + (itemCountByBox.get(box.id) ?? 0),
      );
    }

    const rooms: RoomSummary[] = snapshot.rooms.map((room) => ({
      id: room.id,
      name: room.name,
      sortOrder: room.sortOrder,
      boxCount: boxCountByRoom.get(room.id) ?? 0,
      itemCount: itemCountByRoom.get(room.id) ?? 0,
    }));

    return { rooms };
  }

  async createRoom(spaceId: string, body: CreateRoomRequest): Promise<RoomResponse> {
    const db = this.getDb();
    const spaceRef = this.spaceRef(spaceId);
    const roomsCol = spaceRef.collection("rooms");
    const trimmedName = body.name.trim();
    const normalizedName = normalizeRoomName(trimmedName);

    const room = await db.runTransaction(async (tx) => {
      const roomsSnap = await tx.get(roomsCol);
      let maxSortOrder = -1;
      for (const doc of roomsSnap.docs) {
        const data = doc.data();
        if (data.normalizedName === normalizedName) {
          throw new ApiError(
            409,
            "ROOM_NAME_CONFLICT",
            `Room '${trimmedName}' already exists in this space.`,
          );
        }
        const order = typeof data.sortOrder === "number" ? data.sortOrder : 0;
        if (order > maxSortOrder) {
          maxSortOrder = order;
        }
      }

      const id = makeEntityId("rm");
      const now = Timestamp.now();
      const sortOrder = maxSortOrder + 1;
      tx.set(roomsCol.doc(id), {
        id,
        name: trimmedName,
        normalizedName,
        sortOrder,
        createdAt: now,
        updatedAt: now,
      });
      tx.update(spaceRef, { inventoryVersion: FieldValue.increment(1) });

      const iso = timestampToIso(now);
      return {
        id,
        name: trimmedName,
        normalizedName,
        sortOrder,
        createdAt: iso,
        updatedAt: iso,
      };
    });

    this.snapshotCache.delete(spaceId);
    return { room };
  }

  async updateRoom(
    spaceId: string,
    roomId: string,
    body: UpdateRoomRequest,
  ): Promise<RoomResponse> {
    const db = this.getDb();
    const spaceRef = this.spaceRef(spaceId);
    const roomsCol = spaceRef.collection("rooms");

    const room = await db.runTransaction(async (tx) => {
      const roomRef = roomsCol.doc(roomId);
      const roomSnap = await tx.get(roomRef);
      if (!roomSnap.exists) {
        throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${roomId}' was not found.`);
      }

      const existing = docToRoom(roomSnap.id, roomSnap.data()!);
      let nextName = existing.name;
      let nextNormalizedName = existing.normalizedName;

      if (body.name !== undefined) {
        nextName = body.name.trim();
        nextNormalizedName = normalizeRoomName(nextName);
        const dupSnap = await tx.get(roomsCol.where("normalizedName", "==", nextNormalizedName));
        for (const doc of dupSnap.docs) {
          if (doc.id !== roomId) {
            throw new ApiError(
              409,
              "ROOM_NAME_CONFLICT",
              `Room '${nextName}' already exists in this space.`,
            );
          }
        }
      }

      const nextSortOrder = body.sortOrder ?? existing.sortOrder;
      const now = Timestamp.now();

      tx.update(roomRef, {
        name: nextName,
        normalizedName: nextNormalizedName,
        sortOrder: nextSortOrder,
        updatedAt: now,
      });
      tx.update(spaceRef, { inventoryVersion: FieldValue.increment(1) });

      return {
        id: existing.id,
        name: nextName,
        normalizedName: nextNormalizedName,
        sortOrder: nextSortOrder,
        createdAt: existing.createdAt,
        updatedAt: timestampToIso(now),
      };
    });

    this.snapshotCache.delete(spaceId);
    return { room };
  }

  async deleteRoom(spaceId: string, roomId: string): Promise<DeleteResponse> {
    const db = this.getDb();
    const spaceRef = this.spaceRef(spaceId);
    const roomRef = spaceRef.collection("rooms").doc(roomId);
    const boxesCol = spaceRef.collection("boxes");

    await db.runTransaction(async (tx) => {
      const roomSnap = await tx.get(roomRef);
      if (!roomSnap.exists) {
        throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${roomId}' was not found.`);
      }

      const boxCheck = await tx.get(boxesCol.where("roomId", "==", roomId).limit(1));
      if (!boxCheck.empty) {
        throw new ApiError(
          409,
          "ROOM_NOT_EMPTY",
          `Room '${roomSnap.data()!.name as string}' still contains boxes and cannot be deleted.`,
        );
      }

      tx.delete(roomRef);
      tx.update(spaceRef, { inventoryVersion: FieldValue.increment(1) });
    });

    this.snapshotCache.delete(spaceId);
    return { deleted: true };
  }

  async listRoomBoxes(spaceId: string, roomId: string): Promise<ListBoxesResponse> {
    const snapshot = await this.getSpaceSnapshot(spaceId);
    const room = snapshot.roomById.get(roomId);
    if (!room) {
      throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${roomId}' was not found.`);
    }
    return this.buildListBoxesResponse(snapshot, room);
  }

  async listBoxes(spaceId: string, query: ListBoxesQuery): Promise<ListBoxesResponse> {
    const snapshot = await this.getSpaceSnapshot(spaceId);

    let filterRoom: Room | undefined;
    if (query.roomId !== undefined || query.roomName !== undefined) {
      let byId: Room | undefined;
      let byName: Room | undefined;
      if (query.roomId !== undefined) {
        byId = snapshot.roomById.get(query.roomId);
        if (!byId) {
          throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${query.roomId}' was not found.`);
        }
      }
      if (query.roomName !== undefined) {
        const norm = normalizeRoomName(query.roomName);
        byName = snapshot.rooms.find((r) => r.normalizedName === norm);
        if (!byName) {
          throw new ApiError(
            404,
            "ROOM_NOT_FOUND",
            `Room '${query.roomName.trim()}' was not found.`,
          );
        }
      }
      if (byId && byName && byId.id !== byName.id) {
        throw new ApiError(
          404,
          "ROOM_NOT_FOUND",
          `No room matches both roomId '${query.roomId}' and roomName '${query.roomName}'.`,
        );
      }
      filterRoom = byId ?? byName;
    }

    return this.buildListBoxesResponse(snapshot, filterRoom);
  }

  private buildListBoxesResponse(snapshot: SpaceSnapshot, filterRoom?: Room): ListBoxesResponse {
    const itemCountByBox = new Map<string, number>();
    for (const item of snapshot.items) {
      itemCountByBox.set(item.boxId, (itemCountByBox.get(item.boxId) ?? 0) + 1);
    }

    const boxes: BoxWithRoomSummary[] = [];
    for (const box of snapshot.boxes) {
      if (filterRoom && box.roomId !== filterRoom.id) {
        continue;
      }
      const room = snapshot.roomById.get(box.roomId);
      boxes.push({
        id: box.id,
        serialNumber: box.serialNumber,
        label: box.label,
        roomId: box.roomId,
        roomName: room?.name ?? "Unknown",
        itemCount: itemCountByBox.get(box.id) ?? 0,
      });
    }

    return {
      ...(filterRoom ? { room: toRoomRef(filterRoom) } : {}),
      boxes,
    };
  }

  async createBox(spaceId: string, body: CreateBoxRequest): Promise<BoxWithRoomResponse> {
    const db = this.getDb();
    const spaceRef = this.spaceRef(spaceId);
    const boxesCol = spaceRef.collection("boxes");
    const serialsCol = spaceRef.collection("serials");

    const result = await db.runTransaction(async (tx) => {
      const spaceSnap = await tx.get(spaceRef);
      if (!spaceSnap.exists) {
        throw new ApiError(403, "FORBIDDEN", "Space not found.");
      }
      const spaceData = spaceSnap.data()!;
      const currentNextBoxSerial = (spaceData.nextBoxSerial as number | undefined) ?? 1;

      const room = await this.resolveTargetRoomInTx(tx, spaceId, body.roomId, body.roomName);

      let assignedSerial: number;
      let nextBoxSerial: number;

      if (body.serialNumber !== undefined) {
        const lockRef = serialsCol.doc(toSerialLockKey(body.serialNumber));
        const lockSnap = await tx.get(lockRef);
        if (lockSnap.exists) {
          throw new ApiError(
            409,
            "SERIAL_CONFLICT",
            `Box ${formatBoxSerial(body.serialNumber)} already exists.`,
          );
        }
        assignedSerial = body.serialNumber;
        nextBoxSerial = Math.max(currentNextBoxSerial, assignedSerial + 1);
      } else {
        let candidate = currentNextBoxSerial;
        while (candidate <= MAX_BOX_SERIAL) {
          const lockSnap = await tx.get(serialsCol.doc(toSerialLockKey(candidate)));
          if (!lockSnap.exists) {
            break;
          }
          candidate += 1;
        }
        if (candidate > MAX_BOX_SERIAL) {
          throw new ApiError(409, "SERIAL_CONFLICT", "No free box serial numbers remain.");
        }
        assignedSerial = candidate;
        nextBoxSerial = candidate + 1;
      }

      const boxId = makeEntityId("box");
      const now = Timestamp.now();
      const label = body.label === undefined ? null : body.label === null ? null : body.label.trim();

      tx.set(serialsCol.doc(toSerialLockKey(assignedSerial)), {
        serialNumber: assignedSerial,
        boxId,
      });
      tx.set(boxesCol.doc(boxId), {
        id: boxId,
        roomId: room.id,
        serialNumber: assignedSerial,
        label,
        createdAt: now,
        updatedAt: now,
      });
      tx.update(spaceRef, {
        nextBoxSerial,
        inventoryVersion: FieldValue.increment(1),
      });

      const iso = timestampToIso(now);
      return {
        box: {
          id: boxId,
          roomId: room.id,
          serialNumber: assignedSerial,
          label,
          createdAt: iso,
          updatedAt: iso,
        },
        room: toRoomRef(room),
      };
    });

    this.snapshotCache.delete(spaceId);
    return result;
  }

  async getBoxBySerial(spaceId: string, serialNumber: number): Promise<BoxDetailResponse> {
    const spaceRef = this.spaceRef(spaceId);
    const lockSnap = await spaceRef.collection("serials").doc(toSerialLockKey(serialNumber)).get();
    if (!lockSnap.exists) {
      throw new ApiError(
        404,
        "BOX_SERIAL_NOT_FOUND",
        `Box ${formatBoxSerial(serialNumber)} was not found.`,
      );
    }

    const boxId = lockSnap.data()!.boxId as string;
    const boxSnap = await spaceRef.collection("boxes").doc(boxId).get();
    if (!boxSnap.exists) {
      throw new ApiError(
        404,
        "BOX_SERIAL_NOT_FOUND",
        `Box ${formatBoxSerial(serialNumber)} was not found.`,
      );
    }

    const box = docToBox(boxSnap.id, boxSnap.data()!);
    const [roomSnap, itemsSnap] = await Promise.all([
      spaceRef.collection("rooms").doc(box.roomId).get(),
      spaceRef.collection("items").where("boxId", "==", box.id).get(),
    ]);
    if (!roomSnap.exists) {
      throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${box.roomId}' was not found.`);
    }

    const room = docToRoom(roomSnap.id, roomSnap.data()!);
    const items = itemsSnap.docs
      .map((d) => docToItem(d.id, d.data()))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));

    return {
      box,
      room: toRoomRef(room),
      items,
    };
  }

  async getBoxItemsBySerial(spaceId: string, serialNumber: number): Promise<BoxItemsResponse> {
    const detail = await this.getBoxBySerial(spaceId, serialNumber);
    return {
      box: {
        id: detail.box.id,
        serialNumber: detail.box.serialNumber,
        label: detail.box.label,
      },
      room: detail.room,
      items: detail.items,
    };
  }

  async getBoxById(spaceId: string, boxId: string): Promise<BoxDetailResponse> {
    const spaceRef = this.spaceRef(spaceId);
    const boxSnap = await spaceRef.collection("boxes").doc(boxId).get();
    if (!boxSnap.exists) {
      throw new ApiError(404, "BOX_NOT_FOUND", `Box '${boxId}' was not found.`);
    }

    const box = docToBox(boxSnap.id, boxSnap.data()!);
    const [roomSnap, itemsSnap] = await Promise.all([
      spaceRef.collection("rooms").doc(box.roomId).get(),
      spaceRef.collection("items").where("boxId", "==", box.id).get(),
    ]);
    if (!roomSnap.exists) {
      throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${box.roomId}' was not found.`);
    }

    const room = docToRoom(roomSnap.id, roomSnap.data()!);
    const items = itemsSnap.docs
      .map((d) => docToItem(d.id, d.data()))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));

    return {
      box,
      room: toRoomRef(room),
      items,
    };
  }

  async getBoxItemsById(spaceId: string, boxId: string): Promise<BoxItemsResponse> {
    const detail = await this.getBoxById(spaceId, boxId);
    return {
      box: {
        id: detail.box.id,
        serialNumber: detail.box.serialNumber,
        label: detail.box.label,
      },
      room: detail.room,
      items: detail.items,
    };
  }

  async updateBox(
    spaceId: string,
    boxId: string,
    body: UpdateBoxRequest,
  ): Promise<BoxWithRoomResponse> {
    const db = this.getDb();
    const spaceRef = this.spaceRef(spaceId);
    const boxesCol = spaceRef.collection("boxes");
    const roomsCol = spaceRef.collection("rooms");
    const serialsCol = spaceRef.collection("serials");

    const result = await db.runTransaction(async (tx) => {
      const spaceSnap = await tx.get(spaceRef);
      if (!spaceSnap.exists) {
        throw new ApiError(403, "FORBIDDEN", "Space not found.");
      }
      const boxRef = boxesCol.doc(boxId);
      const boxSnap = await tx.get(boxRef);
      if (!boxSnap.exists) {
        throw new ApiError(404, "BOX_NOT_FOUND", `Box '${boxId}' was not found.`);
      }

      const existing = docToBox(boxSnap.id, boxSnap.data()!);

      let targetRoom: Room;
      if (body.roomId !== undefined || body.roomName !== undefined) {
        targetRoom = await this.resolveTargetRoomInTx(tx, spaceId, body.roomId, body.roomName);
      } else {
        const roomSnap = await tx.get(roomsCol.doc(existing.roomId));
        if (!roomSnap.exists) {
          throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${existing.roomId}' was not found.`);
        }
        targetRoom = docToRoom(roomSnap.id, roomSnap.data()!);
      }

      const serialChanged =
        body.serialNumber !== undefined && body.serialNumber !== existing.serialNumber;
      if (serialChanged && body.serialNumber !== undefined) {
        const targetLockSnap = await tx.get(serialsCol.doc(toSerialLockKey(body.serialNumber)));
        if (targetLockSnap.exists) {
          throw new ApiError(
            409,
            "SERIAL_CONFLICT",
            `Box ${formatBoxSerial(body.serialNumber)} already exists.`,
          );
        }
      }

      const nextSerial = body.serialNumber ?? existing.serialNumber;
      const nextLabel =
        body.label === undefined
          ? existing.label
          : body.label === null
            ? null
            : body.label.trim();
      const now = Timestamp.now();

      if (serialChanged) {
        tx.delete(serialsCol.doc(toSerialLockKey(existing.serialNumber)));
        tx.set(serialsCol.doc(toSerialLockKey(nextSerial)), {
          serialNumber: nextSerial,
          boxId,
        });
      }

      tx.update(boxRef, {
        roomId: targetRoom.id,
        serialNumber: nextSerial,
        label: nextLabel,
        updatedAt: now,
      });

      const currentNextBoxSerial = (spaceSnap.data()!.nextBoxSerial as number | undefined) ?? 1;
      tx.update(spaceRef, {
        ...(serialChanged
          ? { nextBoxSerial: Math.max(currentNextBoxSerial, nextSerial + 1) }
          : {}),
        inventoryVersion: FieldValue.increment(1),
      });

      return {
        box: {
          id: existing.id,
          roomId: targetRoom.id,
          serialNumber: nextSerial,
          label: nextLabel,
          createdAt: existing.createdAt,
          updatedAt: timestampToIso(now),
        },
        room: toRoomRef(targetRoom),
      };
    });

    this.snapshotCache.delete(spaceId);
    return result;
  }

  async deleteBox(
    spaceId: string,
    boxId: string,
    force: boolean,
  ): Promise<DeleteBoxResponse> {
    const db = this.getDb();
    const spaceRef = this.spaceRef(spaceId);
    const boxRef = spaceRef.collection("boxes").doc(boxId);
    const serialsCol = spaceRef.collection("serials");
    const itemsCol = spaceRef.collection("items");

    const deletedItemCount = await db.runTransaction(async (tx) => {
      const boxSnap = await tx.get(boxRef);
      if (!boxSnap.exists) {
        throw new ApiError(404, "BOX_NOT_FOUND", `Box '${boxId}' was not found.`);
      }
      const box = docToBox(boxSnap.id, boxSnap.data()!);
      const itemsSnap = await tx.get(itemsCol.where("boxId", "==", boxId));

      if (!itemsSnap.empty && !force) {
        throw new ApiError(
          409,
          "BOX_NOT_EMPTY",
          `Box ${formatBoxSerial(box.serialNumber)} still contains ${itemsSnap.size} item(s). Pass ?force=true to delete it.`,
          { boxId, serialNumber: box.serialNumber, itemCount: itemsSnap.size },
        );
      }

      for (const itemDoc of itemsSnap.docs) {
        tx.delete(itemDoc.ref);
      }
      tx.delete(serialsCol.doc(toSerialLockKey(box.serialNumber)));
      tx.delete(boxRef);
      tx.update(spaceRef, { inventoryVersion: FieldValue.increment(1) });

      return itemsSnap.size;
    });

    this.snapshotCache.delete(spaceId);
    return {
      deleted: true,
      deletedItemCount,
    };
  }

  async addItemsBySerial(
    spaceId: string,
    serialNumber: number,
    names: string[],
  ) {
    return this.addItemsInternal(spaceId, { serialNumber }, names);
  }

  async addItemsByBoxId(spaceId: string, boxId: string, names: string[]) {
    return this.addItemsInternal(spaceId, { boxId }, names);
  }

  private async addItemsInternal(
    spaceId: string,
    target: { serialNumber: number } | { boxId: string },
    rawNames: string[],
  ) {
    const db = this.getDb();
    const spaceRef = this.spaceRef(spaceId);
    const boxesCol = spaceRef.collection("boxes");
    const serialsCol = spaceRef.collection("serials");
    const itemsCol = spaceRef.collection("items");

    const result = await db.runTransaction(async (tx) => {
      let boxId: string;
      if ("serialNumber" in target) {
        const lockSnap = await tx.get(serialsCol.doc(toSerialLockKey(target.serialNumber)));
        if (!lockSnap.exists) {
          throw new ApiError(
            404,
            "BOX_SERIAL_NOT_FOUND",
            `Box ${formatBoxSerial(target.serialNumber)} was not found.`,
          );
        }
        boxId = lockSnap.data()!.boxId as string;
      } else {
        boxId = target.boxId;
      }

      const boxSnap = await tx.get(boxesCol.doc(boxId));
      if (!boxSnap.exists) {
        if ("serialNumber" in target) {
          throw new ApiError(
            404,
            "BOX_SERIAL_NOT_FOUND",
            `Box ${formatBoxSerial(target.serialNumber)} was not found.`,
          );
        }
        throw new ApiError(404, "BOX_NOT_FOUND", `Box '${boxId}' was not found.`);
      }

      const box = docToBox(boxSnap.id, boxSnap.data()!);
      const now = Timestamp.now();
      const iso = timestampToIso(now);
      const createdItems: Item[] = [];

      for (const rawName of rawNames) {
        const id = makeEntityId("itm");
        const name = rawName.trim();
        tx.set(itemsCol.doc(id), {
          id,
          boxId: box.id,
          name,
          createdAt: now,
          updatedAt: now,
        });
        createdItems.push({
          id,
          boxId: box.id,
          name,
          createdAt: iso,
          updatedAt: iso,
        });
      }

      tx.update(spaceRef, { inventoryVersion: FieldValue.increment(1) });

      return {
        box: {
          id: box.id,
          serialNumber: box.serialNumber,
          label: box.label,
        },
        items: createdItems,
      };
    });

    this.snapshotCache.delete(spaceId);
    return result;
  }

  async updateItem(
    spaceId: string,
    itemId: string,
    body: UpdateItemRequest,
  ): Promise<ItemWithLocationResponse> {
    const db = this.getDb();
    const spaceRef = this.spaceRef(spaceId);
    const itemsCol = spaceRef.collection("items");
    const boxesCol = spaceRef.collection("boxes");
    const serialsCol = spaceRef.collection("serials");
    const roomsCol = spaceRef.collection("rooms");

    const result = await db.runTransaction(async (tx) => {
      const itemRef = itemsCol.doc(itemId);
      const itemSnap = await tx.get(itemRef);
      if (!itemSnap.exists) {
        throw new ApiError(404, "ITEM_NOT_FOUND", `Item '${itemId}' was not found.`);
      }

      const existing = docToItem(itemSnap.id, itemSnap.data()!);
      let targetBoxId = existing.boxId;

      if (body.toSerialNumber !== undefined) {
        const lockSnap = await tx.get(serialsCol.doc(toSerialLockKey(body.toSerialNumber)));
        if (!lockSnap.exists) {
          throw new ApiError(
            404,
            "BOX_SERIAL_NOT_FOUND",
            `Box ${formatBoxSerial(body.toSerialNumber)} was not found.`,
          );
        }
        targetBoxId = lockSnap.data()!.boxId as string;
      } else if (body.toBoxId !== undefined) {
        targetBoxId = body.toBoxId;
      }

      const boxSnap = await tx.get(boxesCol.doc(targetBoxId));
      if (!boxSnap.exists) {
        if (body.toSerialNumber !== undefined) {
          throw new ApiError(
            404,
            "BOX_SERIAL_NOT_FOUND",
            `Box ${formatBoxSerial(body.toSerialNumber)} was not found.`,
          );
        }
        throw new ApiError(404, "BOX_NOT_FOUND", `Box '${targetBoxId}' was not found.`);
      }

      const box = docToBox(boxSnap.id, boxSnap.data()!);
      const roomSnap = await tx.get(roomsCol.doc(box.roomId));
      if (!roomSnap.exists) {
        throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${box.roomId}' was not found.`);
      }
      const room = docToRoom(roomSnap.id, roomSnap.data()!);

      const nextName = body.name !== undefined ? body.name.trim() : existing.name;
      const now = Timestamp.now();

      tx.update(itemRef, {
        name: nextName,
        boxId: box.id,
        updatedAt: now,
      });
      tx.update(spaceRef, { inventoryVersion: FieldValue.increment(1) });

      return {
        item: {
          id: existing.id,
          boxId: box.id,
          name: nextName,
          createdAt: existing.createdAt,
          updatedAt: timestampToIso(now),
        },
        box: {
          id: box.id,
          serialNumber: box.serialNumber,
          label: box.label,
        },
        room: toRoomRef(room),
      };
    });

    this.snapshotCache.delete(spaceId);
    return result;
  }

  async deleteItem(spaceId: string, itemId: string): Promise<DeleteResponse> {
    const db = this.getDb();
    const spaceRef = this.spaceRef(spaceId);
    const itemRef = spaceRef.collection("items").doc(itemId);

    await db.runTransaction(async (tx) => {
      const itemSnap = await tx.get(itemRef);
      if (!itemSnap.exists) {
        throw new ApiError(404, "ITEM_NOT_FOUND", `Item '${itemId}' was not found.`);
      }
      tx.delete(itemRef);
      tx.update(spaceRef, { inventoryVersion: FieldValue.increment(1) });
    });

    this.snapshotCache.delete(spaceId);
    return { deleted: true };
  }

  async removeBoxItemBySerial(
    spaceId: string,
    serialNumber: number,
    body: RemoveBoxItemRequest,
  ): Promise<RemoveBoxItemResponse> {
    const db = this.getDb();
    const spaceRef = this.spaceRef(spaceId);
    const serialsCol = spaceRef.collection("serials");
    const boxesCol = spaceRef.collection("boxes");
    const itemsCol = spaceRef.collection("items");

    const result = await db.runTransaction(async (tx) => {
      const lockSnap = await tx.get(serialsCol.doc(toSerialLockKey(serialNumber)));
      if (!lockSnap.exists) {
        throw new ApiError(
          404,
          "BOX_SERIAL_NOT_FOUND",
          `Box ${formatBoxSerial(serialNumber)} was not found.`,
        );
      }

      const boxId = lockSnap.data()!.boxId as string;
      const boxSnap = await tx.get(boxesCol.doc(boxId));
      if (!boxSnap.exists) {
        throw new ApiError(
          404,
          "BOX_SERIAL_NOT_FOUND",
          `Box ${formatBoxSerial(serialNumber)} was not found.`,
        );
      }
      const box = docToBox(boxSnap.id, boxSnap.data()!);

      let itemToDelete: Item;
      if (body.itemId !== undefined) {
        const itemSnap = await tx.get(itemsCol.doc(body.itemId));
        if (!itemSnap.exists || itemSnap.data()!.boxId !== box.id) {
          throw new ApiError(
            404,
            "ITEM_NOT_FOUND",
            `Item '${body.itemId}' was not found in Box ${formatBoxSerial(serialNumber)}.`,
          );
        }
        itemToDelete = docToItem(itemSnap.id, itemSnap.data()!);
      } else {
        const query = body.itemQuery!;
        const boxItemsSnap = await tx.get(itemsCol.where("boxId", "==", box.id));
        const boxItems = boxItemsSnap.docs.map((d) => docToItem(d.id, d.data()));
        const resolution = resolveFuzzyWinner(boxItems, query);

        if (resolution.kind === "none") {
          throw new ApiError(
            404,
            "ITEM_NOT_FOUND",
            `No item matching '${query}' was found in Box ${formatBoxSerial(serialNumber)}.`,
          );
        }
        if (resolution.kind === "ambiguous") {
          throw new ApiError(
            409,
            "AMBIGUOUS_ITEM_MATCH",
            `${resolution.candidates.length} items in Box ${formatBoxSerial(serialNumber)} match '${query}'. Retry with exact itemId.`,
            {
              serialNumber,
              candidates: resolution.candidates,
            },
          );
        }
        itemToDelete = resolution.match.item;
      }

      tx.delete(itemsCol.doc(itemToDelete.id));
      tx.update(spaceRef, { inventoryVersion: FieldValue.increment(1) });

      return {
        deleted: true as const,
        item: itemToDelete,
        box: {
          id: box.id,
          serialNumber: box.serialNumber,
          label: box.label,
        },
      };
    });

    this.snapshotCache.delete(spaceId);
    return result;
  }

  async searchItems(spaceId: string, query: SearchItemsQuery): Promise<SearchItemsResponse> {
    const snapshot = await this.getSpaceSnapshot(spaceId);
    const filteredItems = snapshot.items.filter((item) => {
      const box = snapshot.boxById.get(item.boxId);
      if (!box) return false;
      if (query.serialNumber !== undefined && box.serialNumber !== query.serialNumber) {
        return false;
      }
      if (query.roomId !== undefined && box.roomId !== query.roomId) {
        return false;
      }
      return true;
    });

    const hits = searchItemsFuzzy(filteredItems, query.q, { limit: query.limit });
    const matches: SearchItemMatch[] = hits.map((hit) => {
      const box = snapshot.boxById.get(hit.item.boxId)!;
      const room = snapshot.roomById.get(box.roomId)!;
      return {
        item: {
          id: hit.item.id,
          name: hit.item.name,
        },
        box: {
          id: box.id,
          serialNumber: box.serialNumber,
          label: box.label,
        },
        room: toRoomRef(room),
        score: hit.score,
        matchedTokens: hit.matchedTokens,
      };
    });

    return {
      query: query.q,
      matches,
    };
  }

  async moveItem(spaceId: string, body: MoveItemRequest): Promise<MoveItemResponse> {
    const db = this.getDb();
    const spaceRef = this.spaceRef(spaceId);
    const serialsCol = spaceRef.collection("serials");
    const boxesCol = spaceRef.collection("boxes");
    const roomsCol = spaceRef.collection("rooms");
    const itemsCol = spaceRef.collection("items");

    if ("fromSerialNumber" in body) {
      const txResult = await db.runTransaction(async (tx) => {
        const fromLockSnap = await tx.get(serialsCol.doc(toSerialLockKey(body.fromSerialNumber)));
        const toLockSnap = await tx.get(serialsCol.doc(toSerialLockKey(body.toSerialNumber)));

        if (!fromLockSnap.exists) {
          throw new ApiError(
            404,
            "BOX_SERIAL_NOT_FOUND",
            `Source box ${formatBoxSerial(body.fromSerialNumber)} was not found.`,
            { serialNumber: body.fromSerialNumber },
          );
        }
        if (!toLockSnap.exists) {
          throw new ApiError(
            404,
            "BOX_SERIAL_NOT_FOUND",
            `Destination box ${formatBoxSerial(body.toSerialNumber)} was not found.`,
            { serialNumber: body.toSerialNumber },
          );
        }

        const fromBoxId = fromLockSnap.data()!.boxId as string;
        const toBoxId = toLockSnap.data()!.boxId as string;

        const [fromBoxSnap, toBoxSnap, sourceItemsSnap] = await Promise.all([
          tx.get(boxesCol.doc(fromBoxId)),
          tx.get(boxesCol.doc(toBoxId)),
          tx.get(itemsCol.where("boxId", "==", fromBoxId)),
        ]);

        if (!fromBoxSnap.exists) {
          throw new ApiError(
            404,
            "BOX_SERIAL_NOT_FOUND",
            `Source box ${formatBoxSerial(body.fromSerialNumber)} was not found.`,
            { serialNumber: body.fromSerialNumber },
          );
        }
        if (!toBoxSnap.exists) {
          throw new ApiError(
            404,
            "BOX_SERIAL_NOT_FOUND",
            `Destination box ${formatBoxSerial(body.toSerialNumber)} was not found.`,
            { serialNumber: body.toSerialNumber },
          );
        }

        const fromBox = docToBox(fromBoxSnap.id, fromBoxSnap.data()!);
        const toBox = docToBox(toBoxSnap.id, toBoxSnap.data()!);

        const [fromRoomSnap, toRoomSnap] = await Promise.all([
          tx.get(roomsCol.doc(fromBox.roomId)),
          tx.get(roomsCol.doc(toBox.roomId)),
        ]);
        if (!fromRoomSnap.exists) {
          throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${fromBox.roomId}' was not found.`);
        }
        if (!toRoomSnap.exists) {
          throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${toBox.roomId}' was not found.`);
        }

        const fromRoom = docToRoom(fromRoomSnap.id, fromRoomSnap.data()!);
        const toRoom = docToRoom(toRoomSnap.id, toRoomSnap.data()!);
        const sourceItems = sourceItemsSnap.docs.map((d) => docToItem(d.id, d.data()));
        const resolution = resolveFuzzyWinner(sourceItems, body.itemQuery);

        if (resolution.kind === "none") {
          return { kind: "not_in_source_box" as const, fromBoxId };
        }
        if (resolution.kind === "ambiguous") {
          throw new ApiError(
            409,
            "AMBIGUOUS_ITEM_MATCH",
            `${resolution.candidates.length} items in Box ${formatBoxSerial(body.fromSerialNumber)} match '${body.itemQuery}'. Retry with exact itemId.`,
            {
              serialNumber: body.fromSerialNumber,
              candidates: resolution.candidates,
            },
          );
        }

        const winner = resolution.match.item;
        const now = Timestamp.now();
        tx.update(itemsCol.doc(winner.id), {
          boxId: toBox.id,
          updatedAt: now,
        });
        tx.update(spaceRef, { inventoryVersion: FieldValue.increment(1) });

        return {
          kind: "moved" as const,
          response: {
            item: {
              ...winner,
              boxId: toBox.id,
              updatedAt: timestampToIso(now),
            },
            fromBox: toBoxLocationSnapshot(fromBox, fromRoom),
            toBox: toBoxLocationSnapshot(toBox, toRoom),
          },
        };
      });

      if (txResult.kind === "moved") {
        this.snapshotCache.delete(spaceId);
        return txResult.response;
      }

      const snapshot = await this.getSpaceSnapshot(spaceId);
      const otherItems = snapshot.items.filter((item) => item.boxId !== txResult.fromBoxId);
      const crossBoxHits = searchItemsFuzzy(otherItems, body.itemQuery, { limit: 5 });
      const foundInOtherBoxes: CrossBoxHint[] = crossBoxHits.map((hit) => {
        const box = snapshot.boxById.get(hit.item.boxId)!;
        const room = snapshot.roomById.get(box.roomId)!;
        return {
          itemId: hit.item.id,
          name: hit.item.name,
          serialNumber: box.serialNumber,
          roomName: room.name,
          score: hit.score,
        };
      });

      throw new ApiError(
        404,
        "ITEM_NOT_IN_SOURCE_BOX",
        `No item matching '${body.itemQuery}' was found in Box ${formatBoxSerial(body.fromSerialNumber)}.`,
        {
          fromSerialNumber: body.fromSerialNumber,
          itemQuery: body.itemQuery,
          foundInOtherBoxes,
        },
      );
    }

    // Move by exact itemId
    const response = await db.runTransaction(async (tx) => {
      const itemRef = itemsCol.doc(body.itemId);
      const itemSnap = await tx.get(itemRef);
      if (!itemSnap.exists) {
        throw new ApiError(404, "ITEM_NOT_FOUND", `Item '${body.itemId}' was not found.`);
      }
      const item = docToItem(itemSnap.id, itemSnap.data()!);

      let toBoxId: string;
      if (body.toSerialNumber !== undefined) {
        const toLockSnap = await tx.get(serialsCol.doc(toSerialLockKey(body.toSerialNumber)));
        if (!toLockSnap.exists) {
          throw new ApiError(
            404,
            "BOX_SERIAL_NOT_FOUND",
            `Destination box ${formatBoxSerial(body.toSerialNumber)} was not found.`,
            { serialNumber: body.toSerialNumber },
          );
        }
        toBoxId = toLockSnap.data()!.boxId as string;
      } else {
        toBoxId = body.toBoxId!;
      }

      const [fromBoxSnap, toBoxSnap] = await Promise.all([
        tx.get(boxesCol.doc(item.boxId)),
        tx.get(boxesCol.doc(toBoxId)),
      ]);
      if (!fromBoxSnap.exists) {
        throw new ApiError(404, "BOX_NOT_FOUND", `Source box '${item.boxId}' was not found.`);
      }
      if (!toBoxSnap.exists) {
        if (body.toSerialNumber !== undefined) {
          throw new ApiError(
            404,
            "BOX_SERIAL_NOT_FOUND",
            `Destination box ${formatBoxSerial(body.toSerialNumber)} was not found.`,
            { serialNumber: body.toSerialNumber },
          );
        }
        throw new ApiError(404, "BOX_NOT_FOUND", `Destination box '${toBoxId}' was not found.`);
      }

      if (fromBoxSnap.id === toBoxSnap.id) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "Item is already in the destination box.",
        );
      }

      const fromBox = docToBox(fromBoxSnap.id, fromBoxSnap.data()!);
      const toBox = docToBox(toBoxSnap.id, toBoxSnap.data()!);

      const [fromRoomSnap, toRoomSnap] = await Promise.all([
        tx.get(roomsCol.doc(fromBox.roomId)),
        tx.get(roomsCol.doc(toBox.roomId)),
      ]);
      if (!fromRoomSnap.exists) {
        throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${fromBox.roomId}' was not found.`);
      }
      if (!toRoomSnap.exists) {
        throw new ApiError(404, "ROOM_NOT_FOUND", `Room '${toBox.roomId}' was not found.`);
      }

      const fromRoom = docToRoom(fromRoomSnap.id, fromRoomSnap.data()!);
      const toRoom = docToRoom(toRoomSnap.id, toRoomSnap.data()!);
      const now = Timestamp.now();

      tx.update(itemRef, {
        boxId: toBox.id,
        updatedAt: now,
      });
      tx.update(spaceRef, { inventoryVersion: FieldValue.increment(1) });

      return {
        item: {
          ...item,
          boxId: toBox.id,
          updatedAt: timestampToIso(now),
        },
        fromBox: toBoxLocationSnapshot(fromBox, fromRoom),
        toBox: toBoxLocationSnapshot(toBox, toRoom),
      };
    });

    this.snapshotCache.delete(spaceId);
    return response;
  }
}
