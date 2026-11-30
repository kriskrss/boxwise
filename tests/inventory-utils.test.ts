import assert from "node:assert/strict";
import test from "node:test";
import type { Box, Item, Room } from "../shared/types";
import {
  buildInventoryIndexes,
  computeP90BoxItemCount,
  formatApiError,
  parsePositiveSerialInput,
  parseRequiredSerialInput,
  parseRouteSerialParam,
} from "../src/lib/inventoryUtils";

const NOW = "2026-11-29T00:00:00.000Z";

function makeRoom(id: string, name: string, sortOrder: number): Room {
  return {
    id,
    name,
    normalizedName: name.trim().toLowerCase(),
    sortOrder,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function makeBox(id: string, roomId: string, serialNumber: number, label: string | null = null): Box {
  return {
    id,
    roomId,
    serialNumber,
    label,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

function makeItem(id: string, boxId: string, name: string): Item {
  return {
    id,
    boxId,
    name,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

test("inventoryUtils", async (t) => {
  await t.test("buildInventoryIndexes groups rooms/boxes/items, sorts boxes by serialNumber, and computes p90", () => {
    const rooms = [
      makeRoom("rm_b", "Basement", 2),
      makeRoom("rm_g", "Garage", 1),
    ];
    const boxes = [
      makeBox("box_5", "rm_b", 5, "Camping"),
      makeBox("box_1", "rm_g", 1, "Tools"),
      makeBox("box_3", "rm_g", 3, null),
    ];
    const items = [
      makeItem("itm_1", "box_3", "Stove"),
      makeItem("itm_2", "box_3", "Lantern"),
      makeItem("itm_3", "box_5", "Tent"),
    ];

    const idx = buildInventoryIndexes(rooms, boxes, items);

    assert.equal(idx.roomById.get("rm_g")?.name, "Garage");
    assert.equal(idx.boxBySerial.get(3)?.id, "box_3");
    assert.deepEqual(
      idx.boxesByRoomId.get("rm_g")?.map((b) => b.serialNumber),
      [1, 3],
    );
    assert.equal(idx.itemCountByBoxId.get("box_1") ?? 0, 0);
    assert.equal(idx.itemCountByBoxId.get("box_3"), 2);
    assert.equal(idx.itemCountByBoxId.get("box_5"), 1);
    assert.deepEqual(
      idx.roomSummaries.map((s) => ({
        name: s.room.name,
        boxCount: s.boxCount,
        itemCount: s.itemCount,
      })),
      [
        { name: "Garage", boxCount: 2, itemCount: 2 },
        { name: "Basement", boxCount: 1, itemCount: 1 },
      ],
    );
    assert.equal(idx.p90BoxItemCount, 1);
  });

  await t.test("computeP90BoxItemCount handles empty and large distributions", () => {
    assert.equal(computeP90BoxItemCount([], new Map()), 0);

    const boxes = Array.from({ length: 10 }, (_, i) => makeBox(`b_${i + 1}`, "rm_1", i + 1));
    const counts = new Map<string, number>(boxes.map((b, i) => [b.id, (i + 1) * 2]));
    // sorted counts: [2,4,6,8,10,12,14,16,18,20], floor(0.9 * 9) = 8 -> 18
    assert.equal(computeP90BoxItemCount(boxes, counts), 18);
  });

  await t.test("parsePositiveSerialInput accepts empty (auto) and valid 1..99999 integers", () => {
    assert.deepEqual(parsePositiveSerialInput(""), { valid: true, serial: undefined });
    assert.deepEqual(parsePositiveSerialInput("   "), { valid: true, serial: undefined });
    assert.deepEqual(parsePositiveSerialInput("3"), { valid: true, serial: 3 });
    assert.deepEqual(parsePositiveSerialInput(" 99999 "), { valid: true, serial: 99999 });

    for (const invalid of ["0", "-2", "1.5", "abc", "03", "100000"]) {
      const res = parsePositiveSerialInput(invalid);
      assert.equal(res.valid, false, `Expected '${invalid}' to be rejected`);
    }
  });

  await t.test("parseRequiredSerialInput rejects empty strings", () => {
    const empty = parseRequiredSerialInput("  ");
    assert.equal(empty.valid, false);
    assert.deepEqual(parseRequiredSerialInput("13"), { valid: true, serial: 13 });
  });

  await t.test("parseRouteSerialParam handles Expo Router string/array/invalid params safely", () => {
    assert.equal(parseRouteSerialParam("3"), 3);
    assert.equal(parseRouteSerialParam(["15", "99"]), 15);
    assert.equal(parseRouteSerialParam(undefined), null);
    assert.equal(parseRouteSerialParam("0"), null);
    assert.equal(parseRouteSerialParam("not-a-number"), null);
    assert.equal(parseRouteSerialParam("100000"), null);
  });

  await t.test("formatApiError maps BOX_NOT_EMPTY and ROOM_NOT_EMPTY to plain user copy", () => {
    const boxErr = {
      name: "BoxwiseApiError",
      code: "BOX_NOT_EMPTY",
      message: "Box #3 still contains 2 item(s). Pass ?force=true to delete it.",
    };
    const roomErr = {
      name: "BoxwiseApiError",
      code: "ROOM_NOT_EMPTY",
      message: "Room 'Garage' still contains boxes.",
    };
    const conflictErr = {
      name: "BoxwiseApiError",
      code: "SERIAL_CONFLICT",
      message: "Box #3 already exists.",
    };

    const boxMsg = formatApiError(boxErr, "fallback");
    assert.equal(boxMsg.includes("?force=true"), false);
    assert.match(boxMsg, /Move or remove all items/i);

    assert.match(formatApiError(roomErr, "fallback"), /Move or delete its boxes/i);
    assert.equal(formatApiError(conflictErr, "fallback"), "Box #3 already exists.");
    assert.equal(formatApiError(new Error("Boom"), "fallback"), "Boom");
    assert.equal(formatApiError(null, "fallback"), "fallback");
  });
});
