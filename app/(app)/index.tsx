import { useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { formatBoxSerial, type Room } from "../../shared/types";
import { Badge, Button, StatusBanner, WorkshopInput } from "../../src/components";
import { useAuth } from "../../src/hooks/useAuth";
import { useBoxwiseApi } from "../../src/hooks/useBoxwiseApi";
import { useSpaceInventoryContext } from "../../src/hooks/useSpaceInventory";
import { buildInventoryIndexes, formatApiError } from "../../src/lib/inventoryUtils";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../../src/theme/ThemeContext";

export default function RoomsListScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { space, user } = useAuth();
  const api = useBoxwiseApi();
  const { rooms, boxes, items, loading, error: inventoryError } = useSpaceInventoryContext();

  const indexes = useMemo(
    () => buildInventoryIndexes(rooms, boxes, items),
    [rooms, boxes, items],
  );

  // Create room state
  const [newRoomName, setNewRoomName] = useState("");
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Rename room state
  const [renamingRoomId, setRenamingRoomId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [savingRename, setSavingRename] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);

  // Delete / empty-guard state
  const [confirmDeleteRoomId, setConfirmDeleteRoomId] = useState<string | null>(null);
  const [deletingRoomId, setDeletingRoomId] = useState<string | null>(null);
  const [deleteGuardByRoom, setDeleteGuardByRoom] = useState<Record<string, string>>({});

  const totalBoxes = boxes.length;

  const handleCreateRoom = async () => {
    const trimmed = newRoomName.trim();
    if (!trimmed) {
      setCreateError("Enter a room name (for example, Garage or Basement).");
      return;
    }
    if (trimmed.length > 80) {
      setCreateError("Room name must be 80 characters or fewer.");
      return;
    }

    setCreatingRoom(true);
    setCreateError(null);
    try {
      await api.createRoom({ name: trimmed });
      setNewRoomName("");
    } catch (err) {
      setCreateError(formatApiError(err, "Failed to create room."));
    } finally {
      setCreatingRoom(false);
    }
  };

  const startRename = (room: Room) => {
    setRenamingRoomId(room.id);
    setRenameValue(room.name);
    setRenameError(null);
    setConfirmDeleteRoomId(null);
  };

  const cancelRename = () => {
    setRenamingRoomId(null);
    setRenameValue("");
    setRenameError(null);
  };

  const handleSaveRename = async (room: Room) => {
    const trimmed = renameValue.trim();
    if (!trimmed) {
      setRenameError("Enter a room name.");
      return;
    }
    if (trimmed.length > 80) {
      setRenameError("Room name must be 80 characters or fewer.");
      return;
    }
    if (trimmed === room.name) {
      cancelRename();
      return;
    }

    setSavingRename(true);
    setRenameError(null);
    try {
      await api.updateRoom(room.id, { name: trimmed });
      cancelRename();
    } catch (err) {
      setRenameError(formatApiError(err, "Failed to rename room."));
    } finally {
      setSavingRename(false);
    }
  };

  const handlePressDelete = (room: Room, boxCount: number) => {
    setRenamingRoomId(null);
    if (boxCount > 0) {
      setConfirmDeleteRoomId(null);
      setDeleteGuardByRoom((prev) => ({
        ...prev,
        [room.id]: `Cannot delete '${room.name}' while it holds ${boxCount} ${boxCount === 1 ? "box" : "boxes"}. Move or delete its boxes first.`,
      }));
      return;
    }

    setDeleteGuardByRoom((prev) => {
      if (!(room.id in prev)) return prev;
      const next = { ...prev };
      delete next[room.id];
      return next;
    });
    setConfirmDeleteRoomId((prev) => (prev === room.id ? null : room.id));
  };

  const handleConfirmDelete = async (room: Room) => {
    setDeletingRoomId(room.id);
    try {
      await api.deleteRoom(room.id);
      setConfirmDeleteRoomId(null);
      setDeleteGuardByRoom((prev) => {
        if (!(room.id in prev)) return prev;
        const next = { ...prev };
        delete next[room.id];
        return next;
      });
    } catch (err) {
      setConfirmDeleteRoomId(null);
      setDeleteGuardByRoom((prev) => ({
        ...prev,
        [room.id]: formatApiError(err, "Failed to delete room."),
      }));
    } finally {
      setDeletingRoomId(null);
    }
  };

  return (
    <View style={styles.container} testID="screen-rooms">
      <View style={styles.headingRow}>
        <View style={styles.headingText}>
          <Text style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}>Rooms</Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Space: {space?.name ?? "Home"} · Signed in as {user?.email ?? "owner"}
          </Text>
        </View>
        <View style={styles.summaryBadges}>
          <Badge label={`${rooms.length} ${rooms.length === 1 ? "room" : "rooms"}`} variant="neutral" />
          <Badge label={`${boxes.length} ${boxes.length === 1 ? "box" : "boxes"}`} variant="neutral" />
          <Badge label={`${items.length} ${items.length === 1 ? "item" : "items"}`} variant="accent" />
        </View>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.createRow}>
          <View style={styles.createInputWrap}>
            <WorkshopInput
              label="Add a room"
              placeholder="e.g. Garage, Basement, Hall Closet"
              value={newRoomName}
              onChangeText={(text) => {
                setNewRoomName(text);
                if (createError) setCreateError(null);
              }}
              error={createError}
              errorTestID="add-room-error"
              onSubmitEditing={() => void handleCreateRoom()}
              returnKeyType="done"
              testID="add-room-input"
            />
          </View>
          <View style={styles.createBtnWrap}>
            <Button
              label="Add Room"
              variant="primary"
              loading={creatingRoom}
              onPress={() => void handleCreateRoom()}
              testID="add-room-btn"
            />
          </View>
        </View>
      </View>

      {inventoryError ? (
        <StatusBanner
          variant="error"
          message={`Live inventory listener error: ${inventoryError}`}
          testID="rooms-listener-error"
        />
      ) : null}

      {loading && rooms.length === 0 ? (
        <View
          testID="rooms-loading"
          style={[
            styles.card,
            styles.centered,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <ActivityIndicator size="small" color={palette.primary} />
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
            Loading rooms…
          </Text>
        </View>
      ) : rooms.length === 0 ? (
        <View
          testID="rooms-empty"
          style={[
            styles.emptyCard,
            { backgroundColor: palette.inset, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
            No rooms yet
          </Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Add your first room above (like Garage, Basement, or Closet) to start organizing numbered storage boxes.
          </Text>
        </View>
      ) : (
        <View style={styles.roomList}>
          {indexes.roomSummaries.map(({ room, boxes: roomBoxes, boxCount, itemCount }) => {
            const isRenaming = renamingRoomId === room.id;
            const isConfirmingDelete = confirmDeleteRoomId === room.id;
            const isDeleting = deletingRoomId === room.id;
            const guardMessage = deleteGuardByRoom[room.id];
            const ratio = totalBoxes > 0 ? boxCount / totalBoxes : 0;

            return (
              <View
                key={room.id}
                testID={`room-card-${room.id}`}
                style={[
                  styles.roomCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={styles.roomTopRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${room.name}, ${boxCount} boxes, ${itemCount} items`}
                    onPress={() => router.push(`/rooms/${room.id}`)}
                    testID={`open-room-${room.id}`}
                    style={styles.roomHeaderPressable}
                  >
                    <Text
                      style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}
                      numberOfLines={1}
                    >
                      {room.name}
                    </Text>
                    <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
                      {boxCount} {boxCount === 1 ? "box" : "boxes"} · {itemCount}{" "}
                      {itemCount === 1 ? "item" : "items"}
                    </Text>
                  </Pressable>

                  <View style={styles.roomActions}>
                    <Button
                      label="Open"
                      variant="secondary"
                      size="sm"
                      onPress={() => router.push(`/rooms/${room.id}`)}
                      testID={`room-open-btn-${room.id}`}
                    />
                    <Button
                      label="Rename"
                      variant="ghost"
                      size="sm"
                      onPress={() => startRename(room)}
                      testID={`room-rename-btn-${room.id}`}
                    />
                    <Button
                      label="Delete"
                      variant="danger"
                      size="sm"
                      loading={isDeleting}
                      onPress={() => handlePressDelete(room, boxCount)}
                      testID={`room-delete-btn-${room.id}`}
                    />
                  </View>
                </View>

                <View style={[styles.allocTrack, { backgroundColor: palette.inset }]}>
                  <View
                    style={[
                      styles.allocFill,
                      {
                        width: `${Math.max(0, Math.min(1, ratio)) * 100}%`,
                        backgroundColor: palette.accent,
                      },
                    ]}
                  />
                </View>

                {roomBoxes.length > 0 ? (
                  <View style={styles.boxChipsRow}>
                    {roomBoxes.map((box) => (
                      <Pressable
                        key={box.id}
                        accessibilityRole="button"
                        accessibilityLabel={`Open Box ${formatBoxSerial(box.serialNumber)}`}
                        onPress={() => router.push(`/boxes/${box.serialNumber}`)}
                      >
                        <Badge
                          label={
                            box.label
                              ? `${formatBoxSerial(box.serialNumber)} · ${box.label}`
                              : formatBoxSerial(box.serialNumber)
                          }
                          variant="serial"
                        />
                      </Pressable>
                    ))}
                  </View>
                ) : (
                  <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textMuted }]}>
                    No boxes yet — open this room to add one.
                  </Text>
                )}

                {isRenaming ? (
                  <View
                    style={[
                      styles.inlinePanel,
                      { backgroundColor: palette.inset, borderColor: palette.border },
                    ]}
                  >
                    <View style={styles.inlineInputWrap}>
                      <WorkshopInput
                        label="Rename room"
                        value={renameValue}
                        onChangeText={(text) => {
                          setRenameValue(text);
                          if (renameError) setRenameError(null);
                        }}
                        error={renameError}
                        errorTestID={`room-rename-error-${room.id}`}
                        onSubmitEditing={() => void handleSaveRename(room)}
                        returnKeyType="done"
                        testID={`room-rename-input-${room.id}`}
                      />
                    </View>
                    <View style={styles.inlineBtnGroup}>
                      <Button
                        label="Save"
                        variant="primary"
                        size="sm"
                        loading={savingRename}
                        onPress={() => void handleSaveRename(room)}
                        testID={`room-rename-save-${room.id}`}
                      />
                      <Button
                        label="Cancel"
                        variant="ghost"
                        size="sm"
                        disabled={savingRename}
                        onPress={cancelRename}
                        testID={`room-rename-cancel-${room.id}`}
                      />
                    </View>
                  </View>
                ) : null}

                {guardMessage ? (
                  <StatusBanner
                    variant="warning"
                    message={guardMessage}
                    onDismiss={() =>
                      setDeleteGuardByRoom((prev) => {
                        const next = { ...prev };
                        delete next[room.id];
                        return next;
                      })
                    }
                    testID={`room-delete-guard-${room.id}`}
                  />
                ) : null}

                {isConfirmingDelete ? (
                  <View
                    style={[
                      styles.inlinePanel,
                      { backgroundColor: palette.inset, borderColor: palette.danger },
                    ]}
                  >
                    <Text
                      style={[
                        TYPOGRAPHY.bodySecondary,
                        styles.confirmText,
                        { color: palette.textPrimary },
                      ]}
                    >
                      Delete empty room &ldquo;{room.name}&rdquo;?
                    </Text>
                    <View style={styles.inlineBtnGroup}>
                      <Button
                        label="Confirm delete"
                        variant="danger"
                        size="sm"
                        loading={isDeleting}
                        onPress={() => void handleConfirmDelete(room)}
                        testID={`room-delete-confirm-${room.id}`}
                      />
                      <Button
                        label="Cancel"
                        variant="ghost"
                        size="sm"
                        disabled={isDeleting}
                        onPress={() => setConfirmDeleteRoomId(null)}
                        testID={`room-delete-cancel-${room.id}`}
                      />
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: SPACING.lg,
  },
  headingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: SPACING.md,
  },
  headingText: {
    gap: SPACING.xs,
  },
  summaryBadges: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs + 2,
  },
  card: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  emptyCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    borderStyle: "dashed",
    padding: SPACING.xl,
    gap: SPACING.sm,
  },
  centered: {
    alignItems: "center",
    paddingVertical: SPACING.xl,
  },
  createRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: SPACING.sm,
    flexWrap: "wrap",
  },
  createInputWrap: {
    flex: 1,
    minWidth: 220,
  },
  createBtnWrap: {
    paddingBottom: 1,
  },
  roomList: {
    gap: SPACING.md,
  },
  roomCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  roomTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: SPACING.md,
  },
  roomHeaderPressable: {
    flex: 1,
    minWidth: 200,
    gap: 3,
  },
  roomActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs + 2,
  },
  allocTrack: {
    height: 6,
    borderRadius: RADII.pill,
    overflow: "hidden",
  },
  allocFill: {
    height: "100%",
    borderRadius: RADII.pill,
  },
  boxChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs + 2,
  },
  inlinePanel: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    padding: SPACING.md,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  inlineInputWrap: {
    flex: 1,
    minWidth: 200,
  },
  inlineBtnGroup: {
    flexDirection: "row",
    gap: SPACING.xs + 2,
    paddingBottom: 1,
  },
  confirmText: {
    flex: 1,
    minWidth: 180,
    alignSelf: "center",
  },
});
