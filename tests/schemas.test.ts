import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AddItemsRequestSchema,
  AgentTokenSchema,
  BoxSchema,
  BoxSerialNumberSchema,
  CreateBoxRequestSchema,
  ErrorEnvelopeSchema,
  ItemSchema,
  MoveItemRequestSchema,
  RawAgentTokenSchema,
  RoomSchema,
  SerialLockKeySchema,
  SerialLockSchema,
  SpaceSchema,
  TokenHashSchema,
  UserMappingSchema,
  formatBoxSerial,
  normalizeRoomName,
  toSerialLockKey,
} from "../shared/index";

const NOW = "2026-11-29T19:00:00.000Z";

describe("D4 serial-number invariants", () => {
  it("accepts positive integers within 1..99999", () => {
    assert.equal(BoxSerialNumberSchema.parse(1), 1);
    assert.equal(BoxSerialNumberSchema.parse(3), 3);
    assert.equal(BoxSerialNumberSchema.parse(99999), 99999);
    assert.equal(SerialLockKeySchema.parse("3"), "3");
    assert.equal(toSerialLockKey(3), "3");
    assert.equal(formatBoxSerial(3), "#3");
  });

  it("rejects zero, negative, non-integer, out-of-range, and non-numeric serials", () => {
    for (const invalid of [0, -1, 1.5, 100000, Number.NaN, "3", null, undefined]) {
      assert.equal(BoxSerialNumberSchema.safeParse(invalid).success, false, `Expected ${String(invalid)} to fail`);
    }
    assert.equal(SerialLockKeySchema.safeParse("0").success, false);
    assert.equal(SerialLockKeySchema.safeParse("03").success, false);
    assert.throws(() => toSerialLockKey(0), RangeError);
    assert.throws(() => toSerialLockKey(1.5), RangeError);
  });

  it("rejects moving an item to the same serialNumber", () => {
    const sameBox = MoveItemRequestSchema.safeParse({
      fromSerialNumber: 3,
      toSerialNumber: 3,
      itemQuery: "camping stove",
    });
    assert.equal(sameBox.success, false);

    const validMove = MoveItemRequestSchema.safeParse({
      fromSerialNumber: 3,
      toSerialNumber: 5,
      itemQuery: "camping stove",
    });
    assert.equal(validMove.success, true);
  });
});

