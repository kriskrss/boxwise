import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { collection, onSnapshot, type Timestamp } from "firebase/firestore";
import type { Box, Item, Room } from "../../shared/types";
import { db, firebaseConfigError } from "../lib/firebase";

export interface SpaceInventoryState {
  rooms: Room[];
  boxes: Box[];
  items: Item[];
  loading: boolean;
  error: string | null;
}

function toIsoString(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (value && typeof (value as Timestamp).toDate === "function") {
    return (value as Timestamp).toDate().toISOString();
  }
  return new Date(0).toISOString();
}

export function useSpaceInventory(spaceId: string | null): SpaceInventoryState {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loadedFlags, setLoadedFlags] = useState({ rooms: false, boxes: false, items: false });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!db) {
      setRooms([]);
      setBoxes([]);
      setItems([]);
      setLoadedFlags({ rooms: false, boxes: false, items: false });
      setError(firebaseConfigError ?? "Firebase Firestore is not configured.");
      return;
    }

    if (!spaceId) {
      setRooms([]);
      setBoxes([]);
      setItems([]);
      setLoadedFlags({ rooms: false, boxes: false, items: false });
      setError(null);
      return;
    }

    setLoadedFlags({ rooms: false, boxes: false, items: false });
    setError(null);

    const unsubRooms = onSnapshot(
      collection(db, "spaces", spaceId, "rooms"),
      (snap) => {
        const next: Room[] = snap.docs
          .map((doc) => {
            const d = doc.data();
            return {
              id: (d.id as string) ?? doc.id,
              name: d.name as string,
              normalizedName: d.normalizedName as string,
              sortOrder: (d.sortOrder as number) ?? 0,
              createdAt: toIsoString(d.createdAt),
              updatedAt: toIsoString(d.updatedAt),
            };
          })
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
        setRooms(next);
        setLoadedFlags((prev) => ({ ...prev, rooms: true }));
      },
      (err) => {
        setError(err.message);
        setLoadedFlags((prev) => ({ ...prev, rooms: true }));
      },
    );

    const unsubBoxes = onSnapshot(
      collection(db, "spaces", spaceId, "boxes"),
      (snap) => {
        const next: Box[] = snap.docs
          .map((doc) => {
            const d = doc.data();
            return {
              id: (d.id as string) ?? doc.id,
              roomId: d.roomId as string,
              serialNumber: d.serialNumber as number,
              label: (d.label as string | null) ?? null,
              createdAt: toIsoString(d.createdAt),
              updatedAt: toIsoString(d.updatedAt),
            };
          })
          .sort((a, b) => a.serialNumber - b.serialNumber);
        setBoxes(next);
        setLoadedFlags((prev) => ({ ...prev, boxes: true }));
      },
      (err) => {
        setError(err.message);
        setLoadedFlags((prev) => ({ ...prev, boxes: true }));
      },
    );

    const unsubItems = onSnapshot(
      collection(db, "spaces", spaceId, "items"),
      (snap) => {
        const next: Item[] = snap.docs
          .map((doc) => {
            const d = doc.data();
            return {
              id: (d.id as string) ?? doc.id,
              boxId: d.boxId as string,
              name: d.name as string,
              createdAt: toIsoString(d.createdAt),
              updatedAt: toIsoString(d.updatedAt),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name));
        setItems(next);
        setLoadedFlags((prev) => ({ ...prev, items: true }));
      },
      (err) => {
        setError(err.message);
        setLoadedFlags((prev) => ({ ...prev, items: true }));
      },
    );

    return () => {
      unsubRooms();
      unsubBoxes();
      unsubItems();
    };
  }, [spaceId]);

  const loading = Boolean(spaceId) && !(loadedFlags.rooms && loadedFlags.boxes && loadedFlags.items);

  return useMemo(
    () => ({ rooms, boxes, items, loading, error }),
    [rooms, boxes, items, loading, error],
  );
}

const SpaceInventoryContext = createContext<SpaceInventoryState>({
  rooms: [],
  boxes: [],
  items: [],
  loading: false,
  error: null,
});

export function SpaceInventoryProvider({
  spaceId,
  children,
}: {
  spaceId: string | null;
  children: React.ReactNode;
}) {
  const inventory = useSpaceInventory(spaceId);
  return (
    <SpaceInventoryContext.Provider value={inventory}>
      {children}
    </SpaceInventoryContext.Provider>
  );
}

export function useSpaceInventoryContext(): SpaceInventoryState {
  return useContext(SpaceInventoryContext);
}
