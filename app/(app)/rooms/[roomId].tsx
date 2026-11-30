import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { formatBoxSerial, type Box } from "../../../shared/types";
import {
  Badge,
  BoxDensityTile,
  Button,
  DensityLegend,
  StatusBanner,
  WorkshopInput,
} from "../../../src/components";
import { useBoxwiseApi } from "../../../src/hooks/useBoxwiseApi";
import { useSpaceInventoryContext } from "../../../src/hooks/useSpaceInventory";
import {
  buildInventoryIndexes,
  formatApiError,
  parsePositiveSerialInput,
} from "../../../src/lib/inventoryUtils";
import { FONT_FAMILIES, RADII, SPACING, TYPOGRAPHY, useTheme } from "../../../src/theme/ThemeContext";

export default function RoomDetailScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const api = useBoxwiseApi();
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const resolvedRoomId = Array.isArray(roomId) ? roomId[0] : roomId;

  const { rooms, boxes, items, loading, error: inventoryError } = useSpaceInventoryContext();

  const indexes = useMemo(
    () => buildInventoryIndexes(rooms, boxes, items),
    [rooms, boxes, items],
  );

  const room = resolvedRoomId ? indexes.roomById.get(resolvedRoomId) : undefined;
  const roomBoxes = room ? (indexes.boxesByRoomId.get(room.id) ?? []) : [];
  const roomItemCount = useMemo(
    () => roomBoxes.reduce((sum, b) => sum + (indexes.itemCountByBoxId.get(b.id) ?? 0), 0),
    [roomBoxes, indexes.itemCountByBoxId],
  );

  // Add Box state
  const [labelInput, setLabelInput] = useState("");
  const [serialInput, setSerialInput] = useState("");
  const [labelError, setLabelError] = useState<string | null>(null);
  const [serialError, setSerialError] = useState<string | null>(null);
  const [addBoxBannerError, setAddBoxBannerError] = useState<string | null>(null);
  const [creatingBox, setCreatingBox] = useState(false);
  const [addedBoxSerial, setAddedBoxSerial] = useState<number | null>(null);

  // Delete box / empty-guard state
  const [confirmDeleteBoxId, setConfirmDeleteBoxId] = useState<string | null>(null);
  const [deletingBoxId, setDeletingBoxId] = useState<string | null>(null);
  const [deleteGuardByBox, setDeleteGuardByBox] = useState<Record<string, string>>({});

  const handleAddBox = async () => {
    if (!room) return;

    const trimmedLabel = labelInput.trim();
    if (trimmedLabel.length > 80) {
      setLabelError("Box label must be 80 characters or fewer.");
      return;
    }

    const parsedSerial = parsePositiveSerialInput(serialInput);
    if (!parsedSerial.valid) {
      setSerialError(parsedSerial.error);
      return;
    }

    setLabelError(null);
    setSerialError(null);
    setAddBoxBannerError(null);
    setCreatingBox(true);
    try {
      const res = await api.createBox({
        roomId: room.id,
        ...(trimmedLabel ? { label: trimmedLabel } : {}),
        ...(parsedSerial.serial !== undefined ? { serialNumber: parsedSerial.serial } : {}),
      });
      setLabelInput("");
      setSerialInput("");
      setAddedBoxSerial(res.box.serialNumber);
    } catch (err) {
      const message = formatApiError(err, "Failed to add box.");
      if (err && typeof err === "object" && (err as { code?: string }).code === "SERIAL_CONFLICT") {
        setSerialError(message);
      } else {
        setAddBoxBannerError(message);
      }
    } finally {
      setCreatingBox(false);
    }
  };

  const handlePressDeleteBox = (box: Box, itemCount: number) => {
    if (itemCount > 0) {
      setConfirmDeleteBoxId(null);
      setDeleteGuardByBox((prev) => ({
        ...prev,
        [box.id]: `Cannot delete Box ${formatBoxSerial(box.serialNumber)} while it holds ${itemCount} ${itemCount === 1 ? "item" : "items"}. Move or remove all items first.`,
      }));
      return;
    }

    setDeleteGuardByBox((prev) => {
      if (!(box.id in prev)) return prev;
      const next = { ...prev };
      delete next[box.id];
      return next;
    });
    setConfirmDeleteBoxId((prev) => (prev === box.id ? null : box.id));
  };

  const handleConfirmDeleteBox = async (box: Box) => {
    setDeletingBoxId(box.id);
    try {
      await api.deleteBox(box.id);
      setConfirmDeleteBoxId(null);
      setDeleteGuardByBox((prev) => {
        if (!(box.id in prev)) return prev;
        const next = { ...prev };
        delete next[box.id];
        return next;
      });
      if (addedBoxSerial === box.serialNumber) {
        setAddedBoxSerial(null);
      }
    } catch (err) {
      setConfirmDeleteBoxId(null);
      setDeleteGuardByBox((prev) => ({
        ...prev,
        [box.id]: formatApiError(err, "Failed to delete box."),
      }));
    } finally {
      setDeletingBoxId(null);
    }
  };

  if (loading && !room) {
    return (
      <View style={styles.container} testID="screen-room-detail">
        <View
          style={[
            styles.card,
            styles.centered,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <ActivityIndicator size="small" color={palette.primary} />
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
            Loading room…
          </Text>
        </View>
      </View>
    );
  }

  if (!room) {
    return (
      <View style={styles.container} testID="screen-room-detail">
        <View style={styles.breadcrumbRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push("/")}
            testID="breadcrumb-rooms"
          >
            <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.accent }]}>Rooms</Text>
          </Pressable>
          <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textMuted }]}>/</Text>
          <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textSecondary }]}>
            {resolvedRoomId || "Unknown"}
          </Text>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
            Room not found
          </Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            This room does not exist in your space (or may have been deleted).
          </Text>
          <View style={styles.actionsRow}>
            <Button
              label="Back to Rooms"
              variant="secondary"
              size="sm"
              onPress={() => router.push("/")}
            />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container} testID="screen-room-detail">
      <View style={styles.breadcrumbRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/")}
          testID="breadcrumb-rooms"
        >
          <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.accent }]}>Rooms</Text>
        </Pressable>
        <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textMuted }]}>/</Text>
        <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textSecondary }]}>
          {room.name}
        </Text>
      </View>

      <View style={styles.headingRow}>
        <View style={styles.headingText}>
          <Text style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}>{room.name}</Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            {roomBoxes.length} {roomBoxes.length === 1 ? "box" : "boxes"} · {roomItemCount}{" "}
            {roomItemCount === 1 ? "item" : "items"}
          </Text>
        </View>
        <Button
          label="Back to Rooms"
          variant="secondary"
          size="sm"
          onPress={() => router.push("/")}
          testID="back-to-rooms-btn"
        />
      </View>

      <DensityLegend />

      {inventoryError ? (
        <StatusBanner
          variant="error"
          message={`Live inventory listener error: ${inventoryError}`}
          testID="room-listener-error"
        />
      ) : null}

      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textPrimary }]}>
          Add a box to {room.name}
        </Text>
        {addBoxBannerError ? (
          <StatusBanner
            variant="error"
            message={addBoxBannerError}
            testID="add-box-banner-error"
          />
        ) : null}
        {addedBoxSerial !== null ? (
          <StatusBanner
            variant="success"
            message={`Added Box ${formatBoxSerial(addedBoxSerial)} to ${room.name}.`}
            actionLabel={`Open Box ${formatBoxSerial(addedBoxSerial)}`}
            onAction={() => router.push(`/boxes/${addedBoxSerial}`)}
            onDismiss={() => setAddedBoxSerial(null)}
            testID="add-box-success"
          />
        ) : null}
        <View style={styles.addBoxRow}>
          <View style={styles.labelInputWrap}>
            <WorkshopInput
              label="Box label (optional)"
              placeholder="e.g. Camping gear"
              value={labelInput}
              onChangeText={(text) => {
                setLabelInput(text);
                if (labelError) setLabelError(null);
              }}
              error={labelError}
              onSubmitEditing={() => void handleAddBox()}
              returnKeyType="done"
              testID="add-box-label-input"
            />
          </View>
          <View style={styles.serialInputWrap}>
            <WorkshopInput
              label="Serial # (optional)"
              placeholder="Auto"
              keyboardType="number-pad"
              value={serialInput}
              onChangeText={(text) => {
                setSerialInput(text);
                if (serialError) setSerialError(null);
              }}
              error={serialError}
              errorTestID="add-box-error"
              helperText="Leave blank to auto-assign next #."
              onSubmitEditing={() => void handleAddBox()}
              returnKeyType="done"
              testID="add-box-serial-input"
            />
          </View>
          <View style={styles.addBoxBtnWrap}>
            <Button
              label="Add Box"
              variant="primary"
              loading={creatingBox}
              onPress={() => void handleAddBox()}
              testID="add-box-btn"
            />
          </View>
        </View>
      </View>

      {roomBoxes.length === 0 ? (
        <View
          testID="room-boxes-empty"
          style={[
            styles.emptyCard,
            { backgroundColor: palette.inset, borderColor: palette.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
            No boxes in {room.name} yet
          </Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            Add a box above — Boxwise assigns the next # automatically, or you can enter the number already written on a physical bin.
          </Text>
        </View>
      ) : (
        <View style={styles.boxList}>
          {roomBoxes.map((box) => {
            const boxItems = indexes.itemsByBoxId.get(box.id) ?? [];
            const previewItems = boxItems.slice(0, 3);
            const remainingCount = boxItems.length - previewItems.length;
            const isConfirmingDelete = confirmDeleteBoxId === box.id;
            const isDeleting = deletingBoxId === box.id;
            const guardMessage = deleteGuardByBox[box.id];

            return (
              <View
                key={box.id}
                testID={`room-box-card-${box.serialNumber}`}
                style={[
                  styles.boxCard,
                  { backgroundColor: palette.surface, borderColor: palette.border },
                ]}
              >
                <View style={styles.boxCardMain}>
                  <BoxDensityTile
                    serialNumber={box.serialNumber}
                    label={box.label}
                    itemCount={boxItems.length}
                    p90BoxItemCount={indexes.p90BoxItemCount}
                    onPress={() => router.push(`/boxes/${box.serialNumber}`)}
                    testID={`box-tile-${box.serialNumber}`}
                  />

                  <View style={styles.boxBody}>
                    <View style={styles.boxTitleRow}>
                      <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
                        Box {formatBoxSerial(box.serialNumber)}
                      </Text>
                      {box.label ? (
                        <Badge label={box.label} variant="accent" />
                      ) : null}
                    </View>

                    {boxItems.length === 0 ? (
                      <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textMuted }]}>
                        Empty — ready to pack
                      </Text>
                    ) : (
                      <View style={styles.previewList}>
                        {previewItems.map((it) => (
                          <Text
                            key={it.id}
                            style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}
                            numberOfLines={1}
                          >
                            • {it.name}
                          </Text>
                        ))}
                        {remainingCount > 0 ? (
                          <Text
                            style={[
                              TYPOGRAPHY.bodySecondary,
                              styles.moreItems,
                              { color: palette.textMuted },
                            ]}
                          >
                            +{remainingCount} more {remainingCount === 1 ? "item" : "items"}
                          </Text>
                        ) : null}
                      </View>
                    )}
                  </View>

                  <View style={styles.boxActions}>
                    <Button
                      label="Open"
                      variant="secondary"
                      size="sm"
                      onPress={() => router.push(`/boxes/${box.serialNumber}`)}
                      testID={`open-box-${box.serialNumber}`}
                    />
                    <Button
                      label="Delete"
                      variant="danger"
                      size="sm"
                      loading={isDeleting}
                      onPress={() => handlePressDeleteBox(box, boxItems.length)}
                      testID={`delete-box-btn-${box.serialNumber}`}
                    />
                  </View>
                </View>

                {guardMessage ? (
                  <StatusBanner
                    variant="warning"
                    message={guardMessage}
                    onDismiss={() =>
                      setDeleteGuardByBox((prev) => {
                        const next = { ...prev };
                        delete next[box.id];
                        return next;
                      })
                    }
                    testID={`box-delete-guard-${box.serialNumber}`}
                  />
                ) : null}

                {isConfirmingDelete ? (
                  <View
                    style={[
                      styles.confirmPanel,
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
                      Delete empty Box {formatBoxSerial(box.serialNumber)}?
                    </Text>
                    <View style={styles.confirmBtnGroup}>
                      <Button
                        label="Confirm delete"
                        variant="danger"
                        size="sm"
                        loading={isDeleting}
                        onPress={() => void handleConfirmDeleteBox(box)}
                        testID={`delete-box-confirm-${box.serialNumber}`}
                      />
                      <Button
                        label="Cancel"
                        variant="ghost"
                        size="sm"
                        disabled={isDeleting}
                        onPress={() => setConfirmDeleteBoxId(null)}
                        testID={`delete-box-cancel-${box.serialNumber}`}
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
  breadcrumbRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.xs + 2,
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
  actionsRow: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  addBoxRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  labelInputWrap: {
    flex: 2,
    minWidth: 200,
  },
  serialInputWrap: {
    flex: 1,
    minWidth: 150,
  },
  addBoxBtnWrap: {
    paddingTop: 25,
  },
  boxList: {
    gap: SPACING.md,
  },
  boxCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.md + 2,
    gap: SPACING.md,
  },
  boxCardMain: {
    flexDirection: "row",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: SPACING.md,
  },
  boxBody: {
    flex: 1,
    minWidth: 200,
    gap: SPACING.xs + 2,
  },
  boxTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  previewList: {
    gap: 2,
  },
  moreItems: {
    fontFamily: FONT_FAMILIES.contentBold,
    marginTop: 2,
  },
  boxActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs + 2,
  },
  confirmPanel: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    padding: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  confirmText: {
    flex: 1,
    minWidth: 180,
  },
  confirmBtnGroup: {
    flexDirection: "row",
    gap: SPACING.xs + 2,
  },
});
