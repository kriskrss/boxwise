import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { API_FUNCTION_OPTIONS } from "../functions/src/config";
import type { Box, Item, Room } from "../shared/types";
import {
  FirebaseConfigError,
  REQUIRED_FIREBASE_ENV_KEYS,
  resolveFirebaseClientConfig,
} from "../src/lib/firebaseConfig";
import { buildInventoryIndexes, searchSpaceInventory } from "../src/lib/inventoryUtils";

const NOW = "2026-11-29T00:00:00.000Z";

function makeRoom(id: string, name: string, sortOrder = 0): Room {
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

test("Phase 5 searchSpaceInventory", async (t) => {
  const rooms = [makeRoom("rm_g", "Garage", 1), makeRoom("rm_b", "Basement", 2)];
  const boxes = [
    makeBox("box_3", "rm_g", 3, "Outdoor gear"),
    makeBox("box_5", "rm_b", 5, "Holiday"),
  ];
  const items = [
    makeItem("itm_1", "box_3", "Coleman camping stove"),
    makeItem("itm_2", "box_3", "Extension cord"),
    makeItem("itm_3", "box_5", "Diwali string lights"),
    makeItem("itm_4", "box_5", "USB-C charger"),
  ];
  const indexes = buildInventoryIndexes(rooms, boxes, items);

  await t.test("returns empty array for blank query", () => {
    assert.deepEqual(searchSpaceInventory(indexes, items, ""), []);
    assert.deepEqual(searchSpaceInventory(indexes, items, "   "), []);
  });

  await t.test("handles partial words, typos, transpositions, and reversed word order", () => {
    const stoveHits = searchSpaceInventory(indexes, items, "stove campng");
    assert.equal(stoveHits.length, 1);
    assert.equal(stoveHits[0].item.name, "Coleman camping stove");
    assert.equal(stoveHits[0].box.serialNumber, 3);
    assert.equal(stoveHits[0].room.name, "Garage");

    const diwaliHits = searchSpaceInventory(indexes, items, "lights diwli");
    assert.equal(diwaliHits.length, 1);
    assert.equal(diwaliHits[0].item.name, "Diwali string lights");
    assert.equal(diwaliHits[0].box.serialNumber, 5);
    assert.equal(diwaliHits[0].room.name, "Basement");

    const partialHits = searchSpaceInventory(indexes, items, "charg");
    assert.equal(partialHits.length, 1);
    assert.equal(partialHits[0].item.name, "USB-C charger");
  });

  await t.test("respects limit and returns empty array when nothing matches", () => {
    assert.deepEqual(searchSpaceInventory(indexes, items, "zzzznomatch"), []);
    const limited = searchSpaceInventory(indexes, items, "c", 1);
    assert.ok(limited.length <= 1);
  });
});

test("Phase 5 Firebase client env configuration", async (t) => {
  await t.test("throws FirebaseConfigError naming all 4 required keys when unset", () => {
    assert.throws(
      () => resolveFirebaseClientConfig({}),
      (err: unknown) => {
        assert.ok(err instanceof FirebaseConfigError);
        assert.deepEqual(err.missingKeys, [...REQUIRED_FIREBASE_ENV_KEYS]);
        assert.match(err.message, /EXPO_PUBLIC_FIREBASE_API_KEY/);
        assert.match(err.message, /EXPO_PUBLIC_USE_EMULATORS=true/);
        return true;
      },
    );
  });

  await t.test("throws FirebaseConfigError naming only the missing keys for partial env", () => {
    assert.throws(
      () =>
        resolveFirebaseClientConfig({
          EXPO_PUBLIC_FIREBASE_API_KEY: "AIzaSyExampleKey123",
          EXPO_PUBLIC_FIREBASE_PROJECT_ID: "boxwise-home",
        }),
      (err: unknown) => {
        assert.ok(err instanceof FirebaseConfigError);
        assert.deepEqual(err.missingKeys, [
          "EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN",
          "EXPO_PUBLIC_FIREBASE_APP_ID",
        ]);
        return true;
      },
    );
  });

  await t.test("rejects placeholder template values", () => {
    assert.throws(
      () =>
        resolveFirebaseClientConfig({
          EXPO_PUBLIC_FIREBASE_API_KEY: "<your-api-key>",
          EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: "your-project.firebaseapp.com",
          EXPO_PUBLIC_FIREBASE_PROJECT_ID: "boxwise-home",
          EXPO_PUBLIC_FIREBASE_APP_ID: "REPLACE_ME",
        }),
      (err: unknown) => {
        assert.ok(err instanceof FirebaseConfigError);
        assert.deepEqual(err.missingKeys, [
          "EXPO_PUBLIC_FIREBASE_API_KEY",
          "EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN",
          "EXPO_PUBLIC_FIREBASE_APP_ID",
        ]);
        return true;
      },
    );
  });

  await t.test("returns production config when required keys are provided", () => {
    const resolved = resolveFirebaseClientConfig({
      EXPO_PUBLIC_FIREBASE_API_KEY: "AIzaSyRealKey123",
      EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: "boxwise-home.firebaseapp.com",
      EXPO_PUBLIC_FIREBASE_PROJECT_ID: "boxwise-home",
      EXPO_PUBLIC_FIREBASE_APP_ID: "1:123456:web:abcdef",
      EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET: "boxwise-home.firebasestorage.app",
    });

    assert.equal(resolved.isEmulatorMode, false);
    assert.deepEqual(resolved.firebaseConfig, {
      apiKey: "AIzaSyRealKey123",
      authDomain: "boxwise-home.firebaseapp.com",
      projectId: "boxwise-home",
      appId: "1:123456:web:abcdef",
      storageBucket: "boxwise-home.firebasestorage.app",
    });
  });

  await t.test("uses demo defaults and overrides when EXPO_PUBLIC_USE_EMULATORS=true", () => {
    const resolved = resolveFirebaseClientConfig({
      EXPO_PUBLIC_USE_EMULATORS: "true",
      EXPO_PUBLIC_AUTH_EMULATOR_URL: "http://127.0.0.1:9099",
      EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST: "127.0.0.1",
      EXPO_PUBLIC_FIRESTORE_EMULATOR_PORT: "8080",
    });

    assert.equal(resolved.isEmulatorMode, true);
    assert.equal(resolved.firebaseConfig.projectId, "demo-boxwise");
    assert.equal(resolved.emulatorAuthUrl, "http://127.0.0.1:9099");
    assert.equal(resolved.emulatorFirestoreHost, "127.0.0.1");
    assert.equal(resolved.emulatorFirestorePort, 8080);
  });
});

test("Phase 5 D16 function limits and firebase.json wiring", () => {
  assert.deepEqual(API_FUNCTION_OPTIONS, {
    region: "us-central1",
    minInstances: 0,
    maxInstances: 5,
    memory: "256MiB",
    timeoutSeconds: 15,
  });

  const firebaseJsonPath = path.resolve(process.cwd(), "firebase.json");
  const firebaseJson = JSON.parse(fs.readFileSync(firebaseJsonPath, "utf8")) as {
    hosting: {
      public: string;
      rewrites: Array<{ source: string; destination?: string; function?: { functionId: string; region: string } }>;
    };
    firestore: { rules: string };
    functions: Array<{ source: string; predeploy?: string[] }>;
  };

  assert.equal(firebaseJson.hosting.public, "dist");
  assert.equal(firebaseJson.firestore.rules, "firestore.rules");
  assert.deepEqual(firebaseJson.hosting.rewrites, [
    { source: "/api/**", function: { functionId: "api", region: "us-central1" } },
    { source: "**", destination: "/index.html" },
  ]);
  assert.equal(firebaseJson.functions[0].source, "functions");
});