describe("D5 entity schemas", () => {
  it("validates Space and enforces ownerUid membership", () => {
    const valid = SpaceSchema.safeParse({
      id: "uid_owner",
      name: "Home",
      ownerUid: "uid_owner",
      memberUids: ["uid_owner"],
      nextBoxSerial: 1,
      inventoryVersion: 1,
      createdAt: NOW,
    });
    assert.equal(valid.success, true);

    const missingOwner = SpaceSchema.safeParse({
      id: "uid_owner",
      name: "Home",
      ownerUid: "uid_owner",
      memberUids: ["uid_other"],
      nextBoxSerial: 1,
      inventoryVersion: 1,
      createdAt: NOW,
    });
    assert.equal(missingOwner.success, false);
  });

  it("validates UserMapping", () => {
    const parsed = UserMappingSchema.parse({
      uid: "uid_123",
      email: "owner@example.com",
      defaultSpaceId: "uid_123",
      createdAt: NOW,
      lastLoginAt: NOW,
    });
    assert.equal(parsed.email, "owner@example.com");
  });

  it("validates Room and enforces normalizedName invariant", () => {
    assert.equal(normalizeRoomName("  Garage  "), "garage");

    const valid = RoomSchema.safeParse({
      id: "rm_garage",
      name: "Garage",
      normalizedName: "garage",
      sortOrder: 0,
      createdAt: NOW,
      updatedAt: NOW,
    });
    assert.equal(valid.success, true);

    const mismatched = RoomSchema.safeParse({
      id: "rm_garage",
      name: "Garage",
      normalizedName: "Basement",
      sortOrder: 0,
      createdAt: NOW,
      updatedAt: NOW,
    });
    assert.equal(mismatched.success, false);
  });

  it("validates Box and SerialLock", () => {
    const boxWithNullLabel = BoxSchema.parse({
      id: "box_3",
      roomId: "rm_garage",
      serialNumber: 3,
      label: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    assert.equal(boxWithNullLabel.label, null);

    const longLabel = BoxSchema.safeParse({
      id: "box_3",
      roomId: "rm_garage",
      serialNumber: 3,
      label: "x".repeat(81),
      createdAt: NOW,
      updatedAt: NOW,
    });
    assert.equal(longLabel.success, false);

    const lock = SerialLockSchema.parse({ serialNumber: 3, boxId: "box_3" });
    assert.equal(lock.serialNumber, 3);
  });

  it("enforces strict MVP Item fields (name only; no quantity, notes, or photoPath)", () => {
    const valid = ItemSchema.safeParse({
      id: "itm_1",
      boxId: "box_3",
      name: "Coleman camping stove",
      createdAt: NOW,
      updatedAt: NOW,
    });
    assert.equal(valid.success, true);

    for (const extraField of [
      { quantity: 2 },
      { notes: "keep dry" },
      { photoPath: "/tmp/stove.jpg" },
    ]) {
      const rejected = ItemSchema.safeParse({
        id: "itm_1",
        boxId: "box_3",
        name: "Coleman camping stove",
        createdAt: NOW,
        updatedAt: NOW,
        ...extraField,
      });
      assert.equal(rejected.success, false);
    }

    assert.equal(
      ItemSchema.safeParse({
        id: "itm_1",
        boxId: "box_3",
        name: "   ",
        createdAt: NOW,
        updatedAt: NOW,
      }).success,
      false,
    );

    assert.equal(
      ItemSchema.safeParse({
        id: "itm_1",
        boxId: "box_3",
        name: "a".repeat(201),
        createdAt: NOW,
        updatedAt: NOW,
      }).success,
      false,
    );
  });

  it("validates D2 AgentToken formats", () => {
    const rawToken = `bxw_live_${"a".repeat(43)}`;
    assert.equal(RawAgentTokenSchema.safeParse(rawToken).success, true);
    assert.equal(RawAgentTokenSchema.safeParse("bxw_live_short").success, false);

    const hash = "0123456789abcdef".repeat(4);
    assert.equal(TokenHashSchema.safeParse(hash).success, true);
    assert.equal(TokenHashSchema.safeParse("not-a-sha256").success, false);

    const tokenRecord = AgentTokenSchema.safeParse({
      tokenHash: hash,
      tokenId: "tok_1",
      uid: "uid_1",
      spaceId: "uid_1",
      name: "JARVIS",
      tokenPrefix: "bxw_live_aaaa",
      scopes: ["inventory:read", "inventory:write"],
      createdAt: NOW,
      lastUsedAt: null,
      revokedAt: null,
    });
    assert.equal(tokenRecord.success, true);
  });
});

describe("D6/D7 API DTO and error envelope schemas", () => {
  it("requires roomId or roomName on CreateBoxRequest", () => {
    assert.equal(CreateBoxRequestSchema.safeParse({}).success, false);
    assert.equal(CreateBoxRequestSchema.safeParse({ roomName: "Garage" }).success, true);
    assert.equal(
      CreateBoxRequestSchema.safeParse({ roomId: "rm_garage", serialNumber: 6, label: "Camp gear" }).success,
      true,
    );
  });

  it("accepts single or batch item creation payloads", () => {
    assert.equal(AddItemsRequestSchema.safeParse({ name: "Extension cord" }).success, true);
    assert.equal(
      AddItemsRequestSchema.safeParse({ names: ["Coleman camping stove", "Extension cord"] }).success,
      true,
    );
    assert.equal(AddItemsRequestSchema.safeParse({ names: [] }).success, false);
  });

  it("validates D7 ErrorEnvelope for 409 AMBIGUOUS_ITEM_MATCH", () => {
    const parsed = ErrorEnvelopeSchema.safeParse({
      error: {
        code: "AMBIGUOUS_ITEM_MATCH",
        message: "2 items in Box #3 match 'hdmi cable'. Retry with exact itemId.",
        details: {
          serialNumber: 3,
          candidates: [
            { itemId: "itm_01J9A", name: "HDMI cable 6ft", score: 0.91 },
            { itemId: "itm_01J9B", name: "HDMI cable 10ft", score: 0.91 },
          ],
        },
      },
    });
    assert.equal(parsed.success, true);
  });
});
