import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { formatBoxSerial, type Item } from "../../../shared/types";
import {
  Badge,
  Button,
  MoveItemModal,
  StatusBanner,
  WorkshopInput,
  type WorkshopInputRef,
} from "../../../src/components";
import { useBoxwiseApi } from "../../../src/hooks/useBoxwiseApi";
import { useSpaceInventoryContext } from "../../../src/hooks/useSpaceInventory";
import {
  buildInventoryIndexes,
  formatApiError,
  parseRequiredSerialInput,
  parseRouteSerialParam,
} from "../../../src/lib/inventoryUtils";
import { RADII, SPACING, TYPOGRAPHY, useTheme } from "../../../src/theme/ThemeContext";

export default function BoxDetailScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const api = useBoxwiseApi();
  const { serial } = useLocalSearchParams<{ serial: string }>();
  const serialNumber = parseRouteSerialParam(serial);

  const { rooms, boxes, items, loading, error: inventoryError } = useSpaceInventoryContext();

  const indexes = useMemo(
    () => buildInventoryIndexes(rooms, boxes, items),
    [rooms, boxes, items],
  );

  const box = serialNumber !== null ? indexes.boxBySerial.get(serialNumber) : undefined;
  const room = box ? indexes.roomById.get(box.roomId) : undefined;
  const boxItems = box ? (indexes.itemsByBoxId.get(box.id) ?? []) : [];

  // Rapid item entry state
  const addItemInputRef = useRef<WorkshopInputRef | null>(null);
  const submittingItemRef = useRef(false);
  const [newItemName, setNewItemName] = useState("");
  const [addingItem, setAddingItem] = useState(false);
  const [addItemError, setAddItemError] = useState<string | null>(null);

  // Room reassignment picker state
  const [roomPickerOpen, setRoomPickerOpen] = useState(false);
  const [reassigningRoomId, setReassigningRoomId] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Box label editor state
  const [editingLabel, setEditingLabel] = useState(false);
  const [labelInput, setLabelInput] = useState("");
  const [savingLabel, setSavingLabel] = useState(false);
  const [labelError, setLabelError] = useState<string | null>(null);

  // Re-number box state (D4)
  const [renumbering, setRenumbering] = useState(false);
  const [renumberInput, setRenumberInput] = useState("");
  const [savingRenumber, setSavingRenumber] = useState(false);
  const [renumberError, setRenumberError] = useState<string | null>(null);

  // Delete box (empty-only) state
  const [confirmDeleteBox, setConfirmDeleteBox] = useState(false);
  const [deletingBox, setDeletingBox] = useState(false);
  const [deleteGuard, setDeleteGuard] = useState<string | null>(null);

  // Item remove / move state
  const [removingItemId, setRemovingItemId] = useState<string | null>(null);
  const [itemActionError, setItemActionError] = useState<string | null>(null);
  const [movingItem, setMovingItem] = useState<Item | null>(null);
  const [moveBanner, setMoveBanner] = useState<{
    message: string;
    toSerial: number;
  } | null>(null);

  useEffect(() => {
    setRoomPickerOpen(false);
    setRoomError(null);
    setEditingLabel(false);
    setLabelError(null);
    setRenumbering(false);
    setRenumberError(null);
    setConfirmDeleteBox(false);
    setDeleteGuard(null);
    setItemActionError(null);
  }, [box?.id]);

  const restoreAddItemFocus = useCallback(() => {
    addItemInputRef.current?.focus();
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => addItemInputRef.current?.focus());
    }
    setTimeout(() => {
      addItemInputRef.current?.focus();
    }, 0);
  }, []);

  const handleAddItem = async () => {
    if (!box || submittingItemRef.current) {
      return;
    }

    const trimmed = newItemName.trim();
    if (!trimmed) {
      setAddItemError("Enter an item name.");
      restoreAddItemFocus();
      return;
    }
    if (trimmed.length > 200) {
      setAddItemError("Item name must be 200 characters or fewer.");
      restoreAddItemFocus();
      return;
    }

    submittingItemRef.current = true;
    setAddingItem(true);
    setAddItemError(null);
    try {
      await api.addItemToBox(box.id, trimmed);
      setNewItemName("");
      restoreAddItemFocus();
    } catch (err) {
      setAddItemError(formatApiError(err, "Failed to add item."));
      restoreAddItemFocus();
    } finally {
      submittingItemRef.current = false;
      setAddingItem(false);
      restoreAddItemFocus();
    }
  };

  const handleReassignRoom = async (targetRoomId: string) => {
    if (!box || reassigningRoomId) return;
    if (targetRoomId === box.roomId) {
      setRoomPickerOpen(false);
      return;
    }

    setReassigningRoomId(targetRoomId);
    setRoomError(null);
    try {
      await api.updateBox(box.id, { roomId: targetRoomId });
      setRoomPickerOpen(false);
    } catch (err) {
      setRoomError(formatApiError(err, "Failed to move box to room."));
    } finally {
      setReassigningRoomId(null);
    }
  };

  const handleSaveLabel = async () => {
    if (!box) return;
    const trimmed = labelInput.trim();
    if (trimmed.length > 80) {
      setLabelError("Box label must be 80 characters or fewer.");
      return;
    }

    const nextLabel = trimmed.length > 0 ? trimmed : null;
    if (nextLabel === box.label) {
      setEditingLabel(false);
      setLabelError(null);
      return;
    }

    setSavingLabel(true);
    setLabelError(null);
    try {
      await api.updateBox(box.id, { label: nextLabel });
      setEditingLabel(false);
    } catch (err) {
      setLabelError(formatApiError(err, "Failed to update box label."));
    } finally {
      setSavingLabel(false);
    }
  };

  const handleSaveRenumber = async () => {
    if (!box) return;
    const parsed = parseRequiredSerialInput(renumberInput);
    if (!parsed.valid) {
      setRenumberError(parsed.error);
      return;
    }

    if (parsed.serial === box.serialNumber) {
      setRenumbering(false);
      setRenumberError(null);
      return;
    }

    setSavingRenumber(true);
    setRenumberError(null);
    try {
      const res = await api.updateBox(box.id, { serialNumber: parsed.serial });
      setRenumbering(false);
      router.replace(`/boxes/${res.box.serialNumber}`);
    } catch (err) {
      setRenumberError(formatApiError(err, "Failed to re-number box."));
    } finally {
      setSavingRenumber(false);
    }
  };

  const handlePressDeleteBox = () => {
    if (!box) return;
    if (boxItems.length > 0) {
      setConfirmDeleteBox(false);
      setDeleteGuard(
        `Cannot delete Box ${formatBoxSerial(box.serialNumber)} while it holds ${boxItems.length} ${boxItems.length === 1 ? "item" : "items"}. Move or remove all items first.`,
      );
      return;
    }
    setDeleteGuard(null);
    setConfirmDeleteBox((prev) => !prev);
  };

  const handleConfirmDeleteBox = async () => {
    if (!box) return;
    const returnHref = room ? (`/rooms/${room.id}` as const) : ("/" as const);
    setDeletingBox(true);
    try {
      await api.deleteBox(box.id);
      router.replace(returnHref);
    } catch (err) {
      setConfirmDeleteBox(false);
      setDeleteGuard(formatApiError(err, "Failed to delete box."));
    } finally {
      setDeletingBox(false);
    }
  };

  const handleRemoveItem = async (item: Item) => {
    if (removingItemId) return;
    setRemovingItemId(item.id);
    setItemActionError(null);
    try {
      await api.deleteItem(item.id);
    } catch (err) {
      setItemActionError(formatApiError(err, "Failed to remove item."));
    } finally {
      setRemovingItemId(null);
    }
  };

  if (loading && !box && serialNumber !== null) {
    return (
      <View style={styles.container} testID="screen-box-detail">
        <View
          style={[
            styles.card,
            styles.centered,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <ActivityIndicator size="small" color={palette.primary} />
          <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.textSecondary }]}>
            Loading box…
          </Text>
        </View>
      </View>
    );
  }

  if (serialNumber === null || !box) {
    const rawParam = Array.isArray(serial) ? serial[0] : serial;
    return (
      <View style={styles.container} testID="screen-box-detail">
        <View style={styles.breadcrumbRow}>
          <Pressable accessibilityRole="button" onPress={() => router.push("/")}>
            <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.accent }]}>Rooms</Text>
          </Pressable>
          <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textMuted }]}>/</Text>
          <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textSecondary }]}>
            Box #{rawParam || "?"}
          </Text>
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Badge label={`BOX #${rawParam || "?"}`} variant="serial" />
          <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
            {serialNumber === null ? "Invalid box number" : `Box #${serialNumber} not found`}
          </Text>
          <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
            {serialNumber === null
              ? "Box serial numbers must be whole numbers between 1 and 99999."
              : "No box with this serial number exists in your space."}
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
    <View style={styles.container} testID="screen-box-detail">
      <View style={styles.breadcrumbRow}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/")}
          testID="breadcrumb-rooms"
        >
          <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.accent }]}>Rooms</Text>
        </Pressable>
        <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textMuted }]}>/</Text>
        {room ? (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/rooms/${room.id}`)}
              testID="breadcrumb-room"
            >
              <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.accent }]}>
                {room.name}
              </Text>
            </Pressable>
            <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textMuted }]}>/</Text>
          </>
        ) : null}
        <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textSecondary }]}>
          Box {formatBoxSerial(box.serialNumber)}
        </Text>
      </View>

      {inventoryError ? (
        <StatusBanner
          variant="error"
          message={`Live inventory listener error: ${inventoryError}`}
          testID="box-listener-error"
        />
      ) : null}

      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.boxHeaderTop}>
          <View style={styles.boxIdentity}>
            <View testID="box-serial-badge">
              <Badge label={`BOX ${formatBoxSerial(box.serialNumber)}`} variant="serial" />
            </View>
            <Badge
              label={`${boxItems.length} ${boxItems.length === 1 ? "item" : "items"}`}
              variant="neutral"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Room ${room?.name ?? "Unknown"}, tap to reassign room`}
              onPress={() => {
                setRoomPickerOpen((prev) => !prev);
                setRoomError(null);
              }}
              testID="box-room-pill"
              style={[
                styles.roomPill,
                {
                  backgroundColor: palette.accentTint,
                  borderColor: palette.accent,
                },
              ]}
            >
              <Text style={[TYPOGRAPHY.bodySecondary, { color: palette.accent }]}>
                {room?.name ?? "Unknown room"} · Change room
              </Text>
            </Pressable>
          </View>

          <View style={styles.boxHeaderActions}>
            <Button
              label="Edit label"
              variant="ghost"
              size="sm"
              onPress={() => {
                setLabelInput(box.label ?? "");
                setLabelError(null);
                setEditingLabel((prev) => !prev);
              }}
              testID="edit-box-label-btn"
            />
            <Button
              label="Re-number"
              variant="ghost"
              size="sm"
              onPress={() => {
                setRenumberInput(String(box.serialNumber));
                setRenumberError(null);
                setRenumbering((prev) => !prev);
              }}
              testID="renumber-box-btn"
            />
            <Button
              label="Delete box"
              variant="danger"
              size="sm"
              loading={deletingBox}
              onPress={handlePressDeleteBox}
              testID="box-detail-delete-btn"
            />
          </View>
        </View>

        <View style={styles.boxSubtitleRow}>
          <Text style={[TYPOGRAPHY.display, { color: palette.textPrimary }]}>
            Box {formatBoxSerial(box.serialNumber)}
          </Text>
          <Text
            testID="box-label-display"
            style={[
              TYPOGRAPHY.roomHeading,
              { color: box.label ? palette.textSecondary : palette.textMuted },
            ]}
          >
            {box.label ? `· ${box.label}` : "· No label"}
          </Text>
        </View>

        {roomPickerOpen ? (
          <View
            testID="box-room-picker"
            style={[
              styles.inlinePanel,
              { backgroundColor: palette.inset, borderColor: palette.border },
            ]}
          >
            <Text style={[TYPOGRAPHY.sectionSubhead, { color: palette.textPrimary }]}>
              Move Box {formatBoxSerial(box.serialNumber)} to room:
            </Text>
            {roomError ? <StatusBanner variant="error" message={roomError} /> : null}
            <View style={styles.roomOptionsRow}>
              {indexes.roomSummaries.map(({ room: candidate }) => {
                const isCurrent = candidate.id === box.roomId;
                return (
                  <Button
                    key={candidate.id}
                    label={isCurrent ? `${candidate.name} (Current)` : candidate.name}
                    variant={isCurrent ? "primary" : "secondary"}
                    size="sm"
                    loading={reassigningRoomId === candidate.id}
                    disabled={reassigningRoomId !== null}
                    onPress={() => void handleReassignRoom(candidate.id)}
                    testID={`reassign-room-option-${candidate.id}`}
                  />
                );
              })}
            </View>
          </View>
        ) : null}

        {editingLabel ? (
          <View
            style={[
              styles.inlineFormPanel,
              { backgroundColor: palette.inset, borderColor: palette.border },
            ]}
          >
            <View style={styles.inlineInputWrap}>
              <WorkshopInput
                label="Box label"
                placeholder="Optional nickname (leave blank to clear)"
                value={labelInput}
                onChangeText={(text) => {
                  setLabelInput(text);
                  if (labelError) setLabelError(null);
                }}
                error={labelError}
                errorTestID="box-label-error"
                onSubmitEditing={() => void handleSaveLabel()}
                returnKeyType="done"
                testID="box-label-input"
              />
            </View>
            <View style={styles.inlineBtnGroup}>
              <Button
                label="Save"
                variant="primary"
                size="sm"
                loading={savingLabel}
                onPress={() => void handleSaveLabel()}
                testID="save-box-label-btn"
              />
              <Button
                label="Cancel"
                variant="ghost"
                size="sm"
                disabled={savingLabel}
                onPress={() => {
                  setEditingLabel(false);
                  setLabelError(null);
                }}
                testID="cancel-box-label-btn"
              />
            </View>
          </View>
        ) : null}

        {renumbering ? (
          <View
            style={[
              styles.inlineFormPanel,
              { backgroundColor: palette.inset, borderColor: palette.border },
            ]}
          >
            <View style={styles.inlineInputWrap}>
              <WorkshopInput
                label="New serial number"
                placeholder="e.g. 13"
                keyboardType="number-pad"
                value={renumberInput}
                onChangeText={(text) => {
                  setRenumberInput(text);
                  if (renumberError) setRenumberError(null);
                }}
                error={renumberError}
                errorTestID="renumber-box-error"
                helperText="Items stay attached to this box when re-numbered."
                onSubmitEditing={() => void handleSaveRenumber()}
                returnKeyType="done"
                testID="renumber-box-input"
              />
            </View>
            <View style={styles.inlineBtnGroup}>
              <Button
                label="Save #"
                variant="primary"
                size="sm"
                loading={savingRenumber}
                onPress={() => void handleSaveRenumber()}
                testID="renumber-box-save-btn"
              />
              <Button
                label="Cancel"
                variant="ghost"
                size="sm"
                disabled={savingRenumber}
                onPress={() => {
                  setRenumbering(false);
                  setRenumberError(null);
                }}
                testID="renumber-box-cancel-btn"
              />
            </View>
          </View>
        ) : null}

        {deleteGuard ? (
          <StatusBanner
            variant="warning"
            message={deleteGuard}
            onDismiss={() => setDeleteGuard(null)}
            testID="box-detail-delete-guard"
          />
        ) : null}

        {confirmDeleteBox ? (
          <View
            style={[
              styles.inlineFormPanel,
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
            <View style={styles.inlineBtnGroup}>
              <Button
                label="Confirm delete"
                variant="danger"
                size="sm"
                loading={deletingBox}
                onPress={() => void handleConfirmDeleteBox()}
                testID="box-detail-delete-confirm"
              />
              <Button
                label="Cancel"
                variant="ghost"
                size="sm"
                disabled={deletingBox}
                onPress={() => setConfirmDeleteBox(false)}
              />
            </View>
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.addItemRow}>
          <View style={styles.addItemInputWrap}>
            <WorkshopInput
              ref={addItemInputRef}
              label="Add item"
              placeholder="Type an item name and press Enter…"
              value={newItemName}
              onChangeText={(text) => {
                setNewItemName(text);
                if (addItemError) setAddItemError(null);
              }}
              error={addItemError}
              errorTestID="add-item-error"
              editable
              blurOnSubmit={false}
              returnKeyType="done"
              onSubmitEditing={() => void handleAddItem()}
              testID="add-item-input"
            />
          </View>
          <View style={styles.addItemBtnWrap}>
            <Button
              label="Add"
              variant="primary"
              loading={addingItem}
              onPress={() => void handleAddItem()}
              testID="add-item-btn"
            />
          </View>
        </View>
      </View>

      {moveBanner ? (
        <StatusBanner
          variant="success"
          message={moveBanner.message}
          actionLabel={`Open Box ${formatBoxSerial(moveBanner.toSerial)}`}
          onAction={() => router.push(`/boxes/${moveBanner.toSerial}`)}
          onDismiss={() => setMoveBanner(null)}
          testID="box-status-banner"
        />
      ) : null}

      {itemActionError ? (
        <StatusBanner
          variant="error"
          message={itemActionError}
          onDismiss={() => setItemActionError(null)}
          testID="box-item-action-error"
        />
      ) : null}

      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={styles.itemsHeader}>
          <Text style={[TYPOGRAPHY.roomHeading, { color: palette.textPrimary }]}>
            Items ({boxItems.length})
          </Text>
          {room ? (
            <Button
              label={`Back to ${room.name}`}
              variant="secondary"
              size="sm"
              onPress={() => router.push(`/rooms/${room.id}`)}
            />
          ) : null}
        </View>

        {boxItems.length === 0 ? (
          <View
            testID="box-items-empty"
            style={[
              styles.emptyItemsBox,
              { backgroundColor: palette.inset, borderColor: palette.border },
            ]}
          >
            <Text style={[TYPOGRAPHY.bodyPrimary, { color: palette.textSecondary }]}>
              This box is empty. Type an item above and press Enter to start cataloging — focus stays on the input for rapid entry.
            </Text>
          </View>
        ) : (
          <View style={styles.itemsList}>
            {boxItems.map((item) => (
              <View
                key={item.id}
                testID={`box-item-row-${item.id}`}
                style={[
                  styles.itemRow,
                  { backgroundColor: palette.canvas, borderColor: palette.border },
                ]}
              >
                <Text
                  style={[
                    TYPOGRAPHY.bodyPrimary,
                    styles.itemName,
                    { color: palette.textPrimary },
                  ]}
                >
                  {item.name}
                </Text>
                <View style={styles.itemActions}>
                  <Button
                    label="Move"
                    variant="secondary"
                    size="sm"
                    onPress={() => setMovingItem(item)}
                    testID={`move-item-btn-${item.id}`}
                  />
                  <Button
                    label="Remove"
                    variant="danger"
                    size="sm"
                    loading={removingItemId === item.id}
                    disabled={removingItemId !== null && removingItemId !== item.id}
                    onPress={() => void handleRemoveItem(item)}
                    testID={`remove-item-btn-${item.id}`}
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </View>

      <MoveItemModal
        visible={movingItem !== null}
        item={movingItem}
        sourceBox={box}
        sourceRoomName={room?.name}
        boxes={boxes}
        rooms={rooms}
        itemCountByBoxId={indexes.itemCountByBoxId}
        onClose={() => setMovingItem(null)}
        onMoved={(res) => {
          setMoveBanner({
            message: `Moved "${res.item.name}" to Box ${formatBoxSerial(res.toBox.serialNumber)} (${res.toBox.room.name}).`,
            toSerial: res.toBox.serialNumber,
          });
        }}
      />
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
  card: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  centered: {
    alignItems: "center",
    paddingVertical: SPACING.xl,
  },
  actionsRow: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  boxHeaderTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.md,
  },
  boxIdentity: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  roomPill: {
    borderRadius: RADII.pill,
    borderWidth: 1,
    paddingHorizontal: SPACING.sm + 4,
    paddingVertical: SPACING.xs + 1,
  },
  boxHeaderActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs + 2,
  },
  boxSubtitleRow: {
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  inlinePanel: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  roomOptionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: SPACING.xs + 2,
  },
  inlineFormPanel: {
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
  addItemRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  addItemInputWrap: {
    flex: 1,
    minWidth: 220,
  },
  addItemBtnWrap: {
    paddingBottom: 1,
  },
  itemsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  emptyItemsBox: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    borderStyle: "dashed",
    padding: SPACING.lg,
  },
  itemsList: {
    gap: SPACING.sm,
  },
  itemRow: {
    borderWidth: 1,
    borderRadius: RADII.boxTile,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  itemName: {
    flex: 1,
    minWidth: 180,
  },
  itemActions: {
    flexDirection: "row",
    gap: SPACING.xs + 2,
  },
});
